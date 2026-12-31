"""Join business tags to a state index without changing the published copy in place."""
from contextlib import closing
from pathlib import Path
import hashlib,json,math,shutil,sqlite3
from embedding import np,MODEL

def attributes(category,details):
    data=json.loads(details)
    tags=[category]
    for group in ('services','accessibility'):
        for k,v in data.get(group,{}).items():
            if k=='atm' or (v not in ('no','none','false','0') and k not in ('operator','brand')):
                tags.append(k+'='+v)
    return ' '.join(tags)

def readonly(path):
    return sqlite3.connect(path.as_uri()+'?mode=ro',uri=True)

def initialize(db,source,key,target,stamp,version):
    db.execute('begin')
    db.execute('create table poi(id integer primary key,cell integer,name,address,city,state,lat,lon,kind,vector blob,osm text)')
    db.execute('create table status(stamp,cursor,processed,total,done)')
    db.execute('create table enrichment(version,cursor,changed)')
    db.execute('insert into enrichment values(?,0,0)',(version,))
    db.execute('insert into status values(?,0,0,0,0)',(stamp,))
    if target.exists():
        db.execute('attach database ? as previous',(target.as_uri()+'?mode=ro',))
        db.execute('insert into poi select id,cell,name,address,city,state,lat,lon,kind,vector,null from previous.poi where id>0')
    else:
        db.execute('attach database ? as base',(source.as_uri()+'?mode=ro',))
        fields={r[1] for r in db.execute('pragma base.table_info(points)')}
        street='address' if 'address' in fields else "''"
        category="coalesce(nullif(category,''),kind)" if 'category' in fields else 'kind'
        db.create_function('cell',2,lambda x,y:math.floor(x*10)*10000+math.floor(y*10))
        db.execute(f"""insert into poi select rowid,cell(lat,lon),label,{street},city,state,lat,lon,{category},null,null
                       from base.points where kind='landmark'""")
    db.execute('create index matching on poi(lat,lon,name)')
    db.commit()

def enrich(root,source,key,encode,describe):
    target=root/'PlaceSearch'/(key+'.sqlite')
    target.parent.mkdir(exist_ok=True)
    stage=target.with_suffix('.enriching')
    catalog=root/'Businesses'/target.name
    with source.open('rb') as f:
        stamp=MODEL+':1:'+str(source.stat().st_size)+':'+hashlib.sha256(f.read(4096)).hexdigest()
    with closing(readonly(catalog)) as business:
        version,total=business.execute('select version,total from catalog').fetchone()
        if not total:raise ValueError('Empty business catalog')
        if target.exists():
            with closing(readonly(target)) as old:
                if old.execute('select stamp,done from status').fetchone()!=(stamp,1):
                    raise ValueError('Complete the matching base index first: '+key)
                if old.execute("select 1 from sqlite_master where name='enrichment'").fetchone():
                    if old.execute('select version from enrichment').fetchone()==(version,):return
        if shutil.disk_usage(root).free<9*1024**3:raise RuntimeError('Low disk space')
        with closing(sqlite3.connect(stage.as_uri(),uri=True)) as db:
            db.execute('pragma journal_mode=truncate')
            if not db.execute("select 1 from sqlite_master where name='enrichment'").fetchone():
                initialize(db,source,key,target,stamp,version)
            prev,cursor,changed=db.execute('select * from enrichment').fetchone()
            if prev!=version or db.execute('select stamp from status').fetchone()!=(stamp,):
                raise ValueError('Source changed during enrichment: '+key)
            # Resolve old pins conservatively. New businesses get their own negative IDs.
            while rows:=business.execute('select rowid,osm,lat,lon,name,address,city,category,details from business where rowid>? order by rowid limit 2048',(cursor,)).fetchall():
                with db:
                    for cursor,osm,x,y,name,address,city,category,details in rows:
                        kind=attributes(category,details)
                        match=db.execute('select id,kind from poi where lat=? and lon=? and name=? and osm is null and id>0 limit 1',(x,y,name)).fetchone()
                        if match:
                            i,prior=match
                            db.execute("""update poi set osm=?,address=coalesce(nullif(?,''),address),
                                city=coalesce(nullif(?,''),city),kind=?,vector=case when ? then vector end where id=?""",
                                (osm,address,city,kind,describe(name,prior)==describe(name,kind),i))
                        else:
                            db.execute('insert into poi values(?,?,?,?,?,?,?,?,?,null,?)',
                                       (-cursor,math.floor(x*10)*10000+math.floor(y*10),name,address,city,key,x,y,kind,osm))
                    db.execute('update enrichment set cursor=?',(cursor,))
            changed=fill_vectors(db,key,encode,describe,changed)
            with db:
                count,matched,valid=db.execute('select count(*),count(osm),sum(length(vector)=384) from poi').fetchone()
                if matched!=total or count!=valid:raise ValueError('Invalid enriched index '+key)
                db.execute('create index if not exists cells on poi(cell)')
                db.execute('drop index if exists pending')
                db.execute('drop index if exists matching')
                db.execute('update status set processed=?,total=?,done=1,cursor=(select max(id) from poi)',(count,count))
            if db.execute('pragma quick_check').fetchone()!=('ok',):raise ValueError('Corrupt state index')
    stage.replace(target)
    print(key,'published',total,'businesses,',changed,'new vectors,',count-changed,'reused',flush=True)


def fill_vectors(db,key,encode,describe,changed=0):
    db.execute('create index if not exists pending on poi(id) where vector is null')
    print(key,'pending vectors',db.execute('select count(*) from poi where vector is null').fetchone()[0],flush=True)
    while rows:=db.execute('select id,name,kind from poi where vector is null limit 2048').fetchall():
        texts=[describe(name,kind) for _,name,kind in rows]
        unique=list(dict.fromkeys(texts))
        vectors={}
        for i in range(0,len(unique),64):
            batch=unique[i:i+64]
            values=encode(batch)
            if values.shape!=(len(batch),384) or not np.isfinite(values).all():raise ValueError('Invalid embeddings')
            vectors.update(zip(batch,[v.tobytes() for v in np.rint(values*127).astype('i1')]))
        changed+=len(rows)
        with db:
            db.executemany('update poi set vector=? where id=?',((vectors[t],r[0]) for t,r in zip(texts,rows)))
            db.execute('update enrichment set changed=?',(changed,))
        print(key,changed,'vectors refreshed',flush=True)
    return changed
