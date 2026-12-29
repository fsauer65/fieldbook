if __name__=='__main__':
    import sys
    from pathlib import Path
    sys.path.insert(0,str(Path(__file__).resolve().parent))
    from guard import enter
    enter('pdf')
"""Preparation only. Build one immutable SQLite index per local collection."""
import ast, hashlib, io, json, os, re, sqlite3, sys
from pathlib import Path
import pypdfium2 as pdf

root=Path(os.environ.get('FIELD_INDEX','runtime/library'))
root.mkdir(exist_ok=True,parents=True)

def recognize(page):
    if os.getenv('FIELD_IMPORT_WORKER'):
        import subprocess
        with io.BytesIO() as data:
            page.render(scale=min(2,2000/max(page.get_size()))).to_pil().save(data,format='PNG')
            return subprocess.check_output([os.environ['FIELD_ROUTING_NODE'],Path(__file__).with_name('ocr.cjs')],
                                           input=data.getvalue(),timeout=90).decode('utf8')
    import Vision, Foundation, objc
    with objc.autorelease_pool():
        bitmap=page.render(scale=min(2,2000/max(page.get_size())))
        data=io.BytesIO()
        bitmap.to_pil().save(data,format='PNG')
        image=Foundation.NSData.dataWithBytes_length_(data.getvalue(),data.tell())
        request=Vision.VNRecognizeTextRequest.alloc().init()
        request.setRecognitionLevel_(Vision.VNRequestTextRecognitionLevelAccurate)
        handler=Vision.VNImageRequestHandler.alloc().initWithData_options_(image,{})
        ok,err=handler.performRequests_error_([request],None)
        if not ok: raise RuntimeError(str(err))
        return '\n'.join(str(obs.topCandidates_(1)[0].string()) for obs in request.results())

def chunks(text):
    text=re.sub(r'\s+',' ',text).strip()
    while text:
        i=len(text) if len(text)<=1100 else max(650,text.rfind(' ',0,1100))
        yield text[:i]
        text=text[i:].strip()

def build(path):
    target=root/(path.name+'.sqlite')
    temp=target.with_suffix('.partial')
    if temp.exists():raise RuntimeError('Check unfinished index: '+str(temp))
    db=sqlite3.connect(temp)
    db.executescript("""
    CREATE TABLE docs(id INTEGER PRIMARY KEY,title,source,original);
    CREATE VIRTUAL TABLE passages USING fts5(doc UNINDEXED,para UNINDEXED,page UNINDEXED,kind UNINDEXED,body,tokenize='porter unicode61');
    CREATE TABLE gaps(item,reason);
    CREATE TABLE layouts(doc,page,lines,PRIMARY KEY(doc,page));
    """)
    def gap(item,reason):db.execute('insert into gaps values (?,?)',(item,str(reason)[:250]))
    def document(title,source,original=None):
        return db.execute('insert into docs(title,source,original) values (?,?,?)',(title,source,original)).lastrowid
    def insert(doc,para,page,kind,s):
        db.execute('insert into passages values (?,?,?,?,?)',(doc,para,page,kind,s))
    def add_pdf(name,content,title):
        dest=hashlib.sha256(content).hexdigest()+'.pdf'
        if not (root/dest).exists():(root/dest).write_bytes(content)
        army=dest=='440035273e6e2ddab5f6ba8b79a4b0d5c901f3804538998381b343092512a813.pdf'
        source='Department of the Army · 18 September 2018 · ATP 3-50.21' if army else path.name+' • '+name
        doc=document(title,source,dest)
        n=0
        with pdf.PdfDocument(content) as book:
            for i in range(len(book)):
                item=f'{name} p.{i+1}'
                try:
                    page=book[i]
                    text=page.get_textpage().get_text_bounded()
                    if army:
                        # The date font has no usable Unicode mapping. Keep the
                        # signature and publication ID sheets only in the original.
                        if i>=226:
                            page.close()
                            continue
                        text=text.replace('\x14\x1b\x036HSWHPEHU\x03\x15\x13\x14\x1b','18 September 2018')
                        text=text.replace('6(37(0%(5 2018','SEPTEMBER 2018').replace('\x83','•')
                        if i<12:text=re.sub(r'\.{4,}', ' … ', text)
                    kind='text'
                    if len(text.strip())<30:
                        try:
                            recognized=recognize(page)
                            if len(recognized)>len(text):text,kind=recognized,'OCR'
                        except Exception as err:gap(item,err)
                    if not text.strip():gap(item,'No readable text')
                    if text.strip():
                        db.execute('insert into layouts values(?,?,?)',(doc,i+1,text))
                    for s in chunks(text):
                        insert(doc,n,i+1,kind,s);n+=1
                    page.close()
                except Exception as err:gap(item,err)
        print(title,n,flush=True)
    if path.suffix.lower()=='.pdf':
        add_pdf(path.name,path.read_bytes(),path.stem.split(' - ',1)[-1] if path.name.startswith('field-') else path.stem)
    else:
        from bs4 import BeautifulSoup
        import libzim
        archive=libzim.Archive(str(path))
        if not archive.check():raise RuntimeError('ZIM checksum failed')
        names={}
        if archive.has_entry_by_path('database.js'):
            raw=bytes(archive.get_entry_by_path('database.js').get_item().content).decode()
            for line in raw.splitlines():
                if not line.startswith('{'):continue
                try:
                    record=ast.literal_eval(line.rstrip(','))
                    for name in record['fp']:names[name]=record['ti']
                except (SyntaxError,ValueError,KeyError):pass
        for e in archive:
            if e.is_redirect or e.path.startswith(('Category:', 'Special:')):continue
            try:
                item=e.get_item()
                if item.mimetype=='application/pdf':
                    add_pdf(e.path,bytes(item.content),names.get(Path(e.path).name,e.title))
                elif item.mimetype=='text/html' and not names:
                    soup=BeautifulSoup(bytes(item.content).decode('utf8','replace'),'html.parser')
                    for el in soup.select('script,style,nav,footer,.mw-editsection,.reference'):el.decompose()
                    body='\n'.join(p.get_text(' ',strip=True) for p in soup.select('p,h2,h3,li,td'))
                    if not body.strip():gap(e.path,'Empty HTML');continue
                    doc=document(e.title,path.name+' • '+e.path+' • Wikipedia contributors · CC BY-SA · Text extract · https://en.wikipedia.org/wiki/'+e.path if path.name.startswith('wikipedia_') else path.name+' • '+e.path)
                    for n,s in enumerate(chunks(body)):insert(doc,n,None,'text',s)
                    if doc%100==0:db.commit()
            except Exception as err:gap(e.path,err)
    db.commit()
    print(path.name,{t:db.execute('select count(*) from '+t).fetchone()[0] for t in ['docs','passages','gaps']},flush=True)
    db.close()
    os.replace(temp,target)

for src in sys.argv[1:]:build(Path(src))
