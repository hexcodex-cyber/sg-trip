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

  var AKL = { lat: -37.0082, lon: 174.7917, name: 'Auckland' };
  var SIN = { lat: 1.3502, lon: 103.9940, name: 'Singapore' };

  /* View box for the AKL–SIN corridor map (degrees / SVG units). */
  var MAP = { west: 96, east: 180, south: -48, north: 12, width: 1600, height: 920 };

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

  function project(lat, lon) {
    return {
      x: (lon - MAP.west) / (MAP.east - MAP.west) * MAP.width,
      y: (MAP.north - lat) / (MAP.north - MAP.south) * MAP.height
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
    if (lon >= 166) return 'over New Zealand';
    if (lon >= 152) return 'over the Tasman Sea';
    if (lon >= 140) return 'over eastern Australia';
    if (lon >= 128) return 'over central Australia';
    if (lon >= 121 && lat < -15) return 'over northern Australia';
    if (lon >= 112) return 'between Australia and Indonesia';
    if (lon >= 106) return 'over Indonesia';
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

  /* liveFix, if present, is { lat, lon, heading, seenAt } from an ADS-B source. */
  function getMapState(now, liveFix) {
    if (typeof now !== 'number') now = getNow();
    var from = AKL;
    var to = SIN;
    var start = TAKEOFF;
    var end = ETA;
    var phase = 'airborne_out';
    var fraction = 0;

    if (now < TAKEOFF) {
      phase = 'at_akl';
      fraction = 0;
    } else if (now < ETA) {
      phase = 'airborne_out';
      fraction = clamp01((now - TAKEOFF) / (ETA - TAKEOFF));
    } else if (now < RET_DEP) {
      phase = 'at_sin';
      fraction = 1;
    } else if (now < RET_ARR) {
      phase = 'airborne_home';
      from = SIN;
      to = AKL;
      start = RET_DEP;
      end = RET_ARR;
      fraction = clamp01((now - RET_DEP) / (RET_ARR - RET_DEP));
    } else {
      phase = 'at_akl';
      from = SIN;
      to = AKL;
      fraction = 1;
    }

    var estimated = interpolate(from, to, fraction);
    var hdg = (phase === 'at_akl' || phase === 'at_sin') ? headingAlong(from, to, fraction) : headingAlong(from, to, fraction);
    var pos = { lat: estimated.lat, lon: estimated.lon };
    var source = 'estimated';
    var liveUsed = false;
    var airborne = (phase === 'airborne_out' || phase === 'airborne_home');
    var maxAge = 20 * 60 * 1000;
    if (airborne && liveFix && typeof liveFix.lat === 'number' && typeof liveFix.lon === 'number') {
      var age = (typeof liveFix.seenAt === 'number') ? (now - liveFix.seenAt) : 0;
      if (age <= maxAge && liveFix.lat >= -90 && liveFix.lat <= 90) {
        pos = { lat: liveFix.lat, lon: liveFix.lon };
        if (typeof liveFix.heading === 'number') hdg = liveFix.heading;
        source = 'live';
        liveUsed = true;
      }
    }

    var where = describeWhere(pos.lat, pos.lon, (phase === 'at_akl' || phase === 'at_sin') ? phase : '');
    var label = liveUsed ? 'Live position' : 'Estimated position';
    if (phase === 'at_sin') label = 'Landed in Singapore';
    if (phase === 'at_akl' && now >= RET_ARR) label = 'Back in Auckland';
    if (phase === 'at_akl' && now < TAKEOFF) label = 'Still in Auckland';

    var xy = project(pos.lat, pos.lon);
    return {
      phase: phase,
      fraction: fraction,
      lat: pos.lat,
      lon: pos.lon,
      heading: hdg,
      source: source,
      label: label,
      where: where,
      x: xy.x,
      y: xy.y,
      from: from,
      to: to
    };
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
