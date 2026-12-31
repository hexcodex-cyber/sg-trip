#!/usr/bin/env python3
"""Fetch the real flown track for the family's flights and write track.json.

Runs server-side (GitHub Actions) because browsers on a static page cannot
call these sources (no CORS). Python 3 standard library only.

Sources, in order: FlightAware public page data (trackpollBootstrap), then
adsb.lol and OpenSky position lookups by ICAO24 / callsign. Later sources
only append a latest fix to the track already known.

  python3 tools/fetch_track.py --prev prev.json --out track.json [--now EPOCH]

Prints "changed=true|false" to stdout and $GITHUB_OUTPUT.
"""
import argparse, json, math, os, sys, time, urllib.request

UA = ('Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) '
      'Chrome/124.0 Safari/537.36')

# Epoch seconds (UTC). Outbound: gate dep 04:05Z 3 Dec 2026. Return: SQ285 gate dep 14:35Z 31 Dec 2026.
LEGS = {
    'out': {'idents': ['ANZ280', 'SIA4280'], 'origin': 'NZAA', 'dest': 'WSSS',
            'target': 1796270700, 'active_from': 1796270700 - 4 * 3600,
            'hex': 'c8273f', 'callsign': 'ANZ280'},
    'ret': {'idents': ['SIA285'], 'origin': 'WSSS', 'dest': 'NZAA',
            'target': 1798727700, 'active_from': 1798727700 - 72 * 3600,
            'hex': None, 'callsign': 'SIA285'},
}
LEG_ORDER = ['out', 'ret']
KEEP_EVERY = 90          # seconds between kept track points
STALE_AFTER = 60 * 60 * 6  # a landed leg is final


def http_get(url, timeout=30):
    req = urllib.request.Request(url, headers={'User-Agent': UA, 'Accept-Language': 'en-US,en;q=0.9'})
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return r.read().decode('utf-8', 'replace')


def active_leg(now, legs=None):
    leg = 'out'
    for k in LEG_ORDER:
        if now >= LEGS[k]['active_from']:
            leg = k
    out = (legs or {}).get('out') or {}
    if out.get('status') == 'landed':
        leg = 'ret'
    return leg


def fa_flight(ident, cfg):
    html = http_get('https://www.flightaware.com/live/flight/%s' % ident)
    i = html.find('trackpollBootstrap')
    if i < 0:
        raise RuntimeError('no trackpollBootstrap')
    j = html.find('{', i)
    obj, _ = json.JSONDecoder().raw_decode(html[j:])
    best = None
    best_delta = None
    for fl in obj.get('flights', {}).values():
        try:
            if fl['origin']['icao'] != cfg['origin'] or fl['destination']['icao'] != cfg['dest']:
                continue
            sched = (fl.get('gateDepartureTimes') or {}).get('scheduled') or (fl.get('takeoffTimes') or {}).get('scheduled')
            if sched is None or abs(sched - cfg['target']) > 12 * 3600:
                continue
            delta = abs(sched - cfg['target'])
            if best is None or delta < best_delta:
                best = fl
                best_delta = delta
        except (KeyError, TypeError):
            continue
    if not best:
        raise RuntimeError('no matching flight on %s page' % ident)
    return best


def decimate(track):
    pts, last = [], None
    for p in track:
        c = p.get('coord')
        if not c or p.get('timestamp') is None:
            continue
        if last is None or p['timestamp'] - last >= KEEP_EVERY:
            pts.append([round(c[1], 3), round(c[0], 3), p['timestamp'], p.get('alt'), p.get('gs')])
            last = p['timestamp']
    if track:
        c = track[-1].get('coord')
        t = track[-1].get('timestamp')
        if c and t and (not pts or pts[-1][2] != t):
            pts.append([round(c[1], 3), round(c[0], 3), t, track[-1].get('alt'), track[-1].get('gs')])
    return pts


def hdg_between(a, b):
    la1, lo1, la2, lo2 = map(math.radians, (a[0], a[1], b[0], b[1]))
    y = math.sin(lo2 - lo1) * math.cos(la2)
    x = math.cos(la1) * math.sin(la2) - math.sin(la1) * math.cos(la2) * math.cos(lo2 - lo1)
    return round((math.degrees(math.atan2(y, x)) + 360) % 360)


