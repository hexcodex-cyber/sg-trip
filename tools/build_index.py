#!/usr/bin/env python3
"""Build index.html from tools/index.template.html + Natural Earth land.

  python3 tools/make_map.py ne_50m_land.geojson > /tmp/frag.json
  python3 tools/build_index.py /tmp/frag.json > index.html
"""
import json, math, sys, os
here = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, here)
import make_map as M

frag = json.load(open(sys.argv[1]))
tpl = open(os.path.join(here, 'index.template.html')).read()

def pt(lon, lat):
    return M.proj(lon, lat)

cities = [
    ('Sydney', 151.21, -33.87, 'start'), ('Brisbane', 153.03, -27.47, 'start'),
    ('Cairns', 145.77, -16.92, 'start'), ('Darwin', 130.84, -12.46, 'middle'),
    ('Perth', 115.86, -31.95, 'middle'), ('Jakarta', 106.85, -6.2, 'middle'),
    ('Makassar', 119.41, -5.15, 'middle'),
]
svg = []
for n, lon, lat, anchor in cities:
    x, y = pt(lon, lat)
    dx = 12 if anchor == 'start' else 0
    dy = 5 if anchor == 'start' else -12
    svg.append('<circle cx="%.1f" cy="%.1f" r="5" fill="#cfe3d0" stroke="#10202e" stroke-width="1.5"/>'
               '<text x="%.1f" y="%.1f" font-family="Arial, Helvetica, sans-serif" font-size="22" fill="#d6e6d6" text-anchor="%s">%s</text>'
               % (x, y, x + dx, y + dy + (6 if anchor == 'middle' and False else 0), anchor, n))
cities_svg = ''.join(svg)

AKL = (174.792, -37.008)
SIN = (103.991, 1.364)
ap = []
x, y = pt(*AKL)
ap.append('<circle cx="%.1f" cy="%.1f" r="11" fill="#fff8ec" stroke="#f0c75e" stroke-width="4"/>'
          '<text x="%.1f" y="%.1f" font-family="Arial, Helvetica, sans-serif" font-size="40" font-weight="bold" fill="#fff8ec" stroke="#10202e" stroke-width="6" paint-order="stroke" text-anchor="end">Auckland</text>'
          % (x, y, x - 22, y + 34))
x, y = pt(*SIN)
ap.append('<circle cx="%.1f" cy="%.1f" r="11" fill="#fff8ec" stroke="#f0c75e" stroke-width="4"/>'
          '<text x="%.1f" y="%.1f" font-family="Arial, Helvetica, sans-serif" font-size="40" font-weight="bold" fill="#fff8ec" stroke="#10202e" stroke-width="6" paint-order="stroke" text-anchor="middle">Singapore</text>'
          % (x, y, x + 10, y - 30))
airports_svg = ''.join(ap)

out = (tpl.replace('__W__', '%g' % frag['W']).replace('__H__', '%g' % frag['H'])
          .replace('__ASPECT__', '%.3f' % (frag['H'] / frag['W'] * 100))
          .replace('__LAND__', frag['land']).replace('__GRAT__', frag['grat'])
          .replace('__LABELS__', frag['labels']).replace('__CITIES__', cities_svg)
          .replace('__AIRPORTS__', airports_svg))
sys.stdout.write(out)
