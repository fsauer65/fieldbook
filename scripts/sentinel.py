"""Stream ESA WorldCover 2021 Sentinel-2 into independent offline RGB pyramids."""
import os, sys, subprocess, time, json, hashlib, shutil, fcntl, io, sqlite3, math, re
import xml.etree.ElementTree as ET
from pathlib import Path
from argparse import ArgumentParser
from concurrent.futures import ThreadPoolExecutor
from threading import Lock
from regions import CODES
from build_pressure import monitor_images
BASE='https://esa-worldcover-s2.s3.eu-central-1.amazonaws.com/'
STATES='https://www2.census.gov/geo/tiger/GENZ2024/shp/cb_2024_us_state_500k.zip'
SHA='3e81cbb6cf5f60d9b01ef3e730afa14d61ce5f784252a0b33a696135e71447bc'
scratch=None
_log_lock=Lock()

def log(*parts):
    with _log_lock:
        print(*parts,flush=True)

def pressure_level():
    if not out.is_dir():raise RuntimeError('Drive disconnected')
    try:
        level=subprocess.check_output(['/usr/sbin/sysctl','-n','kern.memorystatus_vm_pressure_level'],text=True,timeout=5).strip()
    except (OSError,subprocess.SubprocessError):
        level='unknown'
    if shutil.disk_usage(out).free<reserve*2**30:raise RuntimeError(f'Paused to preserve {reserve} GiB. Resume when space is available.')
    return level

def guard():
    waiting=None
    while True:
        level=pressure_level()
        if level in ('1','2') or (level!='4' and waiting is None):
            if waiting is not None:log(time.ctime(),'Resumed after',round(time.monotonic()-waiting),'seconds')
            return
        if waiting is None:waiting=time.monotonic()
        log(time.ctime(),'Waiting for memory pressure','· VM level',level)
        time.sleep(5)
def get(url,path,size=None):
    if path.exists() and (size is None or path.stat().st_size==size):return
    guard()
    tmp=Path(str(path)+'.part')
    if not size or not tmp.exists() or tmp.stat().st_size!=size:
        subprocess.run(['curl','-fsSL','--max-time','1500','--speed-limit','4096','--speed-time','90','--retry','4',*(['-C','-'] if size else []),'-o',str(tmp),url],check=True)
    if size and tmp.stat().st_size!=size:raise ValueError('Size mismatch '+url)
    tmp.replace(path)
def name(x,y):
    return f'N{y:02}'+('W' if x<0 else 'E')+f'{abs(x):03}'
