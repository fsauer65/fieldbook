"""Offline PDF navigation. Page targets are physical, one-based PDF pages."""
from pathlib import Path
import hashlib, json, re, sys
import pypdfium2 as pdf

ROW = re.compile(r'^(.+?)\s*(?:\.{3,}|_{3,})\s*((?:\d+-)?\d+)\s*$')
LEADER = re.compile(r'(?:\.{4,}|_{4,})\s*(?:\d+-)?\d+')

def contents(book):
    links=[]
    for mark in book.get_toc(max_depth=10):
        dest=mark.get_dest()
        page=dest.get_index() if dest else None
        title=' '.join(mark.get_title().split())
        if not title or page is None or not 0<=page<len(book):continue
        if title.lower() in ('table of contents','contents','cover'):continue
        links.append(dict(title=title,page=page+1,level=min(3,mark.level)))
    pages=[]
    for i in range(min(16,len(book))):
        page=book[i]
        text=page.get_textpage().get_text_bounded()
        page.close()
        if len(LEADER.findall(text))>=3:pages.append((i+1,text))
    if not links and pages:
        labels={book.get_page_label(i):i+1 for i in range(len(book))}
        for _,text in pages:
            for line in text.splitlines():
                match=ROW.fullmatch(line)
                if not match:continue
                title,num=match.groups()
                title=title.strip(' ._')
                if not title:continue
                target=labels.get(num)
                # Some USDA books have printed guide-page numbers but no PDF labels.
                if not target and '-' in num:
                    i=int(num.split('-')[1])
                    if 1<=i<=len(book):
                        pg=book[i-1]
                        lines=pg.get_textpage().get_text_bounded().splitlines()
                        pg.close()
                        if num in [s.strip() for s in lines[:6]+lines[-6:]]:target=i
                if target:links.append(dict(title=title,page=target,level=int(line.startswith(' '))))
    if not links:return None
    return dict(entries=links,pages=[n for n,_ in pages],count=len(book))

def publish(source,folder):
    digest=hashlib.sha256(source.read_bytes()).hexdigest()
    if digest!=source.stem:raise ValueError(source)
    with pdf.PdfDocument(source) as book:result=contents(book)
    if result:
        folder.mkdir(parents=True,exist_ok=True)
        tmp=folder/(digest+'.tmp')
        tmp.write_text(json.dumps(result,ensure_ascii=False))
        tmp.replace(folder/(digest+'.json'))
        print(source.name[:8],len(result['entries']),result['pages'])

if __name__=='__main__':
    root=Path(sys.argv[1])
    for folder in [root/'Indexed',root/'Data/library',*map(Path,sys.argv[2:])]:
        for entry in json.loads(Path(__file__).with_name('manuals.json').read_text()):
            source=folder/(entry['sha256']+'.pdf')
            if source.is_file():publish(source,root/'Contents')

