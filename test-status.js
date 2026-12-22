/* Simulated-time checks for status.js. Run: node test-status.js */
var fs = require('fs');
var T = require('./status.js');
var failed = 0, passed = 0;

function check(name, cond, detail) {
  if (cond) { passed += 1; console.log('  ok  ' + name); }
  else { failed += 1; console.log('  FAIL  ' + name + (detail !== undefined ? ' — ' + detail : '')); }
}
function eq(name, actual, expected) {
  check(name, actual === expected, 'expected ' + JSON.stringify(expected) + ', got ' + JSON.stringify(actual));
}
function Z(d, h, m, s) { return Date.UTC(2026, 11, d, h, m || 0, s || 0); }

console.log('Duration + time formatting');
eq('28 minutes', T.formatDuration(28 * 60000), '28 minutes');
eq('4 hours 12 minutes', T.formatDuration((4 * 60 + 12) * 60000), '4 hours 12 minutes');
eq('18 days 8 hours', T.formatDuration((18 * 24 + 8) * 3600000), '18 days 8 hours');
eq('takeoff Auckland 5:30 pm', T.formatTimeAt(T.TAKEOFF, T.NZDT), '5:30 pm');
eq('default eta (FlightAware est.) Singapore 10:16 pm', T.formatTimeAt(T.ETA, T.SGT), '10:16 pm');
eq('default eta Auckland 3:16 am', T.formatTimeAt(T.ETA, T.NZDT), '3:16 am');
eq('return dep SGT', T.formatTimeAt(T.RET_DEP, T.SGT), '10:35 pm');
eq('return arr NZDT', T.formatTimeAt(T.RET_ARR, T.NZDT), '1:25 pm');
eq('takeoff utc 04:30Z', T.TAKEOFF, Z(3, 4, 30));

console.log('Mercator projection: airports land where they should');
(function () {
  var a = T.project(T.AKL.lat, T.AKL.lon);
  var s = T.project(T.SIN.lat, T.SIN.lon);
  check('AKL x ~ (174.792-96)/87*1600', Math.abs(a.x - 1449.05) < 1.0, a.x);
  check('SIN x ~ 147.0', Math.abs(s.x - 146.96) < 1.0, s.x);
  check('Singapore is north (smaller y) of Auckland', s.y < a.y);
  check('both inside viewbox', a.x < 1600 && a.y < T.MAP.height && s.x > 0 && s.y > 0 && s.y < T.MAP.height);
  var eqY = T.project(0, 140).y, s10 = T.project(-10, 140).y, s20 = T.project(-20, 140).y;
  check('Mercator: 10-20S spacing wider than 0-10S', (s20 - s10) > (s10 - eqY), (s20 - s10) + ' vs ' + (s10 - eqY));
  check('lat 8N is the top edge', Math.abs(T.project(8, 100).y) < 1e-6);
  check('lat 51.5S is the bottom edge', Math.abs(T.project(-51.5, 100).y - T.MAP.height) < 0.5);
  check('Stewart Island (-47.3) is inside the map', T.project(-47.3, 167.9).y < T.MAP.height - 20);
  check('margin east of NZ east coast (178.6E)', T.project(-38, 178.6).x < T.MAP.width - 40);
  check('margin west of Singapore', T.project(1.364, 103.991).x > 100);
})();

console.log('Estimated mode (no track.json)');
(function () {
  T.setTrack(null);
  var before = T.getStatus(Z(3, 3, 0));
  eq('before: scheduled', before.outbound.phase, 'scheduled');
  eq('04:10Z departing', T.getStatus(Z(3, 4, 10)).outbound.phase, 'departing');
  eq('04:20Z left gate', T.getStatus(Z(3, 4, 20)).outbound.phase, 'left_gate');
  var mid = T.getStatus(Z(3, 9, 23, 0));
  eq('mid: airborne', mid.outbound.phase, 'airborne');
  eq('mid: In the air', mid.outbound.headline, 'In the air');
  check('mid: progress ~0.5', Math.abs(mid.outbound.progress - 0.5) < 0.01, mid.outbound.progress);
  var m = T.getMapState(Z(3, 9, 0, 0));
  eq('estimated source', m.source, 'estimated');
  eq('estimated label', m.label, 'Estimated position');
  check('estimated has dashed remaining path', m.remaining.length > 2);
  check('estimated no flown track', m.track.length === 0);
  eq('landed phase 14:16Z', T.getStatus(T.ETA).outbound.phase, 'landed');
  eq('stay day 1 at landing', T.getStatus(T.ETA).stay.day, 1);
  var landed = T.getMapState(Z(3, 15, 0, 0));
  eq('after eta at_sin', landed.phase, 'at_sin');
  check('after eta plane at Changi', Math.abs(landed.lat - T.SIN.lat) < 1e-6 && Math.abs(landed.lon - T.SIN.lon) < 1e-6);
  eq('after eta label (estimated)', landed.label, 'Landed in Singapore (estimated)');
})();

