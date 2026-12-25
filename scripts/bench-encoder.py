if __name__=='__main__':
    import sys
    from pathlib import Path
    sys.path.insert(0,str(Path(__file__).resolve().parent))
    from guard import enter
    enter('bench')
import argparse,time,gc
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from embedding import libzim,lead,np,encoder,Tokenizer,ROOT
from guard import check
p=argparse.ArgumentParser()
p.add_argument('archive',type=Path)
p.add_argument('--gpu-mib',type=int,default=256)
p.add_argument('--pipeline',action='store_true')
p.add_argument('--cpu-only',action='store_true')
p.add_argument('--gpu-first',action='store_true')
args=p.parse_args()
if not 128<=args.gpu_mib<=256:p.error('GPU budget must be 128 to 256 MiB')
budget=args.gpu_mib*1024**2
if args.pipeline:
    if args.cpu_only:p.error("Pipeline comparison requires both processors")
    import tempfile,json
    from vectors import generate
    with tempfile.TemporaryDirectory() as tmp:
        results=[]
        for name in (['gpu','cpu'] if args.gpu_first else ['cpu','gpu']):
            if check():raise SystemExit('Pressure check failed')
            if name=='cpu':fn=encoder(2)
            else:
                from metal import encoder as metal,mx
                fn=metal(budget)
            out=Path(tmp)/name
            out.mkdir()
            dest=out/args.archive.name
            start=time.monotonic()
            generate(args.archive,out,fn,2500)
            seconds=time.monotonic()-start
            vectors=np.fromfile(dest/'vectors',dtype='i1').reshape(-1,384).astype(np.float32)
            results.append(vectors/np.linalg.norm(vectors,axis=1,keepdims=True))
            print(name,seconds,len(vectors)/seconds,'vectors/s',flush=True)
            del fn
            gc.collect()
        assert (Path(tmp)/'gpu'/args.archive.name/'ids').read_bytes()==(Path(tmp)/'cpu'/args.archive.name/'ids').read_bytes()
        a,b=results
        sim=(a*b).sum(1)
        print('peak MiB',mx.get_peak_memory()/2**20,'cosine',sim.min(),sim.mean(),'top1',np.mean((a@b.T).argmax(1)==np.arange(len(a))))
    raise SystemExit()
z=libzim.reader.Archive(str(args.archive))
tok=Tokenizer.from_file(str(ROOT/'tokenizer.json'))
samples=[]
for i in range(9000000,min(9002000,z.entry_count)):
    e=z.get_entry_by_id(i)
    if e.is_redirect:continue
    s=lead(e)
    text=e.title+' — '+s
    if s and len(tok.encode(text).ids)<=128:samples.append(text)
    if len(samples)==48:break
if len(samples)!=48:raise SystemExit('Need English Wikipedia Maxi')
samples.sort(key=len)
del z,e,tok
def run(fn,n,gpu=False):
    fn(samples[:1])
    parts=[]
    elapsed=0
    for i in range(0,len(samples),n):
        if gpu and mx.get_peak_memory()>budget:raise SystemExit('GPU budget exceeded')
        start=time.monotonic()
        parts.append(fn(samples[i:i+n]))
        elapsed+=time.monotonic()-start
    print(n,round(len(samples)/elapsed,2),'summaries/s',flush=True)
    return np.concatenate(parts)
cpu=encoder(2)
a=run(cpu,4)
run(cpu,8)
del cpu
gc.collect()
if not args.cpu_only:
    if check():raise SystemExit('GPU preflight failed')
    from metal import encoder as metal,mx
    gpu=metal(budget)
    print(mx.device_info()['device_name'],flush=True)
    for batch in [2]:
        if check():raise SystemExit('Pressure check failed')
        b=run(gpu,batch,True)
        sim=(a*b).sum(1)
        print('Peak MiB',mx.get_peak_memory()/2**20,'cosine min/mean',sim.min(),sim.mean(),'self retrieval',(a@b.T).argmax(1).tolist()==list(range(len(a))),flush=True)
        if mx.get_peak_memory()>budget:raise SystemExit('Budget exceeded')
