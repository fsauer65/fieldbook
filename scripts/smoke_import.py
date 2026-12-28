"""Offline end-to-end build using only locally generated, disposable inputs."""
import io
import json
import os
from pathlib import Path
import sqlite3
import subprocess
import sys
import tarfile
import tempfile
import zipfile
from contextlib import closing

import osmium
from PIL import Image, ImageDraw, ImageFont
from nad_zip import stream_lines
from pyramid import build as pyramid
from importers import command

root = Path(sys.argv[1])
src = Path(__file__).resolve().parents[1]
worker = os.environ['FIELD_IMPORT_WORKER']
node = os.environ['FIELD_ROUTING_NODE']
data = root/'Data'


def run(script, *args):
    subprocess.run([sys.executable,'-IB',worker,script,*args],check=True,timeout=180)


def grid(file):
    with osmium.SimpleWriter(str(file)) as writer:
        for i in range(16):
            tags = {'place':'town','name':f'Point {i}'} if i in (0,15) else {}
            writer.add_node(osmium.osm.mutable.Node(id=i+1,version=1,tags=tags,
                location=(-104.98+(i%4)*.002,39.74+(i//4)*.002)))
        for i in range(8):
            start,step = (1+i*4,1) if i<4 else (i-3,4)
            writer.add_way(osmium.osm.mutable.Way(id=100+i,version=1,
                nodes=[start+step*j for j in range(4)],
                tags={'highway':'primary','name':f'Probe Street {i}'}))


def maps():
    file = Path('colorado.osm.pbf').resolve()
    grid(file)
    Path("fieldbook.json").write_bytes((src/"fieldbook.json").read_bytes())
    runtime = Path('runtime')
    runtime.mkdir()
    for script in ('basemap','addresses','overview'):
        run(f'scripts/{script}.py',file)
    subprocess.run([node,src/'scripts/aliases.js'],check=True)
    run('scripts/regions.py','--metadata','colorado')
    run('scripts/roads.py',runtime/'roads',file)
    points = [{'lat':39.74,'lon':-104.9799},{'lat':39.746,'lon':-104.9741}]
    result = subprocess.check_output([os.environ['FIELD_TILE_ROUTER'],'config.json','route',
        json.dumps(dict(costing='auto',locations=points))],cwd=runtime/'roads',timeout=90)
    distance = json.loads(result)['trip']['summary']['length']
    if abs(distance-1.181)>.002:
        raise ValueError(distance)
    print('Test route',distance,'km',flush=True)
    for name in ['region.json','roads','map.sqlite','overview.sqlite','addresses.sqlite']:
        (runtime/name).replace(data/name)


def books():
    csv = Path('tiny.csv')
    csv.write_text('Text#,Type,Title,Authors,Language,Bookshelves\n1,Text,First Aid,Example,en,Category: Reference\n')
    rdf = b'<pgterms:file rdf:about="https://example.org/1.txt.utf-8"/>'
    feed = Path('tiny.tar.bz2')
    with tarfile.open(feed,'w:bz2') as archive:
        item = tarfile.TarInfo('1/pg1.rdf')
        item.size = len(rdf)
        archive.addfile(item,io.BytesIO(rdf))
    run('scripts/gutenberg.py',csv,root,feed)
    with closing(sqlite3.connect(root/'Gutenberg.sqlite')) as db:
        if db.execute('select title from books').fetchone()!=('First Aid',):
            raise ValueError('Catalog import failed')


def places():
    us = root/'US'
    cache = Path.cwd()/'cache'
    (cache/'us').mkdir(parents=True,exist_ok=True)
    for name, row in [('US.zip',['US','80202','Denver','Colorado','CO','','','','','39.74','-104.98']),
                      ('places.zip',['1','Example','Example','','39.74','-104.98','P','PPL','US','','CO','','','','0','','','America/Denver','2026-01-01'])]:
        file = cache/'us'/name
        with zipfile.ZipFile(file,'w',compression=zipfile.ZIP_DEFLATED) as archive:
            archive.writestr('US.txt','\t'.join(row)+'\n')
        if len(list(stream_lines(file,'US.txt')))!=1:
            raise ValueError('ZIP streaming failed')
    run(*command('places',root,initial=True,cache=cache))
    with closing(sqlite3.connect(us/'places.sqlite')) as db:
        if db.execute('select count(*) from places').fetchone()!=(1,):
            raise ValueError('Place import failed')


def images():
    im = Image.new('RGB',(256,256),'white')
    ImageDraw.Draw(im).rectangle((128,0,255,127),fill='red')
    im.save('tiny.jpg')
    pyramid('tiny.jpg',root/'Satellite/test',64,2)
    with Image.open(root/'Satellite/test/2/0/3.jpg') as part:
        if part.getpixel((30,30))[1]>30:
            raise ValueError('Satellite orientation')
    page = Image.new('RGB',(800,240),'white')
    ImageDraw.Draw(page).text((45,80),'FIELD GUIDE',font=ImageFont.load_default(size=76),fill='black')
    book = Path('field-knots - Test.pdf')
    page.save(book)
    os.environ['FIELD_TINY_FIXTURE']='1'
    run('scripts/index.py',book)
    index = data/'library'/(book.name+'.sqlite')
    with closing(sqlite3.connect(index)) as db:
        if not db.execute("select body from passages where kind='OCR' and body like '%GUIDE%'").fetchone():
            raise ValueError(f"OCR failed: {db.execute('select * from gaps').fetchall()}")
    run('scripts/sections.py',root/'Sections',index)


with tempfile.TemporaryDirectory(dir=root.parent) as tmp:
    os.chdir(tmp)
    try:
        run('scripts/check_imports.py')
        maps()
        books()
        places()
        images()
    finally:
        os.chdir(root.parent)
