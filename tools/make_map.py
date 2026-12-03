#!/usr/bin/env python3
"""Generate the inline SVG base map (Natural Earth 50m land, Web Mercator).

Usage: python3 tools/make_map.py ne_50m_land.geojson > map-base.svgfrag
The projection constants MUST match status.js (MAP.*).
"""
import json, math, sys

WEST, EAST = 96.0, 180.0
SOUTH, NORTH = -45.0, 8.0
W = 1600.0

def merc(lat):
    return math.log(math.tan(math.pi / 4 + math.radians(lat) / 2))

Y_N, Y_S = merc(NORTH), merc(SOUTH)
H = round(W * (Y_N - Y_S) / math.radians(EAST - WEST), 1)

def proj(lon, lat):
    x = (lon - WEST) / (EAST - WEST) * W
    y = (Y_N - merc(lat)) / (Y_N - Y_S) * H
    return x, y

def clip_edge(pts, inside, inter):
    out = []
    if not pts:
        return out
    prev = pts[-1]
    for cur in pts:
        if inside(cur):
            if not inside(prev):
                out.append(inter(prev, cur))
            out.append(cur)
        elif inside(prev):
            out.append(inter(prev, cur))
        prev = cur
    return out

def clip_ring(ring, w, e, s, n):
    pts = [tuple(p[:2]) for p in ring[:-1]] if ring[0] == ring[-1] else [tuple(p[:2]) for p in ring]
    def ix(x):
        return lambda a, b: (x, a[1] + (b[1] - a[1]) * (x - a[0]) / (b[0] - a[0]))
    def iy(y):
        return lambda a, b: (a[0] + (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]), y)
    pts = clip_edge(pts, lambda p: p[0] >= w, ix(w))
    pts = clip_edge(pts, lambda p: p[0] <= e, ix(e))
    pts = clip_edge(pts, lambda p: p[1] >= s, iy(s))
    pts = clip_edge(pts, lambda p: p[1] <= n, iy(n))
    return pts

def dp(pts, tol):
    if len(pts) < 3:
        return pts
    keep = [False] * len(pts)
    keep[0] = keep[-1] = True
    stack = [(0, len(pts) - 1)]
    while stack:
        a, b = stack.pop()
        ax, ay = pts[a]; bx, by = pts[b]
        dx, dy = bx - ax, by - ay
        L = math.hypot(dx, dy) or 1e-9
        md, mi = 0, -1
        for i in range(a + 1, b):
            d = abs(dy * (pts[i][0] - ax) - dx * (pts[i][1] - ay)) / L
            if d > md:
                md, mi = d, i
        if md > tol:
            keep[mi] = True
            stack.append((a, mi)); stack.append((mi, b))
    return [p for p, k in zip(pts, keep) if k]

def area(pts):
    return abs(sum(pts[i][0] * pts[(i + 1) % len(pts)][1] - pts[(i + 1) % len(pts)][0] * pts[i][1] for i in range(len(pts)))) / 2

def main(path):
    data = json.load(open(path))
    d = []
    for feat in data['features']:
        g = feat['geometry']
        polys = [g['coordinates']] if g['type'] == 'Polygon' else g['coordinates']
        for poly in polys:
            for ri, ring in enumerate(poly):
                r = clip_ring(ring, WEST - 0.5, EAST + 0.5, SOUTH - 0.5, NORTH + 0.5)
                if len(r) < 3:
                    continue
                px = dp([proj(lon, lat) for lon, lat in r], 0.45)
                if len(px) < 3 or area(px) < 2.0:
                    continue
                d.append('M' + 'L'.join('%.1f,%.1f' % p for p in px) + 'Z')
    land = ''.join(d)
    # graticule every 10 degrees
    grat = []
    labels = []
    for lon in range(100, 180, 10):
        x, _ = proj(lon, 0)
        grat.append('M%.1f,0V%.1f' % (x, H))
        labels.append('<text x="%.1f" y="%.1f" font-size="20" text-anchor="middle">%d°E</text>' % (x, 24, lon))
    for lat in range(-40, 10, 10):
        if lat > NORTH: continue
        _, y = proj(0, lat)
        grat.append('M0,%.1fH%.1f' % (y, W))
        labels.append('<text x="8" y="%.1f" font-size="20">%s</text>' % (y - 6, ('%d°S' % -lat) if lat < 0 else ('%d°N' % lat if lat else '0°')))
    sys.stdout.write(json.dumps({'W': W, 'H': H, 'land': land, 'grat': ''.join(grat), 'labels': ''.join(labels)}))

if __name__ == '__main__':
    main(sys.argv[1])
