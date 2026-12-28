"""CPU-only, sparse TF-IDF vectors for product profiles and WikiMed leads."""
import collections,json,math,re,sqlite3,sys,os,time,unicodedata
from pathlib import Path
from contextlib import ExitStack, closing
STOP=set('of on in for or the and to by an is from used with a as this at it are be has that was how what can i do does should about my your use taking take'.split())
def name_tokens(value):
    plain=unicodedata.normalize('NFKD',value.lower()).encode('ascii','ignore').decode()
    return re.findall('[a-z0-9]+',plain)
def named_product(q,row):
    # Profile indexing omits short terms. Verify identity against the full
    # spelling before a candidate can supply evidence for an answer.
    query=' '+' '.join(name_tokens(q))+' '
    for name in (row['brand'],row['generic']):
        if not name:continue
        product=' '.join(name_tokens(name))
        if product and ' '+product+' ' in query:return True
    return False
def words(value):
    return [x for x in name_tokens(value) if x not in STOP and len(x)>1]
def setup(db):
    db.executescript('''pragma temp_store=file;pragma cache_size=-4096;pragma mmap_size=0;
      drop table if exists profiles;
      drop table if exists vectors;
      drop table if exists terms;
      drop table if exists info;
      create table info(key text primary key,value text);
      create virtual table profiles using fts5(names,summary,tokenize="unicode61 remove_diacritics 2");
      create table vectors(id integer primary key, weights text, norm real);
      create table terms(token text primary key, df integer, idf real) without rowid;''')
def add(db,i,names,summary,frequencies):
    names=words(names)[:120]
    body=words(summary)[:100]
    counts=collections.Counter(names*4+body)
    frequencies.update(counts.keys())
    db.execute('insert into profiles(rowid,names,summary) values(?,?,?)',(i,' '.join(names),' '.join(body)))
    db.execute('insert into vectors values(?,?,0)',(i,json.dumps(counts,separators=(',',':'))))
def flush(db,freq):
    db.executemany('insert into terms values(?,?,0) on conflict(token) do update set df=df+excluded.df',freq.items())
    freq.clear()
    db.commit()
def finish(db,freq,metadata):
    flush(db,freq)
    n=db.execute('select count(*) from vectors').fetchone()[0]
    if not n:raise ValueError('No vectors')
    from functools import lru_cache
    @lru_cache(maxsize=30000)
    def idf(token):
        df=db.execute('select df from terms where token=?',(token,)).fetchone()[0]
        return 1+math.log((n+1)/(df+1))
    for token, in db.execute('select token from terms'):
        db.execute('update terms set idf=? where token=?',(idf(token),token))
    db.commit()
    for i,w in db.execute('select id,weights from vectors order by id'):
        norm=math.sqrt(sum(((1+math.log(count))*idf(t))**2 for t,count in json.loads(w).items()))
        db.execute('update vectors set norm=? where id=?',(norm or 1,i))
    db.executemany('insert into info values(?,?)',dict(metadata,count=n,model='tfidf-med-v1').items())
    db.commit()
    if db.execute('pragma quick_check').fetchone()[0]!='ok':raise ValueError('Medication database failed integrity check')
    print('Vectors ready',n,flush=True)
def wiki(root):
    import libzim
    sys.path.insert(0,str(Path(__file__).resolve().parent))
    from texts import lead
    source=sorted(root.glob('wikipedia_en_medicine*.zim'))[-1]
    zim=libzim.reader.Archive(str(source))
    target=root/'WikiMed.sqlite'
    if target.is_file():
        old=sqlite3.connect(target)
        row=old.execute("select value from info where key='uid'").fetchone()
        old.close()
        if row==(str(zim.uuid),):return
    tmp=target.with_suffix('.building')
    tmp.unlink(missing_ok=True)
    db=sqlite3.connect(tmp)
    setup(db)
    db.execute('create table articles(id integer primary key,title text,path text,lead text)')
    freq=collections.Counter()
    count=0
    for i in range(zim.entry_count):
        e=zim.get_entry_by_id(i)
        if e.is_redirect or ':' in e.path.split('/')[0] or e.path.startswith(('I/','-/')):continue
        if e.get_item().mimetype!='text/html':continue
        summary=lead(e)
        if not summary:continue
        db.execute('insert into articles values(?,?,?,?)',(i,e.title,e.path,summary))
        add(db,i,e.title,summary,freq)
        count+=1
        if count%1000==0:
            flush(db,freq)
            if count%10000==0:print('WikiMed',count,flush=True)
    if count<1000:raise ValueError('Short WikiMed index')
    finish(db,freq,dict(uid=str(zim.uuid),source=source.name))
    db.close()
    tmp.replace(target)

