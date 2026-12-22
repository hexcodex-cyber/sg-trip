# Builds the Starship Flight 16 SVG overlay (from /workspace/starship/recheck). Model track shifted to liftoff 21 Dec 2026 21:14:56 UTC.
import json, math
from datetime import datetime, timedelta, timezone
NZ=timezone(timedelta(hours=13))
LIFT=datetime(2026,12,21,21,14,56,tzinfo=timezone.utc)
WEST,EAST,SOUTH,NORTH=96.0,183.0,-51.5,8.0; W=1600.0
def merc(lat): return math.log(math.tan(math.pi/4+math.radians(lat)/2))
YN,YS=merc(NORTH),merc(SOUTH); H=round(W*(YN-YS)/math.radians(EAST-WEST),1)
def proj(lon,lat):
    l=lon if lon>=0 else lon+360
    return (l-WEST)/(EAST-WEST)*W, (YN-merc(lat))/(YN-YS)*H
def inv(x,y):
    lon=WEST+x/W*(EAST-WEST); m=YN-y/H*(YN-YS)
    return math.degrees(2*math.atan(math.exp(m))-math.pi/2), lon
pts=json.load(open('/workspace/starship/recheck/model_pts.json'))
def interp(m):
    lo,hi=0,len(pts)-1
    while hi-lo>1:
        mid=(lo+hi)//2
        if pts[mid][0]<=m: lo=mid
        else: hi=mid
    a,b=pts[lo],pts[hi]; f=(m-a[0])/(b[0]-a[0])
    return a[1]+(b[1]-a[1])*f, a[2]+(b[2]-a[2])*f, a[3]+(b[3]-a[3])*f
def met_of(nz):
    return (nz.astimezone(timezone.utc)-LIFT).total_seconds()
def track(t0,t1):
    out=[]
    m=met_of(t0)
    while m<=met_of(t1):
        lat,lon,alt=interp(m); out.append((m,)+proj(lon,lat)); m+=2
    return out
def clip(p):
    # Liang-Barsky on svg rect
    (x0,y0),(x1,y1)=p
    dx,dy=x1-x0,y1-y0; t0,t1=0.0,1.0
    for pp,qq in ((-dx,x0),(dx,W-x0),(-dy,y0),(dy,H-y0)):
        if pp==0:
            if qq<0: return None
        else:
            r=qq/pp
            if pp<0:
                if r>t1: return None
                t0=max(t0,r)
            else:
                if r<t0: return None
                t1=min(t1,r)
    return (x0+t0*dx,y0+t0*dy),(x0+t1*dx,y0+t1*dy)
def pathd(tr):
    segs=[]; cur=[]
    for i in range(len(tr)-1):
        a=(tr[i][1],tr[i][2]); b=(tr[i+1][1],tr[i+1][2])
        if abs(a[0]-b[0])>W/2:
            if cur: segs.append(cur); cur=[]
            continue
        c=clip((a,b))
        if c is None:
            if cur: segs.append(cur); cur=[]
            continue
        if not cur: cur=[c[0]]
        elif abs(cur[-1][0]-c[0][0])>0.05 or abs(cur[-1][1]-c[0][1])>0.05:
            segs.append(cur); cur=[c[0]]
        cur.append(c[1])
    if cur: segs.append(cur)
    return ''.join('M'+'L'.join('%.1f,%.1f'%p for p in s) for s in segs if len(s)>1)
D=lambda d,h,mi: datetime(2026,12,d,h,mi,tzinfo=NZ)
# windows in NZDT, padded so each line runs to the map edge where it leaves the map
overnight=[(D(22,23,50),D(23,0,25)),(D(23,1,28),D(23,2,0)),(D(23,3,4),D(23,3,35)),(D(23,4,40),D(23,5,11)),(D(23,6,15),D(23,6,47))]
ret=(D(23,7,50),D(23,8,22))
COL='#5ff0d8'
svg=['<g id="starship">']
for a,b in overnight:
    svg.append('<path d="%s" fill="none" stroke="%s" stroke-width="4" stroke-dasharray="3 11" stroke-linecap="round" opacity="0.8"/>'%(pathd(track(a,b)),COL))
svg.append('<path d="%s" fill="none" stroke="#0b1a24" stroke-width="13" stroke-linecap="round" opacity="0.75"/>'%pathd(track(*ret)))
svg.append('<path d="%s" fill="none" stroke="%s" stroke-width="7" stroke-linecap="round"/>'%(pathd(track(*ret)),COL))
# closest point: exit of Cape York tip, 08:07:23 NZDT
mc=met_of(datetime(2026,12,23,8,7,23,tzinfo=NZ))
lat,lon,alt=interp(mc)
cx,cy=proj(lon,lat)
print('closest', lat, lon, alt, cx, cy)
svg.append('<circle cx="%.1f" cy="%.1f" r="17" fill="none" stroke="%s" stroke-width="5"/>'%(cx,cy,COL))
svg.append('<circle cx="%.1f" cy="%.1f" r="6" fill="%s" stroke="#0b1a24" stroke-width="3"/>'%(cx,cy,COL))
# label to the right of the marker, over the Coral Sea
lx=cx+34
T='class="ss-label" font-family="Arial, Helvetica, sans-serif" font-weight="bold" fill="%s" stroke="#0b1a24" stroke-width="7" paint-order="stroke"'%COL
svg.append('<text x="%.1f" y="%.1f" %s font-size="34">Starship Flight 16</text>'%(lx,cy-66,T))
svg.append('<text x="%.1f" y="%.1f" %s font-size="34">closest 8:07 am NZDT</text>'%(lx,cy-24,T))
svg.append('<text x="%.1f" y="%.1f" %s font-size="28" font-weight="normal">Wed 23 Dec, over Cape York</text>'%(lx,cy+14,T))
svg.append('</g>')
open('/workspace/starship/recheck/starship.svgfrag','w').write('\n'.join(svg))
print('\n'.join(svg)[:3000])