def inventory():
    import shapefile,shapely
    file=cache/'states.zip'
    get(STATES,file)
    if hashlib.sha256(file.read_bytes()).hexdigest()!=SHA:raise ValueError('Census checksum')
    cells=set()
    states=set()
    with shapefile.Reader(str(file)) as r:
        for item in r.iterShapeRecords():
            code=item.record.STUSPS
            if code not in CODES:continue
            states.add(code)
            geom=shapely.geometry.shape(item.shape.__geo_interface__)
            for part in shapely.get_parts(geom):
                a,b,c,d=part.bounds
                shapely.prepare(part)
                for x in range(math.floor(a),math.ceil(c)):
                    for y in range(math.floor(b),math.ceil(d)):
                        if part.intersects(shapely.box(x,y,x+1,y+1)):cells.add((x,y))
    assert states==set(CODES)
    sizes={}
    for y in sorted({y for x,y in cells}):
        file=cache/f'N{y}.xml'
        get(BASE+f'?prefix=rgbnir/2021/N{y}/',file)
        doc=ET.parse(file)
        if doc.findtext('{*}IsTruncated')!='false':raise ValueError('Incomplete S3 list')
        for row in doc.findall('{*}Contents'):
            key=row.findtext('{*}Key')
            sizes[key.split('_')[-2]]=(key,int(row.findtext('{*}Size')))
    plan=[]
    gaps=[]
    for x,y in sorted(cells,key=lambda p:(p[0]+113)**2+(p[1]-33)**2):
        code=name(x,y)
        if code in sizes:plan.append([code,x,y,*sizes[code]])
        else:gaps.append(code)
    if len(plan)<900:raise ValueError('Incomplete national inventory')
    manifest={'tiles':plan,'sourceGaps':gaps}
    tmp=cache/'manifest.tmp'
    tmp.write_text(json.dumps(manifest))
    tmp.replace(cache/'manifest.json')
    log(len(plan),'source tiles',sum(t[-1] for t in plan)//10**9,'GB to transfer. Missing at source:',gaps)
    return manifest
def setup():
    global out,cache,reserve,scratch
    ap=ArgumentParser()
    ap.add_argument('cache',type=Path)
    ap.add_argument('archives',type=Path)
    ap.add_argument('--prefetch',action='store_true',help='Assist an already running sequential builder')
    ap.add_argument('--inventory',action='store_true')
    ap.add_argument('--reserve',type=int,default=80)
    ap.add_argument('--worker',action='store_true',help='Internal supervised worker')
    args=ap.parse_args()
    if not (args.worker or args.prefetch or args.inventory) and sys.platform=='darwin':
        return monitor_images(args.archives.resolve(),[sys.executable,'-u','-B',*(['-I',os.environ['FIELD_IMPORT_WORKER']] if os.getenv('FIELD_IMPORT_WORKER') else []),str(Path(__file__).resolve()),*sys.argv[1:],'--worker'])
    cache=args.cache.resolve()
    reserve=args.reserve
    out=args.archives.resolve()/'Sentinel'
    out.mkdir(exist_ok=True)
    cache.mkdir(exist_ok=True,parents=True)
    if args.prefetch:
        with (cache/'prefetch.lock').open('a') as assist:
            fcntl.flock(assist,fcntl.LOCK_EX|fcntl.LOCK_NB)
            assist_legacy(json.loads((cache/'manifest.json').read_text())['tiles'])
        return
    lock=(cache/'lock').open('a')
    fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
    staging=os.environ.get('FIELDBOOK_SENTINEL_SCRATCH')
    if staging:
        scratch=Path(staging).expanduser().resolve()/hashlib.sha256(str(cache).encode()).hexdigest()[:16]
        scratch.mkdir(parents=True,exist_ok=True)
        log(time.ctime(),'Temporary imagery inputs',scratch)
    tools=cache/'tools'
    os.environ.update(OPENBLAS_NUM_THREADS='1',OMP_NUM_THREADS='1',GDAL_NUM_THREADS='1')
    if not os.getenv('FIELD_IMPORT_WORKER') and not (tools/'rasterio').exists():
        subprocess.run([sys.executable,'-m','pip','install','--only-binary=:all:','--target',str(tools),'rasterio==1.4.3','numpy==2.2.6','Pillow==11.3.0','pyshp==2.3.1','shapely==2.1.2'],check=True)
    if not os.getenv('FIELD_IMPORT_WORKER'):sys.path.insert(0,str(tools))
    file=cache/'manifest.json'
    manifest=json.loads(file.read_text()) if file.exists() else inventory()
    if not args.inventory:build(manifest)

def convert(file,target,code,x,y):
    import numpy as np
    import rasterio
    from PIL import Image
    from rasterio.windows import Window
    work=target.with_suffix('.building')
    db=sqlite3.connect(work)
    try:
        db.execute('pragma journal_mode=DELETE')
        db.execute('create table if not exists tiles(z integer,x integer,y integer,data blob,primary key(z,x,y)) without rowid')
        # Fixed true-colour curve avoids visible boundaries between adjacent files.
        curve=(255*np.clip((np.arange(65536)-80)/3700,0,1)**.62).astype('uint8')
        with rasterio.Env(GDAL_CACHEMAX=40*1024**2),rasterio.open(file) as src:
            if src.shape!=(12000,12000) or src.tags().get('product_tile')!=code or src.crs.to_epsg()!=4326 or not np.allclose(src.bounds,[x,y,x+1,y+1]):
                raise ValueError('Unexpected grid '+code)
            if 'Band 1: B04' not in src.tags().get('bands',''):raise ValueError('Unexpected RGB order')
            for z in (24,12,6,3):
                step=12000//z
                for j in range(z):
                    # Each pyramid row is one atomic SQLite transaction.
                    if db.execute('select count(*) from tiles where z=? and y=? and x>=0 and x<?',(z,j,z)).fetchone()[0]==z:
                        continue
                    guard()
                    db.execute('delete from tiles where z=? and y=?',(z,j))
                    for i in range(z):
                        values=src.read([1,2,3],window=Window(i*step,j*step,step,step),out_shape=(3,500,500))
                        rgb=curve[values].transpose(1,2,0)
                        buf=io.BytesIO()
                        if np.any(values):
                            im=Image.fromarray(rgb)
                            if np.any(values.max(axis=0)==0):
                                im.putalpha(Image.fromarray((values.max(axis=0)>0).astype('uint8')*255))
                                im.save(buf,'WEBP',quality=81,method=2)
                            else:im.save(buf,'JPEG',quality=82)
                        db.execute('insert into tiles values(?,?,?,?)',(z,i,j,buf.getvalue()))
                    db.commit()
        if db.execute('pragma quick_check').fetchone()!=('ok',) or db.execute('select count(*) from tiles').fetchone()!=(765,):
            raise ValueError('Incomplete pyramid')
    finally:db.close()
    work.replace(target)

def input_path(code,size):
    original=cache/(code+'.tif')
    if scratch is None or original.exists() or original.with_suffix('.tif.part').exists():
        return original
    local=scratch/original.name
    if local.exists():return local
    if shutil.disk_usage(scratch).free < 10*2**30+8*size:
        if local.with_suffix('.tif.part').exists():raise RuntimeError('Low space on imagery scratch disk')
        return original
    return local

def download(row):
    code,_,_,key,size=row
    file=input_path(code,size)
    log(time.ctime(),'Fetching',code,size)
    get(BASE+key,file,size)
    return file

def pending(plan):
    return (row for row in plan if not (out/(row[0]+'.sqlite')).exists())

def assist_legacy(plan):
    # Only offer complete inputs. Never open the builder's partial file or
    # replace an existing input. Stop when the original process releases its lock.
    import itertools
    folder=cache/'prefetch'
    folder.mkdir(exist_ok=True)
    def offer(row):
        code,_,_,key,size=row
        tmp=folder/(code+'.tif')
        target=cache/tmp.name
        part=target.with_suffix('.tif.part')
        if target.exists() or part.exists():return
        log(time.ctime(),'Prefetching',code)
        get(BASE+key,tmp,size)
        if not part.exists() and not (out/(code+'.sqlite')).exists():
            try:
                os.link(tmp,target)
                log(time.ctime(),'Staged',code,size)
            except FileExistsError:pass
        tmp.unlink()
    with (cache/'lock').open('rb') as owner, ThreadPoolExecutor(max_workers=2) as pool:
        jobs={}
        while True:
            try:fcntl.flock(owner,fcntl.LOCK_EX|fcntl.LOCK_NB)
            except BlockingIOError:pass
            else:return
            for code,future in list(jobs.items()):
                if future.done():
                    future.result()
                    del jobs[code]
            window=list(itertools.islice(pending(plan),5))
            if len(window)<2:return
            for row in window[1:]:
                code=row[0]
                if len(jobs)>=2:break
                if code not in jobs and not any((cache/(code+s)).exists() for s in ('.tif','.tif.part')):
                    jobs[code]=pool.submit(offer,row)
            time.sleep(5)

def publish(row,file):
    code,x,y,_,_=row
    target=out/(code+'.sqlite')
    guard()
    start=time.monotonic()
    convert(file,target,code,x,y)
    log(time.ctime(),'Converted',code,'in',round(time.monotonic()-start,1),'seconds')
    file.unlink()
    return target.stat().st_size

def pipeline(rows):
    from collections import deque
    from concurrent.futures import wait,FIRST_COMPLETED
    todo=deque(rows)
    ready=deque()
    transfers={}
    conversions={}
    previous=None
    failures=[]
    # During a full USB build, maps and catalog imports share the same drive.
    capacity=(2,1) if os.getenv('FIELD_SHARED_USB')=='1' else (6,2)
    with ThreadPoolExecutor(max_workers=capacity[0]) as network, ThreadPoolExecutor(max_workers=capacity[1]) as images:
        while todo or ready or transfers or conversions:
            level=pressure_level()
            # Only confirmed critical pressure stops new jobs. Keep the
            # previous state on a failed reading.
            limits=(0,0) if level=='4' else capacity if level in ('1','2') else previous or capacity
            if limits!=previous:
                log(time.ctime(),'Satellite limits',*limits,'VM level',level)
                previous=limits
            fetch,encode=limits
            while ready and len(conversions)<encode:
                row,file=ready.popleft()
                conversions[images.submit(publish,row,file)]=row
            # Bound all inflight TIFFs, including completed downloads awaiting conversion.
            while todo and len(transfers)<fetch and len(ready)+len(transfers)+len(conversions)<sum(capacity):
                row=todo.popleft()
                transfers[network.submit(download,row)]=row
            active=list(transfers)+list(conversions)
            if not active:
                time.sleep(5)
                continue
            for future in wait(active,timeout=5,return_when=FIRST_COMPLETED).done:
                if future in conversions:
                    row=conversions.pop(future)
                    yield row[0],future.result()
                else:
                    row=transfers.pop(future)
                    try:ready.append((row,future.result()))
                    except subprocess.CalledProcessError:
                        failures.append(row[0])
                        log('Download failed',row[0])
                        if len(failures)>=3:raise
    if failures:raise RuntimeError('Rerun to retry '+str(failures))

def build(manifest):
    plan=manifest['tiles']
    remaining=list(pending(plan))
    done=len(plan)-len(remaining)
    log('Starting',done,'of',len(plan))
    for code,size in pipeline(remaining):
        done+=1
        log(time.ctime(),'Published',code,size,done,'of',len(plan))
    (out/'coverage.json').write_text(json.dumps({'published':done,'sourceGaps':manifest['sourceGaps']}))
    log('Complete',done,'source gaps',manifest['sourceGaps'])

if __name__=='__main__':setup()
