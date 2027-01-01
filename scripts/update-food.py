"""Refresh public inventory data without touching stock or the signed runtime."""
from contextlib import closing
import hashlib
import json
import os
from pathlib import Path
import platform
import re
import runpy
import shutil
import sqlite3
import subprocess
import sys
import tempfile

HERE = Path(__file__).resolve().parent
USDA = 'https://fdc.nal.usda.gov'
WORLD = 'https://static.openfoodfacts.org/data/en.openfoodfacts.org.products.csv.gz'
DATASET = 'openfoodfacts/product-database'
GIB = 1024**3
CATALOGS = {
    'usda': ('BrandedFoods.sqlite', 'food-catalog.py', 100000, 4),
    'world-foods': ('OpenFoodFacts.sqlite', 'open-food-facts.py', 1000000, 3),
}


def progress(text):
    print('Food ' + text, flush=True)


def space(folder, minimum):
    if shutil.disk_usage(folder).free < minimum:
        raise OSError(28, 'Insufficient disk space')


def download(url, path, limit):
    subprocess.run(['curl.exe' if os.name == 'nt' else '/usr/bin/curl', '-q', '-fsSL',
                    '--proto', '=https', '--connect-timeout', '20', '--speed-limit', '1024',
                    '--speed-time', '120', '--retry', '2', '--max-filesize', str(limit),
                    '-o', str(path), url], check=True)
    if not 0 < path.stat().st_size <= limit:
        raise ValueError('Invalid download size')


def checksum(path):
    with path.open('rb') as stream:
        return hashlib.file_digest(stream, 'sha256').hexdigest()


def branded_release(page):
    dates = re.findall(r'/fdc-datasets/FoodData_Central_branded_food_csv_(\d{4}-\d{2}-\d{2})\.zip', page)
    if not dates:
        raise ValueError('No USDA branded release')
    return max(dates)


def current(path, version):
    if not path.is_file():
        return False
    try:
        with closing(sqlite3.connect(path.as_uri()+'?mode=ro', uri=True)) as db:
            return db.execute('SELECT release FROM fieldbook_source').fetchone() == (version,)
    except sqlite3.Error:
        return False


def record(db, version):
    with db:
        db.execute('CREATE TABLE IF NOT EXISTS fieldbook_source(release TEXT)')
        db.execute('DELETE FROM fieldbook_source')
        db.execute('INSERT INTO fieldbook_source VALUES (?)', (version,))


def catalog(name, root, tmp):
    filename, script, minimum, schema = CATALOGS[name]
    output = root/filename
    source = tmp/'download'
    if name == 'usda':
        progress('Checking USDA releases…')
        download(USDA+'/download-datasets/', tmp/'page', 4*1024**2)
        version = branded_release((tmp/'page').read_text(encoding='utf8'))
        if current(output, version):
            return False
        space(root, 3*GIB)
        progress('Downloading USDA branded foods · '+version)
        download(USDA+'/fdc-datasets/FoodData_Central_branded_food_csv_'+version+'.zip', source, 2*GIB)
    else:
        space(root, 8*GIB)
        progress('Downloading the worldwide Open Food Facts catalog…')
        download(WORLD, source, 5*GIB)
        version = checksum(source)
        if current(output, version):
            return False
    progress('Building the barcode index…')
    staged = tmp/filename
    runpy.run_path(str(HERE/script))['build'](source, staged)
    progress('Checking barcode coverage and database integrity…')
    with closing(sqlite3.connect(staged)) as db:
        if (db.execute('PRAGMA user_version').fetchone() != (schema,) or
                db.execute('SELECT count(*) FROM products').fetchone()[0] < minimum or
                db.execute('PRAGMA quick_check').fetchone() != ('ok',)):
            raise ValueError('Incomplete catalog')
        record(db, version)
    os.replace(staged, output)
    return True


def photo_target():
    if sys.platform == 'win32':
        return 'win-x64'  # The bundled Python also runs as x64 on Windows Arm.
    cpu = 'arm64' if platform.machine().lower() in ('arm64','aarch64') else 'x64'
    return ('mac' if sys.platform == 'darwin' else 'linux')+'-'+cpu


def photos(root, tmp, cache):
    output = root/'FoodImages.sqlite'
    progress('Checking the Open Food Facts photo release…')
    download('https://huggingface.co/api/datasets/'+DATASET+'?blobs=true', tmp/'metadata', 4*1024**2)
    info = json.loads((tmp/'metadata').read_bytes())
    revision = info['sha']
    entry, = [f for f in info['siblings'] if f['rfilename'] == 'food.parquet']
    version = entry['lfs']['sha256']
    if not re.fullmatch('[0-9a-f]{40}', revision) or not re.fullmatch('[0-9a-f]{64}', version):
        raise ValueError('Invalid image catalog metadata')
    if current(output, version):
        return False
    manifest = cache/(version+'.csv')
    options = []
    if not manifest.exists():
        size = int(entry['size'])
        if not 0 < size <= 32*GIB:
            raise ValueError('Invalid image catalog size')
        space(root, 16*GIB+size)
        progress(f'Downloading {size/GIB:.1f} GiB of photo metadata…')
        source = tmp/'food.parquet'
        download('https://huggingface.co/datasets/'+DATASET+'/resolve/'+revision+'/food.parquet', source, size)
        if checksum(source) != version:
            raise ValueError('Photo metadata checksum mismatch')
        os.environ['FIELD_PYTHON_TARGET'] = photo_target()
        spec = json.loads((HERE/'food-wheels.json').read_text())[photo_target()]
        wheel = tmp/'reader.whl'
        download(spec['url'], wheel, 128*1024**2)
        # food-images verifies the pinned reader hash before loading it.
        options = ['--source', str(source), '--wheel', str(wheel)]
        progress('Preparing the worldwide photo list…')
    else:
        space(root, 15*GIB)
        progress('Resuming product photos…')
    sys.path.insert(0, str(HERE.parent/'runtime/bulk'))
    script = HERE/'food-images.py'
    sys.argv = [str(script), str(manifest), str(output), '--workers', '48', *options]
    runpy.run_path(str(script), run_name='__main__')
    with closing(sqlite3.connect(output)) as db:
        record(db, version)
    manifest.unlink(missing_ok=True)
    return True


def update(name, root):
    import fcntl
    cache = root/'Updates'/'food'
    cache.mkdir(parents=True, exist_ok=True)
    with (cache/'update.lock').open('a') as lock:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        with tempfile.TemporaryDirectory(dir=cache) as folder:
            tmp = Path(folder)
            if name != 'usda':
                notice = 'OpenFoodFacts-NOTICE.txt'
                shutil.copyfile(HERE.parent/notice, tmp/notice)
                os.replace(tmp/notice, root/notice)
            if name == 'food-images':
                return photos(root, tmp, cache)
            return catalog(name, root, tmp)


if __name__ == '__main__':
    try:
        if not update(sys.argv[1], Path(sys.argv[2]).resolve()):
            print('Current release already installed', flush=True)
    except BlockingIOError:
        print('busy', flush=True)
        raise
    except (OSError, sqlite3.Error) as exc:
        if getattr(exc, 'errno', None) == 28 or getattr(exc, 'sqlite_errorcode', None) == sqlite3.SQLITE_FULL:
            print('space', flush=True)
        raise
