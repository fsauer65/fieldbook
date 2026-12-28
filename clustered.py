"""Immutable IVF sidecar. Rows are original vector offsets, never archive IDs."""
import json, os, tempfile
from pathlib import Path
if __name__=='__main__':
    import sys
    sys.path[:0]=[str(Path(__file__).resolve().parent),str(Path(__file__).resolve().parent/'scripts')]
    from guard import enter
    enter('clusters')
from embedding import np

VERSION=1
RECORD=np.dtype([('bits','u1',48),('row','<u4')])

def unit(x):
    x=x.astype('f4')
    return x/np.maximum(np.linalg.norm(x,axis=1,keepdims=True),1e-9)

def build(folder):
    state=json.loads((folder/'state.json').read_text())
    n=state['count']
    if n<100000:return
    k=min(4096,max(128,round(n/2048)))
    rng=np.random.default_rng(97)
    picks=rng.choice(n,min(n,k*16),replace=False)
    raw=np.empty((len(picks),384),'i1')
    with (folder/'vectors').open('rb') as src:
        for i in np.argsort(picks):
            src.seek(int(picks[i])*384)
            raw[i]=np.frombuffer(src.read(384),'i1')
    sample=unit(raw)
    del raw
    centers=sample[:k].copy()
    def nearest(x):return (x@centers.T).argmax(axis=1)
    for _ in range(8):
        sums=np.zeros_like(centers)
        for i in range(0,len(sample),1024):
            chunk=sample[i:i+1024]
            np.add.at(sums,nearest(chunk),chunk)
        used=np.any(sums,axis=1)
        centers[used]=unit(sums[used])
    del sample,chunk,sums
    # Reuse complete blocks after a memory-pressure restart. Include the
    # trained centers in the signature so a different BLAS cannot mix labels.
    import hashlib
    key=hashlib.sha256(json.dumps([VERSION,state,k],sort_keys=True).encode()+centers.tobytes()).hexdigest()
    checkpoint=folder/('.assign-'+key)
    labels=np.empty(n,'<u2')
    start=0
    if checkpoint.is_file():
        start=min(n,checkpoint.stat().st_size//(2*65536)*65536)
        labels[:start]=np.fromfile(checkpoint,'<u2',start)
        if np.any(labels[:start]>=k):start=0
    with (folder/'vectors').open('rb') as src:
        src.seek(start*384)
        for i in range(start,n,1024):
            size=min(1024,n-i)
            data=np.fromfile(src,'i1',size*384).reshape(size,384)
            labels[i:i+size]=nearest(unit(data))
            if (i+size)%65536==0:
                with checkpoint.open('ab') as saved:
                    saved.truncate((i+size-65536)*2)
                    labels[i+size-65536:i+size].tofile(saved)
                print('Assigned',i+size,'of',n,flush=True)
    ends=np.bincount(labels,minlength=k).cumsum(dtype='<i8')
    header=json.dumps([VERSION,state,k],sort_keys=True).encode()
    with tempfile.TemporaryDirectory(dir=folder) as tmp:
        path=Path(tmp)/'clusters'
        with path.open('wb') as f:
            f.write(len(header).to_bytes(4,'little'))
            f.write(header)
            centers.astype('<f4').tofile(f)
            ends.tofile(f)
            # Partition into bounded buckets before sorting so full Wikipedia
            # does not need a resident permutation or random signature reads.
            stride=max(1,k//32)
            import contextlib
            with contextlib.ExitStack() as stack:
                parts=[stack.enter_context(tempfile.TemporaryFile(dir=tmp)) for _ in range(0,k,stride)]
                with (folder/'signs').open('rb') as source:
                    for i in range(0,n,65536):
                        size=min(65536,n-i)
                        block=np.empty(size,RECORD)
                        block['row']=np.arange(i,i+size)
                        block['bits']=np.fromfile(source,'u1',size*48).reshape(size,48)
                        bucket=labels[i:i+size]//stride
                        for j in np.unique(bucket):
                            block[bucket==j].tofile(parts[j])
                for part in parts:
                    part.seek(0)
                    block=np.fromfile(part,RECORD)
                    order=np.argsort(labels[block['row']],kind='stable')
                    block[order].tofile(f)
            f.flush()
            os.fsync(f.fileno())
        if state!=json.loads((folder/'state.json').read_text()):
            raise RuntimeError('Source changed while clustering')
        path.replace(folder/'clusters')
        checkpoint.unlink(missing_ok=True)

def candidates(folder,n,q,probes=None):
    with (folder/'clusters').open('rb') as f:
        size=int.from_bytes(f.read(4),'little')
        if not 0<size<=65536:return
        version,state,k=json.loads(f.read(size))
        if version!=VERSION or state['count']!=n or not 1<=k<=4096:return
        if state!=json.loads((folder/'state.json').read_text()):return
        centers=np.fromfile(f,'<f4',k*384).reshape(k,384)
        ends=np.fromfile(f,'<i8',k)
        base=f.tell()
        if len(ends)!=k or ends[-1]!=n or ends[0]<0 or np.any(np.diff(ends)<0):return
        if os.fstat(f.fileno()).st_size!=base+n*RECORD.itemsize:return
        width=probes or int(os.getenv("FIELD_PROBES","0")) or max(48,round(k**.5))
        selected=np.argsort(-(centers@q))[:max(1,width)]
        bits=np.packbits(q>=0)
        best=np.empty(0,'u8')
        for j in sorted(selected):
            start=ends[j-1] if j else 0
            f.seek(base+int(start)*RECORD.itemsize)
            for i in range(start,ends[j],16384):
                block=np.fromfile(f,RECORD,min(16384,ends[j]-i))
                d=np.bitwise_count(block['bits']^bits).sum(axis=1,dtype='u8')
                best=np.concatenate((best,(d<<32)|block['row']))
                if len(best)>2048:best=np.partition(best,2047)[:2048].copy()
        if not len(best):return
        rows=np.sort(best.astype('u4'))
        if rows[-1]<n:return rows

if __name__=='__main__':
    for file in (Path(sys.argv[1])/'Vectors').glob('*/state.json'):
        if len(sys.argv)>2 and file.parent.name!=sys.argv[2]:continue
        n=json.loads(file.read_text())['count']
        if n>=100000 and (file.parent/'clusters').exists():
            try:
                if candidates(file.parent,n,np.ones(384,'f4')) is not None:continue
            except (ValueError,OSError,IndexError,KeyError,TypeError):pass
        build(file.parent)
