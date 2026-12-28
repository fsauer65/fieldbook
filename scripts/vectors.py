if __name__=='__main__':
    import sys
    from pathlib import Path
    sys.path.insert(0,str(Path(__file__).resolve().parent))
    from guard import enter
    enter('vectors')
"""Resumable vector builder. Full builds and user-requested repair downloads."""
import sys,os,re,fcntl,shutil,sqlite3,json
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
if __package__:from .read_ahead import prefetch
else:from read_ahead import prefetch
from embedding import np,MODEL,libzim,encoder,lead,read,sqlite_id

def practical_page(name,path):
    if name.startswith('ifixit_') and path.startswith('User/'):
        return False
    if '.stackexchange.' in name:
        return bool(re.match(r'^questions/[0-9]+/',path))
    return True

def sources(root):
    for folder in [root/'Data/library' if (root/'Data/library').is_dir() else Path('runtime/library'),root/'Indexed',root/'Reference']:
        for p in sorted(folder.glob('*.sqlite')):
            if p.name.startswith('wikipedia_'):continue
            sections=root/'Sections'/(p.name+'.sections')
            yield sections if sections.is_file() else p
    for p in sorted(root.glob('*.zim'),key=lambda p:(not p.name.startswith('wikipedia_en_all'),p.name)):
        if not p.name.startswith('zimgit-'):yield p

def generate(p,out,encode,limit=None):
    archive=p.suffix=='.zim'
    practical=archive and not p.name.startswith('wikipedia_')
    if archive:
        z=libzim.reader.Archive(str(p))
        uid=str(z.uuid)
        total=z.entry_count
    else:
        db=sqlite3.connect(p.resolve().as_uri()+'?mode=ro',uri=True)
        uid=sqlite_id(p)
        total=db.execute('select coalesce(max(rowid),0) from passages').fetchone()[0]
    dest=out/p.name
    dest.mkdir(exist_ok=True)
    manifest=dest/'state.json'
    meta=dict(model=MODEL,source=p.name,uid=uid,total=total)
    state=json.loads(manifest.read_text()) if manifest.exists() else dict(meta,count=0,cursor=0,skipped=0)
    if any(state[k]!=v for k,v in meta.items()):raise ValueError('Changed source or model. Move aside '+str(dest))
    start=state['cursor']
    end=min(total,limit) if limit else total
    if start>=end:return
    files=[]
    for name,width in [('vectors',384),('signs',48),('ids',8 if practical else 4)]:
        f=(dest/name).open('a+b')
        size=state['count']*width
        if f.tell()<size:raise IOError('Incomplete vector file '+str(dest))
        f.truncate(size)
        files.append(f)
    skipped=state["skipped"]
    def rows():
        nonlocal skipped
        if not archive:
            for i,title,body in db.execute('select p.rowid,d.title,p.body from passages p join docs d on p.doc=d.id where p.rowid>? and p.rowid<=? order by p.rowid',(start,end)):
                yield i,i,title+' — '+body
        else:
            for i in range(start,end):
                e=z.get_entry_by_id(i)
                text=''
                if not e.is_redirect and not e.path.startswith(('Category:','Template:','File:','Special:','Wikipedia:','Help:','Portal:','Talk:','Module:','MediaWiki:')):
                    if practical:
                        if not practical_page(p.name,e.path):
                            yield i+1,i,''
                            continue
                        paragraphs=read(z,e.path)
                        # One checkpoint may contain many paragraphs from the same article.
                        for para,value in enumerate(paragraphs):
                            if len(value)>=45:
                                yield i,(i<<32)+para,e.title+' — '+value
                        yield i+1,i,''
                        continue
                    snippet=lead(e)
                    if snippet:text=e.title+' — '+snippet
                    else:skipped+=1
                yield i+1,i,text
    def batches():
        # Read ahead never changes the committed cursor or skipped count.
        previous=start
        pending=[]
        for cursor,i,text in rows():
            if text:pending.append((i,text))
            if (not practical or not text) and (len(pending)>=128 or cursor-previous>=10000):
                yield cursor,skipped,pending
                previous=cursor
                pending=[]
        if previous<end:yield end,skipped,pending

    def checkpoint(cursor,skipped_count,pending):
        if shutil.disk_usage(dest).free<8*1024**3:raise IOError('Stopping at 8 GiB reserve')
        pending.sort(key=lambda r:len(r[1]))
        width=max(8,getattr(encode,"batch_size",8))
        for start in range(0,len(pending),width):
            ids,text=zip(*pending[start:start+width])
            x=encode(list(text))
            quant=np.rint(x*(127/np.maximum(abs(x).max(axis=1,keepdims=True),1e-8))).astype('i1')
            files[0].write(quant.tobytes())
            files[1].write(np.packbits(x>=0,axis=1).tobytes())
            files[2].write(np.array(ids,dtype='<u8' if practical else '<u4').tobytes())
        for f in files:f.flush();os.fsync(f.fileno())
        state.update(cursor=cursor,skipped=skipped_count,count=state['count']+len(pending))
        committed=len(pending)
        pending.clear()
        temp=dest/'next.json'
        temp.write_text(json.dumps(state))
        temp.replace(manifest)
        if hasattr(encode,'metrics') and state['count']%4096<committed:
            print('MLX MiB',json.dumps(encode.metrics()),flush=True)
        print(p.name,cursor,'/',total,state['count'],'vectors',flush=True)
    stream=prefetch(batches()) if archive else batches()
    try:
        for batch in stream:checkpoint(*batch)
    finally:
        stream.close()
        for f in files:f.close()
        if not archive:db.close()

if __name__=='__main__':
    import argparse
    ap=argparse.ArgumentParser()
    ap.add_argument('root',type=Path)
    ap.add_argument('--limit',type=int,help='Smoke test cap on entries scanned per collection')
    ap.add_argument('--only',default='')
    ap.add_argument('--metal',action='store_true',help='Experimental GPU for Wikipedia summaries')
    ap.add_argument('--gpu-mib',type=int,default=256)
    ap.add_argument('--gpu-batch',type=int,choices=(2,4,8,16),default=int(os.environ.get('FIELD_GPU_BATCH','2')))
    args=ap.parse_args()
    if args.gpu_batch not in (2,4,8,16):ap.error('Invalid GPU batch size')
    if not 128<=args.gpu_mib<=256:ap.error('GPU budget must be 128 to 256 MiB')
    if args.metal and not args.only.startswith('wikipedia_'):ap.error('Use --only wikipedia_en_all with Metal')
    out=args.root/'Vectors'
    out.mkdir(exist_ok=True)
    use_gpu=args.metal or os.environ.get('FIELD_METAL')=='1'
    for source in sources(args.root):
        if args.only not in source.name:continue
        with (out/('.'+source.name+'.lock')).open('a') as lock:
            fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
            if use_gpu and (source.name.startswith('wikipedia_') or os.getenv('FIELD_METAL')=='1'):
                from metal import encoder as gpu_encoder
                encode=gpu_encoder(args.gpu_mib*1024**2,args.gpu_batch)
                print('Metal encoder, batch',args.gpu_batch,flush=True)
            else:
                threads=min(6,os.cpu_count() or 2)
                print('CPU encoder, threads',threads,flush=True)
                encode=encoder(threads)
            generate(source,out,encode,args.limit)
            del encode
