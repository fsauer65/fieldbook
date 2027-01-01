"""Build and install the universal Fieldbook runtime using the Python standard library."""
import argparse
from concurrent.futures import ThreadPoolExecutor
import json
import os
from pathlib import Path
import re
import runpy
import shutil
import stat
import tempfile
import urllib.error
import urllib.request
import zipfile

ROOT = Path(__file__).resolve().parents[1]
PREP = runpy.run_path(str(ROOT/'scripts/prepare-drive.py'))
INDEX = PREP['MANIFEST']
PARTS = {
    'mac-universal.zip': ('Fieldbook.app', 'Runtime/mac-x64'),
    'windows-x64.zip': ('Runtime/win-x64',),
    'windows-arm64.zip': ('Runtime/win-arm64',),
    'linux-x64.zip': ('Runtime/linux-x64',),
    'linux-arm64.zip': ('Runtime/linux-arm64',),
    'preparation-tools.zip': ('Prepare Fieldbook', 'Start Fieldbook.cmd', 'Start Fieldbook.sh', INDEX),
}
PLATFORMS = list(PREP['PLATFORMS'])
ARCHIVES = {n: ('mac-universal' if n=='mac' else n.replace('win-', 'windows-'))+'.zip' for n in PLATFORMS}


def selected_parts(platforms):
    return [ARCHIVES[n] for n in PREP['platform_set'](platforms)] + ['preparation-tools.zip']


def kit_name(platforms):
    return 'kit' if platforms == PLATFORMS else 'kit-'+''.join(str(PLATFORMS.index(p)) for p in platforms)


LIMIT = 2 * 1024**3
BASE = 'https://github.com/fsauer65/fieldbook/releases/download'
BLOCK = 1024**2


def sha(path):
    return PREP['digest'](path).hex()


def check_tag(tag):
    if not re.fullmatch(r'runtime-v[0-9]+\.[0-9]+\.[0-9]+(?:-[A-Za-z0-9.-]+)?', tag):
        raise ValueError('Expected a runtime-vX.Y.Z tag')


def verify(kit, index_hash, platforms=PLATFORMS):
    index = kit/INDEX
    PREP['check'](index)
    if sha(index) != index_hash or PREP['expected_hashes'](kit,platforms) != PREP['kit_hashes'](kit,platforms):
        raise ValueError(f'Runtime checksum mismatch in {kit}')
    tools = kit/'Prepare Fieldbook'
    required = [tools/name for name in ('init.py','prepare-drive.py','Prepare.cmd','Prepare.sh',
                'Prepare.command','source/scripts/initialize.py')]
    if 'mac' in platforms:
        required.append(kit/'Fieldbook.app/Contents/MacOS/Electron')
    runtime = runpy.run_path(str(ROOT/'init.py'))['runtime']
    for system in ('mac','win','linux'):
        for cpu in ('arm64','x64'):
            if ('mac' if system=='mac' else system+'-'+cpu) not in platforms:
                continue
            paths = runtime(kit,system,cpu)
            required.extend(paths[k] for k in ('python','node','router','builder'))
            if system != 'mac':
                required.append(paths['core'].parents[2]/('Fieldbook.exe' if system=='win' else 'Fieldbook'))
    for path in required:
        if not path.is_file():
            raise ValueError(f'Incomplete universal runtime, missing {path}')


STAMP = 'Fieldbook.release.json'


def archive(kit, output, name, stamp=None):
    dest = output/name
    expanded = 0
    with zipfile.ZipFile(dest,'x',compression=zipfile.ZIP_DEFLATED,compresslevel=5) as z:
        if stamp and name == 'preparation-tools.zip':
            item = zipfile.ZipInfo(STAMP)
            item.external_attr = (stat.S_IFREG | 0o644) << 16
            z.writestr(item, stamp)
            expanded += len(stamp)
        for top in PARTS[name]:
            if top == 'Runtime/mac-x64' and not (kit/top).exists() and (kit/'Fieldbook.app/Contents/Resources/app/x64').is_dir():
                continue  # Legacy kit
            for src, rel in sorted(PREP['inventory'](kit/top,Path(top)),key=lambda entry:entry[1].as_posix()):
                # Keep empty directories and executable bits, omit local metadata.
                folder = src.is_dir()
                item = zipfile.ZipInfo(rel.as_posix()+('/' if folder else ''))
                item.create_system = 3
                if folder:
                    item.external_attr = ((stat.S_IFDIR | 0o755) << 16) | 0x10
                    z.writestr(item,b'')
                else:
                    mode = 0o755 if src.stat().st_mode & 0o111 else 0o644
                    item.external_attr = (stat.S_IFREG | mode) << 16
                    item.compress_type = zipfile.ZIP_DEFLATED
                    item.file_size = src.stat().st_size
                    expanded += item.file_size
                    with src.open('rb') as f, z.open(item,'w') as out:
                        shutil.copyfileobj(f,out,BLOCK)
    size = dest.stat().st_size
    if size >= LIMIT:
        raise ValueError(f'{name} exceeds GitHub asset size limit')
    print(name,size,flush=True)
    return dict(size=size,expanded=expanded,sha256=sha(dest))


