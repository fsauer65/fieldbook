"""Build a self-contained offline human prescription and OTC label snapshot."""
import os,sys,subprocess,hashlib,zipfile,sqlite3,re,json,shutil,fcntl
from pathlib import Path
BASE='https://dailymed-data.nlm.nih.gov/public-release-files/'
INDEX='https://dailymed.nlm.nih.gov/dailymed/spl-resources-all-drug-labels.cfm'
def curl(url,path):
    subprocess.run([('curl.exe' if os.name=='nt' else '/usr/bin/curl'),'-q','--proto','=https','-fsSL','--connect-timeout','20','--retry','4','--max-time','3600','--max-filesize','4294967296','-o',str(path),url],check=True)
def release(folder):
    curl(INDEX,folder/'release.html')
    return release_rows((folder/'release.html').read_text())

def release_rows(text):
    rows=re.findall(r'href="'+re.escape(BASE)+r'(dm_spl_release_human_(rx|otc)_part(\d+)\.zip)">HTTPS</a>.*?Number of files:</strong>\s*([\d,]+).*?MD5 checksum:</strong>\s*([a-fA-F0-9]{32}).*?Last Modified:</strong>\s*([^<]+)',text,re.S)
    for kind in ['rx','otc']:
        ids=sorted(int(r[2]) for r in rows if r[1]==kind)
        if not ids or ids!=list(range(1,len(ids)+1)):raise ValueError('Incomplete DailyMed manifest')
    if sum(int(r[3].replace(',','')) for r in rows)<100000:raise ValueError('Short release')
    return rows
def fetch(folder,row):
    name,kind,number,total,digest,date=row
    path=folder/(digest+'.zip')
    if path.exists():
        with path.open('rb') as f:
            if hashlib.file_digest(f,'md5').hexdigest()!=digest:raise ValueError('Cached checksum mismatch '+name)
    else:
        print('Downloading',name,flush=True)
        tmp=path.with_suffix('.part')
        curl(BASE+name,tmp)
        with tmp.open('rb') as f:
            if hashlib.file_digest(f,'md5').hexdigest()!=digest:raise ValueError('Publisher checksum mismatch '+name)
        tmp.replace(path)
    return path

import xml.etree.ElementTree as ET
import tempfile, zlib
def text(e):
    return ' '.join(' '.join(e.itertext()).split()) if e is not None else ''
def parse(xml):
    if b'<!DOCTYPE' in xml.upper():raise ValueError('Unexpected DTD')
    root=ET.fromstring(xml)
    for e in root.iter():e.tag=e.tag.split('}')[-1]
    return root
def attr(root,name,key='value'):
    e=root.find(name)
    return e.get(key,'') if e is not None else ''
def unique(items):
    return ' / '.join(dict.fromkeys(item for item in items if item))
def uses(root):
    for section in root.iter('section'):
        if attr(section,'code','code') in ('34067-9','55105-1','55105-5'):
            value=text(section.find('text')) or text(section.find('title'))
            if value:return value[:400]
    return ''

def metadata(xml):
    root=parse(xml)
    uid=attr(root,'setId','root').lower() or attr(root,'id','root').lower()
    title=text(root.find('title'))
    brands=unique(text(e) for tag in ['manufacturedProduct','manufacturedMedicine'] for e in root.findall('.//'+tag+'/name'))
    ingredients=unique(text(e) for tag in ['genericMedicine','genericProduct','activeIngredientSubstance'] for e in root.findall('.//'+tag+'/name'))
    if not ingredients:
        ingredients=unique(text(e.find('ingredientSubstance/name')) for e in root.iter('ingredient') if e.get('classCode','').startswith('ACTI'))
    maker=text(root.find('author/assignedEntity/representedOrganization/name'))
    form=unique(e.get('displayName','') for e in root.iter('formCode'))
    indication=uses(root)
    title=title or brands or ingredients
    if not uid or not title:raise ValueError('Missing label identity')
    return uid,attr(root,'effectiveTime')[:8],title[:500],brands[:700],ingredients[:1200],maker[:160],form[:120],indication
def extract(path):
    with zipfile.ZipFile(path) as z:
        for member in z.infolist():
            if not member.filename.lower().endswith('.zip'):continue
            with tempfile.SpooledTemporaryFile(max_size=2**20,dir=Path(path).parent) as buf:
                with z.open(member) as stream:shutil.copyfileobj(stream,buf,262144)
                buf.seek(0)
                with zipfile.ZipFile(buf) as label:
                    docs=[f for f in label.infolist() if f.filename.lower().endswith('.xml')]
                    if len(docs)!=1 or docs[0].file_size>32*1024**2:raise ValueError('Unexpected SPL package '+member.filename)
                    yield member.filename,label.read(docs[0])
