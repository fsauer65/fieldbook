"""Paired, offline benchmark for interior cells of a four-band NAIP GeoTIFF."""
import argparse, json, math, os, runpy, statistics, sys, tempfile, time
from pathlib import Path

parser=argparse.ArgumentParser(description=__doc__)
parser.add_argument('source',type=Path)
parser.add_argument('--backend',choices=['cpu','metal','both'],default='both')
parser.add_argument('--rounds',type=int,default=6)
parser.add_argument('--mlx',default='.build/metal')
parser.add_argument('--bulk',default='runtime/bulk')
args=parser.parse_args()
os.nice(15)
sys.path.insert(0,args.bulk)
worker=runpy.run_path(str(Path(__file__).with_name('naip-bulk.py')))
rio,np=worker['rasterio'],worker['np']
from rasterio.warp import transform,transform_bounds
from rasterio.windows import Window
sys.path.append(args.mlx)
import mlx.core as mx
if not mx.metal.is_available():raise RuntimeError('Apple Metal required')
mx.set_default_device(mx.gpu)
mx.set_memory_limit(96*2**20)
mx.set_cache_limit(4*2**20)
# CPU projects a sparse mesh to source pixel coordinates. Metal interpolates
# coordinates and applies separable bilinear weights to all four channels.
kernel=mx.fast.metal_kernel(name='fieldbook_resample',input_names=['src','mesh','params'],output_names=['out'],source="""
 uint x=thread_position_in_grid.x, y=thread_position_in_grid.y;
 uint i=(y/96)*17+x/96;
 float fx=float(x%96)/96.f, fy=float(y%96)/96.f;
 float p[2];
 for(uint k=0;k<2;k++){
   uint j=2*i+k;
   p[k]=mix(mix(mesh[j],mesh[j+2],fx),mix(mesh[j+34],mesh[j+36],fx),fy);
 }
 int ix=int(floor(p[0])), iy=int(floor(p[1]));
 float4 rgbn=0.f;
 float sum=0.f;
 for(int v=iy-1;v<=iy+2;v++){
  float wy=max(0.f,1.f-abs(p[1]-float(v))*params[1]);
  for(int u=ix-1;u<=ix+2;u++){
   float weight=wy*max(0.f,1.f-abs(p[0]-float(u))*params[0]);
   int a=v*int(params[2])+u, size=int(params[3]);
   rgbn+=weight*float4(src[a],src[a+size],src[a+size*2],src[a+size*3]);
   sum+=weight;
  }
 }
 uint pos=y*1536+x, plane=1536*1536;
 for(uint k=0;k<4;k++)out[pos+(k==3?4:k)*plane]=uchar(clamp(round(rgbn[k]/sum),0.f,255.f));
 out[pos+3*plane]=255;
""")

def metal(src,x,y):
    # Coordinates of pixel centers, with one extra mesh point for interpolation.
    t=(np.arange(17)*96+.5)/1536
    lon,lat=np.meshgrid((x+t)/100,(y+1-t)/100)
    a,b=transform('EPSG:4326',src.crs,lon.ravel(),lat.ravel())
    c,r=(~src.transform)*(np.array(a),np.array(b))
    mesh=np.stack([c-.5,r-.5],axis=-1).reshape(17,17,2)
    origin=np.floor(mesh.min((0,1))).astype(int)-2
    end=np.ceil(mesh.max((0,1))).astype(int)+3
    if min(origin)<0 or end[0]>src.width or end[1]>src.height:raise ValueError('Outside source')
    w,h=end-origin
    scale=np.maximum(1,np.abs(mesh[-1,-1]-mesh[0,0])/1536)
    if max(scale)>2:raise ValueError('Benchmark expects 60 cm imagery')
    pixels=src.read([1,2,3,4],window=Window(*origin,w,h))
    inputs=[mx.array(pixels),mx.array((mesh-origin).astype('float32')),
            mx.array([float(1/scale[0]),float(1/scale[1]),float(w),float(w*h)],dtype=mx.float32)]
    out=kernel(inputs=inputs,grid=(1536,1536,1),threadgroup=(16,16,1),
               output_shapes=[(5,1536,1536)],output_dtypes=[mx.uint8])[0]
    mx.eval(out)
    return np.array(out)

def trial(src,cell,backend,root):
    x,y=cell
    name=f'{x}_{y}.jpg'
    worker['guard'](root)
    mx.reset_peak_memory()
    t=time.perf_counter()
    cpu=time.process_time()
    pixels=metal(src,x,y) if backend=='metal' else worker['warp'](src,x,y,True)[0]
    split=time.perf_counter()
    if not worker['encode'](pixels,True,root/(name+'.png'),root,root,name):
        raise ValueError('Source gap in test cell')
    stop=time.perf_counter()
    stats=dict(backend=backend,cell=cell,warp_ms=round(1000*(split-t),2),encode_ms=round(1000*(stop-split),2),
               total_ms=round(1000*(stop-t),2),cpu_ms=round(1000*(time.process_time()-cpu),2),
               rss_high_mib=worker['peak_mib'](),mlx_peak_mib=round(mx.get_peak_memory()/2**20,2))
    return stats,pixels

with tempfile.TemporaryDirectory() as tmp,rio.Env(GDAL_CACHEMAX=16*2**20),rio.open(args.source,driver='GTiff') as src:
    if src.count!=4 or src.colorinterp[-1]==rio.enums.ColorInterp.alpha:raise ValueError('Expected RGB + NIR')
    w,s,e,n=transform_bounds(src.crs,'EPSG:4326',*src.bounds)
    cells=[(x,y) for x in range(math.ceil(100*w+.1),math.floor(100*e-.1))
                 for y in range(math.ceil(100*s+.1),math.floor(100*n-.1))]
    root=Path(tmp)
    if len(cells)<2:raise ValueError('No interior cells')
    backends=('cpu','metal') if args.backend=='both' else (args.backend,)
    for backend in backends:
        print(json.dumps({'warmup':trial(src,cells[0],backend,root)[0]}),flush=True)
    rows=[]
    for i in range(args.rounds):
        cell=cells[1+(i*(len(cells)-1)//args.rounds)%(len(cells)-1)]
        images={}
        for backend in (backends if i%2==0 else backends[::-1]):
            stats,images[backend]=trial(src,cell,backend,root)
            rows.append(stats)
            print(json.dumps(stats),flush=True)
        if len(backends)==1:
            del images
            mx.clear_cache()
            time.sleep(.5)
            continue
        errors=[]
        for k in (0,1,2,4):
            diff=np.abs(images['cpu'][k].astype('int16')-images['metal'][k])
            errors.append([round(float(diff.mean()),3),int(np.percentile(diff,99)),int(diff.max())])
        print(json.dumps({'cell':cell,'mae_p99_max':errors}),flush=True)
        del images,diff
        mx.clear_cache()
        time.sleep(.5)
    for backend in backends:
        print(json.dumps({'median':backend,**{k:statistics.median(r[k] for r in rows if r['backend']==backend)
              for k in ('warp_ms','encode_ms','total_ms','cpu_ms','mlx_peak_mib')}}))
