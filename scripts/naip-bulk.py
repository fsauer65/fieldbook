"""Fieldbook's NAIP worker. Publish complete JPEGs and transparent edges outside the requested area."""
import hashlib, zipfile, io
import json, math, os, sys, subprocess, tempfile, time, shutil, re, signal
from datetime import date
from threading import Lock,get_ident,Thread,Event
from pathlib import Path
from concurrent.futures import ThreadPoolExecutor, wait, FIRST_COMPLETED
from urllib.parse import urlencode

sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'runtime/bulk'))
os.environ.update(OPENBLAS_NUM_THREADS='1',GDAL_NUM_THREADS='1',GDAL_PAM_ENABLED='NO')
import numpy as np
import rasterio
from rasterio.vrt import WarpedVRT
from rasterio.transform import from_bounds
from rasterio.enums import Resampling
from PIL import Image

progress_lock=Lock()
def report(**fields):
    with progress_lock:print(json.dumps(fields),flush=True)

def intersections(box,cells):
    # Scan at most one source footprint, regardless of selection size.
    w,s,e,n=box
    for y in range(math.floor(100*s),math.ceil(100*n)):
        for x in range(math.floor(100*w),math.ceil(100*e)):
            if (x,y) in cells:yield x,y

def catalog(cells):
    # One vintage per quarter quad. Query earlier years for gaps in rolling coverage.
    pending=set(cells)
    scenes={}
    year=date.today().year
    for latest in range(year,year-10,-2):
        if not pending:break
        xs,ys=zip(*pending)
        bounds=[min(xs)/100,min(ys)/100,(max(xs)+1)/100,(max(ys)+1)/100]
        query=dict(collections='naip',bbox=','.join(map(str,bounds)),limit=500,
                   datetime=f'{latest-1}-01-01/{latest}-12-31')
        while True:
            url='https://planetarycomputer.microsoft.com/api/stac/v1/search?'+urlencode(query)
            data=json.loads(subprocess.check_output([('curl.exe' if os.name=='nt' else '/usr/bin/curl'),'-fsS','--retry','2','--max-time','60',url]))
            for item in data['features']:
                href=item['assets']['image']['href']
                if not re.fullmatch(r'https://[a-z0-9]+\.blob\.core\.windows\.net/naip/[A-Za-z0-9_./-]+\.tif',href) or '..' in href:continue
                key=item['id'].lower().split('_')
                key=tuple(key[:4])
                box=item['bbox']
                stamp=item['properties']['datetime']
                if key not in scenes or stamp>scenes[key][0]:
                    bands=item['assets']['image'].get('eo:bands',[])
                    nir=len(bands)>3 and bands[3].get('common_name')=='nir'
                    scenes[key]=(stamp,href,(box,nir))
            more=next((l for l in data['links'] if l['rel']=='next'),None)
            if not more:break
            from urllib.parse import urlsplit,parse_qs
            token=parse_qs(urlsplit(more['href']).query).get('token',[''])[0]
            if not token or query.get('token')==token:break
            query['token']=token
        for _,_,(box,_) in scenes.values():
            w,s,e,n=box
            for x,y in intersections(box,pending):
                if 100*w<=x+.5<=100*e and 100*s<=y+.5<=100*n:
                    pending.remove((x,y))
    return sorted((v for v in scenes.values() if next(intersections(v[2][0],cells),None)),
                  key=lambda v:(v[2][0][1],v[2][0][0]))

def peak_mib():
    if os.name=='nt':
        import ctypes
        counters=(ctypes.c_size_t*12)()
        size=ctypes.sizeof(counters)
        if not ctypes.windll.psapi.GetProcessMemoryInfo(ctypes.c_void_p(-1),counters,size):
            raise ctypes.WinError()
        return round(counters[1]/2**20,1)
    import resource
    return round(resource.getrusage(resource.RUSAGE_SELF).ru_maxrss/(2**20 if sys.platform=='darwin' else 1024),1)

