"""Extract OSM address points, landmarks and named junctions."""
from regions import codes
from read_ahead import prefetch
import sys,re,os
from map_stage import building
# Keep the decompressor from reading far ahead of the SQLite writer.
os.environ.setdefault('OSMIUM_MAX_OUTPUT_QUEUE_SIZE','2')
import osmium
from pathlib import Path
def norm(s):
    return ' '.join(re.findall('[a-z0-9]+',s.lower()))
categories=('amenity','shop','tourism','natural','leisure','emergency','aeroway','historic','man_made')
def point_row(label,city,x,y,kind,category='',street_address=''):
    return label,city,state,round(y,6),round(x,6),norm(label),kind,category,street_address

def segments(filename):
    links,points=[],[]
    for link,row in records(filename):
        (links if link else points).append(row)
        if len(links)+len(points)>=1024:
            yield links,points
            links,points=[],[]
    if links or points:yield links,points

def records(filename):
    fp=osmium.FileProcessor(filename,osmium.osm.NODE|osmium.osm.WAY).with_locations(os.environ.get('FIELD_LOCATION_INDEX','sparse_mem_array'))
    for o in fp.with_filter(osmium.filter.KeyFilter('addr:housenumber','name')):
        t=o.tags
        n=t.get('name')
        road=t.get('highway')
        address=t.get('addr:housenumber') and t.get('addr:street')
        poi=n and any(k in t for k in categories)
        link=o.is_way() and n and road in ('motorway','trunk','primary','secondary','tertiary','residential','unclassified','living_street')
        if not (address or poi or link):continue
        if o.is_node():
            if not o.location.valid():continue
            x,y=o.lon,o.lat
        else:
            if link:
                for p in o.nodes:
                    if p.location.valid():yield True,(p.ref,n,p.lon,p.lat)
            if not (address or poi):continue
            west=south=float('inf')
            east=north=-west
            for point in o.nodes:
                if not point.location.valid():continue
                x,y=point.lon,point.lat
                west,east=min(west,x),max(east,x)
                south,north=min(south,y),max(north,y)
            if west>east:continue
            x,y=(west+east)/2,(south+north)/2
        city=t.get('addr:city','')
        street_address=' '.join(filter(None,[t.get('addr:housenumber'),t.get('addr:street')])) if t.get('addr:street') else ''
        if address:yield False,point_row(street_address,city,x,y,'address')
        if poi:
            tags=' '.join(k+'='+t[k] for k in categories+('healthcare','sport') if k in t)
            yield False,point_row(n,city,x,y,'landmark',tags,street_address)

with building('runtime/addresses.sqlite',sys.argv[1:]) as db:
    db.executescript("""
    pragma journal_mode=off;
    pragma synchronous=off;
    pragma temp_store=file;
    create table points(label,city,state,lat,lon,key,kind,category,address);
    create virtual table nearby using rtree(id,a,b,c,d);
    """)
    for filename in sys.argv[1:]:
        state=codes[Path(filename).name.split('.')[0]]
        print(state,flush=True)
        db.execute('create temp table links(id,street,x,y)')
        # Only the main thread owns SQLite. The reader closes its location
        # index before the large junction sort starts.
        for links,points in prefetch(segments(filename)):
            db.executemany('insert into links values(?,?,?,?)',links)
            db.executemany('insert into points values(?,?,?,?,?,?,?,?,?)',points)
        print('junctions',flush=True)
        db.execute('create index linkid on links(id)')
        for a,b,x,y in db.execute('select distinct a.street,b.street,a.x,a.y from links a join links b using(id) where a.street<b.street'):
            db.execute('insert into points values(?,?,?,?,?,?,?,?,?)',point_row(a+' & '+b,'',x,y,'intersection'))
        db.execute('drop table links')
        db.commit()
        print(db.execute('select kind,count(*) from points group by kind').fetchall(),flush=True)
    db.execute('create index names on points(key)')
    db.execute('insert into nearby select rowid,lon,lon,lat,lat from points')
    db.commit()
