"""Build a resumable, indexed USGS 3DEP elevation pyramid on the map volume."""
import argparse, fcntl, json, re, shutil, sqlite3, subprocess
from contextlib import closing
from concurrent.futures import ThreadPoolExecutor, wait, FIRST_COMPLETED
from pathlib import Path
import numpy as np
import rasterio
from rasterio.windows import from_bounds
from rasterio.enums import Resampling
import zstandard as zstd
from elevation_sources import select, HOST, PREFIX, CURL

AREAS=json.loads(Path(__file__).with_name('elevation-areas.json').read_text())
EMPTY=-32768
WIDTH,HEIGHT=8192,10240
LEVELS=7
TILE=256

def progress(message):
    print('Elevation '+message,flush=True)

def encode(a, compressor):
    delta=np.diff(a,axis=1,prepend=np.zeros((TILE,1),dtype=np.int16))
    zig=((delta<<1)^(delta>>15)).astype('<u2')
    return compressor.compress(zig.view('u1').reshape(TILE,TILE,2).transpose(2,0,1).tobytes())

def decode(blob):
    raw=zstd.ZstdDecompressor().decompress(blob,max_output_size=131072)
    lo,hi=np.frombuffer(raw,dtype='u1').reshape(2,TILE,TILE)
    u=lo.astype('u2')+(hi.astype('u2')<<8)
    return ((u>>1).astype('i2')^-(u&1).astype('i2')).cumsum(axis=1,dtype='i2')

