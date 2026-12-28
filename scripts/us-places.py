"""US ZIP localities and GeoNames features."""
import sqlite3,sys,os,zipfile,json,re,unicodedata
from pathlib import Path
from regions import CODES,SLUGS
if hasattr(os,'nice'):os.nice(15)
root,out=map(Path,sys.argv[1:3])
out.mkdir(exist_ok=True,parents=True)
temp=out/'places.building'
temp.unlink(missing_ok=True)
db=sqlite3.connect(temp)
db.executescript('''
pragma journal_mode=off;
pragma synchronous=off;
pragma cache_size=-8192;
pragma temp_store=file;
create table zip(zip text,city text,state text,lat real,lon real,k text);
create table states(state text,name text);
create table places(k text,name text,state text,lat real,lon real,kind text);
''')
def key(s):
    return ' '.join(re.findall('[a-z0-9]+',unicodedata.normalize('NFKD',s).encode('ascii','ignore').decode().lower()))
db.executemany('insert into states values(?,?)',zip(CODES,[x.replace('-',' ') for x in SLUGS]))
with zipfile.ZipFile(root/'US.zip') as z,z.open('US.txt') as f:
    for line in f:
        a=line.decode().split('\t')
        if a[4] in CODES:
            db.execute('insert into zip values(?,?,?,?,?,?)',(a[1],a[2],a[4],float(a[9]),float(a[10]),key(a[2])))
with zipfile.ZipFile(root/'places.zip') as z,z.open('US.txt') as f:
    for line in f:
        a=line.decode().split('\t')
        if a[10] not in CODES or a[6] not in ('S','P','T','H','L','R'):continue
        name=a[1]
        db.execute('insert into places values(?,?,?,?,?,?)',(key(a[2]),name,a[10],float(a[4]),float(a[5]),'Town' if a[6]=='P' else 'Landmark'))
db.executescript('''
create index z1 on zip(zip);
create index z2 on zip(k,state);
create index p1 on places(k,state);
''')
for t in ['places','zip']:print(t,db.execute('select count(*) from '+t).fetchone()[0])
db.close()
temp.replace(out/'places.sqlite')