def package(kit, output, tag):
    check_tag(tag)
    if output.exists() or kit in output.parents:
        raise ValueError('Choose a new release folder outside the kit')
    index_hash = sha(kit/INDEX)
    verify(kit,index_hash)
    output.parent.mkdir(parents=True,exist_ok=True)
    with tempfile.TemporaryDirectory(dir=output.parent) as temp:
        folder = Path(temp)/tag
        folder.mkdir()
        requirements = json.loads((ROOT/'scripts/runtime-data.json').read_text())
        stamp = json.dumps(dict(tag=tag, requirements=requirements, index_sha256=index_hash)).encode()
        with ThreadPoolExecutor(max_workers=3) as pool:
            assets = dict(zip(PARTS,pool.map(lambda n:archive(kit,folder,n,stamp),PARTS)))
        manifest = dict(format=1,tag=tag,index_sha256=index_hash,assets=assets,requirements=requirements)
        (folder/'manifest.json').write_text(json.dumps(manifest,indent=2,sort_keys=True)+'\n',encoding='utf8')
        folder.rename(output)


def validate_manifest(manifest):
    check_tag(manifest['tag'])
    if manifest['format'] != 1 or set(manifest['assets']) != set(PARTS):
        raise ValueError('Expected all six universal release assets')
    def valid_hash(value):
        return re.fullmatch('[0-9a-f]{64}',value)
    if not valid_hash(manifest['index_sha256']):
        raise ValueError('Invalid runtime index digest')
    for item in manifest['assets'].values():
        if not (0 < item['size'] < LIMIT and 0 < item['expanded'] <= 4*LIMIT
                and valid_hash(item['sha256'])):
            raise ValueError('Invalid asset metadata')


def fetch(url, target, meta):
    """Resume only from an exact byte range. Authenticate the whole file before use."""
    size = meta['size']
    part = target.with_suffix('.zip.part')
    if target.exists() and target.stat().st_size==size and sha(target)==meta['sha256']:
        return
    if part.is_symlink():
        raise ValueError(f'Unexpected link: {part}')
    offset = part.stat().st_size if part.exists() else 0
    if offset > size:
        offset = 0
    print(f'Fetching {target.name} ({offset:,} of {size:,} bytes cached)', flush=True)
    if offset < size:
        request = urllib.request.Request(url,headers={'User-Agent':'Fieldbook-Setup/1'})
        if offset:
            request.add_header('Range',f'bytes={offset}-')
        try:
            response = urllib.request.urlopen(request,timeout=90)
        except urllib.error.HTTPError as exc:
            if exc.code == 404:
                raise RuntimeError(f'Release asset unavailable at {url}. Use --kit or --release-dir for a local build.') from exc
            raise
        with response:
            if response.geturl().split(':')[0]!='https':
                raise ValueError('Expected HTTPS release download')
            if response.status==200:
                offset = 0  # Server ignored the range. Restart, never append a full response.
            elif response.status!=206 or response.headers.get('Content-Range')!=f'bytes {offset}-{size-1}/{size}':
                raise ValueError('Unexpected release download range')
            with part.open('ab' if offset else 'wb') as out:
                while True:
                    block = response.read(BLOCK)
                    if not block:
                        break
                    if out.tell()+len(block)>size:
                        raise ValueError('Oversized release asset')
                    before = out.tell()
                    out.write(block)
                    if before // (64*BLOCK) != out.tell() // (64*BLOCK):
                        print(f'{target.name} {100*out.tell()//size}%',flush=True)
    if part.stat().st_size!=size:
        raise OSError(f'Interrupted download of {target.name}. Run again to resume.')
    if sha(part)!=meta['sha256']:
        part.unlink()
        raise ValueError(f'Checksum mismatch for {target.name}. Run again for a fresh download.')
    part.replace(target)


