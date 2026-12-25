"""Paired, guarded encoder replay from a committed Wikipedia index."""
import sys,json,time,gc
from pathlib import Path
sys.path[:0]=[str(Path(__file__).resolve().parent),str(Path(__file__).resolve().parents[1])]
import guard
guard.enter('batch-benchmark')
from embedding import np,libzim,lead
from metal import mx,encoder
root=Path(sys.argv[1])
p=next(root.glob('wikipedia_en_all*.zim'))
folder=root/'Vectors'/p.name
state=json.loads((folder/'state.json').read_text())
z=libzim.reader.Archive(str(p))
assert str(z.uuid)==state['uid']
n=2048
ids=np.fromfile(folder/'ids','<u4',n,offset=4*(state['count']-n))
assert len(ids)==n
items=[]
for idx in ids:
    e=z.get_entry_by_id(int(idx))
    items.append(e.title+' — '+lead(e))
del e,z
items=[x for i in range(0,n,128) for x in sorted(items[i:i+128],key=len)]
base=None
for width in (8,16,16,8):
    if guard.check():raise SystemExit('Preflight failed')
    mx.clear_cache()
    mx.reset_peak_memory()
    fn=encoder(256*1024**2,width)
    fn(items[:width])
    start=time.monotonic()
    result=np.concatenate([fn(items[i:i+width]) for i in range(0,n,width)])
    seconds=time.monotonic()-start
    assert np.allclose(np.linalg.norm(result,axis=1),1,atol=.001)
    if base is None:base=result
    sims=(result*base).sum(axis=1)
    print(json.dumps(dict(batch=width,rows=n,seconds=seconds,rate=n/seconds,
        min_cosine=float(sims.min()),mean_cosine=float(sims.mean()),**fn.metrics())),flush=True)
    del fn,result
    gc.collect()
