"""Refresh only named public datasets. Never write to the signed app or base snapshot."""
import signal, fcntl, os, runpy, shutil, sqlite3, subprocess, sys, tempfile
from pathlib import Path

scripts = Path(__file__).resolve().parent
sys.path.insert(0, str(scripts))
from regions import CODES

def download(url, path):
    subprocess.run([('curl.exe' if os.name=='nt' else '/usr/bin/curl'),'-q','-fsSL','--proto','=https','--max-filesize','180000000',
                    '--connect-timeout','10','--max-time','300','--retry','2',url,'-o',str(path)],check=True)

def validate(path, name):
    with sqlite3.connect(path.resolve().as_uri()+'?mode=ro',uri=True) as db:
        db.execute('pragma cache_size=-2048')
        if db.execute('pragma quick_check').fetchone()!=('ok',):
            raise ValueError('Database check failed')
        table='stores' if name=='stores' else 'places'
        totals=dict(db.execute(f'select state,count(*) from {table} group by state'))
        if set(CODES)-totals.keys() or sum(totals.values()) < (180000 if name=='stores' else 1700000):
            raise ValueError('Incomplete US coverage')
        if name=='places' and db.execute('select count(*) from zip').fetchone()[0]<35000:
            raise ValueError('Incomplete postal data')
        if name=='stores' and db.execute("select count(*) from stores where k<>'' and length(zip)=5").fetchone()[0]<180000:
            raise ValueError('Incomplete business names or ZIPs')
    db.close()

def refresh(root,name):
    if name not in ('stores','places') or not (root/'US'/(name+'.sqlite')).is_file():
        raise ValueError('Missing original data')
    out=root/'Updates'
    out.mkdir(exist_ok=True)
    with (out/'.lock').open('a') as lock:
        try:
            fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
        except BlockingIOError:
            print('busy',flush=True)
            return 1
        if shutil.disk_usage(out).free < (9 if name=='stores' else 11)*1024**3:
            print('space',flush=True)
            return 1
        with tempfile.TemporaryDirectory(dir=out,prefix='.refresh-') as folder:
            stage=Path(folder)
            if name=='places':
                download('https://download.geonames.org/export/zip/US.zip',stage/'US.zip')
                download('https://download.geonames.org/export/dump/US.zip',stage/'places.zip')
                print('indexing',flush=True)
            sys.argv=['us-'+name+'.py',folder,folder]
            runpy.run_path(str(scripts/sys.argv[0]),run_name='__main__')
            print('checking',flush=True)
            path=stage/(name+'.sqlite')
            validate(path,name)
            with path.open('r+b') as f:os.fsync(f.fileno())
            print('embedding',flush=True)
            subprocess.run([sys.executable,'-IB',str(scripts/'place-vectors.py'),str(stage),name],check=True)
            (stage/'PlaceSearch'/path.name).replace(out/('search-'+path.name))
            path.replace(out/path.name)
    return 0

if __name__=='__main__':
    def stop(*args):
        raise SystemExit(1)
    signal.signal(signal.SIGTERM,stop)
    raise SystemExit(refresh(Path(sys.argv[1]),sys.argv[2]))
