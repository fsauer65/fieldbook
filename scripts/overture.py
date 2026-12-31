"""Build the optional Arizona pilot. Run with DuckDB and httpfs on the build host only."""
import argparse
import csv
from collections import Counter
from functools import lru_cache
import json
import os
from pathlib import Path
import re
import sqlite3
import subprocess
import tempfile
import unicodedata

RELEASE = '2026-12-16.0'
AZ = (-114.83, 31.30, -109.03, 37.01)
US = [(-125,24,-66,50),(-180,51,-129,72),(-161,18,-154,23),(172,51,180,54)]
STATES = 'AL AK AZ AR CA CO CT DE DC FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY'.split()

def metadata(url):
    if not url.startswith('https://stac.overturemaps.org/'):
        raise ValueError(url)
    return json.loads(subprocess.check_output(['curl.exe' if os.name=='nt' else '/usr/bin/curl','-q','--proto','=https','-fsSL','--retry','3',url]))

def files(kind, boxes):
    root = f'https://stac.overturemaps.org/{RELEASE}/{kind}/' + ('address' if kind=='addresses' else 'place')
    data = metadata(root+'/collection.json')
    links = [l['href'] for l in data['links'] if l['rel']=='item']
    bounds = data['extent']['spatial']['bbox'][1:]
    if len(bounds)!=len(links):
        raise ValueError('Unexpected collection layout')
    for i,(url,bbox) in enumerate(zip(links,bounds)):
        w,s,e,n = bbox
        if not any(w<c and e>a and s<d and n>b for a,b,c,d in boxes):
            continue
        item = metadata(url)
        if item['bbox']!=bbox:
            raise ValueError('Partition order changed')
        src = item['assets']['aws']['href']
        if not src.startswith('https://overturemaps-us-west-2.s3.us-west-2.amazonaws.com/') or "'" in src:
            raise ValueError(src)
        yield i,src

def scan(work,national,*,themes=('places','addresses'),lane=0,lanes=1):
    import duckdb
    db=duckdb.connect()
    db.execute("set threads=4; set memory_limit='900MB'; set http_timeout=60")
    ext=work/'httpfs.duckdb_extension'
    if ext.exists():
        db.load_extension(str(ext.resolve()))
    else:
        db.execute('INSTALL httpfs; LOAD httpfs')
    w,s,e,n=AZ
    db.execute('set enable_progress_bar=false')
    for kind in themes:
        places=kind=='places'
        for i,url in files(kind,US if national else [AZ]):
            if i%lanes!=lane:continue
            output=work/('{}-{}-{}-{}.csv'.format(RELEASE,'us' if national else 'az',kind,i))
            if not output.exists():
                state="replace(addresses[1].region,'US-','')" if places else 'address_levels[1].value'
                valid="addresses[1].country='US' and operating_status='open' and confidence>=0.8" if places else "country='US' and number is not null and street is not null"
                if national:
                    query=f"select {state} st,count(*) from read_parquet('{url}') where {valid} group by 1"
                else:
                    cols="""names.primary,addresses[1].freeform,addresses[1].locality,addresses[1].postcode,basic_category,confidence,id""" if places else "number,street,coalesce(address_levels[2].value,postal_city),postcode"
                    query=f"""select {cols},round((bbox.ymin+bbox.ymax)*500000),round((bbox.xmin+bbox.xmax)*500000)
                        from read_parquet('{url}') where {valid} and {state}='AZ'
                        and bbox.xmin between {w} and {e} and bbox.ymin between {s} and {n}"""
                temp=output.with_suffix('.%s.part'%os.getpid())
                print('Reading',output.name,flush=True)
                db.execute("copy ("+query+") to '"+str(temp).replace("'","''")+"' (format csv,header false)")
                temp.replace(output)
            print(output.name,output.stat().st_size,flush=True)
            yield kind,output

# Same abbreviations as geocode.js. Keep venue names separate from street keys.
WORDS=dict(zip('avenue street str road drive boulevard way lane court highway parkway circle place terrace trail north east south west'.split(),
               'ave st st rd dr blvd way ln ct hwy pkwy cir pl ter trl n e s w'.split()))