def label_vectors(path,rows):
    db=sqlite3.connect(path)
    setup(db)
    freq=collections.Counter()
    for i,names,summary in db.execute("select id,brand||' '||generic||' '||title||' '||form,indication from labels order by id"):
        add(db,i,names,summary,freq)
        if i%2000==0:
            flush(db,freq)
            if i%10000==0:print('Medication vectors',i,flush=True)
    finish(db,freq,dict(sections='2',release=json.dumps(rows),skipped=db.execute('select count(*) from gaps').fetchone()[0]))
    db.close()

def open_db(path):
    db=sqlite3.connect(path.resolve().as_uri()+'?mode=ro',uri=True)
    db.row_factory=sqlite3.Row
    db.executescript('pragma cache_size=-2048;pragma mmap_size=0')
    return db
def info(db):return dict(db.execute('select * from info'))
def query_weights(db,tokens):
    weights={}
    for token in dict.fromkeys(tokens):
        row=db.execute('select idf from terms where token=?',(token,)).fetchone()
        if row:weights[token]=row[0]
    return weights
def similarity(weights,counts,norm):
    dot=sum((1+math.log(counts[t]))*v*v for t,v in weights.items() if t in counts)
    return dot/(norm*math.sqrt(sum(v*v for v in weights.values()))) if weights else 0
SECTIONS={
 'Warnings':r'warn|precaution|risk|safety|danger',
 'Contraindications':r'contraindicat|avoid|should not|cannot',
 'Interactions':r'interact|combine|together|mix',
 'Adverse reactions':r'side effect|adverse|reaction',
 'Dosage and administration':r'dosage|dose|administration|how much|directions',
 'Indications and usage':r'indication|usage|used for|treat',
 'Pregnancy':r'pregnan|lactat|breast.?feed',
 'Overdosage':r'overdos',
 'Storage':r'storag|store|temperature'
}
def intent(q):
    return next((k for k,v in SECTIONS.items() if re.search(v,q,re.I)),'')
def rank(db,q,med):
    tokens=words(q)[:18]
    if not tokens:return []
    weights=query_weights(db,tokens)
    ignored=set('drug medication medicine tablets tablet capsule safety prescribing information prescription warn warnings warning adverse interactions interaction effects side contraindications dose dosage directions risks risk label about safe indications usage administration'.split())
    keys=[t for t in dict.fromkeys(tokens) if t not in ignored][:8]
    if not keys:return []
    needle=' '.join(keys)
    ids={}
    # Prefer all name tokens. Also retrieve candidates by profile for cosine scoring.
    for expr in ['names : ('+' AND '.join(t+'*' for t in keys)+')',' OR '.join(weights)]:
        if not expr:continue
        for i, in db.execute('select rowid from profiles where profiles match ? order by rank limit 90',(expr,)):
            ids[i]=True
    if not ids:return []
    table='labels' if med else 'articles'
    result=[]
    for r in db.execute('select d.*,v.weights,v.norm from '+table+' d join vectors v on d.id=v.id where d.id in ('+','.join('?'*len(ids))+')',list(ids)):
        names=[r['brand'],r['generic']] if med and (r['brand'] or r['generic']) else [r['title']]
        names=[' '.join(words(name)) for name in names]
        terms=set(' '.join(names).split())
        overlap=sum(t in terms for t in keys)
        exact=needle in names
        score=similarity(weights,json.loads(r['weights']),r['norm'])
        if not overlap and score<.12 and not any(n.startswith(needle) for n in names):continue
        result.append((int(exact)*3+overlap/len(keys)+score,r['issued'] if med else '',r['id'],dict(r,exact=exact,matched=[t for t in keys if t in terms],similarity=score)))
    return [x[-1] for x in sorted(result,reverse=True)]
def title(r):
    brand=r['brand'] or r['title']
    generic=r['generic'] if r['generic'].casefold()!=brand.casefold() else ''
    return ' · '.join(x for x in [brand,generic,r['form'],r['maker']] if x)[:300]
def key(r):
    return ['DailyMed',str(r['id']),r['part']]
def label_date(r):
    d=r['issued']
    return (d[:4]+'-'+d[4:6]+'-'+d[6:8]) if len(d)==8 else d or 'date unknown'
def summary(r):
    return 'DailyMed · '+r['kind'].upper()+' · '+label_date(r)+' · '+title(r)
