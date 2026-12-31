/* Singapore trip status — ES5-safe, no frameworks.
   Times are stored as UTC milliseconds. Display uses fixed offsets
   for this December 2026 – January 2027 trip: NZDT = UTC+13, SGT = UTC+8.
*/
(function (root) {
  'use strict';

  var NZDT = 13;
  var SGT = 8;

  /* Outbound NZ 280 / SQ 4280, 3 Dec 2026 */
  var SCHED_DEP = Date.UTC(2026, 11, 3, 4, 5, 0);   /* 17:05 NZDT */
  var LEFT_GATE = Date.UTC(2026, 11, 3, 4, 14, 0);  /* 17:14 NZDT */
  var TAKEOFF   = Date.UTC(2026, 11, 3, 4, 30, 0);  /* 17:30 NZDT = 04:30Z */
  var SCHED_ARR = Date.UTC(2026, 11, 3, 14, 40, 0); /* 22:40 SGT */
  var ETA       = Date.UTC(2026, 11, 3, 14, 16, 0); /* wheels-down est. 22:16 SGT = 14:16Z (FlightAware, 3 Dec 22:30 NZDT) */

  /* Return SQ 285 */
  var RET_DEP = Date.UTC(2026, 11, 31, 14, 35, 0);  /* 22:35 SGT 31 Dec 2026 */
  var RET_ARR = Date.UTC(2027, 0, 1, 0, 25, 0);     /* 13:25 NZDT 1 Jan 2027 */

  var STAY_START_SG = { y: 2026, m: 12, d: 3 };
  var STAY_END_SG   = { y: 2026, m: 12, d: 31 };
  var STAY_DAYS = 29;

  var AKL = { lat: -37.008, lon: 174.792, name: 'Auckland' };
  var SIN = { lat: 1.364, lon: 103.991, name: 'Singapore' };

  /* Web Mercator view of the AKL–SIN corridor. MUST match tools/make_map.py. */
  var MAP = { west: 96, east: 183, south: -51.5, north: 8, width: 1600, height: 1256.2 };

  /* Filed route AKL -> SIN waypoints with known coordinates (FlightAware flight plan:
     16S140E ... MKS ... 0143S11122E ... Changi). Used only for the dashed planned path. */
  var PLAN_OUT = [
    { lat: -16.0, lon: 140.0 },
    { lat: -5.062, lon: 119.554 },
    { lat: -1.717, lon: 111.367 }
  ];

  /* Latest data from track.json (server-side fetched real track), if any. */
  var live = { out: null, ret: null, generated: 0 };

  var WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  var MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

  function pad2(n) {
    return n < 10 ? '0' + n : String(n);
  }

  function partsInOffset(ms, offsetHours) {
    var d = new Date(ms + offsetHours * 3600000);
    return {
      year: d.getUTCFullYear(),
      month: d.getUTCMonth(),
      date: d.getUTCDate(),
      weekday: d.getUTCDay(),
      hours: d.getUTCHours(),
      minutes: d.getUTCMinutes(),
      seconds: d.getUTCSeconds()
    };
  }

  function formatTime12(hours, minutes, seconds, withSeconds) {
    var ampm = hours >= 12 ? 'pm' : 'am';
    var h = hours % 12;
    if (h === 0) h = 12;
    var out = h + ':' + pad2(minutes);
    if (withSeconds) out += ':' + pad2(seconds);
    return { clock: out, ampm: ampm };
  }

  function formatDateLong(p) {
    return WEEKDAYS[p.weekday] + ' ' + p.date + ' ' + MONTHS[p.month] + ' ' + p.year;
  }

  function formatTimeAt(ms, offsetHours) {
    var p = partsInOffset(ms, offsetHours);
    var t = formatTime12(p.hours, p.minutes, 0, false);
    return t.clock + ' ' + t.ampm;
  }

  function formatDuration(ms) {
    if (ms < 0) ms = 0;
    var totalMin = Math.floor(ms / 60000);
    var days = Math.floor(totalMin / (60 * 24));
    var hours = Math.floor((totalMin % (60 * 24)) / 60);
    var mins = totalMin % 60;
    var parts = [];
    if (days > 0) {
      parts.push(days + (days === 1 ? ' day' : ' days'));
      if (hours > 0) parts.push(hours + (hours === 1 ? ' hour' : ' hours'));
    } else if (hours > 0) {
      parts.push(hours + (hours === 1 ? ' hour' : ' hours'));
      if (mins > 0) parts.push(mins + (mins === 1 ? ' minute' : ' minutes'));
    } else {
      parts.push(mins + (mins === 1 ? ' minute' : ' minutes'));
    }
    return parts.join(' ');
  }

  function ymdInOffset(ms, offsetHours) {
    var p = partsInOffset(ms, offsetHours);
    return { y: p.year, m: p.month + 1, d: p.date };
  }

  function ymdToUtcDays(ymd) {
    return Date.UTC(ymd.y, ymd.m - 1, ymd.d) / 86400000;
  }

  function stayDayNumber(now) {
    var today = ymdInOffset(now, SGT);
    return Math.floor(ymdToUtcDays(today) - ymdToUtcDays(STAY_START_SG)) + 1;
  }

  function getQueryParam(name) {
    var search = '';
    if (typeof window !== 'undefined' && window.location) {
      search = window.location.search || '';
    }
    if (!search || search.charAt(0) !== '?') return null;
    var parts = search.substring(1).split('&');
    var i;
    for (i = 0; i < parts.length; i++) {
      var kv = parts[i].split('=');
      if (decodeURIComponent(kv[0]) === name) {
        return kv.length > 1 ? decodeURIComponent(kv[1].replace(/\+/g, ' ')) : '';
      }
    }
    return null;
  }

  function getNow(overrideMs) {
    if (typeof overrideMs === 'number' && !isNaN(overrideMs)) return overrideMs;
    var at = getQueryParam('at');
    if (at) {
      var parsed = Date.parse(at);
      if (!isNaN(parsed)) return parsed;
    }
    return (new Date()).getTime();
  }

  function clamp01(n) {
    if (n < 0) return 0;
    if (n > 1) return 1;
    return n;
  }

  function toRad(d) { return d * Math.PI / 180; }
  function toDeg(d) { return d * 180 / Math.PI; }

  /* Great-circle interpolation (fraction f from 0 at a to 1 at b). */
  function interpolate(a, b, f) {
    if (f <= 0) return { lat: a.lat, lon: a.lon };
    if (f >= 1) return { lat: b.lat, lon: b.lon };
    var lat1 = toRad(a.lat), lon1 = toRad(a.lon);
    var lat2 = toRad(b.lat), lon2 = toRad(b.lon);
    var sinDLat = Math.sin((lat1 - lat2) / 2);
    var sinDLon = Math.sin((lon1 - lon2) / 2);
    var d = 2 * Math.asin(Math.sqrt(sinDLat * sinDLat + Math.cos(lat1) * Math.cos(lat2) * sinDLon * sinDLon));
    if (d < 1e-9) return { lat: a.lat, lon: a.lon };
    var sinD = Math.sin(d);
    var A = Math.sin((1 - f) * d) / sinD;
    var B = Math.sin(f * d) / sinD;
    var x = A * Math.cos(lat1) * Math.cos(lon1) + B * Math.cos(lat2) * Math.cos(lon2);
    var y = A * Math.cos(lat1) * Math.sin(lon1) + B * Math.cos(lat2) * Math.sin(lon2);
    var z = A * Math.sin(lat1) + B * Math.sin(lat2);
    return {
      lat: toDeg(Math.atan2(z, Math.sqrt(x * x + y * y))),
      lon: toDeg(Math.atan2(y, x))
    };
  }

  function bearing(a, b) {
    var lat1 = toRad(a.lat), lon1 = toRad(a.lon);
    var lat2 = toRad(b.lat), lon2 = toRad(b.lon);
    var y = Math.sin(lon2 - lon1) * Math.cos(lat2);
    var x = Math.cos(lat1) * Math.sin(lat2) - Math.sin(lat1) * Math.cos(lat2) * Math.cos(lon2 - lon1);
    return (toDeg(Math.atan2(y, x)) + 360) % 360;
  }

  function mercY(lat) {
    return Math.log(Math.tan(Math.PI / 4 + toRad(lat) / 2));
  }

  function project(lat, lon) {
    var yN = mercY(MAP.north), yS = mercY(MAP.south);
    return {
      x: (lon - MAP.west) / (MAP.east - MAP.west) * MAP.width,
      y: (yN - mercY(lat)) / (yN - yS) * MAP.height
    };
  }

  function routePoints(from, to, n) {
    var pts = [];
    var i;
    if (!n) n = 48;
    for (i = 0; i <= n; i++) {
      pts.push(interpolate(from, to, i / n));
    }
    return pts;
  }

  function describeWhere(lat, lon, phase) {
    if (phase === 'at_akl') return 'in Auckland';
    if (phase === 'at_sin') return 'in Singapore';
    if (lon >= 166) return 'near New Zealand';
    if (lon >= 152) return 'over the Tasman Sea';
    if (lon >= 141 && lat > -22) return 'over Cape York';
    if (lon >= 138 && lat > -20) return 'over the Gulf of Carpentaria';
    if (lon >= 129 && lat < -12) return 'over Australia';
    /* North-west Australia lies west of 129E too (e.g. the Kimberley, about 122-129E,
       south of roughly 16-18S). Without this it fell through to 'over Indonesia'. */
    if (lon >= 123.5 && lon < 129 && lat <= -17) return 'over Australia';
    if (lon >= 121 && lon < 123.5 && lat <= -18.5) return 'over Australia';
    if (lon >= 118 && lon < 121 && lat <= -20) return 'over Australia';
    if (lon >= 114.5 && lon < 118 && lat <= -21.5) return 'over Australia';
    if (lon >= 113.5 && lon < 129 && lat <= -27) return 'over Australia';
    if (lon >= 113 && lon < 152 && lat <= -35.5) return 'over Australia';
    if (lon >= 122 && lat > -12) return 'over the Timor and Banda Seas';
    if (lon >= 112) return 'over Indonesia';
    if (lon >= 106) return 'near Singapore';
    return 'near Singapore';
  }

  function headingAlong(from, to, f) {
    var here = interpolate(from, to, f);
    var ahead = interpolate(from, to, f + 0.002 < 1 ? f + 0.002 : 1);
    if (here.lat === ahead.lat && here.lon === ahead.lon) {
      return bearing(from, to);
    }
    return bearing(here, ahead);
  }

  /* ---- live data (track.json) ---------------------------------------- */

  function setTrack(data) {
    live = { out: null, ret: null, generated: 0 };
    if (data && data.legs) {
      live.out = data.legs.out || null;
      live.ret = data.legs.ret || null;
      if (live.ret) {
        var retTimes = live.ret.times || {};
        var retPoints = live.ret.track || [];
        if ((retTimes.scheduledGateDeparture && retTimes.scheduledGateDeparture * 1000 !== RET_DEP) ||
            (retPoints.length && retPoints[0][2] * 1000 < RET_DEP - 12 * 3600000) ||
            (live.ret.lastFix && live.ret.lastFix.ts * 1000 < RET_DEP - 12 * 3600000)) {
          live.ret = null; /* cached data from an earlier return flight */
        }
      }
      live.generated = (data.generated || 0) * 1000;
    }
  }

  function legTimes(leg) {
    var t = (leg && leg.times) ? leg.times : {};
    return {
      takeoff: t.takeoff ? t.takeoff * 1000 : 0,
      landing: t.landing ? t.landing * 1000 : 0,
      landingActual: t.landingActual ? t.landingActual * 1000 : 0
    };
  }

  /* Effective key times: real values from track.json when known, otherwise the schedule. */
  function effective() {
    var o = legTimes(live.out);
    var r = legTimes(live.ret);
    return {
      takeoff: o.takeoff || TAKEOFF,
      eta: o.landing || ETA,
      retDep: r.takeoff || RET_DEP,
      retArr: r.landing || RET_ARR
    };
  }

  function lastFixTs(leg) {
    return (leg && leg.lastFix && leg.lastFix.ts) ? leg.lastFix.ts * 1000 : 0;
  }

  var FRESH_MS = 30 * 60 * 1000;

  function isLegLanded(leg, now, eta) {
    if (leg && leg.status === 'landed') return true;
    if (leg && leg.status === 'airborne' && now - lastFixTs(leg) <= FRESH_MS && now < eta + FRESH_MS) {
      return false; /* still reported in the air: do not flip early */
    }
    return now >= eta;
  }

  function legPoints(leg) {
    var pts = [];
    var i, p;
    var tr = (leg && leg.track) ? leg.track : [];
    for (i = 0; i < tr.length; i++) {
      p = tr[i];
      pts.push({ lat: p[0], lon: p[1], ts: p[2] });
    }
    return pts;
  }

  /* Farthest the plane may be from the next point of the outbound route and still join it. */
  var JOIN_MAX_KM = 150;

  function distanceKm(a, b) {
    var R = 6371;
    var lat1 = toRad(a.lat), lat2 = toRad(b.lat);
    var dLat = lat2 - lat1, dLon = toRad(b.lon - a.lon);
    var h = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
    return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
  }

  /* Dashed planned path from a position to the destination. */
  function remainingPath(legKey, pos, to) {
    var chain = [pos];
    var i, w;
    if (legKey === 'ret' && live.out && live.out.track && live.out.track.length > 1) {
      var ot = live.out.track;
      for (i = ot.length - 1; i >= 0; i--) {
        if (ot[i][1] > pos.lon + 0.3 || (i === 0)) {
          if (i === 0 && !(ot[i][1] > pos.lon + 0.3)) continue;
          chain.push({ lat: ot[i][0], lon: ot[i][1] });
        }
      }
      /* drop the outbound's first point (Auckland) - destination appended below */
      if (chain.length > 1) chain.pop();
      /* Airborne return flying well off the outbound route (e.g. south of it over
         Western Australia): do not hook back north to join the old outbound track.
         Draw a smooth great circle from the plane straight on to Auckland instead.
         Before departure the plane is at Changi, on the outbound track, so the
         planned Singapore -> Auckland line is unchanged. */
      if (chain.length > 1 && distanceKm(pos, chain[1]) > JOIN_MAX_KM) {
        chain = [pos];
      }
    } else if (legKey === 'out') {
      for (i = 0; i < PLAN_OUT.length; i++) {
        w = PLAN_OUT[i];
        if (w.lon < pos.lon - 0.3) chain.push(w);
      }
    }
    chain.push(to);
    var out = [];
    var k, seg;
    for (k = 0; k < chain.length - 1; k++) {
      seg = routePoints(chain[k], chain[k + 1], 10);
      if (k > 0) seg.shift();
      out = out.concat(seg);
    }
    return out;
  }

  /* Map state: real flown track + latest fix when track.json has them,
     otherwise an estimated great-circle position (clearly labelled). */
  function getMapState(now, liveFix) {
    if (typeof now !== 'number') now = getNow();
    var E = effective();
    /* Return dashboard: once the outbound has landed (or we are within 3 days of the return) show the return leg. */
    var legKey = (now >= RET_DEP - 72 * 3600000 || (live.out && live.out.status === 'landed') || live.ret) ? 'ret' : 'out';
    var leg = live[legKey];
    var from = legKey === 'out' ? AKL : SIN;
    var to = legKey === 'out' ? SIN : AKL;
    var start = legKey === 'out' ? E.takeoff : E.retDep;
    var end = legKey === 'out' ? E.eta : E.retArr;
    var landed, airborne, phase;

    if (legKey === 'out') {
      landed = isLegLanded(live.out, now, end);
      airborne = !landed && now >= start;
    } else {
      landed = isLegLanded(live.ret, now, end);
      airborne = !landed && now >= start;
    }
    if (landed) phase = (legKey === 'out') ? 'at_sin' : 'at_akl';
    else if (airborne) phase = (legKey === 'out') ? 'airborne_out' : 'airborne_home';
    else phase = (legKey === 'out') ? 'at_akl' : 'at_sin';

    var fraction = landed ? 1 : (airborne ? clamp01((now - start) / (end - start)) : 0);
    var pts = legPoints(leg);
    var haveTrack = pts.length > 1;
    var estimated = interpolate(from, to, fraction);
    var pos = { lat: estimated.lat, lon: estimated.lon };
    var hdg = headingAlong(from, to, fraction);
    var source = 'estimated';
    var fixTs = 0;
    var track = [];
    var remaining = [];

    if (haveTrack && (airborne || landed)) {
      var last = pts[pts.length - 1];
      track = pts;
      fixTs = lastFixTs(leg);
      source = 'live';
      if (landed) {
        pos = { lat: to.lat, lon: to.lon };
        track = pts.concat([{ lat: to.lat, lon: to.lon, ts: 0 }]);
        if (leg && typeof leg.heading === 'number') hdg = leg.heading;
        else hdg = bearing(pts[pts.length - 2], last);
        remaining = [];
      } else {
        pos = { lat: last.lat, lon: last.lon };
        hdg = (leg && typeof leg.heading === 'number') ? leg.heading : bearing(pts[pts.length - 2], last);
        remaining = remainingPath(legKey, pos, to);
      }
    } else if (!landed) {
      remaining = remainingPath(legKey, pos, to);
    }

    var where = describeWhere(pos.lat, pos.lon, landed ? phase : (airborne ? '' : phase));
    var label;
    var stale = false;
    if (landed) {
      label = (legKey === 'out') ? 'Landed in Singapore' : 'Back in Auckland';
      if (source === 'estimated') label += ' (estimated)';
    } else if (!airborne) {
      label = (legKey === 'out') ? 'Still in Auckland' : 'Waiting to depart · Singapore';
    } else if (source === 'live') {
      stale = (now - fixTs) > FRESH_MS;
      label = (stale ? 'Last known position' : 'Live') + ' · updated ' + formatTimeAt(fixTs, NZDT) + ' NZDT';
    } else {
      label = 'Estimated position';
    }

    var xy = project(pos.lat, pos.lon);
    return {
      leg: legKey,
      phase: phase,
      fraction: fraction,
      lat: pos.lat,
      lon: pos.lon,
      heading: hdg,
      source: source,
      stale: stale,
      fixTs: fixTs,
      label: label,
      where: where,
      x: xy.x,
      y: xy.y,
      from: from,
      to: to,
      track: track,
      remaining: remaining
    };
  }


  /* ---- return dashboard ------------------------------------------------ */

  function fmtBoth(ms) {
    return formatTimeAt(ms, NZDT) + ' NZDT · ' + formatTimeAt(ms, SGT) + ' SGT';
  }

  function dayLabel(ms, offset) {
    var p = partsInOffset(ms, offset);
    return WEEKDAYS[p.weekday].slice(0, 3) + ' ' + p.date + ' ' + MONTHS[p.month].slice(0, 3);
  }

  function roundMin(ms) { return Math.round(ms / 60000) * 60000; }

  function getReturn(now) {
    if (typeof now !== 'number') now = getNow();
    var leg = live.ret;
    var tm = (leg && leg.times) ? leg.times : {};
    var sec = function (v) { return v ? v * 1000 : 0; };

    var depSched = RET_DEP;
    var depActual = sec(tm.gateDepartureActual);
    var depEst = sec(tm.gateDeparture) || depSched;
    var dep = depActual || depEst;

    var arrSched = RET_ARR;                                   /* gate arrival 13:25 NZDT */
    var arrGateActual = sec(tm.gateArrivalActual);
    var arrGate = arrGateActual || sec(tm.gateArrival) || (sec(tm.landing) ? sec(tm.landing) + 10 * 60000 : arrSched);
    var wheelsActual = sec(tm.landingActual);

    var landed = false;
    if (leg && leg.status === 'landed') landed = true;
    else if (wheelsActual) landed = true;
    else if (!(leg && (leg.status === 'airborne' || leg.status === 'scheduled')) && now >= arrGate) landed = true;
    else if (leg && leg.status === 'airborne' && now >= arrGate + 45 * 60000 && now - lastFixTs(leg) > FRESH_MS) landed = true;

    var departed = false;
    if (!landed) {
      if (leg && (leg.status === 'airborne' || leg.status === 'landed')) departed = true;
      else if (depActual) departed = true;
      else if (legPoints(leg).length > 0) departed = true;
      else if (!leg && now >= depSched + 20 * 60000) departed = true;   /* no data: assume schedule */
    }
    if (landed) departed = true;

    var phase = landed ? 'landed' : (departed ? 'airborne' : 'waiting');
    var statusText = landed ? 'Landed in Auckland' : (departed ? 'In the air' : 'Waiting to depart');
    if (!landed && depActual && !(leg && leg.status === 'airborne')) statusText = 'Departed the gate';

    var cancelled = !!(leg && leg.cancelled);

    /* countdown */
    var cdLabel, cdValue, cdSub = '';
    if (landed) {
      cdLabel = 'Arrived';
      cdValue = 'Welcome home!';
      cdSub = 'Landed ' + formatTimeAt(wheelsActual || arrGate, NZDT) + ' NZDT';
    } else if (!departed) {
      cdLabel = 'Departs in';
      cdValue = dep > now ? formatDuration(dep - now) : 'Any moment now';
      cdSub = 'Leaves Changi ' + formatTimeAt(dep, SGT) + ' SGT (' + formatTimeAt(dep, NZDT) + ' NZDT)';
    } else {
      cdLabel = 'Lands in';
      var landAt = sec(tm.landing) || (arrGate - 10 * 60000);
      cdValue = landAt > now ? formatDuration(landAt - now) : 'Landing shortly';
      cdSub = 'Due at the gate ' + formatTimeAt(arrGate, NZDT) + ' NZDT (' + formatTimeAt(arrGate, SGT) + ' SGT)';
    }

    /* delay note */
    var delayNote = '';
    if (!departed && depEst - depSched >= 5 * 60000) delayNote = 'Departure delayed by about ' + formatDuration(depEst - depSched);
    else if (!departed && depSched - depEst >= 5 * 60000) delayNote = 'Departure earlier than scheduled';
    if (arrGate - arrSched >= 5 * 60000) delayNote = (delayNote ? delayNote + ' · ' : '') + 'Arrival about ' + formatDuration(arrGate - arrSched) + ' later than scheduled';
    else if (arrSched - arrGate >= 5 * 60000) delayNote = (delayNote ? delayNote + ' · ' : '') + 'Arrival about ' + formatDuration(arrSched - arrGate) + ' earlier than scheduled';
    if (!delayNote) delayNote = leg ? 'On schedule' : '';
    if (cancelled) delayNote = 'Flight cancelled — check with the airline';

    /* pickup: 35–45 minutes after arriving at the gate */
    var pickBase = arrGateActual || arrGate;
    var pickFrom = roundMin(pickBase + 35 * 60000);
    var pickTo = roundMin(pickBase + 45 * 60000);
    var pickup = formatTimeAt(pickFrom, NZDT) + ' – ' + formatTimeAt(pickTo, NZDT) + ' NZDT';

    var progress = 0;
    if (landed) progress = 1;
    else if (departed) {
      var t0 = sec(tm.takeoff) || dep;
      var t1 = sec(tm.landing) || (arrGate - 10 * 60000);
      progress = clamp01((now - t0) / (t1 - t0));
      var pts = legPoints(leg);
      if (pts.length > 1) {
        /* progress by distance along track is not needed; time-based is fine */
      }
    }

    var dataNote;
    if (leg && leg.fetched) {
      dataNote = 'Flight data from ' + (leg.source || 'FlightAware') + ', checked ' + formatTimeAt(leg.fetched * 1000, NZDT) + ' NZDT';
    } else {
      dataNote = 'Using the published schedule';
    }

    return {
      phase: phase,
      statusText: statusText,
      headline: landed ? 'Ruth is home!' : 'Ruth is coming home',
      gates: (leg && leg.gates) || null,
      aircraft: (leg && leg.aircraft) || null,
      departed: departed,
      landed: landed,
      cancelled: cancelled,
      countdownLabel: cdLabel,
      countdownValue: cdValue,
      countdownSub: cdSub,
      delayNote: delayNote,
      depSched: depSched,
      dep: dep,
      depDay: dayLabel(dep, SGT) + ' (Singapore) · ' + dayLabel(dep, NZDT) + ' (Auckland)',
      depSGT: formatTimeAt(dep, SGT) + ' SGT',
      depNZDT: formatTimeAt(dep, NZDT) + ' NZDT',
      depActual: !!depActual,
      arrSched: arrSched,
      arr: arrGate,
      arrDay: dayLabel(arrGate, NZDT) + ' (Auckland) · ' + dayLabel(arrGate, SGT) + ' (Singapore)',
      arrNZDT: formatTimeAt(arrGate, NZDT) + ' NZDT',
      arrSGT: formatTimeAt(arrGate, SGT) + ' SGT',
      arrActual: !!arrGateActual,
      pickup: pickup,
      pickupFrom: pickFrom,
      pickupTo: pickTo,
      progress: progress,
      showProgress: departed && !landed,
      dataNote: dataNote,
      hasLive: !!leg
    };
  }

  function getStatus(now) {
    if (typeof now !== 'number') now = getNow();
    var E = effective();
    var outLanded = isLegLanded(live.out, now, E.eta);
    var retLanded = isLegLanded(live.ret, now, E.retArr);
    var outAirborne = !outLanded && now >= E.takeoff;

    var outbound = {
      phase: 'scheduled',
      headline: 'Heading to Singapore',
      detail: 'Departs Auckland at ' + formatTimeAt(SCHED_DEP, NZDT) + ' NZDT.',
      showProgress: false,
      progress: 0,
      remainingLabel: ''
    };

    if (now >= LEFT_GATE && now < E.takeoff) {
      outbound.phase = 'left_gate';
      outbound.headline = 'Left the gate';
      outbound.detail = 'Pushed back from gate 10 at ' + formatTimeAt(LEFT_GATE, NZDT) + ' Auckland time. Takeoff shortly.';
    } else if (outAirborne) {
      outbound.phase = 'airborne';
      outbound.headline = 'In the air';
      outbound.showProgress = true;
      outbound.progress = clamp01((now - E.takeoff) / (E.eta - E.takeoff));
      var remain = E.eta - now;
      if (remain <= 2 * 60000) {
        outbound.remainingLabel = 'Landing shortly';
      } else {
        outbound.remainingLabel = 'About ' + formatDuration(remain) + ' to landing';
      }
      outbound.detail = 'Took off at ' + formatTimeAt(E.takeoff, NZDT) + ' Auckland time. Landing about ' +
        formatTimeAt(E.eta, SGT) + ' in Singapore (' + formatTimeAt(E.eta, NZDT) + ' Friday in Auckland).';
    } else if (outLanded) {
      outbound.phase = 'landed';
      outbound.headline = 'Landed in Singapore';
      outbound.showProgress = false;
      outbound.progress = 1;
      outbound.detail = 'Touched down around ' + formatTimeAt(E.eta, SGT) + ' Singapore time (' +
        formatTimeAt(E.eta, NZDT) + ' Friday in Auckland). Auckland gate 10 to Changi Terminal 3.';
    } else if (now >= SCHED_DEP && now < LEFT_GATE) {
      outbound.phase = 'departing';
      outbound.headline = 'Departing Auckland';
      outbound.detail = 'Scheduled departure was ' + formatTimeAt(SCHED_DEP, NZDT) + ' NZDT from gate 10.';
    }

    var home = {
      phase: 'countdown',
      headline: 'Coming home',
      detail: '',
      showProgress: false,
      progress: 0
    };

    if (now < E.retDep) {
      home.phase = 'countdown';
      home.headline = 'Coming home';
      home.detail = 'SQ 285 leaves Changi Terminal 3 in ' + formatDuration(E.retDep - now) +
        ' — ' + formatTimeAt(RET_DEP, SGT) + ' Thursday 31 December, Singapore time. Lands Auckland ' +
        formatTimeAt(RET_ARR, NZDT) + ' Friday 1 January 2027.';
    } else if (!retLanded) {
      home.phase = 'airborne';
      home.headline = 'On the way home';
      home.showProgress = true;
      home.progress = clamp01((now - E.retDep) / (E.retArr - E.retDep));
      var homeRemain = E.retArr - now;
      var remainText = homeRemain <= 2 * 60000 ? 'Landing shortly' : 'About ' + formatDuration(homeRemain) + ' to landing';
      home.detail = remainText + '. SQ 285 lands Auckland at ' + formatTimeAt(E.retArr, NZDT) + ' NZDT Friday 1 January 2027.';
    } else {
      home.phase = 'landed';
      home.headline = 'Back in Auckland';
      home.detail = 'SQ 285 was due in Auckland at ' + formatTimeAt(RET_ARR, NZDT) + ' NZDT on Friday 1 January 2027.';
    }

    var stay = {
      phase: 'upcoming',
      label: '29 days in Singapore, 3 to 31 December.'
    };
    if (outLanded && now < E.retDep) {
      stay.phase = 'there';
      var dayNum = stayDayNumber(now);
      if (dayNum < 1) dayNum = 1;
      if (dayNum > STAY_DAYS) dayNum = STAY_DAYS;
      stay.day = dayNum;
      stay.label = 'Day ' + dayNum + ' of ' + STAY_DAYS + ' in Singapore';
    } else if (now >= E.retDep && !retLanded) {
      stay.phase = 'returning';
      stay.label = 'Heading home after 29 days in Singapore.';
    } else if (retLanded && now >= E.retDep) {
      stay.phase = 'home';
      stay.label = 'The Singapore stay has ended — welcome home.';
    }

    return {
      now: now,
      outbound: outbound,
      home: home,
      stay: stay,
      map: getMapState(now),
      clocks: {
        auckland: partsInOffset(now, NZDT),
        singapore: partsInOffset(now, SGT)
      }
    };
  }

  var api = {
    NZDT: NZDT,
    SGT: SGT,
    SCHED_DEP: SCHED_DEP,
    LEFT_GATE: LEFT_GATE,
    TAKEOFF: TAKEOFF,
    SCHED_ARR: SCHED_ARR,
    ETA: ETA,
    RET_DEP: RET_DEP,
    RET_ARR: RET_ARR,
    STAY_DAYS: STAY_DAYS,
    AKL: AKL,
    SIN: SIN,
    MAP: MAP,
    pad2: pad2,
    partsInOffset: partsInOffset,
    formatTime12: formatTime12,
    formatDateLong: formatDateLong,
    formatTimeAt: formatTimeAt,
    formatDuration: formatDuration,
    stayDayNumber: stayDayNumber,
    getNow: getNow,
    getStatus: getStatus,
    getMapState: getMapState,
    setTrack: setTrack,
    getReturn: getReturn,
    mercY: mercY,
    interpolate: interpolate,
    bearing: bearing,
    project: project,
    routePoints: routePoints,
    describeWhere: describeWhere
  };

  root.TripStatus = api;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
})(typeof window !== 'undefined' ? window : this);
