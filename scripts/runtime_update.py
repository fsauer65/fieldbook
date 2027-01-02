"""Portable update worker. Run with the current kit's isolated Python reader."""
from concurrent.futures import ThreadPoolExecutor
from contextlib import closing
import json
import os
from pathlib import Path
import re
import runpy
import shutil
import sqlite3
import subprocess
import sys
import tempfile

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import runtime_release as release

FEED = 'https://raw.githubusercontent.com/fsauer65/fieldbook/main/'
FILES = {'dailymed':'DailyMed.sqlite', 'usda':'BrandedFoods.sqlite',
         'food-images':'FoodImages.sqlite', 'world-foods':'OpenFoodFacts.sqlite',
         'wikimed':'WikiMed.sqlite', 'ifixit':'ifixit_en_all_2026-12.zim'}
GIB = 1024**3
MAC_REQUIREMENT = ('=anchor apple generic and certificate leaf[subject.OU] = "9BADX7984Y" '
                   'and certificate leaf[field.1.2.840.113635.100.6.1.13] exists and notarized')


def verify_mac(kit):
    app = kit/'Fieldbook.app'
    try:
        subprocess.run(['/usr/bin/codesign', '--verify', '--strict', '--deep', '--all-architectures',
                        '-R', MAC_REQUIREMENT, app], check=True)
    except subprocess.CalledProcessError as error:
        raise ValueError('Cannot verify Fieldbook Developer ID and notarization.') from error
    # The Intel importer lives outside the app. Its inventory is sealed inside it.
    intel = kit/'Runtime/mac-x64/resources/app'
    expected = json.loads((app/'Contents/Resources/app/mac-x64.json').read_text())
    actual = {rel.as_posix(): release.sha(src)
              for src, rel in release.PREP['inventory'](intel, Path()) if src.is_file()}
    if not actual or expected != actual:
        raise ValueError('Intel runtime differs from the signed inventory.')


def verify_stamp(kit, pin):
    stamp = json.loads((kit/release.STAMP).read_text())
    if any(stamp[k] != pin[k] for k in ('tag','requirements','index_sha256')):
        raise ValueError('Release metadata mismatch')
    if release.PREP['installed_platforms'](kit) != pin.get('platforms',release.PLATFORMS):
        raise ValueError('Unexpected installed platforms')


def validate(drive):
    work = drive/'.fieldbook-update'
    pin = json.loads((work/'manifest.json').read_text())
    release.validate_manifest(pin)
    verify_stamp(drive, pin)
    release.verify(drive, pin['index_sha256'],pin.get('platforms',release.PLATFORMS))
    # Uninstalled optional collections remain optional. Every replacement in
    # the activation journal must still exist before we discard its backup.
    files = json.loads((work/'ready.json').read_text())
    rules = pin['requirements'].copy()
    targets = {FILES[name]: name for name in rules}
    if not isinstance(files, list) or any(file not in targets for file in files):
        raise ValueError('Invalid update inventory')
    for file in files:
        name = targets[file]
        rules[name] = dict(rules[name], required=True)
    if changes(drive/'Archives', rules):
        raise ValueError('Incompatible installed data')


def metadata(url, limit=4*1024**2):
    # System curl uses the host trust store, including on embedded runtimes.
    command = ['curl.exe' if os.name == 'nt' else '/usr/bin/curl', '-q', '--proto', '=https',
               '-fsL', '--max-time', '6', '--max-filesize', str(limit), url]
    with subprocess.Popen(command, stdout=subprocess.PIPE) as proc:
        data = proc.stdout.read(limit+1)
        if len(data)>limit:
            proc.kill()
            raise ValueError('Oversized metadata')
        if proc.wait() or not data:
            raise ValueError('Metadata unavailable')
    return data.decode()


def version(tag):
    match = re.fullmatch(r'runtime-v(\d+)\.(\d+)\.(\d+)(?:-preview\.(\d+))?', tag)
    if not match:
        raise ValueError('Unknown release version')
    major, minor, patch, preview = match.groups()
    return int(major), int(minor), int(patch), preview is None, int(preview or 0)


def candidate(feed):
    pin = json.loads(metadata(FEED+feed, 65536))
    if pin is None and feed == 'runtime-stable.json':
        return None
    release.validate_manifest(pin)
    if feed == 'runtime-stable.json' and not version(pin['tag'])[3]:
        raise ValueError('Invalid stable channel')
    if not isinstance(pin.get('requirements'), dict):
        raise ValueError('Missing data requirements')
    return pin


def rows(path, sql):
    with closing(sqlite3.connect(path.resolve().as_uri()+'?mode=ro', uri=True, timeout=1)) as db:
        return db.execute(sql).fetchall()


