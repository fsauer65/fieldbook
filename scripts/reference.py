"""Build a separate, resumable reference shelf from public text and offline editions."""
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from zipfile import ZipFile
import sqlite3, subprocess, sys, time, re, json, html
import xml.etree.ElementTree as ET
from bs4 import BeautifulSoup

sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from book_html import convert
BASE='https://medlineplus.gov/'
CREDIT='Source: MedlinePlus, National Library of Medicine'
CDC='CDC · Free on the agency website. No endorsement by CDC, ATSDR, HHS or the U.S. Government is implied.'
BOOKS={
    28255:('diy','Shelters, Shacks and Shanties'),
    32950:('knots','Camp and Trail'),
    39791:('mechanics','Farm Mechanics'),
    7123:('food-preparation','Home Vegetable Gardening'),
    13510:('knots','Knots, Splices and Rope Work'),
    70874:('knots','Knotting and Splicing Ropes and Cordage'),
}

def fetch(path,url):
    if path.is_file() and path.stat().st_size:return path
    tmp=path.with_suffix('.tmp')
    subprocess.run(['curl','-fsSL','--retry','3','--max-time','120',url,'-o',tmp],check=True)
    if not tmp.stat().st_size:raise ValueError(url)
    tmp.replace(path)
    return path

def soup(path):
    return BeautifulSoup(path.read_bytes().decode('utf-8-sig'),'html.parser')

def clean(el):
    return ' '.join(el.get_text(' ',strip=True).split())

def pages(cache,part):
    def urls(p):
        return set(re.findall('href="('+re.escape(BASE)+part+'/[a-z0-9-]+/)"',p.read_text()))
    def get(url):
        p=cache/url[len(BASE):].strip('/').replace('/','_')
        if not p.exists():time.sleep(.4)
        return fetch(p,url)
    def bulk(items):
        with ThreadPoolExecutor(2) as pool:return list(pool.map(get,sorted(items)))
    items=urls(fetch(cache/('tests' if part=='lab-tests' else 'recipe'),BASE+part+'/'))
    if part=='recipes':
        items=set().union(*(urls(p) for p in bulk(items)))-items
    if len(items)<100:raise ValueError('Incomplete index: '+part)
    for url,path in zip(sorted(items),bulk(items)):
        doc=soup(path)
        blocks=[]
        for section in doc.select('article .main .recipe-info, article .main .mp-content'):
            if section.find('h2') and clean(section.find('h2'))=='References':break
            text=clean(section)
            if text:blocks.append(text)
        title=clean(doc.select_one('article h1'))
        if not blocks:raise ValueError(url)
        yield title,CREDIT+' · '+url,blocks

def topics(cache):
    index=fetch(cache/'xml',BASE+'xml.html')
    url=re.search(r'https://medlineplus.gov/xml/mplus_topics_compressed_[\d-]+\.zip',index.read_text())[0]
    with ZipFile(fetch(cache/'topics',url)) as z:
        root=ET.fromstring(z.read(z.namelist()[0]))
    for item in root:
        if item.get('language')!='English':continue
        body=BeautifulSoup(item.findtext('full-summary'),'html.parser')
        yield item.get('title'),CREDIT+' · '+item.get('url'),[clean(body)]

def genetics(cache):
    root=ET.parse(fetch(cache/'genetics',BASE+'download/ghr-summaries.xml')).getroot()
    for item in root:
        name=item.findtext('{*}name')
        url=item.findtext('{*}ghr-page')
        text=[' '.join(''.join(p.itertext()).split()) for p in item.findall('.//{*}html/{*}p')]
        yield name+' · Genetics',CREDIT+' · '+url,text

sys.path.insert(0,str(Path(__file__).resolve().parent))
from reference_records import records

def guides(cache):
    for key,title,url in [
        ('nps','Ten Essentials','https://www.nps.gov/articles/10essentials.htm'),
        ('flood','Floodwater Safety','https://www.cdc.gov/floods/safety/floodwater-after-a-disaster-or-emergency-safety.html'),
        ('supply','Creating and Storing an Emergency Water Supply','https://www.cdc.gov/water-emergency/about/how-to-create-and-store-an-emergency-water-supply.html')]:
        doc=soup(fetch(cache/key,url))
        for tag in doc.select('figure,script,style,nav,video'):tag.decompose()
        if key=='nps':
            source='National Park Service · Ten Essentials system developed by The Mountaineers'
            blocks=[clean(n) for n in doc.select('.ArticleTextGroup') if clean(n) and not clean(n).startswith('Watch this video')]
        else:
            source=CDC
            blocks=[clean(n) for n in doc.select('.cdc-dfe-body__top, .cdc-dfe-body__center > *') if clean(n)]
        if len(' '.join(blocks))<900:raise ValueError(url)
        yield ('knots' if key=='nps' else 'water'),(title,source+' · '+url,blocks)
    for item in json.loads(Path(__file__).with_name('pantry.json').read_text()):
        yield ('food-preparation.plan' if 'Three-month' in item['title'] else 'food-preparation'),(item['title'],item['source'],item['body'])

def books(root,cache,folder):
    dest=root/'Books'
    dest.mkdir(exist_ok=True)
    for num,(category,title) in BOOKS.items():
        url=f'https://www.gutenberg.org/cache/epub/{num}/pg{num}-h.zip'
        src=fetch(cache/f'{num}.zip',url)
        book=dest/f'{num}.sqlite'
        if not book.exists():
            tmp=book.with_suffix('.building')
            tmp.unlink(missing_ok=True)
            convert(src,tmp)
            tmp.replace(book)
        with sqlite3.connect(book.as_uri()+'?mode=ro',uri=True) as db:
            page,missing=db.execute('select page,missing from edition').fetchone()
            body=db.execute('select data from assets where path=?',(page,)).fetchone()[0]
        if missing:raise ValueError(f'Missing illustrations: {num}')
        doc=BeautifulSoup(body.decode('utf-8-sig'),'html.parser')
        for n in doc.select('#pg-header,#pg-footer,script,style'):n.decompose()
        blocks=[clean(p) for p in doc.select('h1,h2,h3,p') if clean(p)]
        if len(blocks)<40:raise ValueError(title)
        records(folder,f'{category}.history-{num}',[('Historical · '+title,f'Historical reference only · Project Gutenberg #{num} · https://www.gutenberg.org/ebooks/{num}',blocks)])

def main(root,cache):
    folder=root/'Reference'
    folder.mkdir(exist_ok=True)
    cache.mkdir(parents=True,exist_ok=True)
    books(root,cache,folder)
    sheets=root/'Quick Guides'
    sheets.mkdir(exist_ok=True)
    groups={}
    for category,row in guides(cache):
        title,source,blocks=row
        groups.setdefault(category,[]).append(row)
        (sheets/(title+'.txt')).write_text('\n\n'.join([title,source,*blocks])+'\n')
    for category,rows in groups.items():records(folder,category+'.quick',rows)
    records(folder,'medicine.topics',topics(cache))
    records(folder,'medicine.genetics',genetics(cache))
    records(folder,'medicine.tests',pages(cache,'lab-tests'))
    records(folder,'food-preparation.recipes',pages(cache,'recipes'))

if __name__=='__main__':
    main(Path(sys.argv[1]).resolve(),Path(sys.argv[2]).resolve())

