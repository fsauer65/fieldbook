"""Download public country data, publish one verified offline snapshot."""
import datetime
import fcntl
import hashlib
import html
import json
import math
import os
from pathlib import Path
import re
import sqlite3
import subprocess
import sys
import tempfile
import zipfile

sys.path.insert(0, str(Path(__file__).resolve().parent))
SERIES = {'population':'SP.POP.TOTL', 'gdp':'NY.GDP.MKTP.CD', 'life':'SP.DYN.LE00.IN',
          'power':'EG.ELC.ACCS.ZS', 'food':'TM.VAL.FOOD.ZS.UN',
          'water':'ER.H2O.INTR.K3', 'energy':'EG.IMP.CONS.ZS'}
SOURCES = {'facts.zip':'https://codeload.github.com/factbook/factbook.json/zip/refs/heads/master',
           'map.json':'https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_50m_admin_0_countries.geojson'}
OVERRIDES = {'Norway':'no','Israel':'is','South Sudan':'od','Curaçao':'uc','Sint Maarten':'nn'}
MODERN = {'wz':'Eswatini','mk':'North Macedonia','ez':'Czechia','bm':'Myanmar (Burma)'}
FIELDS = ['Background','Natural hazards','Climate','Terrain','Economic overview',
          'Environment - current issues','Agricultural products','Natural resources']


def compact(obj):
    return json.dumps(obj, ensure_ascii=False, separators=(',',':'), allow_nan=False)


def clean(value):
    text = re.sub(r'<[^>]*>', ' ', str(value))
    return ' '.join(html.unescape(text).split())


def flatten(value, prefix=''):
    if isinstance(value, dict):
        return '\n'.join(flatten(v, prefix if k=='text' else prefix+k.strip()+': ') for k,v in value.items())
    if isinstance(value, list):
        return '\n'.join(flatten(v,prefix) for v in value)
    return prefix + clean(value)


def profiles(path):
    data = {}
    with zipfile.ZipFile(path) as z:
        if sum(f.file_size for f in z.infolist()) > 150_000_000:
            raise ValueError('Unexpected profile size')
        summary = next(n for n in z.namelist() if n.endswith('/SUMMARY.md'))
        tick = chr(96)
        labels = dict(re.findall('^'+tick+r'([a-z]{2})'+tick+' (.+)',z.read(summary).decode(),re.M))
        for name in z.namelist():
            m = re.fullmatch(r'[^/]+/([^/]+)/([a-z]{2})\.json',name)
            if not m:
                continue
            region,code = m.groups()
            raw = json.loads(z.read(name))
            sections = {k:{f:flatten(v) for f,v in obj.items()} for k,obj in raw.items() if isinstance(obj,dict)}
            capital = raw.get('Government',{}).get('Capital',{}).get('name',{})
            area = next((v for k,v in raw.get('Geography',{}).get('Area',{}).items() if k.strip()=='total'),{})
            data[code] = dict(id=code,name=MODERN.get(code,labels[code]).strip(),alias=labels[code],
                              region=region.replace('-n-',' and ').replace('-',' ').title().replace(' And ',' and '),
                              capital=flatten(capital),area=flatten(area),series={},sections=sections)
        return data,z.comment.decode()[:40]


def boundaries(path, data):
    shapes,iso = [],{'WLD':'xx'}
    for feature in json.loads(path.read_bytes())['features']:
        props = feature['properties']
        code = OVERRIDES.get(props['ADMIN'],props['FIPS_10'].lower())
        if code in data:
            key = 'XKX' if code=='kv' else props['ISO_A3_EH']
            if key != '-99' and props['ADM0_A3']!='ATC':
                iso[key] = code
            data[code]['mapName'] = props['ADMIN']
        else:
            code = ''
        geometry = feature['geometry']
        polygons = geometry['coordinates']
        if geometry['type']=='Polygon':
            polygons = [polygons]
        # Plate carrée projection. Only emit numeric points, never source markup.
        rings = []
        for polygon in polygons:
            for ring in polygon:
                points = [(round((x+180)*3,2),round((90-y)*3,2)) for x,y in ring]
                rings.append('M'+' '.join(f'{x},{y}' for x,y in points)+'Z')
        shapes.append([code,props['ADMIN'],''.join(rings)])
    if len(iso)<210 or iso.get('USA')!='us' or iso.get('CAN')!='ca':
        raise ValueError('Incomplete map')
    return shapes,iso


def add_series(path, key, data, iso):
    meta,rows = json.loads(path.read_bytes())
    if meta['pages']!=1 or len(rows)!=meta['total']:
        raise ValueError('Incomplete indicator')
    for row in rows:
        if row['indicator']['id']!=SERIES[key]:
            raise ValueError('Wrong indicator')
        code = iso.get(row['countryiso3code'])
        value = row['value']
        if code and value is not None and math.isfinite(value):
            data[code]['series'].setdefault(key,{})[row['date']] = value
    if sum(key in d['series'] for d in data.values())<80:
        raise ValueError('Low coverage: '+key)
    return meta['lastupdated']


