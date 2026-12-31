"""Build offline state directories and publish each verified file independently."""
from contextlib import closing
import fcntl
import gzip
import hashlib
import json
import os
from pathlib import Path
import re
import runpy
import shutil
import sqlite3
import sys
import tempfile

HERE=Path(__file__).resolve().parent
sys.path.insert(0,str(HERE))
import overture

merge=runpy.run_path(str(HERE/'unify-places.py'))['build']
food=runpy.run_path(str(HERE/'update-food.py'))


def progress(text):
    print('Directory '+text,flush=True)


def latest():
    release=overture.metadata('https://stac.overturemaps.org/catalog.json')['latest']
    if not re.fullmatch(r'\d{4}-\d\d-\d\d\.\d+',release):
        raise ValueError('Invalid release')
    return release


def reader(tmp):
    # The same pinned Python 3.12 reader as the product photo importer.
    import zipfile
    spec=json.loads((HERE/'food-wheels.json').read_text())[food['photo_target']()]
    wheel=tmp/'reader.whl'
    food['download'](spec['url'],wheel,128*1024**2)
    if food['checksum'](wheel)!=spec['sha256']:
        raise ValueError('Invalid Parquet reader')
    with zipfile.ZipFile(wheel) as archive:
        archive.extractall(tmp)
    sys.path.insert(0,str(tmp))
    import duckdb
    platform=duckdb.sql('pragma platform').fetchone()[0]
    if not re.fullmatch('[a-z0-9_]+',platform):raise ValueError('Unknown platform')
    # DuckDB verifies the signature when loading its extension.
    url=f'https://extensions.duckdb.org/v{duckdb.__version__}/{platform}/httpfs.duckdb_extension.gz'
    food['download'](url,tmp/'httpfs.gz',64*1024**2)
    with gzip.open(tmp/'httpfs.gz') as src,(tmp/'httpfs.duckdb_extension').open('wb') as dst:
        shutil.copyfileobj(src,dst)


def installed(path):
    if not path.is_file():return None
    with closing(sqlite3.connect(path.resolve().as_uri()+'?mode=ro',uri=True)) as db:
        return db.execute('select release from metadata where version=2').fetchone()


def digest(path):
    h=hashlib.sha256()
    with path.open('rb') as stream:
        for chunk in iter(lambda:stream.read(2**20),b''):h.update(chunk)
    return h.digest()


def publish(src,dest):
    dest.parent.mkdir(exist_ok=True,parents=True)
    with tempfile.TemporaryDirectory(dir=dest.parent) as tmp:
        stage=Path(tmp)/dest.name
        shutil.copyfile(src,stage)
        if digest(stage)!=digest(src) or installed(stage)!=(overture.RELEASE,):
            raise ValueError('Copy verification failed')
        os.replace(stage,dest)


def build_state(root,work,state):
    folder=work/overture.RELEASE
    parts=[(kind,p) for kind in ('places','addresses')
           for p in sorted((folder/kind).glob(f'[0-9]*/st={state}/*.csv'))]
    region=json.loads((root/'Maps/region.json').read_text())
    bounds=region['boxes'][region['states'].index(state)]
    with tempfile.TemporaryDirectory(dir=work) as tmp:
        source,out=Path(tmp)/'source.sqlite',Path(tmp)/'combined.sqlite'
        overture.build(parts,source,bounds=bounds,allow_empty=state in ('NH','HI'))
        merge(source,root,out,state)
        dest=root/'Overture'/f'{state}.sqlite'
        if dest.exists() and out.stat().st_size<dest.stat().st_size*.7:
            raise ValueError('Unexpected state coverage loss')
        publish(out,dest)
        progress(f'{state} verified · {dest.stat().st_size:,} bytes')


def update(root,mode=None):
    cache=root/'Updates'/'overture'
    cache.mkdir(exist_ok=True,parents=True)
    with (cache/'update.lock').open('a') as lock:
        fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
        # Initial setup can download alongside the archives, then index
        # the same release after both local source catalogs are complete.
        pin=cache/'initial-release'
        release=pin.read_text() if mode=='--build' else latest()
        if not re.fullmatch(r'\d{4}-\d\d-\d\d\.\d+',release):
            raise ValueError('Invalid release')
        overture.RELEASE=release
        folder=cache/release
        pending=[st for st in overture.STATES if installed(root/'Overture'/f'{st}.sqlite')!=(overture.RELEASE,)]
        if not pending:
            progress('Already up to date · '+overture.RELEASE)
            return
        if mode!='--build':
            food['space'](root,24*1024**3)
            with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as tmp:
                reader(Path(tmp))
                download=runpy.run_path(str(HERE/'overture-download.py'))['download']
                for kind in ('places','addresses'):
                    progress('Downloading US '+kind+' · '+release)
                    download(cache,kind,extension=Path(tmp)/'httpfs.duckdb_extension')
            if mode=='--download':
                pin.write_text(release)
                return
        for kind in ('places','addresses'):
            directory=folder/kind
            count=int((directory/'complete').read_text())
            if count<1 or sum(p.is_dir() and p.name.isdigit() for p in directory.iterdir())!=count:
                raise ValueError('Incomplete source partitions')
        for i,state in enumerate(pending):
            progress(f'Building {state} · {i+1} of {len(pending)}')
            build_state(root,cache,state)
        shutil.rmtree(folder)


if __name__=='__main__':
    try:
        update(Path(sys.argv[1]).resolve(),sys.argv[2] if len(sys.argv)>2 else None)
    except BlockingIOError:
        print('busy',flush=True)
        raise
    except OSError as exc:
        if exc.errno==28:print('space',flush=True)
        raise