def resident_mib():
    if sys.platform!='darwin':return peak_mib()
    import ctypes as c
    lib=c.CDLL(None)
    task=c.c_uint.in_dll(lib,'mach_task_self_')
    data=(c.c_uint64*6)()
    count=c.c_uint(12)  # MACH_TASK_BASIC_INFO, in 32-bit words
    if lib.task_info(task,20,c.byref(data),c.byref(count))!=0:return peak_mib()
    return round(data[1]/2**20,1)

class TileSample:
    def __enter__(self):
        self.stop=Event()
        self.peak=resident_mib()
        def sample():
            while not self.stop.wait(.02):
                self.peak=max(self.peak,resident_mib())
        self.thread=Thread(target=sample,daemon=True)
        self.thread.start()
        return self
    def __exit__(self,*exc):
        self.stop.set()
        self.thread.join()
        self.peak=max(self.peak,resident_mib())

def guard(folder):
    if shutil.disk_usage(folder).free<10*2**30:raise OSError('Low disk space')
    begin=None
    while sys.platform=='darwin' and subprocess.check_output(['/usr/sbin/sysctl','-n','kern.memorystatus_vm_pressure_level']).strip()!=b'1':
        if begin is None:
            begin=time.monotonic()
            report(metric={'stage':'pause','lane':str(get_ident())})
        time.sleep(15)
    if begin is not None:
        report(metric={'stage':'resume','lane':str(get_ident()),'seconds':time.monotonic()-begin})

def fetch(url,path):
    guard(path.parent)
    started=time.monotonic()
    subprocess.run([('curl.exe' if os.name=='nt' else '/usr/bin/curl'),'-fsS','--connect-timeout','20','--speed-limit','10000','--speed-time','90',
                    '--max-time','1200','--retry','2','--max-filesize','3000000000','-o',str(path),url],check=True)
    report(metric={'stage':'transfer','bytes':path.stat().st_size,'seconds':time.monotonic()-started})
    return path

def convert(src,cell,scratch,root,nir=False):
    x,y=cell
    name=f'{x}_{y}.jpg'
    fragment=scratch/(name+'.png')
    start=time.monotonic()
    with TileSample() as sample:
        pixels,nir=warp(src,x,y,nir)
        middle=time.monotonic()
        saved=encode(pixels,nir,fragment,scratch,root,name)
    report(metric={'stage':'conversion','warp':middle-start,'encode':time.monotonic()-middle,
                   'peakMiB':peak_mib(),'tileMiB':sample.peak,'complete':saved})
    return saved

def warp(src,x,y,nir):
    transform=from_bounds(x/100,y/100,(x+1)/100,(y+1)/100,1536,1536)
    with WarpedVRT(src,crs='EPSG:4326',transform=transform,width=1536,height=1536,
                   resampling=Resampling.bilinear,warp_mem_limit=12,add_alpha=rasterio.enums.ColorInterp.alpha not in src.colorinterp) as view:
        nir=nir and src.count==4 and view.count==5
        pixels=view.read([1,2,3,view.count]+([4] if nir else []))
    return pixels,nir

def encode(pixels,nir,fragment,scratch,root,name):
    if not pixels[3].any():return False
    rgba=Image.fromarray(np.moveaxis(pixels[:4],0,-1))
    edge=scratch/(name+'.nir.png')
    if nir:
        band=Image.fromarray(pixels[4])
        band.putalpha(rgba.getchannel('A'))
        if edge.exists():
            with Image.open(edge) as prior:band.paste(prior,mask=prior.getchannel('A'))
    if fragment.exists():
        with Image.open(fragment) as prior:rgba.alpha_composite(prior)
    if rgba.getchannel('A').getextrema()[0]!=255:
        rgba.save(fragment,compress_level=1)
        if nir:band.save(edge,compress_level=1)
        return False
    fragment.unlink(missing_ok=True)
    edge.unlink(missing_ok=True)
    if nir and band.getchannel('A').getextrema()[0]==255:
        folder=root/'NIR'
        folder.mkdir(exist_ok=True)
        part=folder/('.'+name+'.part')
        band.getchannel('L').save(part,'JPEG',quality=90)
        part.replace(folder/name)
    temp=root/('.'+name+'.part')
    rgba.convert('RGB').save(temp,'JPEG',quality=90)
    with Image.open(temp) as im:
        im.verify()
    temp.replace(root/name)
    return True

