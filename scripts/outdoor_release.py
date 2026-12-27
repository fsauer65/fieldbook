"""Publish complete outdoor generations. Existing windows keep their pinned version."""
import fcntl, json, os, shutil, sqlite3, subprocess, sys, tempfile, time, uuid
from pathlib import Path
scripts=Path(__file__).resolve().parent
def run(script,*args,**kw):
    return subprocess.run([sys.executable,'-IB',scripts/script,*args],check=True,**kw)

def validate(directory):
    d=json.loads((directory/'index.json').read_text())
    if len(d['sites'])<350 or len(d['stations'])<900 or len(d['species'])<32:raise ValueError('Incomplete directory')
    ranges=[s['range'] for s in d['species'] if s.get('range')]
    if len(set(ranges))!=15:raise ValueError('Missing wildlife ranges')
    for r in ranges:
        if not json.loads((directory/(r+'.json')).read_text()):raise ValueError(r)
    with sqlite3.connect((directory/'land.sqlite').as_uri()+'?mode=ro',uri=True) as db:
        if db.execute('pragma quick_check').fetchone()!=('ok',):raise ValueError('Land index')
        if db.execute('select count(*) from bounds').fetchone()[0]<5000:raise ValueError('Coverage')
    if len(list((directory/'Reference').glob('ref-*.sqlite')))!=4:raise ValueError('Guides')

def index(directory):
    print('Outdoor maps · Indexing guide text',flush=True)
    while True:
        try:
            run('vectors.py',directory,'--only','ref-',stderr=subprocess.PIPE)
            break
        except subprocess.CalledProcessError as err:
            if b'Another Fieldbook indexer' not in err.stderr:raise
            print('Outdoor maps · Waiting for other indexing to finish',flush=True)
            time.sleep(60)
    run('release-search.py',directory,'--only','ref-')

def publish(root):
    updates=root/'Updates'
    updates.mkdir(exist_ok=True)
    with (updates/'outdoors.lock').open('a') as lock:
        try:fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
        except BlockingIOError:
            print('busy',flush=True)
            raise
        if min(shutil.disk_usage(root).free,shutil.disk_usage(tempfile.gettempdir()).free)<1024**3:
            print('space',flush=True)
            raise ValueError('Low space')
        token='outdoors-'+uuid.uuid4().hex
        folder=updates/token
        folder.mkdir()
        pointer=updates/'outdoors.current'
        try:
            print('Outdoor maps · Downloading refuge and station directories',flush=True)
            with tempfile.TemporaryDirectory(prefix='fieldbook-outdoor-') as cache:
                run('outdoors.py',cache,folder)
            validate(folder)
            index(folder)
            tmp=updates/'outdoors.next'
            tmp.write_text(token)
            tmp.replace(pointer)
        except Exception:
            shutil.rmtree(folder,ignore_errors=True)
            raise
if __name__=='__main__':
    root=Path(sys.argv[1]).resolve()
    if sys.argv[2:]==['--index-only']:
        validate(root)
        index(root)
    elif sys.argv[2:]==['--check']:validate(root)
    else:publish(root)

