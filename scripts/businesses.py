"""Publish independent, read-only business catalogs from Geofabrik state extracts."""
import argparse, fcntl, hashlib, json, os, shutil, sqlite3, subprocess, sys, tempfile, time
from contextlib import closing
from pathlib import Path
from regions import states, CODES
from build_pressure import wait_for_clear

TYPES='shop amenity tourism craft office healthcare emergency leisure natural aeroway historic man_made'.split()
SERVICES='cuisine sport service repair dispensing delivery takeaway atm drive_through fuel:diesel fuel:octane_87 internet_access toilets drinking_water emergency healthcare:speciality operator brand'.split()
ACCESS='wheelchair wheelchair:description toilets:wheelchair access entrance'.split()

def text(tags,*names):
    return next((str(tags.get(k)).strip()[:500] for k in names if tags.get(k)),'')

def feature(tags):
    name=text(tags,'name','brand')
    if not name or not any(tags.get(k) for k in TYPES):return
    categories=' '.join(k+'='+text(tags,k) for k in TYPES if tags.get(k))
    street=text(tags,'addr:street','addr:place')
    address=' '.join(filter(None,[text(tags,'addr:housenumber'),street])) if street else text(tags,'addr:full')
    def details(keys):
        return {k:text(tags,k) for k in keys if tags.get(k)}
    extra=dict(hours=text(tags,'opening_hours'),phone=text(tags,'contact:phone','phone'),
               website=text(tags,'contact:website','website','url'),services=details(SERVICES),
               accessibility=details(ACCESS),unit=text(tags,'addr:unit'))
    return (name,address,text(tags,'addr:city'),text(tags,'addr:postcode'),categories,
            json.dumps({k:v for k,v in extra.items() if v},ensure_ascii=False,separators=(',',':')))

def rows(path):
    import osmium
    objects=osmium.FileProcessor(str(path),osmium.osm.NODE|osmium.osm.WAY).with_locations('sparse_file_array')
    for obj in objects.with_filter(osmium.filter.KeyFilter(*TYPES)):
        record=feature(obj.tags)
        if not record:continue
        if obj.is_node():
            if not obj.location.valid():continue
            lat,lon=obj.location.lat,obj.location.lon
        else:
            coords=[(p.lat,p.lon) for p in obj.nodes if p.location.valid()]
            if not coords:continue
            lat,lon=[(min(a)+max(a))/2 for a in zip(*coords)]
        yield (obj.type_str()+str(obj.id),round(lat,6),round(lon,6),*record)

def valid(path):
    if not path.is_file():return False
    with closing(sqlite3.connect(path.as_uri()+'?mode=ro',uri=True)) as db:
        n=db.execute('select total from catalog').fetchone()[0]
        return n>0 and db.execute('select count(*) from business').fetchone()[0]==n and db.execute('pragma quick_check').fetchone()==('ok',)

def publish(path,dest):
    with tempfile.TemporaryDirectory(dir=dest.parent,prefix='.import-') as tmp:
        stage=Path(tmp)/dest.name
        with closing(sqlite3.connect(stage)) as db:
            db.executescript("""
             pragma journal_mode=off;
             pragma cache_size=-8192;
             create table catalog(version text, total integer, imported integer);
             create table business(osm text primary key,lat real,lon real,name text,address text,city text,zip text,category text,details text);
            """)
            db.executemany('insert into business values(?,?,?,?,?,?,?,?,?)',rows(path))
            db.execute('create index pin on business(lat,lon,name)')
            db.execute('create index title on business(name collate nocase)')
            with path.open('rb') as f:digest=hashlib.file_digest(f,'sha256').hexdigest()
            db.execute('insert into catalog select ?,count(*),? from business',(digest,int(time.time())))
            db.commit()
            print(dest.stem,'records, street addresses, hours:',db.execute(
                "select count(*),sum(address!=''),sum(details like '%\"hours\"%') from business").fetchone(),flush=True)
        if not valid(stage):raise ValueError('Invalid business catalog')
        stage.replace(dest)

def acquire(cache,code):
    name=states[code]
    path=cache/(name+'.osm.pbf')
    # Full builds have already verified these extracts.
    if path.exists():return path
    url='https://download.geofabrik.de/north-america/us/'+name+'-latest.osm.pbf'
    partial=path.with_suffix('.part')
    curl=[('curl.exe' if os.name=='nt' else '/usr/bin/curl'),'-q','--proto','=https','-fsSL','--retry','4','--connect-timeout','25']
    for attempt in range(3):
        digest=subprocess.check_output(curl+['--max-time','25',url+'.md5'],text=True).split()[0]
        result=subprocess.run(curl+['--speed-time','120','--speed-limit','2048','-C','-',url,'-o',partial])
        if result.returncode in (33,22) and partial.exists():
            partial.unlink(missing_ok=True)
            continue
        result.check_returncode()
        with partial.open('rb') as f:
            if hashlib.file_digest(f,'md5').hexdigest()==digest:
                partial.replace(path)
                return path
        partial.unlink()
    raise ValueError('Incomplete or changed extract '+code)

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('archives',type=Path)
    parser.add_argument('cache',type=Path)
    parser.add_argument('--states',nargs='+',choices=CODES,default=CODES)
    parser.add_argument('--discard-downloads',action='store_true')
    args=parser.parse_args()
    root=args.archives.resolve(strict=True)
    cache=args.cache.resolve()
    cache.mkdir(exist_ok=True,parents=True)
    out=root/'Businesses'
    out.mkdir(exist_ok=True)
    identity=root.stat()
    os.environ.update(OSMIUM_POOL_THREADS='2',OSMIUM_MAX_INPUT_QUEUE_SIZE='2',OSMIUM_MAX_OUTPUT_QUEUE_SIZE='2',TMPDIR=str(cache))
    failed=[]
    with (out/'.lock').open('a') as lock:
        fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
        for code in args.states:
            dest=out/(code+'.sqlite')
            if valid(dest):continue
            wait_for_clear()
            if not os.path.samestat(identity,root.stat()):raise RuntimeError('Drive changed')
            if min(shutil.disk_usage(p).free for p in (cache,root))<10*1024**3:raise RuntimeError('Low disk space')
            print(time.ctime(),code,'importing',flush=True)
            try:
                path=acquire(cache,code)
                publish(path,dest)
                if args.discard_downloads:path.unlink()
            except (subprocess.CalledProcessError,ValueError,RuntimeError,sqlite3.Error) as e:
                failed.append(code)
                print('Failed',code,str(e),flush=True)
    if failed:raise SystemExit('Retry states: '+' '.join(failed))
    print('Business catalogs verified',flush=True)

if __name__=='__main__':main()
