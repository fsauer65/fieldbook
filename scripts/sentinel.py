"""Stream ESA WorldCover 2021 Sentinel-2 into independent offline RGB pyramids."""
import os, sys, subprocess, time, json, hashlib, shutil, fcntl, io, sqlite3, math, re
import xml.etree.ElementTree as ET
from pathlib import Path
from argparse import ArgumentParser
from concurrent.futures import ThreadPoolExecutor
from regions import CODES
BASE='https://esa-worldcover-s2.s3.eu-central-1.amazonaws.com/'
STATES='https://www2.census.gov/geo/tiger/GENZ2024/shp/cb_2024_us_state_500k.zip'
SHA='3e81cbb6cf5f60d9b01ef3e730afa14d61ce5f784252a0b33a696135e71447bc'
def guard():
    while True:
        if not out.is_dir():raise RuntimeError('Drive disconnected')
        level=subprocess.check_output(['/usr/sbin/sysctl','-n','kern.memorystatus_vm_pressure_level'],text=True).strip()
        if shutil.disk_usage(out).free<reserve*2**30:raise RuntimeError(f'Paused to preserve {reserve} GiB. Resume when space is available.')
        if level=='1' and os.getloadavg()[0]<6:return
        print('Waiting for normal memory pressure and load',flush=True)
        time.sleep(45)
def get(url,path,size=None):
    if path.exists() and (size is None or path.stat().st_size==size):return
    guard()
    tmp=Path(str(path)+'.part')
    if not size or not tmp.exists() or tmp.stat().st_size!=size:
        subprocess.run(['curl','-fsSL','--max-time','1500','--speed-limit','4096','--speed-time','90','--retry','4','--limit-rate','12M',*(['-C','-'] if size else []),'-o',str(tmp),url],check=True)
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
    print(len(plan),'source tiles',sum(t[-1] for t in plan)//10**9,'GB to transfer. Missing at source:',gaps,flush=True)
    return manifest
def setup():
    global out,cache,reserve
    ap=ArgumentParser()
    ap.add_argument('cache',type=Path)
    ap.add_argument('archives',type=Path)
    ap.add_argument('--prefetch',action='store_true',help='Assist an already running sequential builder')
    ap.add_argument('--inventory',action='store_true')
    ap.add_argument('--reserve',type=int,default=80)
    args=ap.parse_args()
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
    tools=cache/'tools'
    os.environ.update(OPENBLAS_NUM_THREADS='1',OMP_NUM_THREADS='1',GDAL_NUM_THREADS='1')
    if not (tools/'rasterio').exists():
        subprocess.run([sys.executable,'-m','pip','install','--only-binary=:all:','--target',str(tools),'rasterio==1.4.3','numpy==2.2.6','Pillow==11.3.0','pyshp==2.3.1','shapely==2.1.2'],check=True)
    sys.path.insert(0,str(tools))
    file=cache/'manifest.json'
    manifest=json.loads(file.read_text()) if file.exists() else inventory()
    if not args.inventory:build(manifest)

def convert(file,target,code,x,y):
    import numpy as np
    import rasterio
    from PIL import Image
    from rasterio.windows import Window
    work=target.with_suffix('.building')
    work.unlink(missing_ok=True)
    db=sqlite3.connect(work)
    try:
        db.execute('pragma journal_mode=OFF')
        db.execute('create table tiles(z integer,x integer,y integer,data blob,primary key(z,x,y)) without rowid')
        # Fixed true-colour curve avoids visible boundaries between adjacent files.
        curve=(255*np.clip((np.arange(65536)-80)/3700,0,1)**.62).astype('uint8')
        with rasterio.Env(GDAL_CACHEMAX=24*1024**2),rasterio.open(file) as src:
            if src.shape!=(12000,12000) or src.tags().get('product_tile')!=code or src.crs.to_epsg()!=4326 or not np.allclose(src.bounds,[x,y,x+1,y+1]):
                raise ValueError('Unexpected grid '+code)
            if 'Band 1: B04' not in src.tags().get('bands',''):raise ValueError('Unexpected RGB order')
            for z in (24,12,6,3):
                step=12000//z
                for j in range(z):
                    guard()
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

def download(row):
    code,_,_,key,size=row
    file=cache/(code+'.tif')
    print(time.ctime(),'Fetching',code,size,flush=True)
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
        print(time.ctime(),'Prefetching',code,flush=True)
        get(BASE+key,tmp,size)
        if not part.exists() and not (out/(code+'.sqlite')).exists():
            try:
                os.link(tmp,target)
                print(time.ctime(),'Staged',code,size,flush=True)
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

def pipeline(rows):
    # At most two transfers plus a single converter. Keep the queue bounded.
    from collections import deque
    it=iter(rows)
    with ThreadPoolExecutor(max_workers=2) as pool:
        queue=deque()
        def submit():
            row=next(it,None)
            if row is not None:queue.append((row,pool.submit(download,row)))
        submit()
        submit()
        while queue:
            row,future=queue.popleft()
            future.exception()  # Free a transfer slot before starting the next download.
            submit()
            yield row,future

def build(manifest):
    plan=manifest['tiles']
    remaining=list(pending(plan))
    done=len(plan)-len(remaining)
    print('Starting',done,'of',len(plan),flush=True)
    failures=[]
    for (code,x,y,key,size),future in pipeline(remaining):
        target=out/(code+'.sqlite')
        try:
            file=future.result()
        except subprocess.CalledProcessError:
            failures.append(code)
            print('Download failed',code,flush=True)
            if len(failures)>=3:raise
            continue
        guard()
        convert(file,target,code,x,y)
        file.unlink()
        done+=1
        print(time.ctime(),'Published',code,target.stat().st_size,done,'of',len(plan),flush=True)
    if failures:raise RuntimeError('Rerun to retry '+str(failures))
    (out/'coverage.json').write_text(json.dumps({'published':done,'sourceGaps':manifest['sourceGaps']}))
    print('Complete',done,'source gaps',manifest['sourceGaps'],flush=True)

if __name__=='__main__':setup()
