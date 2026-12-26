"""Compare encoder speeds on identical practical archive passages, without writing indexes."""
import sys, time, gc, re
from pathlib import Path
sys.path[:0]=[str(Path(__file__).resolve().parent),str(Path(__file__).resolve().parents[1])]
from guard import enter
enter('batch-benchmark')
from embedding import encoder,read,libzim,np
from metal import encoder as gpu
texts=[]
for path in sys.argv[1:]:
    archive=libzim.reader.Archive(path)
    start=len(texts)
    for i in range(archive.entry_count):
        e=archive.get_entry_by_id(i)
        if e.is_redirect or ('.stackexchange.' in path and not re.match(r'^questions/[0-9]+/',e.path)):continue
        texts.extend(e.title+' — '+p for p in read(archive,e.path) if len(p)>=45)
        if len(texts)>=start+128:break
    texts=texts[:start+128]
    print(Path(path).name,len(texts)-start,flush=True)
assert texts
groups=[sorted(texts[i:i+128],key=len) for i in range(0,len(texts),128)]
base=None
for name,width in [('CPU2',8),('CPU6',8),('Metal',8),('Metal',16)]:
    fn=gpu(256*1024**2,width) if name=='Metal' else encoder(int(name[-1]))
    fn(groups[0][:width])
    start=time.monotonic()
    x=np.concatenate([fn(group[i:i+width]) for group in groups for i in range(0,len(group),width)])
    elapsed=time.monotonic()-start
    if base is None:base=x
    sim=(base*x).sum(1)
    print(name,width,round(len(x)/elapsed,2),'vectors/s, cosine mean/min',sim.mean(),sim.min(),getattr(fn,'metrics',lambda:{})(),flush=True)
    del fn
    gc.collect()
