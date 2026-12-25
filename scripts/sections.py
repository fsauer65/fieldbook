"""Heading-based PDF reading units, preserving the original page coordinates."""
import hashlib,re,sqlite3,sys
from pathlib import Path
from collections import Counter,defaultdict

def clean(s):
    return ' '.join(s.replace('\x01','•').replace('\xad','').split())

def heading(line):
    if not 3<=len(line)<=110 or len(line.split())>15:return False
    if re.match(r'^[•♦▪–-]|^\d+[-.]\d+\.\s',line):return False
    if line.endswith(('.',',',';','—','-','?')) or re.search(r'\.{3}|\b(?:do not|never|avoid)\b',line,re.I):return False
    if re.search(r'\bcontinued\b',line,re.I):return False
    if line.endswith(':') and line[0].isupper() and len(line.split())<=10:return True
    letters=re.sub('[^a-zA-Z]','',line)
    return len(letters)>=4 and (letters.isupper() or
        bool(re.match(r'^(Chapter|Section|Appendix)\s+[0-9A-Z]+\b',line)) or
        (2<=len(line.split())<=9 and all(w[0].isupper() or w in ('in','of','the','and','for','to','a','on','or','with') for w in line.split())))

def sections(pages):
    # Strip running headers and folios, never use them to start a section.
    edge=Counter()
    for page,kind,lines in pages:
        edge.update(set(lines[:2]+lines[-2:]))
    title='';parts=[]
    for page,kind,lines in pages:
        for i,line in enumerate(lines):
            if not line:continue
            if i<2 or i>=len(lines)-2:
                if re.fullmatch(r'(?:Page )?\d+(?:[-.]\d+)?',line,re.I):continue
                if len(line)<85 and edge[line]>=3:continue
            if re.fullmatch(r'.{1,90}\(continued\)',line,re.I):continue
            if heading(line):
                if parts:yield title,parts
                title=line;parts=[]
            if parts and parts[-1][2].endswith('-') and line[0].islower() and len(parts[-1][2])>2:
                oldp,oldk,oldline=parts[-1]
                word,_,line=line.partition(' ')
                parts[-1]=(oldp,oldk,oldline[:-1]+word)
                if not line:continue
            parts.append((page,kind,line))
    if parts:yield title,parts

def windows(parts):
    # Model windows overlap within a section. Page changes never reset context.
    words=[(p,k,w) for p,k,line in parts for w in line.split()]
    i=0
    while i<len(words):
        j=i;length=0
        while j<len(words) and length<1050:
            length+=len(words[j][2])+1;j+=1
        chunk=words[i:j]
        yield chunk[0][0],chunk[-1][0],'OCR' if any(k=='OCR' for _,k,_ in chunk) else 'text',' '.join(w for _,_,w in chunk)
        if j==len(words):break
        i=max(i+1,j-45)

def build(src,dest):
    import pypdfium2 as pdf
    src=src.resolve()
    db=sqlite3.connect(src.as_uri()+'?mode=ro',uri=True)
    with src.open('rb') as f:uid=hashlib.file_digest(f,'sha256').hexdigest()
    dest.mkdir(exist_ok=True,parents=True)
    target=dest/(src.name+'.sections')
    tmp=target.with_suffix('.v2-building')
    if target.exists():
        with sqlite3.connect(target) as old:
            if old.execute('pragma user_version').fetchone()==(2,) and old.execute('select uid from metadata').fetchone()==(uid,):return
    tmp.unlink(missing_ok=True)
    out=sqlite3.connect(tmp)
    out.executescript("""
    pragma user_version=2;
    create table metadata(uid);
    create table docs(id integer primary key,title);
    create table sections(doc,para,page,last,kind,heading,body,primary key(doc,para));
    create virtual table passages using fts5(doc unindexed,para unindexed,page unindexed,kind unindexed,body,tokenize='porter unicode61');
    create table pages(doc,page,window);
    create index lookup on pages(doc,page);
    """)
    # Scan the original FTS table once, including text recovered by OCR.
    layouts=db.execute("select 1 from sqlite_master where name='layouts'").fetchone()
    rows=defaultdict(lambda:defaultdict(list))
    for doc,page,kind,body in db.execute('select doc,page,kind,body from passages order by rowid'):
        rows[doc][page].append((kind,body))
    for doc,title,original in db.execute('select id,title,original from docs'):
        out.execute('insert into docs values(?,?)',(doc,title))
        pages=[]
        source=src.parent/(original or '')
        book=None
        if not layouts and original and source.is_file():
            try:book=pdf.PdfDocument(source)
            except Exception as err:print(title,err,flush=True)
        for p,content in rows[doc].items():
            kind=content[0][0]
            lines=[clean(' '.join(s for _,s in content))]
            layout=db.execute('select lines from layouts where doc=? and page=?',(doc,p)).fetchone() if layouts else None
            if layout:
                lines=[clean(s) for s in layout[0].splitlines() if s.strip()]
            elif book is not None and p and kind!='OCR':
                try:
                    page=book[p-1]
                    raw=page.get_textpage().get_text_bounded()
                    page.close()
                    if raw.strip():lines=[clean(s) for s in raw.splitlines() if s.strip()]
                except Exception as err:print(title,p,err,flush=True)
            elif p:
                # Legacy OCR lost line breaks. Only split clearly capitalized headings.
                lines=[clean(s) for s in re.split(r'((?:\b[A-Z]{2,} +){2,10}[A-Z]{2,}\b)',lines[0]) if s.strip()]
            pages.append((p,kind,lines))
        if book is not None:book.close()
        units=list(sections(pages))
        if pages and not units:units=[('',[(p,k,s) for p,k,lines in pages for s in lines])]
        for n,(heading_text,parts) in enumerate(units):
            kind='OCR' if any(k=='OCR' for _,k,_ in parts) else 'text'
            body=' '.join(s for _,_,s in parts)
            out.execute('insert into sections values(?,?,?,?,?,?,?)',(doc,n,parts[0][0],parts[-1][0],kind,heading_text,body))
            for start,end,k,chunk in windows(parts):
                if heading_text and not chunk.startswith(heading_text):chunk=heading_text+' — '+chunk
                rid=out.execute('insert into passages values(?,?,?,?,?)',(doc,n,start,k,chunk)).lastrowid
                if start:
                    out.executemany('insert into pages values(?,?,?)',((doc,i,rid) for i in range(start,end+1)))
        out.commit()
    if out.execute('pragma quick_check').fetchone()[0]!='ok':raise RuntimeError('Index failed validation')
    out.execute('insert into metadata values(?)',(uid,))
    out.commit()
    print(src.name,out.execute('select count(*) from sections').fetchone(),flush=True)
    out.close();db.close();tmp.replace(target)
if __name__=='__main__':
    for path in sys.argv[2:]:build(Path(path),Path(sys.argv[1]))
