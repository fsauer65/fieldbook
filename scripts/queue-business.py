"""Wait outside the encoder lock until a running place build and catalogs are complete."""
import fcntl, os, sys, sqlite3, time, subprocess
from pathlib import Path
from contextlib import closing
sys.path.insert(0,str(Path(__file__).resolve().parent))
from regions import CODES

def ready(root):
    for key in ['stores','places',*CODES]:
        path=root/'PlaceSearch'/(key+'.sqlite')
        if not path.is_file():return False
        with closing(sqlite3.connect(path.as_uri()+'?mode=ro',uri=True)) as db:
            if db.execute('select done from status').fetchone()!=(1,):return False
    return True

def main(root):
    device=root.stat()
    folder=root/'Businesses'
    print('Waiting for existing vectors and all 51 catalogs',flush=True)
    attempts=0
    while True:
        if not os.path.samestat(device,root.stat()):raise RuntimeError('Drive changed')
        missing=[code for code in CODES if not (folder/(code+'.sqlite')).is_file()]
        if missing and len(sys.argv)>2:
            with (folder/'.lock').open('a') as f:
                try:fcntl.flock(f,fcntl.LOCK_EX|fcntl.LOCK_NB)
                except BlockingIOError:
                    time.sleep(30)
                    continue
            if attempts>=3:raise SystemExit('Incomplete business sources: '+', '.join(missing))
            attempts+=1
            print('Retry missing catalogs',missing,flush=True)
            subprocess.run([sys.executable,'-B',str(Path(__file__).with_name('businesses.py')),str(root),sys.argv[2],'--discard-downloads','--states',*missing])
            continue
        if not missing and ready(root):
            cmd=[sys.executable,'-B',str(Path(__file__).with_name('place-vectors.py')),str(root),'--with-businesses']
            # Let guard.enter acquire its own lock. Retry only a busy lock.
            job=subprocess.run(cmd,stderr=subprocess.PIPE,text=True)
            if job.returncode==0:break
            if 'Another Fieldbook indexer or benchmark is active.' not in job.stderr:raise SystemExit(job.stderr or job.returncode)
        time.sleep(30)
    print('Business vector refresh complete',flush=True)

if __name__=='__main__':main(Path(sys.argv[1]).resolve(strict=True))
