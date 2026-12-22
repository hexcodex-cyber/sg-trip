/* Weather panel: live from Open-Meteo (no key, CORS enabled). Falls back to the
   values checked on 22 Dec 2026 if the request fails. ES5-safe. */
(function () {
  'use strict';

  var SIN_URL = 'https://api.open-meteo.com/v1/forecast?latitude=1.364&longitude=103.991' +
    '&current=temperature_2m,apparent_temperature,weather_code,relative_humidity_2m&timezone=Asia%2FSingapore';
  var AKL_URL = 'https://api.open-meteo.com/v1/forecast?latitude=-37.008&longitude=174.792' +
    '&current=temperature_2m,apparent_temperature,weather_code,relative_humidity_2m' +
    '&daily=weather_code,temperature_2m_max,temperature_2m_min&timezone=Pacific%2FAuckland&forecast_days=3';

  function getJSON(url, cb) {
    var xhr;
    try { xhr = new XMLHttpRequest(); } catch (e) { cb(e); return; }
    var done = false;
    var timer = setTimeout(function () { if (!done) { done = true; try { xhr.abort(); } catch (e2) {} cb(new Error('timeout')); } }, 10000);
    xhr.onreadystatechange = function () {
      if (xhr.readyState !== 4 || done) return;
      done = true;
      clearTimeout(timer);
      if (xhr.status >= 200 && xhr.status < 300) {
        try { cb(null, JSON.parse(xhr.responseText)); } catch (e3) { cb(e3); }
      } else { cb(new Error('http ' + xhr.status)); }
    };
    try { xhr.open('GET', url, true); xhr.send(); } catch (e4) { if (!done) { done = true; clearTimeout(timer); cb(e4); } }
  }

  function describe(code) {
    if (code === 0) return 'clear sky';
    if (code === 1) return 'mainly clear';
    if (code === 2) return 'partly cloudy';
    if (code === 3) return 'overcast';
    if (code === 45 || code === 48) return 'fog';
    if (code >= 51 && code <= 57) return code >= 55 ? 'heavy drizzle' : (code >= 53 ? 'moderate drizzle' : 'light drizzle');
    if (code >= 61 && code <= 67) return code >= 65 ? 'heavy rain' : (code >= 63 ? 'moderate rain' : 'light rain');
    if (code >= 71 && code <= 77) return 'snow';
    if (code >= 80 && code <= 82) return 'rain showers';
    if (code >= 95) return 'thunderstorm';
    return 'variable conditions';
  }

  function setText(id, text) { var n = document.getElementById(id); if (n) n.innerHTML = text; }
  function deg(v) { return (Math.round(v * 10) / 10).toFixed(1) + '°C'; }

  /* "2026-12-22T17:45" -> "5:45 pm" */
  function clock(iso) {
    var m = /T(\d\d):(\d\d)/.exec(iso || '');
    if (!m) return '';
    var h = parseInt(m[1], 10);
    var ap = h >= 12 ? 'pm' : 'am';
    h = h % 12; if (h === 0) h = 12;
    return h + ':' + m[2] + ' ' + ap;
  }

  var sinOk = false, aklOk = false;

  function loadSin() {
    getJSON(SIN_URL, function (err, d) {
      if (err || !d || !d.current) { sinOk = false; note(); return; }
      var c = d.current;
      sinOk = true;
      setText('wx-sin-main', deg(c.temperature_2m) + ' · ' + describe(c.weather_code));
      setText('wx-sin-sub', 'Feels like ' + deg(c.apparent_temperature) +
        (typeof c.relative_humidity_2m === 'number' ? ' · humidity ' + Math.round(c.relative_humidity_2m) + '%' : ''));
      setText('wx-sin-time', clock(c.time) + ' SGT');
      note();
    });
  }

  function loadAkl() {
    getJSON(AKL_URL, function (err, d) {
      if (err || !d || !d.current) { aklOk = false; note(); return; }
      var c = d.current;
      aklOk = true;
      setText('wx-akl-main', deg(c.temperature_2m) + ' · ' + describe(c.weather_code));
      setText('wx-akl-sub', 'Feels like ' + deg(c.apparent_temperature));
      setText('wx-akl-time', clock(c.time) + ' NZDT');
      var dl = d.daily;
      if (dl && dl.time) {
        for (var i = 0; i < dl.time.length; i++) {
          if (dl.time[i] === '2026-12-23') {
            setText('wx-akl-fc', 'Wed 23 Dec in Auckland: ' + describe(dl.weather_code[i]) +
              ', high ' + deg(dl.temperature_2m_max[i]) + ', low ' + deg(dl.temperature_2m_min[i]));
          }
        }
      }
      note();
    });
  }

  function note() {
    if (sinOk && aklOk) setText('wx-src', 'Live weather from Open-Meteo');
    else if (sinOk || aklOk) setText('wx-src', 'Weather from Open-Meteo; some values from 22 Dec');
    else setText('wx-src', 'Weather checked 22 Dec, 10:45 pm NZDT');
  }

  function load() { loadSin(); loadAkl(); }
  load();
  setInterval(load, 15 * 60 * 1000);
})();
