"""Resumable local BGE place indexes, one independent file per source."""
import os, sys, sqlite3, time, hashlib, shutil, re, math
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parent))
if __name__=='__main__':
    from guard import enter
    enter('vectors')
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from embedding import MODEL, encoder, np

def describe(name,kind):
    # Category cues for recognizable names only. No inventory or availability claims.
    hints=[]
    for pattern,category in [
        (r'\b(rei|bass pro shops|cabela.?s|sportsman.?s warehouse|outdoor gear|sporting goods|outdoor outfitters|camping world)\b','outdoor sporting goods store camping equipment hiking supplies'),
        (r'\b(hospital|emergency room|emergency department|emergency center|emergency medical)\b','hospital emergency medical facility'),
        (r'\b(pharmacy|walgreens|cvs)\b','pharmacy medicine drugstore'),
        (r'\b(home depot|lowe.?s|hardware)\b','hardware store tools building supplies'),
        (r'\b(supermarket|grocer(y|ies)|safeway|kroger)\b','supermarket groceries food')]:
        if re.search(pattern,name,re.I): hints.append(category)
    return ' '.join([name,kind.replace('_',' ').replace('=',' '),*hints])[:256]

def build(root,source,key,encode):
    folder=root/'PlaceSearch'
    folder.mkdir(exist_ok=True)
    with source.open('rb') as f:
        stamp=MODEL+':1:'+str(source.stat().st_size)+':'+hashlib.sha256(f.read(4096)).hexdigest()
    target=folder/(key+'.sqlite')
    if source.parent.name=='Updates':
        target=source.parent/('search-'+source.name)
    src=sqlite3.connect(source.as_uri()+'?mode=ro',uri=True)
    if key=='stores':
        table,cols,where="stores","name,address,city,state,lat,lon,'retailer'","1"
    elif key=='places':
        table,cols,where="places","name,'','',state,lat,lon,kind","1"
    else:
        table,cols,where="points","label,'',city,state,lat,lon,kind","kind='landmark'"
        fields={c[1] for c in src.execute('pragma table_info(points)')}
        address="coalesce(address,'')" if 'address' in fields else "''"
        kind="coalesce(nullif(category,''),kind)" if 'category' in fields else "kind"
        cols=f"label,{address},city,state,lat,lon,{kind}"
    db=sqlite3.connect(target,timeout=30)
    try:
        db.executescript("""
        pragma journal_mode=truncate;
        create table if not exists status(stamp, cursor, processed, total, done);
        create table if not exists poi(id integer primary key, cell integer, name, address, city, state, lat, lon, kind, vector blob);
        create index if not exists cells on poi(cell);
        """)
        state=db.execute('select * from status').fetchone()
        if state and state[0]!=stamp:
            raise ValueError(f'Source changed. Move {target} aside before rebuilding')
        if not state:
            total=src.execute(f'select count(*) from {table} where {where}').fetchone()[0]
            db.execute('insert into status values(?,0,0,?,0)',(stamp,total))
            db.commit()
            state=(stamp,0,0,total,0)
        _,cursor,count,total,done=state
        if done:return
        start=time.monotonic()
        initial=count
        print(key,count,'of',total,flush=True)
        while count<total:
            if shutil.disk_usage(folder).free<8*1024**3:raise RuntimeError('Low disk space')
            rows=src.execute(f'select rowid,{cols} from {table} where rowid>? and {where} order by rowid limit 2048',(cursor,)).fetchall()
            if not rows:raise ValueError('Incomplete source')
            texts=[describe(r[1],r[-1]) for r in rows]
            unique=list(dict.fromkeys(texts))
            vectors={}
            for i in range(0,len(unique),64):
                batch=unique[i:i+64]
                values=encode(batch)
                if values.shape!=(len(batch),384) or not np.isfinite(values).all():raise ValueError('Invalid embeddings')
                vectors.update(zip(batch,[v.tobytes() for v in np.rint(127*values).astype('i1')]))
            cursor=rows[-1][0]
            count+=len(rows)
            with db:
                db.executemany('insert into poi values(?,?,?,?,?,?,?,?,?,?)',
                    ((r[0],math.floor(r[5]*10)*10000+math.floor(r[6]*10),*r[1:],vectors[t]) for r,t in zip(rows,texts)))
                db.execute('update status set cursor=?,processed=?',(cursor,count))
            elapsed=time.monotonic()-start
            if elapsed>0:
                print(key,count,'of',total,round((count-initial)/elapsed,1),'records/s',flush=True)
            else:
                print(key,count,'of',total,flush=True)
        if db.execute('select count(*) from poi').fetchone()[0]!=total:raise ValueError('Incomplete place index')
        db.execute('update status set done=1')
        db.commit()
    finally:
        db.close()
        src.close()

if __name__=='__main__':
    root=Path(sys.argv[1]).resolve()
    if os.getenv('FIELD_METAL')=='1':
        from metal import encoder as gpu
        encode=gpu(256*1024**2,int(os.getenv('FIELD_GPU_BATCH','16')))
        print('Metal',flush=True)
    else:encode=encoder(min(os.cpu_count() or 2,6))
    if len(sys.argv)==3 and sys.argv[2] in ('stores','places'):
        name=sys.argv[2]
        build(root,root/(name+'.sqlite'),name,encode)
        raise SystemExit
    maps={p.parent.name:p for p in sorted((root/'Maps').glob('??/addresses.sqlite'))}
    def state_index(code,path):
        if '--with-businesses' in sys.argv[2:]:
            from business_vectors import enrich
            enrich(root,path,code,encode,describe)
        else:
            build(root,path,code,encode)
    first=os.getenv('FIELD_FIRST_STATE','')
    if first in maps:state_index(first,maps.pop(first))
    for name in ['stores','places']:
        path=root/'Updates'/(name+'.sqlite')
        build(root,path if path.exists() else root/'US'/path.name,name,encode)
    for state,path in maps.items():state_index(state,path)
