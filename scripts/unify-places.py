"""Combine a state index with local OSM and SNAP snapshots, offline."""
import math
import re
import sqlite3
import sys
import tempfile
import uuid
from collections import defaultdict
from pathlib import Path
from overture import key


def identity(name):
    text = re.sub(r'\s+#?\d{3,}$', '', name.lower().strip())
    return re.sub(r'^(costco) wholesale$|^(winco) foods$', r'\1\2', key(text))


def reader(path):
    return sqlite3.connect(path.resolve().as_uri()+'?mode=ro', uri=True)


def build(pilot, archives, dest, state='AZ'):
    business = archives/'Updates'/f'business-{state}.sqlite'
    if not business.is_file():business=archives/'Businesses'/f'{state}.sqlite'
    stores=archives/'Updates/stores.sqlite'
    if not stores.is_file():stores=archives/'US/stores.sqlite'
    if dest.exists() and any(dest.samefile(p) for p in (pilot,business,stores)):
        raise ValueError('Choose a separate output')
    dest.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=dest.parent) as tmp:
        out = Path(tmp)/f'{state}.sqlite'
        db = sqlite3.connect(out)
        original = reader(pilot)
        if original.execute('select version from metadata').fetchone() != (1,):
            raise ValueError('Expected v1 pilot')
        original.backup(db)
        db.executescript('''
        pragma temp_store=memory;
        pragma cache_size=-96000;
        drop table place;
        update metadata set version=2;
        create table place(pid integer primary key,id blob,name text,address text,city text,zip text,
            category integer,confidence integer,lat integer,lon integer,k text,addr text,cell integer);
        create table feature(pid integer primary key,osm text,category text,details text,lat real,lon real);
        create table retailer(pid integer primary key,name text,address text,city text,zip text,lat real,lon real);
        ''')
        # Only join across sources. Ambiguous branches and conflicting house
        # numbers remain independent, even when coordinates coincide.
        candidates = defaultdict(list)
        occupied = set()

        def add(name, address, city, postal, category, lat, lon, gers=None, confidence=None):
            title = identity(name)
            street = key(address)
            x,y = round(lat*1e6),round(lon*1e6)
            bucket = (title,x//2000,y//2000)
            pid = db.execute('insert into place values(null,?,?,?,?,?,?,?,?,?,?,?,?)',
                (gers,name,address,city,postal,category,confidence,x,y,key(name),street or None,
                 x//10000*100000+y//10000)).lastrowid
            candidates[bucket].append((pid,x,y,street))
            return pid

        def link(name,address,city,postal,category,lat,lon):
            title,street = identity(name),key(address)
            x,y = round(lat*1e6),round(lon*1e6)
            matches = []
            for i in range(x//2000-1,x//2000+2):
                for j in range(y//2000-1,y//2000+2):
                    for pid,a,b,addr in candidates.get((title,i,j),()):
                        exact = street and street == addr
                        if not exact and street[:1].isdigit() and addr[:1].isdigit():
                            continue
                        if title and math.hypot((x-a)*.1112,(y-b)*.092) <= (250 if exact else 40):
                            matches.append(pid)
            if len(matches)!=1 or matches[0] in occupied:
                pid = add(name,address,city,postal,category,lat,lon)
            else:
                pid = matches[0]
                db.execute("""update place set address=coalesce(nullif(address,''),?),
                    addr=coalesce(addr,?),city=coalesce(nullif(city,''),?),
                    zip=coalesce(nullif(zip,''),?) where pid=?""",(address,street or None,city,postal,pid))
            occupied.add(pid)
            return pid

        for uid,name,address,city,postal,category,score,x,y in original.execute(
                'select id,name,address,city,zip,category,confidence,lat,lon from place'):
            add(name,address or '',city,postal,category,x/1e6,y/1e6,uuid.UUID(uid).bytes,score)
        osm = reader(business)
        for ref,lat,lon,name,address,city,postal,tags,info in osm.execute('select * from business'):
            pid = link(name,address or '',city,postal,tags,lat,lon)
            db.execute('insert into feature values(?,?,?,?,?,?)',(pid,ref,tags,None if info=='{}' else info,lat,lon))
            x,y = round(lat*1e6),round(lon*1e6)
            db.execute('update place set lat=?,lon=?,cell=? where pid=?',(x,y,x//10000*100000+y//10000,pid))
        occupied.clear()
        snap = reader(stores)
        for row in snap.execute("select name,address,city,zip,lat,lon from stores where state=?",(state,)):
            name,address,city,postal,lat,lon = row
            pid = link(name,address or '',city,postal,'retailer',lat,lon)
            db.execute('insert into retailer values(?,?,?,?,?,?,?)',(pid,*row))
        db.executescript('''
        create unique index by_osm on feature(osm);
        create index by_name on place(k);
        create index by_address on place(addr) where addr is not null;
        create index by_location on place(cell);
        -- Prefix indexes keep long names and addresses out of both the
        -- record and the index. Readers verify the complete normalized text.
        update place set k=substr(k,1,7),addr=substr(addr,1,8);
        create table categories(cid integer primary key,category text unique);
        insert into categories(category) select distinct category from place;
        update place set category=(select cid from categories c where c.category=place.category);
        alter table place rename to listing;
        create view place as select l.pid,l.id,l.name,l.address,l.city,l.zip,c.category,
            l.confidence,l.lat,l.lon,l.k,l.addr,l.cell from listing l
            left join categories c on c.cid=l.category;
        vacuum;
        ''')
        if db.execute('pragma integrity_check').fetchall()!=[('ok',)]:
            raise ValueError('Failed integrity check')
        for table in ('street','point'):
            query = f'select rowid,* from {table} order by rowid'
            if any(a!=b for a,b in zip(original.execute(query),db.execute(query))) or (
                    db.execute(f'select count(*) from {table}').fetchone()!=original.execute(f'select count(*) from {table}').fetchone()):
                raise ValueError('Address index changed')
        print('Overture,OSM,USDA,count',db.execute('''select id is not null,osm is not null,r.name is not null,count(*)
            from place left join feature using(pid) left join retailer r using(pid) group by 1,2,3''').fetchall())
        db.close()
        print('before,after',pilot.stat().st_size+business.stat().st_size,out.stat().st_size)
        original.close(); osm.close(); snap.close()
        out.replace(dest)


if __name__=='__main__':
    build(*map(Path,sys.argv[1:]))
