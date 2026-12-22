/* Map drawing + track.json loader. ES5-safe, no libraries.
   track.json is produced server-side every ~5 minutes by tools/fetch_track.py
   (GitHub Actions). If it cannot be loaded, the map falls back to a clearly
   labelled estimate. */
(function () {
  'use strict';

  var loadedOnce = false;

  function getJSON(url, timeoutMs, cb) {
    var xhr;
    var done = false;
    try { xhr = new XMLHttpRequest(); } catch (e) { cb(e); return; }
    var timer = setTimeout(function () {
      if (done) return;
      done = true;
      try { xhr.abort(); } catch (e2) {}
      cb(new Error('timeout'));
    }, timeoutMs);
    try { xhr.open('GET', url, true); } catch (e3) { clearTimeout(timer); cb(e3); return; }
    xhr.onreadystatechange = function () {
      if (xhr.readyState !== 4 || done) return;
      done = true;
      clearTimeout(timer);
      if (xhr.status >= 200 && xhr.status < 300) {
        try { cb(null, JSON.parse(xhr.responseText)); } catch (e4) { cb(e4); }
      } else {
        cb(new Error('http ' + xhr.status));
      }
    };
    try { xhr.send(); } catch (e5) { clearTimeout(timer); if (!done) { done = true; cb(e5); } }
  }

  function pointsAttr(pts) {
    var out = [];
    var i, xy;
    for (i = 0; i < pts.length; i++) {
      xy = TripStatus.project(pts[i].lat, pts[i].lon);
      out.push(xy.x.toFixed(1) + ',' + xy.y.toFixed(1));
    }
    return out.join(' ');
  }

  function setAttr(id, name, value) {
    var node = document.getElementById(id);
    if (node) node.setAttribute(name, value);
  }

  function draw() {
    if (!window.TripStatus) return;
    var now = TripStatus.getNow();
    var map = TripStatus.getMapState(now);

    setAttr('track-line', 'points', pointsAttr(map.track));
    setAttr('plan-line', 'points', pointsAttr(map.remaining));
    setAttr('plane', 'transform',
      'translate(' + map.x.toFixed(1) + ',' + map.y.toFixed(1) + ') rotate(' + map.heading.toFixed(1) + ') scale(1.5)');

    var badge = document.getElementById('map-badge');
    if (badge) {
      var cls = 'map-badge';
      if (map.source === 'live' && !map.stale && map.phase.indexOf('airborne') === 0) cls += ' map-badge-live';
      else if (map.stale || map.source === 'estimated') cls += ' map-badge-est';
      badge.className = cls;
      badge.innerHTML = map.label + ((map.label.indexOf(map.where) >= 0 || map.where.indexOf('in ') === 0) ? '' : '<span class="map-where"> · ' + map.where + '</span>');
    }
    var legend = document.getElementById('map-legend');
    if (legend) {
      legend.innerHTML = (map.track.length > 1 ? '<span class="lg lg-solid"></span> Flown track &nbsp; ' : '') +
        (map.remaining.length > 1 ? '<span class="lg lg-dash"></span> Planned path to ' + (map.leg === 'out' ? 'Changi' : 'Auckland') : '') +
        ((map.track.length > 1 || map.remaining.length > 1) ? ' &nbsp; ' : '') +
        '<span class="lg lg-star"></span> Starship Flight 16 return &nbsp; <span class="lg lg-star-orbit"></span> Starship overnight orbits';
    }
  }

  function load() {
    getJSON('track.json?t=' + (new Date()).getTime(), 8000, function (err, data) {
      if (!err && data && data.legs) {
        TripStatus.setTrack(data);
      } else if (!loadedOnce) {
        TripStatus.setTrack(null);
      }
      loadedOnce = true;
      draw();
    });
  }

  function start() {
    draw();
    load();
    setInterval(draw, 5000);
    setInterval(load, 60000);
  }

  if (document.readyState === 'complete' || document.readyState === 'interactive') {
    start();
  } else if (document.addEventListener) {
    document.addEventListener('DOMContentLoaded', start);
  } else {
    window.onload = start;
  }
})();