def original(db,doc):
    if len(doc)!=3 or doc[0]!='DailyMed' or not doc[1].isdigit():raise ValueError('Invalid label')
    r=db.execute('select l.*,o.xml from labels l join originals o using(id) where id=? and part=?',(int(doc[1]),doc[2])).fetchone()
    if not r:raise ValueError('Label changed. Search again.')
    return r
def narrative(e):
    if e.tag=='renderMultiMedia':return '[See figure in published label]'
    if e.tag=='table':return '[Table omitted from plain text. See the source XML and verify the original table before use.]'
    body=e.text or ''
    for child in e:
        body+=narrative(child)+(child.tail or '')
    if e.tag in ('paragraph','br','item','list','caption','footnote','title'):return '\n'+body+'\n'
    return body
def block(e):
    # Keep SPL narrative hierarchy, inline emphasis and table spans. No active markup or external resources.
    tags={'paragraph':'p','list':'ol' if e.get('listType')=='ordered' else 'ul','item':'li',
          'content':'strong' if 'Bold' in e.get('styleCode','') else 'span',
          'sub':'sub','sup':'sup','br':'br','table':'table','thead':'thead','tr':'tr',
          'tbody':'tbody','th':'th','td':'td','tfoot':'tfoot','caption':'caption'}
    if e.tag=='renderMultiMedia':return '[Image omitted]'
    children=[e.text] if e.text else []
    for child in e:
        children.append(block(child))
        if child.tail:children.append(child.tail)
    return [tags.get(e.tag,'span'),{k:v for k,v in e.attrib.items() if k in ('colspan','rowspan') and v.isdigit() and int(v)<=100},children]

def sections(r,rich=False):
    import zlib
    sys.path.insert(0,str(Path(__file__).resolve().parent/'scripts'))
    from dailymed import parse,text,attr
    root=parse(zlib.decompress(r['xml']))
    rows=[]
    for s in root.iter('section'):
        title_node=s.find('title')
        heading=text(title_node)
        code=attr(s,'code','displayName')
        node=s.find('text')
        # Some labelers put the entire Drug Facts narrative in the title.
        if heading and (not text(node) or len(heading)>110 or title_node.find('.//br') is not None):
            if not text(node) and (heading.casefold() in ('drug facts','principal display panel') or (code and heading.casefold()==code.casefold().removesuffix(' section'))):
                if node is None or node.find('.//renderMultiMedia') is None:continue
            else:
                if node is not None and text(node):
                    import xml.etree.ElementTree as ET
                    combined=ET.Element('paragraph')
                    combined.extend([title_node,node])
                    node=combined
                else:node=title_node
                heading=''
        if node is None:continue
        header=heading or re.sub(r'(?i) section$','',code).removeprefix('OTC - ').capitalize() or 'Label text'
        body='\n'.join(' '.join(line.split()) for line in narrative(node).splitlines() if line.strip())
        if body and body.replace('[See figure in published label]','').strip():
            rows.append((header,body,block(node) if rich else None))
    rows.sort(key=lambda row:bool(re.search('display panel|packag',row[0],re.I)))
    return rows or [('No readable label text','Only packaging or images are available. Check the original product.',None)]
def document(db,doc):
    r=original(db,doc)
    sections_list=sections(r,True)
    return dict(title=title(r),source=summary(r)+' · Set ID '+r['uid'],labelKey=doc[1]+'-'+doc[2],
                blocks=[s[2] for s in sections_list],labels=[s[0] for s in sections_list],body=[s[1] for s in sections_list])
def pick(rows,q):
    target=intent(q)
    keys=words(q)
    def score(pair):
        h,b,_=pair
        name=h.lower()
        val=15 if target and target.lower() in name else 0
        if target and re.search(SECTIONS[target],name):val+=8
        if re.search(r'\b(indications|uses)\b',name):val+=3
        if re.search(r'\b(display panel|packaging)\b',name):val-=40
        return val+sum(t in name for t in keys)+.1*sum(t in b.lower() for t in keys)
    return max(range(len(rows)),key=lambda n:score(rows[n]))
def lookup(root,request):
    # Release read handles before Windows replaces or removes either index.
    with ExitStack() as stack:
        return _lookup(root,request,stack)