def changes(root, rules):
    result = {}
    for name, rule in rules.items():
        if name not in FILES:
            raise ValueError('Unsupported requirement '+name)
        path = root/FILES[name]
        if not path.exists():
            if rule.get('required'):
                raise ValueError('Missing required collection '+name)
            continue
        if name == 'dailymed':
            fmt = int(dict(rows(path, 'select * from info')).get('sections', 1))
        elif name == 'ifixit':
            state = root/'Vectors'/path.name/'state.json'
            fmt = json.loads(state.read_text()).get('format', 1) if state.exists() else 0
        else:
            fmt = rows(path, 'pragma user_version')[0][0]
        if fmt < rule['format']:
            action = rule['action']
            if (name,action) not in {('dailymed','reindex'),('dailymed','download'),
                                     ('usda','download'),('world-foods','download')}:
                raise ValueError('No safe conversion for '+name)
            result[name] = action
    return result


def freshness(root, name):
    if name == 'elevation':
        maps = root/'Maps'
        if (maps/'ready').is_file() and (maps/'region.json').is_file() and not (maps/'elevation/terrain.sqlite').is_file():
            codes = json.loads((HERE/'elevation-areas.json').read_text())
            if any(not (maps/'elevation'/f'terrain-{code}.sqlite').is_file() for code in codes if code!='US'):
                return 'available'
        return None
    path = root/FILES.get(name, 'Overture')
    if not path.exists():
        return None
    if name == 'overture':
        if not (root/'Businesses').exists() or not (root/'US/stores.sqlite').exists():
            return 'unknown'
        ids = [rows(p, 'select release from metadata where version=2')[0][0]
               for p in path.glob('??.sqlite')]
        if not ids:
            return None
        latest = json.loads(metadata('https://stac.overturemaps.org/catalog.json'))['latest']
        if not re.fullmatch(r'\d{4}-\d\d-\d\d\.\d+',latest):
            return 'unknown'
        def key(value):
            date, number = value.split('.')
            return date, int(number)
        newer = any(key(i)<key(latest) for i in ids)
    elif name == 'wikimed':
        current = max(root.glob('wikipedia_en_medicine_maxi_*.zim')).name
        listing = metadata('https://download.kiwix.org/zim/wikipedia/')
        newer = max(re.findall(r'href="(wikipedia_en_medicine_maxi_\d{4}-\d{2}\.zim)"',listing)) > current
    elif name == 'dailymed':
        import dailymed
        current = json.loads(dict(rows(path, 'select * from info'))['release'])
        latest = dailymed.release_rows(metadata(dailymed.INDEX))
        newer = sorted(map(tuple,current)) != sorted(latest)
    elif name in ('usda','food-images'):
        food = runpy.run_path(str(HERE/'update-food.py'))
        current = rows(path, 'select release from fieldbook_source')[0][0]
        if name == 'usda':
            newer = food['branded_release'](metadata(food['USDA']+'/download-datasets/')) > current
        else:
            catalog = json.loads(metadata('https://huggingface.co/api/datasets/'+food['DATASET']+'?blobs=true'))
            entry, = [f for f in catalog['siblings'] if f['rfilename']=='food.parquet']
            digest = entry['lfs']['sha256']
            if not re.fullmatch('[a-f0-9]{64}',digest):
                return 'unknown'
            newer = current != digest
    else:
        return 'unknown'
    return 'available' if newer else 'current'


def check(drive, channel):
    local = json.loads((drive/release.STAMP).read_text())
    feeds = ['runtime-stable.json']
    if channel == 'preview':
        feeds.append('runtime-release.json')
    root = drive/'Archives'
    result = dict(data={}, incomplete=False)
    choices = []
    with ThreadPoolExecutor(max_workers=7) as pool:
        checks = {name:pool.submit(candidate,name) for name in feeds}
        sources = {name:pool.submit(freshness, root, name) for name in [*FILES,'overture','elevation']}
        for future in checks.values():
            try:
                pin = future.result()
                # A partial drive may add platforms from its exact release.
                if pin and (version(pin['tag']) > version(local['tag']) or
                            (pin['tag']==local['tag'] and local.get('platforms')
                             and pin['index_sha256']==local['index_sha256'])):
                    choices.append(pin)
            except Exception:
                result['incomplete'] = True
        for name, future in sources.items():
            try:
                status = future.result()
            except Exception:
                status = 'unknown'
            if status:
                result['data'][name] = status
    if choices:
        pin = max(choices, key=lambda x:version(x['tag']))
        result['pin'] = pin
        if pin['tag']==local['tag']:
            result['sameVersion'] = True
        try:
            required = changes(root, pin['requirements'])
            result['required'] = required
            # Leave headroom for the standalone restart helper and journal.
            result['space'] = 256*1024**2 + sum(a['expanded']+a['size'] for a in pin['assets'].values()) + sum(
                3*(root/FILES[n]).stat().st_size if action=='reindex' else
                {'usda':3,'world-foods':8,'dailymed':16}[n]*GIB for n,action in required.items())
        except Exception as error:
            result['blocked'] = 'Cannot verify required data. '+str(error)
    return result


