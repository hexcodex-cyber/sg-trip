/* Singapore trip status — ES5-safe, no frameworks.
   Times are stored as UTC milliseconds. Display uses fixed offsets
   for this December 2026 trip: NZDT = UTC+13, SGT = UTC+8.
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
  var ETA       = Date.UTC(2026, 11, 3, 14, 51, 0); /* 22:51 SGT = 14:51Z */

  /* Return SQ 285 */
  var RET_DEP = Date.UTC(2026, 11, 22, 14, 35, 0);  /* 22:35 SGT */
  var RET_ARR = Date.UTC(2026, 11, 23, 0, 25, 0);   /* 13:25 NZDT */

  var STAY_START_SG = { y: 2026, m: 12, d: 3 };
  var STAY_END_SG   = { y: 2026, m: 12, d: 22 };
  var STAY_DAYS = 20;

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

  /* Friendly duration: "4 hours 12 minutes", "18 days 8 hours", "28 minutes" */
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

  function getStatus(now) {
    if (typeof now !== 'number') now = getNow();

    var outbound = {
      phase: 'scheduled',
      headline: 'Heading to Singapore',
      detail: 'Departs Auckland at ' + formatTimeAt(SCHED_DEP, NZDT) + ' NZDT.',
      showProgress: false,
      progress: 0,
      remainingLabel: ''
    };

    if (now >= LEFT_GATE && now < TAKEOFF) {
      outbound.phase = 'left_gate';
      outbound.headline = 'Left the gate';
      outbound.detail = 'Pushed back from gate 10 at ' + formatTimeAt(LEFT_GATE, NZDT) + ' Auckland time. Takeoff shortly.';
    } else if (now >= TAKEOFF && now < ETA) {
      outbound.phase = 'airborne';
      outbound.headline = 'In the air';
      outbound.showProgress = true;
      outbound.progress = clamp01((now - TAKEOFF) / (ETA - TAKEOFF));
      var remain = ETA - now;
      if (remain <= 2 * 60000) {
        outbound.remainingLabel = 'Landing shortly';
      } else {
        outbound.remainingLabel = 'About ' + formatDuration(remain) + ' to landing';
      }
      outbound.detail = 'Took off at ' + formatTimeAt(TAKEOFF, NZDT) + ' Auckland time. Due ' +
        formatTimeAt(ETA, SGT) + ' in Singapore (' + formatTimeAt(ETA, NZDT) + ' Friday in Auckland).';
    } else if (now >= ETA) {
      outbound.phase = 'landed';
      outbound.headline = 'Landed in Singapore';
      outbound.showProgress = false;
      outbound.progress = 1;
      outbound.detail = 'Arrived around ' + formatTimeAt(ETA, SGT) + ' Singapore time (' +
        formatTimeAt(ETA, NZDT) + ' Friday in Auckland). Auckland gate 10 to Changi Terminal 3.';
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

    if (now < RET_DEP) {
      home.phase = 'countdown';
      home.headline = 'Coming home';
      home.detail = 'SQ 285 leaves Changi Terminal 3 in ' + formatDuration(RET_DEP - now) +
        ' — ' + formatTimeAt(RET_DEP, SGT) + ' Tuesday 22 December, Singapore time. Lands Auckland ' +
        formatTimeAt(RET_ARR, NZDT) + ' Wednesday 23 December.';
    } else if (now < RET_ARR) {
      home.phase = 'airborne';
      home.headline = 'On the way home';
      home.showProgress = true;
      home.progress = clamp01((now - RET_DEP) / (RET_ARR - RET_DEP));
      var homeRemain = RET_ARR - now;
      var remainText = homeRemain <= 2 * 60000 ? 'Landing shortly' : 'About ' + formatDuration(homeRemain) + ' to landing';
      home.detail = remainText + '. SQ 285 lands Auckland at ' + formatTimeAt(RET_ARR, NZDT) + ' NZDT Wednesday 23 December.';
    } else {
      home.phase = 'landed';
      home.headline = 'Back in Auckland';
      home.detail = 'SQ 285 was due in Auckland at ' + formatTimeAt(RET_ARR, NZDT) + ' NZDT on Wednesday 23 December.';
    }

    var stay = {
      phase: 'upcoming',
      label: 'Twenty days in Singapore, 3 to 22 December.'
    };
    if (now >= ETA && now < RET_DEP) {
      stay.phase = 'there';
      var dayNum = stayDayNumber(now);
      if (dayNum < 1) dayNum = 1;
      if (dayNum > STAY_DAYS) dayNum = STAY_DAYS;
      stay.day = dayNum;
      stay.label = 'Day ' + dayNum + ' of ' + STAY_DAYS + ' in Singapore';
    } else if (now >= RET_DEP && now < RET_ARR) {
      stay.phase = 'returning';
      stay.label = 'Heading home after 20 days in Singapore.';
    } else if (now >= RET_ARR) {
      stay.phase = 'home';
      stay.label = 'The Singapore stay has ended — welcome home.';
    }

    return {
      now: now,
      outbound: outbound,
      home: home,
      stay: stay,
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
    pad2: pad2,
    partsInOffset: partsInOffset,
    formatTime12: formatTime12,
    formatDateLong: formatDateLong,
    formatTimeAt: formatTimeAt,
    formatDuration: formatDuration,
    stayDayNumber: stayDayNumber,
    getNow: getNow,
    getStatus: getStatus
  };

  root.TripStatus = api;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
})(typeof window !== 'undefined' ? window : this);