def connect(path):
    db=sqlite3.connect(path)
    db.executescript('''pragma cache_size=-4096;pragma temp_store=file;pragma mmap_size=0;
    create table if not exists labels(id integer primary key,part text,kind text,uid text,issued text,title text,brand text,generic text,maker text,form text,indication text);
    create table if not exists originals(id integer primary key,xml blob);
    create table if not exists parts(digest text primary key,count integer);
    create table if not exists gaps(file text,reason text);
    ''')
    return db
def ingest(db,path,row):
    name,kind,_,total,digest,date=row
    if db.execute('select 1 from parts where digest=?',(digest,)).fetchone():return
    count=0
    print('Importing',name,flush=True)
    with db:
        for i,(file,xml) in enumerate(extract(path),1):
            try:fields=metadata(xml)
            except (ValueError,ET.ParseError) as e:
                db.execute('insert into gaps values(?,?)',(file,str(e)))
                continue
            ident=db.execute('insert into labels values(null,?,?,?,?,?,?,?,?,?,?)',(digest,kind,*fields)).lastrowid
            db.execute('insert into originals values(?,?)',(ident,zlib.compress(xml,2)))
            count+=1
            if i%2000==0:print(name,i,flush=True)
        expected=int(total.replace(',',''))
        if count<expected*.99:raise ValueError(f'Incomplete part {name} {count}/{expected}')
        db.execute('insert into parts values(?,?)',(digest,count))
    print('Imported',name,count,flush=True)

def import_all(root):
    stage=root/'.dailymed-build'
    stage.mkdir(exist_ok=True)
    rows=release(stage)
    version=hashlib.sha256(json.dumps(rows).encode()).hexdigest()
    path=stage/(version+'.sqlite')
    db=connect(path)
    for i,row in enumerate(rows):
        if db.execute('select 1 from parts where digest=?',(row[4],)).fetchone():continue
        if shutil.disk_usage(stage).free<12*1024**3:raise ValueError('Insufficient space')
        part=fetch(stage,row)
        ingest(db,part,row)
        part.unlink()
    db.close()
    return path,rows

def upgrade(target,stage,rows):
    from medications import label_vectors
    if shutil.disk_usage(stage).free<target.stat().st_size*2:
        raise ValueError('Insufficient space to update label index')
    with tempfile.TemporaryDirectory(dir=stage) as folder:
        path=Path(folder)/target.name
        shutil.copyfile(target,path)
        db=sqlite3.connect(path)
        try:
            # Recompute without falling back to dosage as an indication.
            for i,xml in db.execute('select id,xml from originals order by id'):
                value=uses(parse(zlib.decompress(xml)))
                db.execute('update labels set indication=? where id=? and indication<>?',(value,i,value))
                if i%10000==0:print('Checked labels',i,flush=True)
            db.commit()
        finally:db.close()
        label_vectors(path,rows)
        with path.open('r+b') as f:os.fsync(f.fileno())
        path.replace(target)

def build(root,offline=False):
    root.mkdir(parents=True,exist_ok=True)
    stage=root/'.dailymed-build'
    stage.mkdir(exist_ok=True)
    with (stage/'lock').open('a') as lock:
        try:fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
        except BlockingIOError:
            print('busy',flush=True)
            raise SystemExit(1)
        target=root/'DailyMed.sqlite'
        sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
        from medications import open_db,info,label_vectors
        if target.exists():
            old=open_db(target)
            try:meta=info(old)
            finally:old.close()
            rows=json.loads(meta['release'])
            if offline or rows==release(stage):
                if meta.get('sections')!='2':
                    print('indexing',flush=True)
                    upgrade(target,stage,rows)
                else:print('Current release already installed',flush=True)
                return
        if offline:raise ValueError('No local DailyMed database')
        if shutil.disk_usage(stage).free<16*1024**3:
            print('space',flush=True)
            raise SystemExit(1)
        path,rows=import_all(root)
        print('indexing',flush=True)
        label_vectors(path,rows)
        print('checking',flush=True)
        with path.open('r+b') as f:os.fsync(f.fileno())
        path.replace(target)
if __name__=='__main__':
    if hasattr(os,'nice'):os.nice(16)
    build(Path(sys.argv[1]),'--reindex-local' in sys.argv[2:])