def index(db, data, old):
    from embedding import encoder, MODEL, np
    db.execute('CREATE TABLE passages(code TEXT, field TEXT, digest TEXT, vec BLOB)')
    reuse = {}
    if old.is_file():
        with sqlite3.connect(old.as_uri()+'?mode=ro',uri=True) as previous:
            if previous.execute('PRAGMA user_version').fetchone()[0]==1:
                reuse = dict(previous.execute('SELECT digest,vec FROM passages'))
    todo = []
    for code,d in data.items():
        for fields in d['sections'].values():
            for field,value in fields.items():
                if field not in FIELDS or not value:
                    continue
                text = d['name']+' — '+field+' — '+value[:1250]
                digest = hashlib.sha256((MODEL+text).encode()).hexdigest()
                if digest in reuse:
                    db.execute('INSERT INTO passages VALUES (?,?,?,?)',(code,field,digest,reuse[digest]))
                else:
                    todo.append((code,field,digest,text))
    if todo:
        encode = encoder(2)
        todo.sort(key=lambda row:len(row[3]))
        for start in range(0,len(todo),16):
            batch = todo[start:start+16]
            vectors = encode([row[3] for row in batch])
            for row,v in zip(batch,vectors):
                db.execute('INSERT INTO passages VALUES (?,?,?,?)',(*row[:3],np.rint(v*127).astype('i1').tobytes()))
            if start%160==0:
                print('Factbook search ·',start,'of',len(todo),flush=True)


def build(root, folder):
    root.mkdir(exist_ok=True,parents=True)
    path = root/'Factbook.sqlite'
    end = datetime.date.today().year-1
    urls = dict(SOURCES)
    for key,indicator in SERIES.items():
        urls[key+'.json'] = f'https://api.worldbank.org/v2/country/all/indicator/{indicator}?format=json&date={end-20}:{end}&per_page=10000'
    for filename,url in urls.items():
        target = folder/filename
        if not target.exists():
            print('Factbook download · '+filename.split('.')[0],flush=True)
            subprocess.run([('curl.exe' if os.name=='nt' else '/usr/bin/curl'),'--proto','=https','--retry','2','--max-time','120','--max-filesize','32000000','-fsSL',url,'-o',str(target)],check=True)
    data,revision = profiles(folder/'facts.zip')
    if len(data)<250:
        raise ValueError('Incomplete profiles')
    shapes,iso = boundaries(folder/'map.json',data)
    dates = {k:add_series(folder/(k+'.json'),k,data,iso) for k in SERIES}
    with tempfile.TemporaryDirectory(dir=root) as staging:
        new = Path(staging)/path.name
        db = sqlite3.connect(new)
        try:
            db.execute('CREATE TABLE profiles(id TEXT PRIMARY KEY, info TEXT, sections TEXT)')
            for code,d in data.items():
                info = {k:v for k,v in d.items() if k!='sections'}
                db.execute('INSERT INTO profiles VALUES (?,?,?)',(code,compact(info),compact(d['sections'])))
            db.execute('CREATE TABLE atlas(meta TEXT, shapes TEXT)')
            db.execute('INSERT INTO atlas VALUES (?,?)',(compact(dict(revision=revision,dates=dates,series=SERIES,installed=str(datetime.date.today()))),compact(shapes)))
            index(db,data,path)
            db.execute('PRAGMA user_version=1')
            db.commit()
            if db.execute('PRAGMA quick_check').fetchone()[0]!='ok' or db.execute('SELECT count(*) FROM passages').fetchone()[0]<900:
                raise ValueError('Incomplete search index')
        finally:
            db.close()
        new.replace(path)
    print('Factbook ready ·',len(data),'profiles',flush=True)


def search(root):
    from embedding import encoder, np
    q = encoder(2)(['Represent this sentence for searching relevant passages: '+sys.stdin.read()[:350]])[0]
    with sqlite3.connect((root/'Factbook.sqlite').as_uri()+'?mode=ro',uri=True) as db:
        rows = db.execute('SELECT code,field,vec FROM passages').fetchall()
    matrix = np.frombuffer(b''.join(r[2] for r in rows),dtype='i1').reshape(-1,384).astype('f')
    scores = matrix @ q / np.maximum(np.linalg.norm(matrix,axis=1),1e-8)
    print(compact([rows[i][:2] for i in np.argsort(scores)[-8:][::-1]]))


if __name__=='__main__':
    root = Path(sys.argv[1]).resolve()
    if sys.argv[2:]==['search']:
        search(root)
    else:
        with (root/'.factbook.lock').open('a') as lock, tempfile.TemporaryDirectory() as temp:
            try:
                fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
            except BlockingIOError:
                print('busy',flush=True)
                sys.exit(1)
            build(root,Path(temp))