def pipeline(scenes,scratch,transfer=fetch):
    # Only the two outstanding sources and the one being converted can be on disk.
    todo=iter(enumerate(scenes))
    pending={}
    width,successes,failures=2,0,0
    def refill():
        while len(pending)<width:
            item=next(todo,None)
            if item is None:break
            index,(stamp,url,box)=item
            target=scratch/f'{index}.tif'
            pending[pool.submit(transfer,url,target)]=(stamp,box,target)
    with ThreadPoolExecutor(2) as pool:
        refill()
        while pending:
            report(lanes=width)
            future=next(iter(wait(pending,return_when=FIRST_COMPLETED).done))
            stamp,box,target=pending.pop(future)
            try:
                future.result()
            except subprocess.CalledProcessError as ex:
                target.unlink(missing_ok=True)
                width,successes=1,0
                failures+=1
                report(error=f'Bulk transfer failed · curl {ex.returncode}',lanes=width)
                if failures>=3:return
                refill()
                continue
            failures=0
            successes+=1
            if successes>=3:width=2
            refill()
            try:yield stamp,box,target
            finally:target.unlink(missing_ok=True)

def checkpoint(root,cell):
    return root/'.partials'/f'{cell[0]}_{cell[1]}.zip'

def pieces(scratch,cell):
    stem=f'{cell[0]}_{cell[1]}.jpg'
    return [scratch/(stem+suffix) for suffix in ('.png','.nir.png')]

def save_partial(root,scratch,cell,sources):
    dest=checkpoint(root,cell)
    dest.parent.mkdir(exist_ok=True)
    temp=dest.with_suffix('.tmp')
    with zipfile.ZipFile(temp,'w') as archive:
        for part in pieces(scratch,cell):
            if part.exists():archive.write(part,part.name)
        archive.writestr('sources.json',json.dumps(sorted(sources)))
    temp.replace(dest)

def restore_partial(root,scratch,cell,available):
    dest=checkpoint(root,cell)
    if not dest.exists():return set()
    paths=pieces(scratch,cell)
    try:
        with zipfile.ZipFile(dest) as archive:
            def read(name,limit):
                if archive.getinfo(name).file_size>limit:raise ValueError('Oversized checkpoint')
                return archive.read(name)
            sources=set(json.loads(read('sources.json',65536)))
            if not sources<=available:return set()
            for path,mode in zip(paths,('RGBA','LA')):
                if mode=='LA' and path.name not in archive.namelist():continue
                data=read(path.name,16*1024**2)
                with Image.open(io.BytesIO(data)) as im:
                    if im.size!=(1536,1536) or im.mode!=mode:raise ValueError('Invalid fragment')
                    im.load()
                path.write_bytes(data)
            return sources
    except (KeyError,ValueError,TypeError,OSError,zipfile.BadZipFile,EOFError,RuntimeError):
        for path in paths:path.unlink(missing_ok=True)
        return set()

def resume_plan(root,scratch,cells,scenes):
    available={}
    keyed=[]
    for scene in scenes:
        stamp,url,(box,nir)=scene
        key=hashlib.sha256(json.dumps([stamp,url.split('?')[0],nir]).encode()).hexdigest()
        keyed.append((key,scene))
        for cell in intersections(box,cells):available.setdefault(cell,set()).add(key)
    seen={c:restore_partial(root,scratch,c,keys) for c,keys in available.items()}
    todo=[(key,scene) for key,scene in keyed
          if any(key not in seen[c] for c in intersections(scene[2][0],cells))]
    return seen,todo