def reduce4(a):
    blocks=a.reshape(TILE//4,4,TILE//4,4)
    valid=blocks!=EMPTY
    count=valid.sum((1,3))
    total=blocks.sum((1,3),where=valid)
    return np.where(count,np.rint(total/np.maximum(count,1)),EMPTY).astype('i2')

def source(folder, name, spec):
    n,w,size=spec
    if not (1<=n<=90 and -180<=w<180 and name==f"n{n:02d}{'w' if w<0 else 'e'}{abs(w):03d}"):
        raise ValueError('Invalid tile name')
    path=folder/(name+'.tif')
    url=HOST+PREFIX+name+'/USGS_13_'+name+'.tif'
    if not 0<size<=1024**3 or path.is_symlink():raise ValueError('Invalid source')
    if not path.exists() or path.stat().st_size!=size:
        # Pipe through the worker so closing Fieldbook stops the transfer too.
        for attempt in range(3):
            with path.open('wb') as stream,subprocess.Popen(
                    [*CURL,'--speed-time','90','--speed-limit','2048','--max-filesize',str(size),url],
                    stdout=subprocess.PIPE) as child:
                shutil.copyfileobj(child.stdout,stream,1024**2)
            if not child.returncode and path.stat().st_size==size:break
        else:raise IOError('Incomplete USGS file: '+name)
    compressor=zstd.ZstdCompressor(level=6,write_checksum=True)
    rows=[]
    with rasterio.Env(GDAL_CACHEMAX=64000000),rasterio.open(path) as d:
        if not d.crs.is_geographic or max(d.res)>0.0001 or not (
                d.bounds.left<=w and d.bounds.right>=w+1 and d.bounds.bottom<=n-1 and d.bounds.top>=n):
            raise ValueError('Unexpected 3DEP grid: '+name)
        for start in range(0,HEIGHT,1024):
            window=from_bounds(w,n-(start+1024)/HEIGHT,w+1,n-start/HEIGHT,d.transform)
            data=d.read(1,window=window,out_shape=(1024,WIDTH),resampling=Resampling.bilinear)
            a=np.where((data>=-500)&(data<=7000),np.rint(data),EMPTY).astype('i2')
            for j in range(0,1024,TILE):
                for i in range(0,WIDTH,TILE):
                    tile=a[j:j+TILE,i:i+TILE]
                    if not np.any(tile!=EMPTY):continue
                    blob=encode(tile,compressor)
                    if not np.array_equal(decode(blob),tile):raise ValueError('Codec mismatch')
                    rows.append((0,(180+w)*32+i//TILE,(90-n)*40+(start+j)//TILE,blob))
    path.unlink()
    return rows

def overviews(db):
    compressor=zstd.ZstdCompressor(level=6,write_checksum=True)
    for level in range(1,LEVELS):
        if db.execute('select 1 from completed where name=?',('level'+str(level),)).fetchone():continue
        parents=db.execute('select distinct x/4,y/4 from tiles where level=?',(level-1,)).fetchall()
        progress(f'Building overview {level} of {LEVELS-1} · {len(parents):,} tiles')
        for i,(x,y) in enumerate(parents):
            if i and i%1000==0:progress(f'Overview {level} of {LEVELS-1} · {i:,} of {len(parents):,} tiles')
            out=np.full((256,256),EMPTY,dtype='i2')
            for u in range(x*4,x*4+4):
                for v,b in db.execute('select y,data from tiles where level=? and x=? and y between ? and ?',
                                      (level-1,u,y*4,y*4+3)):
                    j,k=(v%4)*64,(u%4)*64
                    out[j:j+64,k:k+64]=reduce4(decode(b))
            blob=encode(out,compressor)
            if not np.array_equal(decode(blob),out):raise ValueError('Overview mismatch')
            db.execute('insert or replace into tiles values(?,?,?,?)',(level,x,y,blob))
            if i%1000==999:db.commit()
        db.execute('insert into completed values(?,?)',('level'+str(level),len(parents)))
        db.commit()

def installed_sources(folder):
    # Published packs are immutable. A later state or nationwide completion
    # can reference one-degree cells supplied by earlier packs on this drive.
    covered=set()
    for path in folder.glob('terrain-??.sqlite'):
        if path.stem[8:] not in AREAS:continue
        with closing(sqlite3.connect(path.resolve().as_uri()+'?mode=ro',uri=True)) as db:
            db.execute('pragma trusted_schema=off')
            if db.execute('pragma user_version').fetchone()!=(1,):
                raise ValueError('Incompatible elevation pack')
            covered.update(k for k, in db.execute('select name from completed where count>0') if k.startswith('n'))
    return covered


def build(root,work,workers,area='US'):
    folder=root/'elevation'
    folder.mkdir(exist_ok=True)
    work.mkdir(parents=True,exist_ok=True)
    if area not in AREAS:raise ValueError('Unknown elevation area')
    stem='terrain' if area=='US' else 'terrain-'+area
    dest=folder/(stem+'.sqlite')
    if area!='US' and (folder/'terrain.sqlite').is_file():return
    if dest.exists():
        with sqlite3.connect(dest.resolve().as_uri()+'?mode=ro',uri=True) as existing:
            if existing.execute('pragma user_version').fetchone()!=(1,):
                raise ValueError('Unexpected pyramid format')
        print('Pyramid already installed:',dest)
        return
    progress('Checking USGS coverage and saved progress…')
    states=json.loads((root/'region.json').read_text())['states']
    if area!='US':
        if area not in states:raise ValueError('State not in this map pack')
        states=[area]
    stage=folder/(stem+'.building')
    db=sqlite3.connect(stage)
    db.executescript('''
        pragma trusted_schema=off;
        pragma cache_size=-65536;
        create table if not exists tiles(level integer,x integer,y integer,data blob not null,
           primary key(level,x,y)) without rowid;
        create table if not exists completed(name text primary key,count integer);
        create table if not exists metadata(plan text);
    ''')
    saved=db.execute('select plan from metadata').fetchone()
    if saved:
        original,sources,gaps=json.loads(saved[0])
        if original!=states:raise ValueError('Changed map selection')
    else:
        sources,gaps=select(work,states)
        if not sources or set(gaps)-{(65,-169),(62,-141)}:raise ValueError('Unexpected inventory gaps')
        db.execute('insert into metadata values(?)',(json.dumps([states,sources,gaps],sort_keys=True),))
        db.commit()
    done=dict(db.execute('select * from completed'))
    covered=installed_sources(folder)
    todo=sorted(set(sources)-done.keys()-covered)
    total=sum(spec[2] for k,spec in sources.items() if k not in covered)
    if covered.intersection(sources):progress(f'Reusing {len(covered.intersection(sources))} USGS files from installed states')
    saved_bytes=total-sum(sources[k][2] for k in todo)
    def report():
        progress(f'{len(sources)-len(todo)+completed:,} of {len(sources):,} USGS files · {saved_bytes/1e9:.1f} of {total/1e9:.1f} GB processed')
    completed=0
    report()
    errors=[]
    remaining=iter(todo)
    with ThreadPoolExecutor(workers) as pool:
        jobs={}
        def launch():
            k=next(remaining,None)
            if k is None:return
            if shutil.disk_usage(folder).free<(4 if area=='US' else 2)*1024**3:raise OSError(28,'Low disk space')
            jobs[pool.submit(source,work,k,sources[k])]=k
        for _ in range(workers):launch()
        while jobs:
            ready,_=wait(jobs,return_when=FIRST_COMPLETED)
            job=ready.pop()
            k=jobs.pop(job)
            try:rows=job.result()
            except Exception as err:
                errors.append(k)
                print('Failed',k,err,flush=True)
                if len(errors)>=5:raise
            else:
                with db:
                    db.executemany('insert into tiles values(?,?,?,?)',rows)
                    db.execute('insert into completed values(?,?)',(k,len(rows)))
                completed+=1
                saved_bytes+=sources[k][2]
                report()
            launch()
    if errors:raise RuntimeError('Retry failed sources '+str(errors))
    overviews(db)
    progress('Checking coverage and database integrity…')
    if db.execute('pragma integrity_check').fetchall()!=[('ok',)]:raise IOError('SQLite integrity')
    counts=dict(db.execute('select level,count(*) from tiles group by level'))
    done=dict(db.execute('select * from completed'))
    # A small state may already be entirely inside its neighbours' tiles.
    if set(sources)-done.keys()-covered:raise ValueError('Incomplete source coverage')
    expected=sum(done.get(k,0) for k in sources)
    if not expected and not set(sources)<=covered:raise ValueError('Empty elevation pack')
    for level in range(LEVELS):
        count=done['level'+str(level)] if level else expected
        if counts.get(level,0)!=count or (expected and not count):
            raise ValueError('Incomplete pyramid')
    db.execute('pragma user_version=1')
    db.close()
    stage.rename(dest)
    print('Installed',dest,counts,flush=True)
    return True


def retire_legacy(folder):
    # Only the old 256 x 256 int16 terrain tiles, after successful publication.
    for path in folder.glob('*.bin'):
        match=re.fullmatch(r'(\d{1,3})-(\d{1,3})\.bin',path.name)
        if match and max(map(int,match.groups()))<512 and not path.is_symlink():
            try:
                if path.is_file() and path.stat().st_size==131072:path.unlink()
            except OSError:
                pass  # In-use files can remain on older platforms.


def install(root,work,workers,upgrade=False,area='US'):
    if area not in AREAS or (area!='US' and not upgrade):raise ValueError('Invalid elevation area')
    folder=root/'elevation'
    if upgrade and not (root/'ready').is_file():raise ValueError('No installed map pack')
    folder.mkdir(exist_ok=True)
    with (folder/'build.lock').open('a') as lock:
        fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
        stage=folder/('terrain.building' if area=='US' else 'terrain-'+area+'.building')
        if upgrade and not (folder/'terrain.sqlite').exists():
            saved=stage.stat().st_size if stage.exists() else 0
            space=AREAS[area]['space']
            if shutil.disk_usage(folder).free+saved<space*1024**3:
                print(f'Paused Allow {space} GiB for this elevation build, including saved progress.',flush=True)
                raise SystemExit(1)
        if build(root,work or folder/'work',workers,area) and upgrade and area=='US':
            retire_legacy(folder)

if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('root',nargs='?',type=Path,default=Path('runtime'))
    p.add_argument('--work',type=Path)
    p.add_argument('--workers',type=int,choices=range(1,9),default=2)
    p.add_argument('--upgrade',action='store_true',help='Retire old terrain after a verified install on an existing drive')
    p.add_argument('--area',choices=AREAS,default='US')
    args=p.parse_args()
    try:
        install(args.root,args.work,args.workers,args.upgrade,args.area)
    except BlockingIOError:
        print('busy',flush=True)
        raise
    except OSError as error:
        if error.errno==28:print('Paused Free more space on this drive and resume the elevation build.',flush=True)
        raise
