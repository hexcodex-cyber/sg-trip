/* Map drawing and optional live-position lookup. ES5-safe. */
(function () {
  'use strict';

  var liveFix = null;
  var liveAttempted = false;

  /* Today's outbound was reported as ANZ280 on ICAO24 C8273F (ZK-NZN).
     Lookups are best-effort: most public ADS-B APIs block browser CORS. */
  var LIVE_URLS = [
    'https://api.adsb.lol/v2/hex/c8273f',
    'https://api.adsb.lol/v2/callsign/ANZ280',
    'https://opensky-network.org/api/states/all?icao24=c8273f'
  ];

  function getJSON(url, timeoutMs, cb) {
    var xhr = new XMLHttpRequest();
    var done = false;
    var timer = setTimeout(function () {
      if (done) return;
      done = true;
      try { xhr.abort(); } catch (e) {}
      cb(new Error('timeout'));
    }, timeoutMs);
    try {
      xhr.open('GET', url, true);
    } catch (e) {
      clearTimeout(timer);
      cb(e);
      return;
    }
    xhr.onreadystatechange = function () {
      if (xhr.readyState !== 4 || done) return;
      done = true;
      clearTimeout(timer);
      if (xhr.status >= 200 && xhr.status < 300) {
        try { cb(null, JSON.parse(xhr.responseText)); }
        catch (e) { cb(e); }
      } else {
        cb(new Error('http ' + xhr.status));
      }
    };
    try { xhr.send(); } catch (e) {
      clearTimeout(timer);
      if (!done) { done = true; cb(e); }
    }
  }

  function parseLive(data, now) {
    if (!data) return null;
    var ac, lat, lon, hdg, seenAt, i, states, s;
    if (data.ac && data.ac.length) {
      ac = data.ac[0];
      lat = ac.lat;
      lon = ac.lon;
      hdg = ac.track;
      if (typeof ac.seen_pos === 'number') seenAt = now - ac.seen_pos * 1000;
      else if (typeof ac.seen === 'number') seenAt = now - ac.seen * 1000;
      else seenAt = now;
      if (typeof lat === 'number' && typeof lon === 'number') {
        return { lat: lat, lon: lon, heading: hdg, seenAt: seenAt };
      }
    }
    if (data.states && data.states.length) {
      for (i = 0; i < data.states.length; i++) {
        s = data.states[i];
        if (!s) continue;
        lon = s[5];
        lat = s[6];
        hdg = s[10];
        seenAt = (typeof s[3] === 'number' && s[3]) ? s[3] * 1000 : now;
        if (typeof lat === 'number' && typeof lon === 'number') {
          return { lat: lat, lon: lon, heading: hdg, seenAt: seenAt };
        }
      }
    }
    return null;
  }

  function tryLive(index) {
    if (index >= LIVE_URLS.length) {
      liveAttempted = true;
      return;
    }
    getJSON(LIVE_URLS[index], 6000, function (err, data) {
      if (!err) {
        var parsed = parseLive(data, (new Date()).getTime());
        if (parsed) {
          liveFix = parsed;
          liveAttempted = true;
          draw();
          return;
        }
      }
      tryLive(index + 1);
    });
  }

  function pointsAttr(from, to) {
    var pts = TripStatus.routePoints(from, to, 48);
    var out = [];
    var i, xy;
    for (i = 0; i < pts.length; i++) {
      xy = TripStatus.project(pts[i].lat, pts[i].lon);
      out.push(xy.x.toFixed(1) + ',' + xy.y.toFixed(1));
    }
    return out.join(' ');
  }

  function drawRoute(map) {
    var line = document.getElementById('route-line');
    if (line) line.setAttribute('points', pointsAttr(map.from, map.to));
  }

  function draw() {
    if (!window.TripStatus) return;
    var now = TripStatus.getNow();
    var map = TripStatus.getMapState(now, liveFix);
    var plane = document.getElementById('plane');
    if (plane) {
      plane.setAttribute(
        'transform',
        'translate(' + map.x.toFixed(1) + ',' + map.y.toFixed(1) + ') rotate(' + map.heading.toFixed(1) + ')'
      );
    }
    var badge = document.getElementById('map-badge');
    if (badge) {
      badge.innerHTML = map.label + ' · ' + map.where;
      badge.className = 'map-badge' + (map.source === 'live' ? ' map-badge-live' : '');
    }
    drawRoute(map);
  }

  function start() {
    draw();
    setInterval(draw, 1000);
    tryLive(0);
  }

  if (document.readyState === 'complete' || document.readyState === 'interactive') {
    start();
  } else if (document.addEventListener) {
    document.addEventListener('DOMContentLoaded', start);
  } else {
    start();
  }
})();
