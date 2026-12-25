"""Build a state at a time. Keep TIGER shape vertices for distance-based interpolation."""
from pathlib import Path
import os,sys,struct,zipfile,sqlite3,re,functools,time,json
from regions import CODES
os.nice(15)
root,out=map(Path,sys.argv[1:3])
out.mkdir(parents=True,exist_ok=True)
states=dict(zip('01 02 04 05 06 08 09 10 11 12 13 15 16 17 18 19 20 21 22 23 24 25 26 27 28 29 30 31 32 33 34 35 36 37 38 39 40 41 42 44 45 46 47 48 49 50 51 53 54 55 56'.split(),CODES,strict=True))
codes=set(re.findall(r'href="tl_2025_(\d{5})_addrfeat.zip"',(root/'list').read_text()))
def records(f):
    with zipfile.ZipFile(f) as z:
        stem='tl_2025_'+f.stem+'_addrfeat'
        with z.open(stem+'.dbf') as table,z.open(stem+'.shp') as shapes:
            n,h,r=struct.unpack_from('<IHH',table.read(32),4)
            assert r==281 and h==833
            table.seek(h)
            shapes.read(100)
            for seq in range(n):
                row=table.read(r)
                idx,words=struct.unpack('>II',shapes.read(8))
                geom=shapes.read(2*words)
                if idx!=seq+1 or len(row)!=r or len(geom)!=words*2:raise ValueError(f)
                if row[0]==42 or len(geom)<80 or geom[:4]!=b'\x03\0\0\0':continue
                parts,count=struct.unpack_from('<II',geom,36)
                if parts!=1 or count<2:continue
                label=row[97:197].strip().decode('utf8','replace')
                if not label:continue
                for start,zippos,parity in ((197,245,265),(221,250,266)):
                    a=row[start:start+12].strip()
                    b=row[start+12:start+24].strip()
                    if not a.isdigit() or not b.isdigit():continue
                    a,b=int(a),int(b)
                    post=row[zippos:zippos+5].decode('ascii').strip()
                    yield post,label,a,b,chr(row[parity]),geom[48:48+16*count]
def build(code):
    state=states[code]
    counties=sorted(c for c in codes if c.startswith(code))
    if not counties:raise ValueError(state)
    path=out/(state+'.sqlite')
    if path.exists():return
    temp=path.with_suffix('.building')
    temp.unlink(missing_ok=True)
    db=sqlite3.connect(temp)
    db.executescript('pragma journal_mode=off;pragma synchronous=off;pragma cache_size=-12288;pragma temp_store=file;create table ranges(zip text,street text,a integer,b integer,parity text,shape blob);')
    for county in counties:
        file=root/(county+'.zip')
        if '--wait' in sys.argv:
            for _ in range(600):
                if file.exists():break
                time.sleep(3)
        db.executemany('insert into ranges values(?,?,?,?,?,?)',records(file))
        db.commit()
    db.execute('create index postal on ranges(zip,a)')
    db.execute('create index street on ranges(street collate nocase)')
    total=db.execute('select count(*) from ranges').fetchone()[0]
    if not total:raise ValueError(state)
    db.close()
    temp.replace(path)
    print(state,len(counties),total,flush=True)
if __name__=='__main__':
    for key in sorted(states,key=lambda k:k not in ('04','35','49')):build(key)