@lru_cache(maxsize=50000)
def key(text):
    words=re.findall('[a-z0-9]+',unicodedata.normalize('NFD',text.lower()).encode('ascii','ignore').decode())
    return ' '.join(WORDS.get(w,w) for w in words)

def build(parts,destination,*,bounds=None,allow_empty=False):
    destination.parent.mkdir(parents=True,exist_ok=True)
    streets={}
    def load(kind,path):
        with path.open(encoding='utf8',newline='') as f:
            for row in csv.reader(f):
                lat,lon=(int(float(v)) for v in row[-2:])
                if bounds:
                    w,s,e,n=bounds
                    if not (s<=lat/1e6<=n and (w<=lon/1e6<=e or (w< -170 and lon>170000000))):continue
                if kind=='places':
                    name,address,city,zip5,category,confidence,identity=row[:-2]
                    if not name.strip():continue
                    yield (identity,name,address,city,zip5[:5],category,round(100*float(confidence)),lat,lon,key(name),key(address),lat//10000*100000+lon//10000)
                else:
                    number,street,city,zip5=row[:-2]
                    if not number.strip() or not street.strip():continue
                    sid=streets.setdefault((street,city,zip5[:5]),len(streets)+1)
                    yield (sid,number.strip(),lat,lon)
    counts={}
    with tempfile.TemporaryDirectory(dir=destination.parent) as tmp:
        stage=Path(tmp)/'pilot.sqlite'
        db=sqlite3.connect(stage)
        try:
            db.executescript("""
                pragma journal_mode=off;pragma synchronous=off;pragma cache_size=-180000;
                create table place(id text,name text,address text,city text,zip text,category text,confidence integer,lat integer,lon integer,k text,addr text,cell integer);
                create table street(street text,city text,zip text,k text);
                create table point(sid integer,num text,lat integer,lon integer);
                create table metadata(version integer,release text);
            """)
            db.execute("insert into metadata values(1,?)",(RELEASE,))
            for kind in ('places','addresses'):
                files_for_kind=[p for p in parts if p[0]==kind]
                if not files_for_kind and not (allow_empty and kind=="addresses"):raise ValueError('Missing '+kind)
                for part in files_for_kind:
                    sql='insert into place values(?,?,?,?,?,?,?,?,?,?,?,?)' if kind=='places' else 'insert into point values(?,?,?,?)'
                    db.executemany(sql,load(*part))
                    print('Indexed',part[1].name,flush=True)
                db.commit()
            db.executemany('insert into street(rowid,street,city,zip,k) values(?,?,?,?,?)',
                           ((sid,st,city,z,key(st)) for (st,city,z),sid in streets.items()))
            db.executescript("""
                create index by_name on place(k);
                create index by_address on place(addr);
                create index by_location on place(cell);
                create index by_street on street(k);
                create index by_number on point(num,sid);
                create index by_cell on point((lat/10000)*100000+(lon/10000));
            """)
            for table in ('place','point','street'):
                counts[table]=db.execute('select count(*) from '+table).fetchone()[0]
            if not counts["place"] or (not allow_empty and not all(counts.values())) or db.execute('pragma quick_check').fetchone()[0]!='ok':
                raise ValueError('Incomplete Overture index')
        finally:db.close()
        os.replace(stage,destination)
    print(counts,destination.stat().st_size)

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('work',type=Path)
    parser.add_argument('--counts',action='store_true')
    args=parser.parse_args()
    args.work.mkdir(parents=True,exist_ok=True)
    parts=list(scan(args.work,args.counts))
    if not args.counts:
        build(parts,args.work/'Overture/AZ.sqlite')
    else:
        for theme in ('places','addresses'):
            counts=Counter()
            for kind,path in parts:
                if kind!=theme:continue
                with path.open() as f:
                    for state,n in csv.reader(f):
                        if state in STATES:counts[state]+=int(n)
            print(theme,len(counts),'states/DC',sum(counts.values()),'AZ',counts['AZ'])

if __name__=='__main__':main()
