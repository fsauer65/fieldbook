"""Build a resumable offline product photo and label index from OFF's food.parquet and AWS mirror."""
import argparse
import asyncio
from concurrent.futures import ThreadPoolExecutor
import gzip
import io
import json
from pathlib import Path
import re
import shutil
import sqlite3

import http.client
import threading
from PIL import Image

BASE = 'https://openfoodfacts-images.s3.eu-west-3.amazonaws.com/data/'


def manifest(source, target):
    # A selected front is a reference to a numeric raw upload, not necessarily image 1.
    import duckdb
    db = duckdb.connect(config={'threads': 4, 'memory_limit': '2GB'})
    db.read_parquet(str(source)).create_view('foods')
    db.sql("""
        WITH refs AS (
          SELECT code, lang, unnest(images) AS photo FROM foods
          WHERE regexp_full_match(code, '[0-9]{8}|[0-9]{12,14}')
        )
        SELECT code,
          arg_max(photo.imgid, (photo.key='front_'||lang, photo.rev))
            FILTER (WHERE photo.key LIKE 'front%') AS front,
          max(photo.imgid) FILTER (WHERE photo.key='nutrition_en') AS label
        FROM refs WHERE photo.imgid > 0 AND
          (regexp_full_match(photo.key,'front(_[a-z]+)?') OR photo.key='nutrition_en')
        GROUP BY code ORDER BY code
    """).write_csv(str(target), header=False)
    db.close()


def path(code):
    return '/'.join([code[:3], code[3:6], code[6:9], code[9:]]) if len(code)>9 else code


def photo(raw):
    # Retain the 400px derivative byte-for-byte. Rendering size belongs to the UI.
    with Image.open(io.BytesIO(raw), formats=['JPEG']) as im:
        if max(im.size) > 400:
            raise ValueError('Oversize photo')
        im.load()
    return raw


def label_data(raw):
    with gzip.GzipFile(fileobj=io.BytesIO(raw)) as f:
        text = json.loads(f.read(4000000))['responses'][0]['fullTextAnnotation']['text']
    text = ' '.join(text.lower().split())
    counts = re.findall(r'\b(\d+(?:\.\d+)?) servings? per (?:container|package)\b', text)
    portion = re.search(r'serving size [^()]{0,60}\((\d+(?:\.\d+)?)\s*(g|ml)\b', text)
    if len(counts)!=1 or not portion or not 0<float(counts[0])<=10000 or 'nutrition facts' not in text:
        return None
    result = dict(count=float(counts[0]), serving=float(portion[1]), unit=portion[2])
    if not re.search(r'per (?:container|package)\b',re.sub(r'servings? per (?:container|package)','',text)):
        for name, key in [('protein','protein'),('total fat','fat'),('total carbohydrate','carbs')]:
            values = re.findall(r'\b'+name+r' (\d+(?:\.\d+)?)\s*g\b', text)
            if len(values)==1 and float(values[0])<=result['serving']:
                result[key]=float(values[0])
    return json.dumps(result)


def database(output):
    db=sqlite3.connect(output, timeout=15)
    db.executescript('''CREATE TABLE IF NOT EXISTS thumbnails(
        code TEXT PRIMARY KEY, front INTEGER, image BLOB, nutrition INTEGER, label TEXT);
''')
    return db


# One persistent HTTPS connection per network worker. SQLite writes stay
# on the event loop and commit once per batch, even on slow flash drives.
connections = threading.local()


def get_object(key):
    if not hasattr(connections, 'client'):
        connections.client = http.client.HTTPSConnection(BASE.split('/')[2], timeout=30)
    client = connections.client
    try:
        client.request('GET', '/data/'+key, headers={'User-Agent':'Fieldbook offline catalog builder/1.0'})
        response = client.getresponse()
        if response.status == 404:
            response.read(4096)
            client.close()
            return None
        if response.status != 200:
            raise OSError(f'Image server HTTP {response.status}')
        if not response.length or response.length > 1000000:
            client.close()
            return None
        return response.read()
    except BaseException:
        client.close()
        raise


async def fetch(key, convert, pool=None):
    for attempt in range(4):
        try:
            raw = await asyncio.get_running_loop().run_in_executor(pool, get_object, key)
            if raw is None:
                return None
            try:
                return convert(raw)
            except (IndexError, KeyError, ValueError, OSError, TypeError, EOFError):
                return None
        except (http.client.HTTPException, OSError):
            if attempt == 3:
                raise
            await asyncio.sleep(2**attempt)


