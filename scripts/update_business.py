"""Refresh one offline Find nearby state at a time, without changing the base maps."""
import fcntl, hashlib, json, math, os, runpy, shutil, signal, sqlite3, sys, time
from contextlib import closing
from pathlib import Path

scripts=Path(__file__).resolve().parent
sys.path[:0]=[str(scripts),str(scripts.parent/'runtime/business'),str(scripts.parent)]
from businesses import acquire, publish
from regions import CODES, states
from business_vectors import attributes, fill_vectors
from embedding import MODEL, encoder
describe=runpy.run_path(str(scripts/'place-vectors.py'))['describe']

def prepare(db,previous,key,stamp):
    # The replacement starts from the incoming records, so deleted IDs disappear.
    # Legacy map-only landmarks have no OSM ID until their first update.
    db.execute('attach database ? as old',(previous.as_uri()+'?mode=ro',))
    if db.execute('select stamp,done from old.status').fetchone()!=(stamp,1):
        raise ValueError('Incompatible previous index')
    total=db.execute('select total from catalog').fetchone()[0]
    if total < db.execute('select total from old.status').fetchone()[0]*0.7:
        raise ValueError('Unexpected coverage loss')
    db.executescript("""
        create temp table prior as select osm,name,lat,lon,kind,vector from old.poi;
        create index temp.by_id on prior(osm) where osm is not null;
        create index temp.legacy on prior(name,lat,lon) where osm is null;
        begin;
        create table poi(id integer primary key,cell,name,address,city,state,lat,lon,kind,vector blob,osm text unique);
        create table status(stamp,cursor,processed,total,done);
        create table enrichment(version,cursor,changed);
        insert into enrichment select version,total,0 from catalog;
    """)
    db.execute('insert into status values(?,0,0,?,0)',(stamp,total))
    def records():
        for i,osm,x,y,name,address,city,cat,details in db.execute(
                'select rowid,osm,lat,lon,name,address,city,category,details from business'):
            kind=attributes(cat,details)
            prior=db.execute('select name,kind,vector from prior where osm=?',(osm,)).fetchone()
            if not prior:
                prior=db.execute('select name,kind,vector from prior where osm is null and name=? and lat=? and lon=?',(name,x,y)).fetchone()
            vector=None
            if prior and describe(*prior[:2])==describe(name,kind):
                vector=prior[2]
            yield i,math.floor(x*10)*10000+math.floor(y*10),name,address,city,key,x,y,kind,vector,osm
    db.executemany('insert into poi values(?,?,?,?,?,?,?,?,?,?,?)',records())
    db.execute('create index cells on poi(cell)')
    db.commit()
    db.execute('drop table prior')
    db.execute('detach database old')

def refresh(root,key,stage,encode):
    dest=root/'Updates'/('business-'+key+'.sqlite')
    previous=dest if dest.exists() else root/'PlaceSearch'/(key+'.sqlite')
    source=root/'Maps'/key/'addresses.sqlite'
    with source.open('rb') as f:
        stamp=MODEL+':1:'+str(source.stat().st_size)+':'+hashlib.sha256(f.read(4096)).hexdigest()
    with closing(sqlite3.connect(stage.as_uri(),uri=True)) as db:
        db.execute('pragma journal_mode=delete')
        db.execute('pragma cache_size=-16384')
        if not db.execute("select 1 from sqlite_master where name='status'").fetchone():
            prepare(db,previous,key,stamp)
        if db.execute('select stamp from status').fetchone()!=(stamp,):
            raise ValueError('Map changed during update')
        changed=db.execute('select changed from enrichment').fetchone()[0]
        print('checkpoint',changed,flush=True)
        fill_vectors(db,key,encode,describe,changed)
        total=db.execute('select total from catalog').fetchone()[0]
        if not total or db.execute('select count(*),sum(length(vector)=384) from poi').fetchone()!=(total,total):
            raise ValueError('Incomplete index')
        with db:
            db.execute('update status set processed=total,cursor=total,done=1')
        if db.execute('pragma quick_check').fetchone()!=('ok',):
            raise ValueError('Integrity check failed')
    stage.replace(dest)

def save(path,scope,remaining):
    tmp=path.with_suffix('.tmp')
    tmp.write_text(json.dumps(dict(scope=scope,remaining=remaining,device=os.getenv('FIELD_DEVICE_ID',''))))
    tmp.replace(path)

def run(root,scope):
    out=root/'Updates'
    out.mkdir(exist_ok=True)
    with (out/'.lock').open('a') as lock:
        try:fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
        except BlockingIOError:
            print('busy',flush=True)
            return 1
        job=out/'business-job.json'
        if job.exists():
            state=json.loads(job.read_text())
            if scope not in ('resume',state['scope']):raise ValueError('Pending update')
            scope=state['scope']
            remaining=state['remaining']
        elif scope=='resume':return 0
        else:remaining=CODES[:] if scope=='US' else [scope]
        if scope not in [*CODES,'US'] or any(k not in CODES for k in remaining):
            raise ValueError('Bad area')
        save(job,scope,remaining)
        cache=out/'.business-work'
        cache.mkdir(exist_ok=True)
        os.environ.update(OSMIUM_POOL_THREADS='2',OSMIUM_MAX_INPUT_QUEUE_SIZE='2',OSMIUM_MAX_OUTPUT_QUEUE_SIZE='2')
        total=len(CODES) if scope=='US' else 1
        start=time.monotonic()
        initial=len(remaining)
        model=None
        def encode(batch):
            nonlocal model
            if model is None:model=encoder(min(4,os.cpu_count() or 1))
            return model(batch)
        while remaining:
            key=remaining[0]
            def report(message):
                done=initial-len(remaining)
                eta=math.ceil((time.monotonic()-start)*len(remaining)/done/60) if done else 0
                print('progress',key,total-len(remaining)+1,total,eta,message,flush=True)
            if shutil.disk_usage(out).free<10*1024**3:
                print('space',flush=True)
                return 1
            stage=cache/(key+'.sqlite')
            if not stage.exists():
                report('Downloading state extract')
                path=acquire(cache,key)
                report('Reading businesses and landmarks')
                publish(path,stage)
                path.unlink()
            report('Comparing listings')
            try:
                refresh(root,key,stage,encode)
            except ValueError:
                # Never retry an invalid snapshot indefinitely.
                stage.unlink(missing_ok=True)
                print('rejected',flush=True)
                raise
            remaining.pop(0)
            save(job,scope,remaining)
        job.unlink()
        return 0

if __name__=='__main__':
    def stop(*args):raise SystemExit(1)
    signal.signal(signal.SIGTERM,stop)
    sys.exit(run(Path(sys.argv[1]).resolve(strict=True),sys.argv[2]))