console.log('Stay, return and home');
(function () {
  T.setTrack(null);
  eq('6 Dec is day 4', T.getStatus(Z(6, 8, 0)).stay.day, 4);
  eq('22 Dec is day 20', T.getStatus(Z(22, 8, 0)).stay.day, 20);
  var r = T.getStatus(Z(22, 18, 0));
  eq('return airborne', r.home.phase, 'airborne');
  eq('stay returning', r.stay.phase, 'returning');
  var m = T.getMapState(Z(22, 18, 0));
  eq('map return leg', m.leg, 'ret');
  eq('return airborne_home', m.phase, 'airborne_home');
  var h = T.getStatus(Z(23, 1, 0));
  eq('back in Auckland', h.home.headline, 'Back in Auckland');
  eq('home map at_akl', T.getMapState(Z(23, 1, 0)).phase, 'at_akl');
})();

console.log('Live mode with the real fetched track (fixture)');
(function () {
  var data = JSON.parse(fs.readFileSync(__dirname + '/tests/fixture-track.json', 'utf8'));
  T.setTrack(data);
  var leg = data.legs.out;
  var last = leg.lastFix;
  var now = (last.ts + 120) * 1000;
  var m = T.getMapState(now);
  eq('live source', m.source, 'live');
  check('live label', /^Live · updated \d+:\d\d (am|pm) NZDT$/.test(m.label), m.label);
  check('plane at last real fix', Math.abs(m.lat - last.lat) < 1e-9 && Math.abs(m.lon - last.lon) < 1e-9);
  check('flown track has many real points', m.track.length > 100, m.track.length);
  check('track starts at Auckland', Math.abs(m.track[0].lon - 174.78) < 0.1 && Math.abs(m.track[0].lat + 37.0) < 0.1);
  check('remaining dashed path ends at Changi', Math.abs(m.remaining[m.remaining.length - 1].lat - T.SIN.lat) < 1e-6);
  check('remaining dashed path starts at plane', Math.abs(m.remaining[0].lat - last.lat) < 1e-6);
  eq('heading from data', m.heading, leg.heading);
  eq('not stale', m.stale, false);
  var st = T.getStatus(now);
  eq('airborne headline', st.outbound.headline, 'In the air');
  var stale = T.getMapState((last.ts + 3600) * 1000);
  eq('stale after 1h', stale.stale, true);
  check('stale label', /^Last known position/.test(stale.label), stale.label);

  /* Simulate landing: flip data to landed */
  var landedData = JSON.parse(JSON.stringify(data));
  landedData.legs.out.status = 'landed';
  landedData.legs.out.times.landingActual = 1796307300;
  landedData.legs.out.times.landing = 1796307300;
  T.setTrack(landedData);
  var ln = T.getMapState(1796307400 * 1000);
  eq('after outbound landed, map switches to return leg', ln.leg, 'ret');
  check('landed plane at Changi', Math.abs(ln.lat - T.SIN.lat) < 1e-6 && Math.abs(ln.lon - T.SIN.lon) < 1e-6);
  eq('status headline landed', T.getStatus(1796307400 * 1000).outbound.headline, 'Landed in Singapore');
  eq('stay day 1', T.getStatus(1796307400 * 1000).stay.day, 1);

  /* Still reported airborne past scheduled eta: do not flip early */
  var late = JSON.parse(JSON.stringify(data));
  late.legs.out.lastFix.ts = 1796307400;
  T.setTrack(late);
  eq('still airborne when data fresh past eta', T.getStatus(1796307500 * 1000).outbound.headline, 'In the air');
  T.setTrack(null);
})();