async def build(args):
    db=database(args.output)
    failures=0
    workers=getattr(args,'workers',16)
    pool=ThreadPoolExecutor(max_workers=workers)
    gate=asyncio.Semaphore(workers)

    async def update(record):
        code, front, nutrition=record.strip().split(',')
        if not code.isascii() or not code.isdigit() or len(code) not in (8,12,13,14):
            return
        key=code.zfill(14)
        if int(key)==0 or sum(int(c)*(3 if i%2 else 1) for i,c in enumerate(key[::-1]))%10:
            return
        front=int(front or 0)
        nutrition=int(nutrition or 0)
        previous=db.execute("SELECT front,nutrition,substr(image,1,2),label FROM thumbnails WHERE code=?",(key,)).fetchone()
        if previous and previous[:2]==(front,nutrition) and (not front or previous[2]==b'\xff\xd8'):
            return
        async with gate:
            base=path(code)+'/'
            image=await fetch(base+str(front)+'.400.jpg',photo,pool) if front else None
            if previous and previous[1]==nutrition:
                label=previous[3]
            else:
                label=await fetch(base+str(nutrition)+'.json.gz',label_data,pool) if nutrition else None
        # The mirror can lag a new upload. Keep working data until its replacement arrives.
        if previous and front and image is None and previous[2]:
            front = previous[0]
            image = db.execute('SELECT image FROM thumbnails WHERE code=?', (key,)).fetchone()[0]
        if previous and nutrition and label is None and previous[3]:
            nutrition, label = previous[1], previous[3]
        return key,front,image,nutrition,label

    # Keep two batches in flight so a slow request does not idle all other workers.
    pending=None
    incomplete = 0
    try:
        with args.manifest.open() as f:
            from itertools import islice
            def schedule(batch):
                return asyncio.gather(*(update(r) for r in batch),return_exceptions=True)
            batch=list(islice(f,256))
            pending=schedule(batch)
            offset=0
            while batch:
                current=pending
                following=list(islice(f,256))
                pending=schedule(following)
                results=await current
                rows=[r for r in results if isinstance(r,tuple)]
                errors=[r for r in results if isinstance(r,Exception)]
                incomplete += len(errors)
                if errors:
                    print('Retry on next run:',len(errors),repr(errors[0]),flush=True)
                failures=failures+1 if errors and not rows else 0
                if failures>=3:
                    raise errors[0]
                if rows:
                    if shutil.disk_usage(args.output.parent).free<15*1024**3 or args.output.stat().st_size>256*1024**3:
                        raise OSError(28, 'Image archive size or free disk threshold reached')
                    with db:
                        db.executemany('INSERT OR REPLACE INTO thumbnails VALUES(?,?,?,?,?)',rows)
                    print(offset+len(batch),'processed;',sum(bool(r[2]) for r in rows),'photos,',
                          sum(bool(r[4]) for r in rows),'labels this batch',flush=True)
                if not rows and (not following or offset % 8192 == 0):
                    print(offset+len(batch),'processed; checking existing photos',flush=True)
                offset+=len(batch)
                batch=following
        if incomplete:
            raise RuntimeError(f'{incomplete} requests failed. Resume the build to retry.')
        if not db.execute('SELECT 1 FROM thumbnails WHERE image IS NOT NULL LIMIT 1').fetchone():
            raise ValueError('No photos found')
    finally:
        if pending is not None:
            pending.cancel()
            await asyncio.gather(pending,return_exceptions=True)
        pool.shutdown(wait=True)
        db.close()


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('manifest',type=Path)
    parser.add_argument('output',type=Path)
    parser.add_argument('--workers',type=int,default=16,choices=range(1,65),metavar='1-64')
    parser.add_argument('--source',type=Path)
    parser.add_argument('--wheel',type=Path)
    args=parser.parse_args()
    if args.source:
        temp=args.manifest.with_suffix('.tmp')
        if args.wheel:
            import hashlib, os, sys, tempfile, zipfile
            expected = json.loads(Path(__file__).with_name('food-wheels.json').read_text())[os.environ['FIELD_PYTHON_TARGET']]
            wheel = args.wheel.read_bytes()
            if hashlib.sha256(wheel).hexdigest() != expected['sha256']:
                raise ValueError('Invalid Parquet reader')
            # Native extensions may stay locked until Python exits on Windows.
            with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as modules:
                with zipfile.ZipFile(io.BytesIO(wheel)) as archive:
                    archive.extractall(modules)
                sys.path.insert(0,modules)
                manifest(args.source,temp)
        else:
            manifest(args.source,temp)
        temp.replace(args.manifest)
    asyncio.run(build(args))