def extras(root,src,box,nir,selection,scratch):
    # Run only for photos already fetched for the requested grid. Never feed the
    # extra footprint into catalog(), retries or the completion denominator.
    west,south,east,north=selection
    w,s,e,n=box
    if not (0<e-w<.25 and 0<n-s<.25):return
    for y in range(math.floor(s*100),math.ceil(n*100)):
        for x in range(math.floor(w*100),math.ceil(e*100)):
            if west<=x<east and south<=y<north:continue
            name=f'{x}_{y}.jpg'
            if (root/name).exists() or any((root/f'{x-i}_{y-j}.2x2.jpg').exists()
                                           for i in (0,1) for j in (0,1)):continue
            guard(root)
            pixels,has_nir=warp(src,x,y,nir)
            if not pixels[3].any():continue
            # Merge adjoining edge pixels without counting a partial as a JPEG.
            paths=pieces(scratch,(x,y))
            edges=[root/f'{x}_{y}.png',root/'NIR'/f'{x}_{y}.png']
            for path,edge in zip(paths,edges):
                if edge.exists():shutil.copyfile(edge,path)
                else:path.unlink(missing_ok=True)
            full=encode(pixels,has_nir,paths[0],scratch,root,name)
            for path,edge in zip(paths,edges):
                if full:
                    if edge.with_suffix('.jpg').exists():edge.unlink(missing_ok=True)
                elif path.exists():
                    edge.parent.mkdir(exist_ok=True)
                    tmp=edge.with_suffix('.png.part')
                    shutil.copyfile(path,tmp)
                    tmp.replace(edge)
                    path.unlink()
                for level in ('128','512'):
                    (edge.parent/'.previews'/level/edge.name).unlink(missing_ok=True)
            report(extra=[x,y])

def build(root,cells,selection=None):
    report(progress='Finding USDA aerial imagery on Microsoft Planetary Computer…')
    remaining=set(cells)
    scenes=catalog(remaining)
    with tempfile.TemporaryDirectory(prefix='Fieldbook-NAIP-') as tmp, rasterio.Env(GDAL_CACHEMAX=16*2**20):
        scratch=Path(tmp)
        if not scenes:return
        seen,todo=resume_plan(root,scratch,remaining,scenes)
        scenes=[scene for _,scene in todo]
        report(progress=f'Downloading {len(scenes)} source photos')
        for i,(stamp,(box,nir),source) in enumerate(pipeline(scenes,scratch),1):
            report(progress=f'Processing photo {i} of {len(scenes)} · {stamp[:10]}')
            guard(root)
            key=todo[int(source.stem)][0]
            try:
                with rasterio.open(source,driver='GTiff') as src:
                    for j,cell in enumerate(intersections(box,remaining)):
                        if j%8==0:guard(root)
                        if key in seen[cell]:continue
                        if convert(src,cell,scratch,root,nir):
                            remaining.remove(cell)
                            report(saved=cell)
                            checkpoint(root,cell).unlink(missing_ok=True)
                        elif pieces(scratch,cell)[0].exists():
                            seen[cell].add(key)
                            save_partial(root,scratch,cell,seen[cell])
                    if selection:extras(root,src,box,nir,selection,scratch)
            except rasterio.errors.RasterioError:
                report(error='Unreadable source image · retrying missing tiles via USGS')
            if i<len(scenes):report(progress=f'{i} of {len(scenes)} photos processed · downloading')

if __name__=='__main__':
    signal.signal(signal.SIGTERM,lambda *_:sys.exit(0))
    if hasattr(os,'nice'):os.nice(12)
    request=json.load(sys.stdin)
    if isinstance(request,list):request={'cells':request}
    build(Path(sys.argv[1]),[tuple(p) for p in request['cells']],request.get('selection'))