def extract(asset, meta, kit):
    if asset.stat().st_size!=meta['size'] or sha(asset)!=meta['sha256']:
        raise ValueError(f'Checksum mismatch for {asset.name}')
    allowed = PARTS[asset.name] + ((STAMP,) if asset.name=='preparation-tools.zip' else ())
    with zipfile.ZipFile(asset) as z:
        if sum(i.file_size for i in z.infolist()) != meta['expanded']:
            raise ValueError('Unexpected expanded size')
        for entry in z.infolist():
            name = entry.filename.removesuffix('/')
            mode = entry.external_attr >> 16
            pieces = name.split('/')
            if (not any(name==root or name.startswith(root+'/') for root in allowed)
                    or any(s in ('','.','..') or s.endswith((' ','.')) or PREP['RESERVED'].match(s)
                           or re.search(r'[<>:"/\\|?*\x00-\x1f]',s) for s in pieces)
                    or stat.S_IFMT(mode) != (stat.S_IFDIR if entry.is_dir() else stat.S_IFREG)):
                raise ValueError(f'Unexpected archive entry: {name}')
            path = kit.joinpath(*pieces)
            if entry.is_dir():
                path.mkdir(parents=True,exist_ok=True)
            else:
                path.parent.mkdir(parents=True,exist_ok=True)
                with z.open(entry) as f, path.open('xb') as out:
                    shutil.copyfileobj(f,out,BLOCK)
                if os.name!='nt':
                    path.chmod(0o755 if mode & 0o111 else 0o644)


def install(pin, cache, local=None, *, platforms=PLATFORMS, reuse=None):
    """The checkout pins the tag and every digest. Never run a remote manifest."""
    manifest = json.loads(pin.read_text(encoding='utf8'))
    validate_manifest(manifest)
    tag = manifest['tag']
    folder = cache/tag
    folder.mkdir(parents=True,exist_ok=True)
    platforms = PREP['platform_set'](platforms)
    parts = selected_parts(platforms)
    retained = set()
    if reuse:
        if sha(reuse/INDEX) != manifest['index_sha256']:
            raise ValueError('Cannot reuse a different release')
        retained = {ARCHIVES[n] for n in PREP['installed_platforms'](reuse) if n in platforms}
    kit = folder/kit_name(platforms)
    print(f'Fieldbook {tag} · {", ".join(platforms)}',flush=True)
    with (folder/'setup.lock').open('a+b') as lock:
        if os.name=='nt':
            import msvcrt
            lock.seek(0)
            msvcrt.locking(lock.fileno(),msvcrt.LK_NBLCK,1)
        else:
            import fcntl
            fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
        if kit.exists():
            print('Checking cached runtime files',flush=True)
            verify(kit,manifest['index_sha256'],platforms)
            return kit
        assets = {name:manifest['assets'][name] for name in parts}
        needed = sum(a['expanded'] for a in assets.values())
        if local is None:
            needed += sum(max(0,a['size']-max((p.stat().st_size for p in
                           (folder/name,folder/(name+'.part')) if p.is_file()),default=0))
                          for name,a in assets.items() if name not in retained)
        if shutil.disk_usage(folder).free < needed:
            raise OSError(f'Need at least {needed:,} bytes free in {folder}')
        for name in parts:
            if local is None and name not in retained:
                fetch(f'{BASE}/{tag}/{name}',folder/name,assets[name])
        with tempfile.TemporaryDirectory(dir=folder) as tmp:
            stage = Path(tmp)/'kit'
            stage.mkdir()
            for name in parts:
                if name in retained:
                    print('Reusing installed files for',name,flush=True)
                    for top in PARTS[name]:
                        shutil.copytree(reuse/top,stage/top,symlinks=True,copy_function=shutil.copy,
                                        ignore=shutil.ignore_patterns('._*','.DS_Store'))
                    continue
                print('Unpacking',name,flush=True)
                extract((local or folder)/name,assets[name],stage)
            print('Checking runtime files',flush=True)
            verify(stage,manifest['index_sha256'],platforms)
            if platforms != PLATFORMS:
                stamp = json.loads((stage/STAMP).read_text())
                stamp['platforms'] = platforms
                (stage/STAMP).write_text(json.dumps(stamp))
            stage.rename(kit)
        return kit


if __name__=='__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('kit',type=Path)
    parser.add_argument('output',type=Path)
    parser.add_argument('tag')
    args = parser.parse_args()
    package(args.kit.resolve(strict=True), args.output.resolve(), args.tag)
