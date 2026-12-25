"""Short-lived map scratch files. Only complete SQLite files reach final names."""
from contextlib import contextmanager,closing
from pathlib import Path
import hashlib,os,shutil,sqlite3,sys,tempfile,time

GIB=1024**3
RESERVE=64*GIB

def local_scratch(target,inputs):
    if sys.platform!='darwin' or os.getenv('FIELD_MAP_SCRATCH')=='0':return None
    base=Path('/private/tmp')
    try:
        if base.stat().st_dev==target.parent.stat().st_dev:return None
        estimate=max(8*GIB,12*sum(Path(p).stat().st_size for p in inputs))
        if shutil.disk_usage(base).free>=RESERVE+estimate:return base
    except OSError:pass
    return None

def publish(source,target):
    # Use a sibling for the final rename, even on a cross-volume copy.
    with tempfile.TemporaryDirectory(prefix='.publishing-',dir=target.parent) as tmp:
        stage=Path(tmp)/target.name
        if source.stat().st_dev==target.parent.stat().st_dev:
            source.replace(stage)
        else:
            digest=hashlib.sha256()
            with source.open('rb') as src,stage.open('xb') as out:
                while block:=src.read(1024**2):
                    digest.update(block)
                    out.write(block)
                out.flush()
                os.fsync(out.fileno())
            with stage.open('rb') as dest:
                if hashlib.file_digest(dest,'sha256').digest()!=digest.digest():
                    raise IOError('Map database copy mismatch')
        with closing(sqlite3.connect(stage.resolve().as_uri()+'?mode=ro&immutable=1',uri=True)) as db:
            if db.execute('pragma quick_check').fetchone()!=('ok',):
                raise IOError('Invalid staged database: '+target.name)
        stage.replace(target)

@contextmanager
def building(target,inputs=()):
    target=Path(target).resolve()
    local=local_scratch(target,inputs)
    try:
        directory=tempfile.TemporaryDirectory(prefix='fieldbook-map-',dir=local or target.parent)
    except OSError:
        if not local:raise
        local=None
        directory=tempfile.TemporaryDirectory(prefix='fieldbook-map-',dir=target.parent)
    with directory as tmp:
        original={key:os.environ.get(key) for key in ('TMPDIR','SQLITE_TMPDIR')}
        try:
            if local:
                print('Using Mac SSD scratch for',target.name,flush=True)
                os.environ.update(TMPDIR=tmp,SQLITE_TMPDIR=tmp)
            source=Path(tmp)/target.name
            with closing(sqlite3.connect(source)) as db:
                if local:
                    deadline=0
                    def low_space():
                        nonlocal deadline
                        if time.monotonic()<deadline:return 0
                        deadline=time.monotonic()+2
                        return int(shutil.disk_usage(tmp).free<RESERVE)
                    db.set_progress_handler(low_space,100000)
                yield db
                db.commit()
            publish(source,target)
        finally:
            for key,value in original.items():
                if value is None:os.environ.pop(key,None)
                else:os.environ[key]=value
