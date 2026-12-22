/* Fit the dashboard on desktop/TV/laptop screens: if the page is taller than the
   window, narrow the map column so the map (and its status label and legend)
   shrink to fit without scrolling. Never crops the map. ES5-safe. */
(function () {
  'use strict';

  function px(n) { return Math.round(n) + 'px'; }

  function fit() {
    var col = document.querySelector('.map-col');
    var main = document.querySelector ? document.querySelector('.main') : null;
    if (!col || !main) return;
    col.style.width = '';
    col.style.cssFloat = '';
    if (window.innerWidth <= 1000) return;

    var vh = window.innerHeight;
    var docH = Math.max(document.documentElement.scrollHeight, document.body.scrollHeight);
    if (docH <= vh + 1) return;

    var mapBox = document.getElementById('route-map');
    var card = col.getElementsByTagName('div')[0];
    if (!mapBox || !card) return;
    var mapW = mapBox.offsetWidth;
    var mapH = mapBox.offsetHeight;
    if (!mapW || !mapH) return;
    var ratio = mapH / mapW;                 /* svg height / width */
    var extra = card.offsetHeight - mapH;    /* badge + legend */
    var over = docH - vh;
    var newMapH = mapH - over - 2;
    if (newMapH < 200) newMapH = 200;
    var newColW = newMapH / ratio + (col.offsetWidth - mapW);
    if (newColW < col.offsetWidth) {
      col.style.width = px(newColW);
      /* second pass for rounding */
      docH = Math.max(document.documentElement.scrollHeight, document.body.scrollHeight);
      if (docH > vh + 1) {
        var again = mapBox.offsetHeight - (docH - vh) - 1;
        col.style.width = px(again / ratio + (col.offsetWidth - mapBox.offsetWidth));
      }
    }
  }

  function later() { setTimeout(fit, 50); }
  if (window.addEventListener) {
    window.addEventListener('resize', later);
    window.addEventListener('load', later);
  }
  later();
  setTimeout(fit, 800);
  setTimeout(fit, 2500);
})();