def from_flightaware(cfg, now):
    last_err = None
    for ident in cfg['idents']:
        try:
            fl = fa_flight(ident, cfg)
        except Exception as e:  # try next ident
            last_err = e
            continue
        pts = decimate(fl.get('track') or [])
        tk = fl.get('takeoffTimes') or {}
        ld = fl.get('landingTimes') or {}
        ga = fl.get('gateArrivalTimes') or {}
        gd = fl.get('gateDepartureTimes') or {}
        landed = bool(ld.get('actual'))
        if landed:
            status = 'landed'
        elif tk.get('actual'):
            status = 'airborne'
        else:
            status = 'scheduled'
        hdg = fl.get('heading')
        if hdg is None and len(pts) >= 2:
            hdg = hdg_between(pts[-2], pts[-1])
        leg = {
            'source': 'FlightAware', 'ident': fl.get('ident') or ident, 'status': status,
            'fetched': now,
            'times': {
                'takeoff': tk.get('actual'), 'landing': ld.get('actual') or ld.get('estimated'),
                'landingActual': ld.get('actual'),
                'gateArrival': ga.get('actual') or ga.get('estimated'),
                'scheduledLanding': ld.get('scheduled'),
                'gateDeparture': gd.get('actual') or gd.get('estimated') or gd.get('scheduled'),
                'gateDepartureActual': gd.get('actual'),
                'scheduledGateDeparture': gd.get('scheduled'),
                'takeoffEstimated': tk.get('estimated'),
                'gateArrivalActual': ga.get('actual'),
                'scheduledGateArrival': ga.get('scheduled'),
            },
            'cancelled': bool(fl.get('cancelled')),
            'flightId': fl.get('flightId'),
            'aircraft': {
                'type': (fl.get('aircraft') or {}).get('type') or fl.get('aircraftType'),
                'registration': (fl.get('aircraft') or {}).get('tail'),
            },
            'gates': {
                'origin': (fl.get('origin') or {}).get('gate'),
                'destination': (fl.get('destination') or {}).get('gate'),
            },
            'heading': hdg, 'altitude': fl.get('altitude'), 'groundspeed': fl.get('groundspeed'),
            'track': pts,
        }
        if pts:
            leg['lastFix'] = {'lat': pts[-1][0], 'lon': pts[-1][1], 'ts': pts[-1][2]}
        return leg
    raise RuntimeError('flightaware: %s' % last_err)


def from_adsb(cfg, prev_leg, now):
    """Append a single latest fix from a public ADS-B API to the known track."""
    urls = []
    if cfg['callsign'] == 'SIA285' and not (cfg['target'] - 3600 <= now <= cfg['target'] + 18 * 3600):
        raise RuntimeError('adsb.lol: outside this flight window')
    if cfg.get('hex'):
        urls.append('https://api.adsb.lol/v2/hex/%s' % cfg['hex'])
    urls.append('https://api.adsb.lol/v2/callsign/%s' % cfg['callsign'])
    for u in urls:
        try:
            d = json.loads(http_get(u, 20))
        except Exception:
            continue
        for ac in d.get('ac') or []:
            if isinstance(ac.get('lat'), (int, float)) and isinstance(ac.get('lon'), (int, float)):
                ts = int(now - (ac.get('seen_pos') or 0))
                leg = json.loads(json.dumps(prev_leg)) if prev_leg else {'track': [], 'times': {}, 'status': 'airborne'}
                leg['source'] = 'adsb.lol'
                leg['fetched'] = now
                leg['status'] = 'airborne'
                leg.setdefault('track', []).append([round(ac['lat'], 3), round(ac['lon'], 3), ts, None, ac.get('gs')])
                leg['lastFix'] = {'lat': round(ac['lat'], 3), 'lon': round(ac['lon'], 3), 'ts': ts}
                if isinstance(ac.get('track'), (int, float)):
                    leg['heading'] = ac['track']
                return leg
    raise RuntimeError('adsb.lol: no position')


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--prev')
    ap.add_argument('--out', required=True)
    ap.add_argument('--now', type=int, default=int(time.time()))
    a = ap.parse_args()
    now = a.now

    prev = {}
    if a.prev and os.path.exists(a.prev):
        try:
            prev = json.load(open(a.prev))
        except Exception:
            prev = {}
    legs = dict(prev.get('legs') or {})
    key = active_leg(now, legs)
    cfg = LEGS[key]
    old = legs.get(key)
    discarded = False
    if old and key == 'ret':
        previous_dep = (old.get('times') or {}).get('scheduledGateDeparture')
        if previous_dep != cfg['target']:
            # Never reuse a previous day's landed status or track.
            legs.pop(key, None)
            old = None
            discarded = True

    changed = False
    msg = ''
    if old and not (key == 'ret' and now <= 1798765500) and old.get('status') == 'landed' and old.get('times', {}).get('landingActual') and \
            (old.get('times', {}).get('gateArrivalActual') or now - old['times']['landingActual'] > 2 * 3600):
        msg = 'leg %s already landed; idle' % key
    else:
        new = None
        try:
            new = from_flightaware(cfg, now)
            msg = 'flightaware ok: %d pts, status %s' % (len(new['track']), new['status'])
        except Exception as e:
            msg = 'flightaware failed (%s)' % e
            try:
                new = from_adsb(cfg, old, now)
                msg += '; adsb.lol ok'
            except Exception as e2:
                msg += '; %s' % e2
        if new:
            if key == 'ret':
                if old and new.get('source') == 'FlightAware' and not new.get('track') and old.get('track'):
                    new['track'] = old['track']
                    if old.get('lastFix'):
                        new['lastFix'] = old['lastFix']
                aircraft = new.setdefault('aircraft', {'type': 'A388', 'registration': None})
                if not aircraft.get('registration'):
                    aircraft['registration'] = '9V-SKT'  # Public Flightradar24 listing for SQ285 departing 31 Dec 2026
                    aircraft['registrationSource'] = 'Flightradar24'
            legs[key] = new
            changed = True

    out = {'version': 1, 'generated': now, 'activeLeg': key, 'legs': legs}
    if changed or discarded or not os.path.exists(a.out):
        with open(a.out, 'w') as f:
            json.dump(out, f, separators=(',', ':'))
    print(msg)
    print('changed=%s' % ('true' if changed else 'false'))
    gh = os.environ.get('GITHUB_OUTPUT')
    if gh:
        with open(gh, 'a') as f:
            f.write('changed=%s\n' % ('true' if changed else 'false'))
    return 0


if __name__ == '__main__':
    sys.exit(main())
