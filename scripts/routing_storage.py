"""Persistent internal SSD staging for nationwide Valhalla builds."""
import hashlib
import json
import tempfile
import os
from pathlib import Path
import plistlib
import shutil
import subprocess
import sys


GIB = 1024**3
RESERVE = 64 * GIB


def thread_count(cores, stage=None):
    # The final passes serialize several tile reads and writes under a mutex.
    ceiling = 4 if stage in ('restrictions', 'elevation', 'validate', 'cleanup') else 6
    return min(ceiling, max(1, (2 * (cores or 1) + 1) // 3))


def required_space(size):
    # Include the PBF, generated files and APFS copy-on-write changes.
    return RESERVE + max(112 * GIB, 10 * size)


def internal_base(destination):
    if sys.platform != 'darwin':
        return None
    home = Path.home()
    try:
        device = home.stat().st_dev
        if device == destination.stat().st_dev or device != Path('/System/Volumes/Data').stat().st_dev:
            return None
        info = plistlib.loads(subprocess.check_output(
            ['/usr/sbin/diskutil', 'info', '-plist', '/System/Volumes/Data'], timeout=10))
        if not (info.get('Internal') and info.get('SolidState') and info.get('FilesystemType') == 'apfs'):
            return None
        base = home / 'Library/Application Support/Fieldbook/RoutingBuilds'
        base.mkdir(mode=0o700, parents=True, exist_ok=True)
        if base.stat().st_dev == device:
            return base
    except (OSError, subprocess.SubprocessError, plistlib.InvalidFileException):
        pass
    return None


def workspace(target, source):
    if any(target.parent.glob('roads.guarded*')):
        return None
    base = internal_base(target.parent)
    if base is None:
        return None
    st = source.stat()
    identity = (str(target), target.parent.stat().st_ino, str(source), st.st_ino,
                st.st_size, st.st_mtime_ns)
    local = base / hashlib.sha256(repr(identity).encode()).hexdigest()
    if local.is_symlink():
        raise RuntimeError('Unexpected routing workspace symlink')
    if local.is_dir():
        return local  # resume even when earlier stages used up free space
    if os.environ.get('FIELD_MAP_SCRATCH') == '0':
        return None
    if shutil.disk_usage(base).free < required_space(st.st_size):
        return None
    try:
        local.mkdir(mode=0o700)
    except OSError:
        return None
    return local


def digest(path):
    with path.open('rb') as f:
        return hashlib.file_digest(f, 'sha256').digest()


def verified_copy(source, target):
    target.parent.mkdir(parents=True, exist_ok=True)
    if target.is_file() and target.stat().st_size == source.stat().st_size and digest(target) == digest(source):
        return
    # Resume even the multi-GB input. Verify each retained prefix block before
    # appending, then read back the whole copy before exposing its final name.
    tmp = target.with_name('.' + target.name + '.partial')
    if tmp.is_symlink():
        raise RuntimeError('Unexpected partial file symlink')
    with source.open('rb') as src, tmp.open('r+b' if tmp.exists() else 'x+b') as dest:
        checksum = hashlib.sha256()
        reuse = True
        while block := src.read(4 * 1024**2):
            checksum.update(block)
            if reuse:
                offset = dest.tell()
                if dest.read(len(block)) == block:
                    continue
                dest.seek(offset)
                reuse = False
            dest.write(block)
        dest.truncate()
        dest.flush()
        os.fsync(dest.fileno())
    if digest(tmp) != checksum.digest():
        raise IOError('Routing copy failed verification: ' + str(target))
    tmp.replace(target)


def prepare_route_cache(root):
    # Build-time cache limits cause eviction churn during cross-country searches.
    # Apply only after graph construction, including resumed USB and SSD builds.
    path = root / 'roads' / 'config.json'
    config = json.loads(path.read_text())
    reader = config['mjolnir']
    if reader.get('max_cache_size', 0) >= 512000000:
        return
    reader['max_cache_size'] = 512000000
    with tempfile.NamedTemporaryFile(dir=path.parent, mode='w', delete=False) as tmp:
        json.dump(config, tmp)
    os.chmod(tmp.name, path.stat().st_mode & 0o777)
    os.replace(tmp.name, path)


def staged_build(target, source, build, validate):
    local = workspace(target, source)
    if local is None:
        print('Routing on build volume', target.parent, flush=True)
        build(target, [source], True)
        return
    print('Routing on internal SSD', local, flush=True)
    roads = local / 'roads'
    if not (roads / 'config.json').is_file():
        if shutil.disk_usage(local).free < RESERVE:
            raise RuntimeError('Free SSD space before resuming routing at ' + str(local))
        copy = local / source.name
        verified_copy(source, copy)
        build(roads, [copy], True)
    validate(local)
    # Keep the SSD checkpoint until a checked copy is in place. The normal
    # map pipeline also exercises the actual destination before publication.
    staging = target.parent / ('.routing-copy-' + local.name)
    staged = staging / 'roads'
    if staging.is_symlink() or staged.is_symlink():
        raise RuntimeError('Unexpected routing copy symlink')
    files = sorted(item.relative_to(roads) for item in roads.rglob('*') if item.is_file())
    for start in range(0, len(files), 128):
        batch = files[start:start+128]
        for path in batch:
            verified_copy(roads / path, staged / path)
        print('Routing files verified', start + len(batch), 'of', len(files), flush=True)
    if sorted(p.relative_to(staged) for p in staged.rglob('*') if p.is_file()) != files:
        raise IOError('Unexpected files in staged graph')
    validate(staging)
    staged.rename(target)
    staging.rmdir()
    shutil.rmtree(local)
