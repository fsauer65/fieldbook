"""Extract OSM address points, landmarks and named junctions."""
from regions import codes
import osmium, sqlite3,sys,re,os
from pathlib import Path
db=sqlite3.connect('runtime/addresses.build')
db.executescript("""
pragma journal_mode=off;
pragma synchronous=off;
pragma temp_store=file;
create table points(label,city,state,lat,lon,key,kind);
create virtual table nearby using rtree(id,a,b,c,d);
""")
def norm(s):
    return ' '.join(re.findall('[a-z0-9]+',s.lower()))
def put(label,city,x,y,kind):
    if not label:return
    db.execute('insert into points values(?,?,?,?,?,?,?)',(label,city,state,round(y,6),round(x,6),norm(label),kind))
for filename in sys.argv[1:]:
    state=codes[Path(filename).name.split('.')[0]]
    print(state,flush=True)
    db.execute('create temp table links(id,street,x,y)')
    fp=osmium.FileProcessor(filename,osmium.osm.NODE|osmium.osm.WAY).with_locations(os.environ.get('FIELD_LOCATION_INDEX','sparse_mem_array'))
    for o in fp.with_filter(osmium.filter.KeyFilter('addr:housenumber','name')):
        t=o.tags
        n=t.get('name')
        road=t.get('highway')
        address=t.get('addr:housenumber') and t.get('addr:street')
        poi=n and any(k in t for k in ('amenity','shop','tourism','natural','leisure','emergency','aeroway','historic','man_made'))
        link=o.is_way() and n and road in ('motorway','trunk','primary','secondary','tertiary','residential','unclassified','living_street')
        if not (address or poi or link):continue
        if o.is_node():
            if not o.location.valid():continue
            x,y=o.lon,o.lat
        else:
            pts=[(p.ref,p.lon,p.lat) for p in o.nodes if p.location.valid()]
            if not pts:continue
            if link:
                db.executemany('insert into links values(?,?,?,?)',[(i,n,x,y) for i,x,y in pts])
            if not (address or poi):continue
            _,xs,ys=zip(*pts)
            x,y=(max(xs)+min(xs))/2,(max(ys)+min(ys))/2
        city=t.get('addr:city','')
        if address:put(t['addr:housenumber']+' '+t['addr:street'],city,x,y,'address')
        if poi:put(n,city,x,y,'landmark')
    print('junctions',flush=True)
    db.execute('create index linkid on links(id)')
    for a,b,x,y in db.execute('select distinct a.street,b.street,a.x,a.y from links a join links b using(id) where a.street<b.street'):
        put(a+' & '+b,'',x,y,'intersection')
    db.execute('drop table links')
    db.commit()
    print(db.execute('select kind,count(*) from points group by kind').fetchall(),flush=True)
db.execute('create index names on points(key)')
db.execute('insert into nearby select rowid,lon,lon,lat,lat from points')
db.commit()
db.close()
os.replace('runtime/addresses.build','runtime/addresses.sqlite')