def stage(drive, request):
    pin = request['pin'].copy()
    release.validate_manifest(pin)
    platforms = release.PREP['platform_set'](request.get('platforms',release.PLATFORMS))
    init = runpy.run_path(str(HERE.parent/'init.py'))
    import platform
    system, arch = init['host'](platform.system(),platform.machine(),os.environ)
    if ('mac' if system=='mac' else system+'-'+arch) not in platforms:
        raise ValueError('The current computer must be included')
    pin['platforms'] = platforms
    parts = release.selected_parts(platforms)
    reuse = None
    retained = set()
    if request.get('sameVersion'):
        installed = release.PREP['installed_platforms'](drive)
        if not set(installed) < set(platforms):
            raise ValueError('Only additional platforms can be installed for this release.')
        retained = {release.ARCHIVES[n] for n in installed}
        reuse = drive
    root = drive/'Archives'
    work = drive/'.fieldbook-update'
    marker = drive/'.fieldbook-init/build.json'
    if marker.exists() and 'Archives' not in json.loads(marker.read_text())['completed']:
        raise ValueError('Finish drive preparation before updating.')
    required = changes(root, pin['requirements'])
    if required != request['required']:
        raise ValueError('Installed data changed. Check again.')
    cache = work/'cache'/pin['tag']
    saved = 0
    for name, item in pin['assets'].items():
        if name not in parts:
            saved += item['size'] + item['expanded']
            continue
        partial = [p.stat().st_size for p in (cache/name,cache/(name+'.part')) if p.is_file()]
        saved += item['size'] if name in retained else min(item['size'], max([0,*partial]))
        if (cache/release.kit_name(platforms)).exists():
            saved += item['expanded']
    if shutil.disk_usage(drive).free < request['space']-saved:
        raise ValueError('Insufficient free space for this update.')
    work.mkdir(exist_ok=True)
    release.PREP['check'](work)
    if any((work/name).exists() for name in ('previous','trial','ready.json','committed')):
        raise ValueError('Finish the previous update first.')
    # A power loss between renaming the kit and publishing the ready marker.
    if (work/'next').exists():
        shutil.rmtree(work/'next')
    pinfile = work/'manifest.json'
    pinfile.write_text(json.dumps(pin))
    kit = release.install(pinfile, work/'cache', platforms=platforms, reuse=reuse)
    verify_stamp(kit, pin)
    if system == 'mac':
        verify_mac(kit)
    # Use the target importer, which knows how to build its own schema.
    target = init['runtime'](kit, system, arch)
    with tempfile.TemporaryDirectory(dir=work) as tmp:
        data = Path(tmp)
        for name, action in required.items():
            file = FILES[name]
            if action == 'reindex':
                shutil.copyfile(root/file,data/file)
                args = ['scripts/dailymed.py',data,'--reindex-local']
            else:
                args = ['scripts/importers.py',name,data]
            subprocess.run([target['python'],'-IB',*args],cwd=target['core'],check=True)
            if changes(data,{name:dict(pin['requirements'][name],required=True)}):
                raise ValueError('Incompatible replacement '+name)
            (kit/'Archives').mkdir(exist_ok=True)
            (data/file).replace(kit/'Archives'/file)
    if work.joinpath('next').exists():
        raise ValueError('An update is already prepared')
    kit.rename(work/'next')
    with (work/'ready.tmp').open('w') as marker:
        json.dump([FILES[n] for n in required],marker)
        marker.flush()
        os.fsync(marker.fileno())
    (work/'ready.tmp').replace(work/'ready.json')


if __name__ == '__main__':
    mode, folder = sys.argv[1:]
    drive = Path(folder).resolve()
    request = json.load(sys.stdin) if mode in ('stage','check') else {}
    try:
        if mode == 'check':
            print(json.dumps(check(drive, request['channel'])))
        elif mode == 'stage':
            import fcntl
            work = drive/'.fieldbook-update'
            work.mkdir(exist_ok=True)
            release.PREP['check'](work)
            with (work/'stage.lock').open('a+b') as lock:
                fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
                stage(drive, request)
        elif mode == 'validate':
            validate(drive)
        elif mode == 'preactivate':
            verify_mac(drive/'.fieldbook-update/next')
        else:
            raise ValueError('Unknown update mode')
    except Exception as error:
        print(str(error),file=sys.stderr)
        sys.exit(1)
