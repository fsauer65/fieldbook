"""Create a low-detail offline road and place index. No remote tiles."""
import json,sys,os
from map_stage import building
os.environ.setdefault('OSMIUM_MAX_OUTPUT_QUEUE_SIZE','2')
from pathlib import Path
from map_workers import transform
levels={'motorway':0,'trunk':0,'primary':1,'secondary':2,'tertiary':3,'unclassified':4,'residential':4,'living_street':4,'service':5,'footway':5,'cycleway':5,'path':5,'track':5,'steps':5,'bridleway':5,'pedestrian':5,'road':5,'corridor':5}
places=['city','town','village','hamlet','suburb','neighbourhood','locality']

def road_label(tags):
    name=(tags.get('name') or '').strip()
    refs=list(dict.fromkeys(r.strip() for r in (tags.get('ref') or '').split(';') if r.strip()))
    key=lambda s:''.join(c for c in s.casefold() if c.isalnum())
    refs=[r for r in refs if key(r)!=key(name)]
    ref=' / '.join(refs)
    return f'{name} ({ref})' if name and ref else name or ref

def roads(file):
    import osmium
    fp=osmium.FileProcessor(file,osmium.osm.NODE|osmium.osm.WAY).with_locations(os.environ.get('FIELD_LOCATION_INDEX','sparse_mem_array'))
    for way in fp.with_filter(osmium.filter.EntityFilter(osmium.osm.WAY)).with_filter(osmium.filter.KeyFilter('highway')):
        level=levels.get(way.tags['highway'].removesuffix('_link'))
        if level is None or way.tags.get('area')=='yes':continue
        yield way.id,level,road_label(way.tags),[(n.lon,n.lat) for n in way.nodes if n.location.valid()]

def encode(rows):
    result=[]
    for oid,level,name,raw in rows:
        coords=[(round(lon,5),round(lat,5)) for lon,lat in raw]
        if len(coords)<2:continue
        x,y=zip(*coords)
        result.append(((oid,level,name,json.dumps(coords,separators=(',',':'))),(oid,min(x),max(x),min(y),max(y))))
    return result

def main():
    import osmium
    out=Path('runtime/map.sqlite')
    with building(out,sys.argv[1:]) as db:
        db.executescript("""
        PRAGMA journal_mode=OFF;
        PRAGMA synchronous=OFF;
        PRAGMA temp_store=FILE;
        CREATE TABLE places (id INTEGER PRIMARY KEY,name,region,lat,lon,level);
        CREATE TABLE roads(id INTEGER PRIMARY KEY,level,name,path);
        CREATE VIRTUAL TABLE bounds USING rtree(id,minX,maxX,minY,maxY);
        """)
        for file in sys.argv[1:]:
            region=Path(file).name.split('.')[0].replace('-',' ').title()
            print('Places',region,flush=True)
            for p in osmium.FileProcessor(file,osmium.osm.NODE).with_filter(osmium.filter.KeyFilter('place')):
                kind=p.tags.get('place')
                if kind in places and p.tags.get('name') and p.location.valid():
                    db.execute('insert or ignore into places values(?,?,?,?,?,?)',(p.id,p.tags['name'],region,p.location.lat,p.location.lon,places.index(kind)))
            db.commit()
            print('Roads',region,flush=True)
            for data,bounds in transform(encode,roads(file),lambda row:len(row[3])):
                db.execute('insert or ignore into roads values(?,?,?,?)',data)
                db.execute('insert or ignore into bounds values(?,?,?,?,?)',bounds)
            db.commit()
            print(db.execute('select count(*) from roads').fetchone(),flush=True)
        db.execute('create index levels on roads(level)')
        db.execute('create index names on places(name collate nocase)')
        db.commit()

if __name__=='__main__':main()