console.log('Return dashboard');
(function () {
  var base = JSON.parse(fs.readFileSync('/tmp/track-ret.json', 'utf8'));
  T.setTrack(base);
  var now = Date.UTC(2026, 11, 22, 9, 35, 0); /* 22:35 NZDT 22 Dec */
  var r = T.getReturn(now);
  eq('waiting phase', r.phase, 'waiting');
  eq('waiting status', r.statusText, 'Waiting to depart');
  eq('countdown label', r.countdownLabel, 'Departs in');
  eq('countdown value', r.countdownValue, '5 hours');
  eq('dep SGT', r.depSGT, '10:35 pm SGT');
  eq('dep NZDT', r.depNZDT, '3:35 am NZDT');
  eq('arr NZDT', r.arrNZDT, '1:25 pm NZDT');
  eq('arr SGT', r.arrSGT, '8:25 am SGT');
  eq('pickup window', r.pickup, '2:10 pm – 2:25 pm NZDT');
  eq('on schedule', r.delayNote, 'On schedule');
  var m = T.getMapState(now);
  eq('map shows return leg', m.leg, 'ret');
  eq('plane waiting at Singapore', m.phase, 'at_sin');
  check('plane at Changi coords', Math.abs(m.lat - T.SIN.lat) < 1e-9 && Math.abs(m.lon - T.SIN.lon) < 1e-9);
  check('planned route drawn', m.remaining.length > 10);
  var last = m.remaining[m.remaining.length - 1];
  check('planned route ends at Auckland', Math.abs(last.lat - T.AKL.lat) < 1e-6 && Math.abs(last.lon - T.AKL.lon) < 1e-6);
  eq('no flown track before departure', m.track.length, 0);

  /* airborne, delayed arrival by 30 min */
  var air = JSON.parse(JSON.stringify(base));
  air.legs.ret.status = 'airborne';
  air.legs.ret.times.gateDepartureActual = 1797950100 + 600;
  air.legs.ret.times.takeoff = 1797950700;
  air.legs.ret.times.landing = 1797984900 + 1800;
  air.legs.ret.times.gateArrival = 1797985500 + 1800;
  air.legs.ret.heading = 130;
  air.legs.ret.track = [[1.3, 104.2, 1797951000], [-5.0, 119.5, 1797960000], [-10.0, 130.0, 1797969000]];
  air.legs.ret.lastFix = { lat: -10.0, lon: 130.0, ts: 1797969000 };
  T.setTrack(air);
  var t2 = 1797969100 * 1000;
  var r2 = T.getReturn(t2);
  eq('airborne phase', r2.phase, 'airborne');
  eq('airborne status', r2.statusText, 'In the air');
  eq('countdown to landing', r2.countdownLabel, 'Lands in');
  eq('arrival shifted', r2.arrNZDT, '1:55 pm NZDT');
  eq('pickup shifted', r2.pickup, '2:40 pm – 2:55 pm NZDT');
  check('delay note mentions later arrival', r2.delayNote.indexOf('later') >= 0, r2.delayNote);
  var m2 = T.getMapState(t2);
  eq('map live source', m2.source, 'live');
  check('plane at latest fix', Math.abs(m2.lat + 10.0) < 1e-9 && Math.abs(m2.lon - 130.0) < 1e-9);
  eq('flown track drawn', m2.track.length, 3);
  check('remaining ends at Auckland', Math.abs(m2.remaining[m2.remaining.length - 1].lon - T.AKL.lon) < 1e-6);

  /* landed */
  var ld = JSON.parse(JSON.stringify(air));
  ld.legs.ret.status = 'landed';
  ld.legs.ret.times.landingActual = 1797984900 + 1200;
  ld.legs.ret.times.landing = 1797984900 + 1200;
  ld.legs.ret.times.gateArrivalActual = 1797985500 + 1200;
  ld.legs.ret.times.gateArrival = 1797985500 + 1200;
  T.setTrack(ld);
  var r3 = T.getReturn((1797985500 + 2400) * 1000);
  eq('landed phase', r3.phase, 'landed');
  eq('landed headline', r3.headline, 'The kids are home!');
  eq('pickup from actual gate arrival', r3.pickup, '2:30 pm – 2:45 pm NZDT');
  var m3 = T.getMapState((1797985500 + 2400) * 1000);
  eq('landed map phase', m3.phase, 'at_akl');
  check('landed plane at Auckland', Math.abs(m3.lat - T.AKL.lat) < 1e-9);
  T.setTrack(null);
})();

