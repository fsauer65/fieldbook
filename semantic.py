"""Shortlist large archives by bit agreement, then rerank by cosine similarity."""
import sys,json
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parent))
from embedding import np,encoder,MODEL,libzim,lead,read,sqlite_id

def shortlist(folder,n,q):
    if n<100000:return np.arange(n)
    bits=np.packbits(q>=0)
    signs=np.memmap(folder/'signs',dtype='u1',mode='r',shape=(n,48))
    candidates=[]
    for start in range(0,n,65536):
        distance=np.bitwise_count(signs[start:start+65536]^bits).sum(axis=1,dtype=np.uint16)
        k=min(2048,len(distance))
        ids=np.argpartition(distance,k-1)[:k]
        candidates.extend(zip(distance[ids].tolist(),(ids+start).tolist()))
        candidates=sorted(candidates)[:2048]
    return np.array(sorted(i for _,i in sorted(candidates)[:2048]))

def top(folder,n,q):
    matrix=np.memmap(folder/'vectors',dtype='i1',mode='r',shape=(n,384))
    practical=folder.name.endswith('.zim') and not folder.name.startswith('wikipedia_')
    ids=np.memmap(folder/'ids',dtype='<u8' if practical else '<u4',mode='r',shape=n)
    picks=shortlist(folder,n,q)
    pairs=[]
    for offset in range(0,len(picks),4096):
        index=picks[offset:offset+4096]
        v=matrix[index].astype(np.float32)
        scores=(v@q)/np.maximum(np.linalg.norm(v,axis=1),1e-8)
        for i in np.argsort(scores)[-8:]:
            pairs.append((float(scores[i]),int(ids[index[i]])))
    return sorted(pairs,reverse=True)[:8]

def search(root,query):
    q=encoder(2)(['Represent this sentence for searching relevant passages: '+query])[0]
    matches=[]
    archives={}
    for path in (root/'Vectors').glob('*/state.json'):
        s=json.loads(path.read_text())
        name=path.parent.name
        if s['model']!=MODEL or s['source']!=name or not s['count']:continue
        if name.endswith('.sqlite'):
            p=Path('runtime/library')/name
            if not p.exists():p=root/'Indexed'/name
            if not p.is_file() or sqlite_id(p)!=s['uid']:continue
        elif name.endswith('.zim') and (root/name).is_file():
            z=libzim.reader.Archive(str(root/name))
            if str(z.uuid)!=s['uid']:continue
            archives[name]=z
        else:continue
        for score,i in top(path.parent,s['count'],q):
            matches.append((score,name,i))
    hits=[]
    for score,name,i in sorted(matches,reverse=True)[:15]:
        if score<0.48:continue
        if name in archives:
            z=archives[name]
            if name.startswith('wikipedia_'):
                entry=z.get_entry_by_id(i)
                body,para=lead(entry),-1
            else:
                entry=z.get_entry_by_id(i>>32)
                para=i&0xffffffff
                body=read(z,entry.path)[para]
            hits.append(dict(title=entry.title,doc=[name,entry.path],body=body,para=para,similarity=score))
        else:hits.append(dict(collection=name,row=i,similarity=score))
    return hits

if __name__=='__main__':
    print(json.dumps(search(Path(sys.argv[1]),json.load(sys.stdin)['q'])))
