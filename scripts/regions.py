"""Translate the single user setting into Geofabrik extracts and a map viewport."""
import json,math,sqlite3,sys
from pathlib import Path
CODES='AL AK AZ AR CA CO CT DE DC FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY'.split()
SLUGS='alabama alaska arizona arkansas california colorado connecticut delaware district-of-columbia florida georgia hawaii idaho illinois indiana iowa kansas kentucky louisiana maine maryland massachusetts michigan minnesota mississippi missouri montana nebraska nevada new-hampshire new-jersey new-mexico new-york north-carolina north-dakota ohio oklahoma oregon pennsylvania rhode-island south-carolina south-dakota tennessee texas utah vermont virginia washington west-virginia wisconsin wyoming'.split()
states=dict(zip(CODES,SLUGS,strict=True))
codes={v:k for k,v in states.items()}
def selection():
    d=json.loads(Path('fieldbook.json').read_text())
    if set(d)!={'detailedMaps'} or not isinstance(d['detailedMaps'],list) or not d['detailedMaps']:
        raise ValueError('Set detailedMaps to a nonempty list of US postal codes.')
    names=[s.strip().upper() for s in d['detailedMaps']]
    if names==["US"]:return CODES.copy()
    if len(names)!=len(set(names)) or any(s not in states for s in names):
        raise ValueError('Use unique US state codes or DC.')
    return names
def metadata(names):
    db=sqlite3.connect('file:runtime/map.sqlite?mode=ro',uri=True)
    boxes=[]
    for code in names:
        region=states[code].replace('-',' ').title()
        w,s,e,n=db.execute('select min(lon),min(lat),max(lon),max(lat) from places where region=? and level<=3 and lon<0',(region,)).fetchone()
        if w is None:
            w,s,e,n=db.execute('select min(lon),min(lat),max(lon),max(lat) from places where region=? and lon<0',(region,)).fetchone()
        if w is None:raise ValueError('No populated places found in '+region)
        boxes.append([max(-180,w-.45),s-.45,e+.45,n+.45])
    w,s,e,n=[fn(values) for fn,values in zip((min,min,max,max),zip(*boxes))]
    center=[(s+n)/2,(w+e)/2]
    span=1.1*max(e-w,(n-s)*1200/1050/math.cos(math.radians(center[0])))
    # Pick two nearby places in the first state, not necessarily the geographic center.
    region=states[names[0]].replace('-',' ').title()
    rows=db.execute('select lat,lon from places where region=? order by level,id limit 500',(region,)).fetchall()
    start=rows[0]
    end=min(rows[1:] or rows,key=lambda p:abs(math.dist(start,p)-.12))
    example=[start,end]
    if 'AZ' in names:example=[[33.4484,-112.074],[35.1983,-111.6513]]
    Path('runtime/region.json').write_text(json.dumps(dict(states=names,boxes=boxes,center=center,span=span,example=example)))
if __name__=='__main__':
    names=selection()
    if sys.argv[1:2] == ['--metadata']:metadata([codes[s] for s in sys.argv[2:]] or names)
    else:print(' '.join(states[n] for n in names))