def _lookup(root,request,stack):
    dbfile=root/'DailyMed.sqlite'
    med=stack.enter_context(closing(open_db(dbfile))) if dbfile.exists() else None
    if 'doc' in request:
        if not med:raise ValueError('DailyMed unavailable')
        return document(med,request['doc'])
    q=request['q']
    browse=request.get('browse')
    hits=[]
    if med:
        found=rank(med,q,True)
        # Within each match tier, prefer labels with clinical content to package panels.
        found.sort(key=lambda r:(not r['exact'],not r['indication']))
        for r in found:
            if browse:
                hits.append(dict(title=summary(r),id=key(r),ingredient=r['generic'] or r['brand'] or r['title'],brand=r['brand'],form=r['form']))
                if len(hits)>=30:break
                continue
            # Do not treat indication-only matches as recommendations.
            if not named_product(q,r):continue
            # A single ingredient must never select a combination label.
            if re.search(r' / |;|, | and ',r['generic'],re.I) and not named_product(q,dict(brand='',generic=r['generic'])):continue
            if not any(len(t)>=4 and t not in ('oral','sodium','pain','solution','cream','blood','extended','release','water','acid','cold','daily','relief','spray','extra','strength','children','adult','tablets','cough','fever','health','liquid') for t in r['matched']):continue
            data=sections(original(med,key(r)))
            n=pick(data,q)
            h,b,_=data[n]
            if h=='No readable label text' or b.startswith('[Table omitted') or re.search('display panel|packaging',h,re.I):continue
            if intent(q) and not re.search(SECTIONS[intent(q)],h,re.I) and intent(q).lower() not in h.lower():continue
            if not intent(q) and not re.search(r'\b(uses|indications|purpose)\b',h,re.I):continue
            hits.append(dict(title=summary(r),doc=key(r),body=h+' — '+b[:770],para=n,section=h,similarity=r['similarity'],official=True,priority=bool(intent(q) and intent(q)!='Indications and usage')))
            if len(hits)>=1:break
    wiki=root/'WikiMed.sqlite'
    if wiki.exists():
        db=stack.enter_context(closing(open_db(wiki)))
        name=info(db)['source']
        if (root/name).exists():
            for r in rank(db,q,False)[:8 if browse else 3]:
                d=[name,r['path']]
                if browse:hits.append(dict(title='WikiMed · '+r['title'],id=d,topic=r['title'],lead=r['lead'][:480]))
                elif r['matched'] or r['similarity']>.35:hits.append(dict(title=r['title'],overview=r['exact'] and any(h.get('official') for h in hits),doc=d,para=-1,body=r['lead'],similarity=r['similarity']))
    return hits

def update_wiki(root):
    import subprocess,hashlib,shutil,fcntl,tempfile
    url='https://download.kiwix.org/zim/wikipedia/'
    def fetch(name):
        return subprocess.check_output([('curl.exe' if os.name=='nt' else '/usr/bin/curl'),'--proto','=https','-fsSL','--max-time','90',url+name]).decode()
    updates=root/'Updates'
    updates.mkdir(exist_ok=True)
    with (updates/'.medicine-lock').open('a') as lock:
        fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
        latest=max(re.findall(r'href="(wikipedia_en_medicine_maxi_\d{4}-\d{2}\.zim)"',fetch('')))
        current=sorted(root.glob('wikipedia_en_medicine_maxi_*.zim'))
        if current and current[-1].name>=latest:
            wiki(root)
            print('Current release already installed',flush=True)
            return
        if shutil.disk_usage(root).free<5*1024**3:raise RuntimeError('Insufficient space')
        expected=fetch(latest+'.sha256').split()[0]
        with tempfile.TemporaryDirectory(dir=updates) as folder:
            stage=Path(folder)
            path=stage/latest
            subprocess.run([('curl.exe' if os.name=='nt' else '/usr/bin/curl'),'--proto','=https','--retry','3','-fsSL',url+latest,'-o',str(path)],check=True)
            with path.open('rb') as f:
                h=hashlib.sha256()
                for buf in iter(lambda:f.read(1024**2),b''):h.update(buf)
                if h.hexdigest()!=expected.lower():raise ValueError('Checksum failed')
            print('indexing',flush=True)
            wiki(stage)
            path.replace(root/latest)
            (stage/'WikiMed.sqlite').replace(root/'WikiMed.sqlite')
            (root/(latest+'.sha256')).write_text(expected+'  '+latest+'\n')

if __name__=='__main__':
    root=Path(sys.argv[1])
    if '--update-wiki' in sys.argv:update_wiki(root)
    elif '--wiki' in sys.argv:wiki(root)
    else:print(json.dumps(lookup(root,json.load(sys.stdin))))
