/* Simulated-time checks for status.js. Run: node test-status.js */
var assert = require('assert');
var T = require('./status.js');

var failed = 0;
var passed = 0;

function check(name, cond, detail) {
  if (cond) {
    passed += 1;
    console.log('  ok  ' + name);
  } else {
    failed += 1;
    console.log('  FAIL  ' + name + (detail ? ' — ' + detail : ''));
  }
}

function eq(name, actual, expected) {
  check(name, actual === expected, 'expected ' + JSON.stringify(expected) + ', got ' + JSON.stringify(actual));
}

console.log('Duration helpers');
eq('minutes only', T.formatDuration(28 * 60000), '28 minutes');
eq('one minute', T.formatDuration(60000), '1 minute');
eq('hours and minutes', T.formatDuration((4 * 60 + 12) * 60000), '4 hours 12 minutes');
eq('one hour', T.formatDuration(60 * 60000), '1 hour');
eq('days and hours', T.formatDuration((18 * 24 + 8) * 3600000), '18 days 8 hours');

console.log('Time formatting');
eq('takeoff Auckland', T.formatTimeAt(T.TAKEOFF, T.NZDT), '5:30 pm');
eq('eta Singapore', T.formatTimeAt(T.ETA, T.SGT), '10:51 pm');
eq('eta Auckland Friday', T.formatTimeAt(T.ETA, T.NZDT), '3:51 am');
eq('return dep SGT', T.formatTimeAt(T.RET_DEP, T.SGT), '10:35 pm');
eq('return arr NZDT', T.formatTimeAt(T.RET_ARR, T.NZDT), '1:25 pm');

console.log('Offsets: takeoff 04:30Z and eta 14:51Z');
eq('takeoff utc', T.TAKEOFF, Date.UTC(2026, 11, 3, 4, 30, 0));
eq('eta utc', T.ETA, Date.UTC(2026, 11, 3, 14, 51, 0));
eq('flight length 10h 21m', T.ETA - T.TAKEOFF, (10 * 60 + 21) * 60000);

console.log('Simulated outbound phases');
(function () {
  var before = T.getStatus(Date.UTC(2026, 11, 3, 3, 0, 0));
  eq('before: scheduled', before.outbound.phase, 'scheduled');
  eq('before: heading headline', before.outbound.headline, 'Heading to Singapore');
  eq('before: stay upcoming', before.stay.phase, 'upcoming');

  var departing = T.getStatus(Date.UTC(2026, 11, 3, 4, 10, 0));
  eq('04:10Z departing', departing.outbound.phase, 'departing');

  var gate = T.getStatus(Date.UTC(2026, 11, 3, 4, 20, 0));
  eq('04:20Z left gate', gate.outbound.phase, 'left_gate');
  eq('04:20Z headline', gate.outbound.headline, 'Left the gate');

  var mid = T.getStatus(Date.UTC(2026, 11, 3, 9, 40, 30));
  eq('mid: airborne', mid.outbound.phase, 'airborne');
  eq('mid: headline', mid.outbound.headline, 'In the air');
  check('mid: progress ~0.5', Math.abs(mid.outbound.progress - 0.5) < 0.01, 'progress=' + mid.outbound.progress);
  check('mid: remaining mentions hours', mid.outbound.remainingLabel.indexOf('5 hours') >= 0, mid.outbound.remainingLabel);
  eq('mid: stay still upcoming', mid.stay.phase, 'upcoming');
  eq('mid: home countdown', mid.home.phase, 'countdown');

  var soon = T.getStatus(Date.UTC(2026, 11, 3, 14, 50, 0));
  eq('14:50Z landing shortly', soon.outbound.remainingLabel, 'Landing shortly');
  eq('14:50Z still airborne', soon.outbound.phase, 'airborne');

  var landed = T.getStatus(Date.UTC(2026, 11, 3, 14, 51, 0));
  eq('14:51Z landed phase', landed.outbound.phase, 'landed');
  eq('14:51Z landed headline', landed.outbound.headline, 'Landed in Singapore');
  eq('14:51Z day 1', landed.stay.day, 1);
  eq('14:51Z stay there', landed.stay.phase, 'there');
  eq('14:51Z stay label', landed.stay.label, 'Day 1 of 20 in Singapore');
})();

console.log('Simulated stay and return');
(function () {
  var day4 = T.getStatus(Date.UTC(2026, 11, 6, 8, 0, 0)); /* 16:00 SGT 6 Dec = day 4 */
  eq('6 Dec is day 4', day4.stay.day, 4);
  eq('6 Dec still landed outbound', day4.outbound.phase, 'landed');
  check('6 Dec countdown has days', day4.home.detail.indexOf('days') >= 0, day4.home.detail);

  var lastDay = T.getStatus(Date.UTC(2026, 11, 22, 8, 0, 0)); /* 16:00 SGT 22 Dec */
  eq('22 Dec is day 20', lastDay.stay.day, 20);
  eq('22 Dec stay there', lastDay.stay.phase, 'there');

  var returning = T.getStatus(Date.UTC(2026, 11, 22, 18, 0, 0)); /* after 14:35Z dep, before 00:25Z arr */
  eq('return airborne', returning.home.phase, 'airborne');
  eq('return headline', returning.home.headline, 'On the way home');
  check('return progress in (0,1)', returning.home.progress > 0 && returning.home.progress < 1, String(returning.home.progress));
  eq('stay returning', returning.stay.phase, 'returning');

  var home = T.getStatus(Date.UTC(2026, 11, 23, 1, 0, 0));
  eq('after arrival home', home.home.phase, 'landed');
  eq('back in Auckland', home.home.headline, 'Back in Auckland');
  eq('stay ended', home.stay.phase, 'home');
})();

console.log('Clock parts at a known instant (04:30Z 3 Dec = 17:30 Auckland, 12:30 Singapore)');
(function () {
  var s = T.getStatus(T.TAKEOFF);
  eq('AKL hour 17', s.clocks.auckland.hours, 17);
  eq('AKL min 30', s.clocks.auckland.minutes, 30);
  eq('AKL date 3', s.clocks.auckland.date, 3);
  eq('SIN hour 12', s.clocks.singapore.hours, 12);
  eq('SIN min 30', s.clocks.singapore.minutes, 30);
  var fri = T.getStatus(T.ETA);
  eq('eta AKL is Friday 4 Dec', fri.clocks.auckland.date, 4);
  eq('eta AKL weekday Friday', fri.clocks.auckland.weekday, 5);
  eq('eta SIN still 3 Dec', fri.clocks.singapore.date, 3);
})();

console.log('');
console.log(passed + ' passed, ' + failed + ' failed');
process.exit(failed ? 1 : 0);
