"""Stream US DOT NAD release 24, validate the ZIP CRC, index usable street points by state."""
import sys,os,struct,zipfile,zlib,csv,sqlite3,collections,io
from pathlib import Path
if hasattr(os,'nice'):os.nice(16)
root,out=map(Path,sys.argv[1:3])
sys.path.insert(0,str(root/'tools'))
import subprocess
from regions import CODES
size=8477543836
import ctypes,time
if sys.platform=='darwin':lib=ctypes.CDLL(None)
def wait_for_memory():
    if sys.platform!='darwin':return
    level=ctypes.c_int()
    size=ctypes.c_size_t(4)
    while not lib.sysctlbyname(b'kern.memorystatus_vm_pressure_level',ctypes.byref(level),ctypes.byref(size),None,0):
        if level.value==1 and os.getloadavg()[0]<5.5:return
        time.sleep(10)
def lines(path):
    if path.stat().st_size!=size:raise ValueError('Incomplete NAD download')
    if os.getenv('FIELD_IMPORT_WORKER'):
        from nad_zip import stream_lines
        yield from stream_lines(path,'TXT/NAD_r24.txt')
        return
    # A pipe bounds queued output. 7-Zip checks CRC and exits nonzero on damage.
    with subprocess.Popen([str(root/'7zz'),'x','-mmt=1','-so',str(path),'TXT/NAD_r24.txt'],
                          stdout=subprocess.PIPE,encoding='utf-8',bufsize=65536) as proc:
        try:
            yield from proc.stdout
            if proc.wait():raise RuntimeError('NAD extraction or CRC check failed')
        finally:
            if proc.poll() is None:proc.terminate()
def ingest():
    databases={}
    def connection(state):
        if state not in databases:
            p=out/('points-'+state+'.building')
            p.unlink(missing_ok=True)
            db=sqlite3.connect(p)
            db.executescript('pragma journal_mode=off;pragma synchronous=off;pragma cache_size=-128;create table points(zip text,num integer,street text,city text,lat real,lon real);')
            databases[state]=db
        return databases[state]
    wait_for_memory()
    reader=csv.reader(lines(root/'nad-txt.zip'))
    fields=next(reader)
    assert fields[13]=='StNam_Full' and fields[40]=='Latitude'
    valid=set(CODES)
    buffers=collections.defaultdict(list)
    counts=collections.Counter()
    def flush():
        for state,rows in buffers.items():
            db=connection(state)
            db.executemany('insert into points values(?,?,?,?,?,?)',rows)
            db.commit()
            counts[state]+=len(rows)
        buffers.clear()
    for i,r in enumerate(reader,1):
        if i%4000==0:
            flush()
            wait_for_memory()
        if i%400000==0:print(i,sum(counts.values()),flush=True)
        if len(r)!=len(fields):raise ValueError('Invalid record '+str(i))
        st=r[33]
        if st not in valid or not r[4].isdigit() or not r[13] or not r[34].isdigit() or len(r[34])>5:continue
        try:lat,lon=float(r[40]),float(r[39])
        except ValueError:continue
        if not (17<lat<73 and -180<=lon<=180 and abs(lon)>60):continue
        city=next((x for x in (r[24],r[23],r[25],r[26]) if x and x.lower() not in ('not stated','unincorporated','unknown','not applicable')),'')
        buffers[st].append((r[34].zfill(5),r[4],r[13],city,lat,lon))
    flush()
    for db in databases.values():db.close()
    print('NAD CRC verified',i,counts,flush=True)
    (out/'.nad-imported').write_text(str(i))
if not (out/'.nad-imported').exists():ingest()
for file in sorted(out.glob('points-*.building')):
    db=sqlite3.connect(file)
    db.executescript('pragma cache_size=-4096;pragma temp_store=file;pragma synchronous=off;create index if not exists postal on points(zip,num);')
    print(file.stem,db.execute('select count(*) from points').fetchone()[0],flush=True)
    db.close()
    file.replace(file.with_suffix('.sqlite'))