console.log('Airborne return south of the outbound route: planned path goes on to Auckland, no hook north');
(function () {
  var data;
  try { data = JSON.parse(fs.readFileSync('/tmp/track-ret.json', 'utf8')); } catch (e) { data = {}; }
  if (!data.legs || !(data.legs.out && data.legs.out.track && data.legs.out.track.length > 1)) {
    /* Build an airborne return fixture from the outbound fixture. */
    data = JSON.parse(fs.readFileSync(__dirname + '/tests/fixture-track.json', 'utf8'));
    data.legs.out.status = 'landed';
  }
  var live = JSON.parse(JSON.stringify(data));
  live.legs.ret = live.legs.ret || {};
  live.legs.ret.status = 'airborne';
  live.legs.ret.heading = 133;
  /* Real SQ 285 positions, 23 Dec 2026: south-east over Western Australia, ~1100 km south of the outbound track. */
  live.legs.ret.track = [[1.362, 103.999, 1797952025], [-8.867, 115.273, 1797959133], [-15.263, 121.693, 1797962925],
    [-18.349, 125.1, 1797964783], [-20.572, 127.659, 1797966134]];
  live.legs.ret.lastFix = { lat: -20.572, lon: 127.659, ts: 1797966134 };
  live.legs.ret.times = live.legs.ret.times || {};
  T.setTrack(live);
  var m = T.getMapState((1797966134 + 120) * 1000);
  eq('airborne return leg', m.leg, 'ret');
  eq('airborne return phase', m.phase, 'airborne_home');
  var rem = m.remaining;
  check('remaining starts at plane', Math.abs(rem[0].lat + 20.572) < 1e-6 && Math.abs(rem[0].lon - 127.659) < 1e-6);
  var end = rem[rem.length - 1];
  check('remaining ends at Auckland', Math.abs(end.lat - T.AKL.lat) < 1e-6 && Math.abs(end.lon - T.AKL.lon) < 1e-6);
  var maxLat = -90, back = false, i;
  for (i = 0; i < rem.length; i++) {
    if (rem[i].lat > maxLat) maxLat = rem[i].lat;
    if (i > 0 && rem[i].lon < rem[i - 1].lon - 1e-6) back = true;
  }
  check('remaining path does not go north of the plane', maxLat <= m.lat + 0.05, 'northernmost ' + maxLat.toFixed(2) + ' vs plane ' + m.lat);
  check('remaining path does not go back west', !back);
  check('remaining path heads south-east (direction of travel)', rem[1].lat < m.lat && rem[1].lon > m.lon,
    rem[1].lat + ',' + rem[1].lon);
  eq('badge says over Australia while over Western Australia', m.where, 'over Australia');
  eq('describeWhere -20.57,127.66', T.describeWhere(-20.572, 127.659, ''), 'over Australia');

  /* Before departure the planned Singapore -> Auckland line still follows the outbound route (unchanged). */
  var pre = JSON.parse(JSON.stringify(data));
  pre.legs.ret = {};
  pre.legs.out.status = 'landed';
  T.setTrack(pre);
  var mp = T.getMapState(Date.UTC(2026, 11, 22, 9, 35, 0));
  eq('pre-departure phase', mp.phase, 'at_sin');
  var north = -90;
  for (i = 0; i < mp.remaining.length; i++) if (mp.remaining[i].lat > north) north = mp.remaining[i].lat;
  check('pre-departure planned route still follows outbound track via northern Australia', mp.remaining.length > 100 && north > -1.5, mp.remaining.length + ' ' + north);
  T.setTrack(null);
})();

console.log('');
console.log(passed + ' passed, ' + failed + ' failed');
process.exit(failed ? 1 : 0);
