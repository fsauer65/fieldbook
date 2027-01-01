"""Prepare an empty, already formatted destination from a trusted kit and offline library."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import stat
import unicodedata

KIT = ('Fieldbook.app', 'Runtime', 'Start Fieldbook.cmd', 'Start Fieldbook.sh', 'Prepare Fieldbook')
PLATFORMS = ('mac','win-x64','win-arm64','linux-x64','linux-arm64')
DATA = ('Archives', 'Phone Library')
RESERVED = re.compile(r'^(?:CON|PRN|AUX|NUL|COM[1-9¹²³]|LPT[1-9¹²³])(?:\.|$)', re.I)
BLOCK = 4 * 1024**2

# Only the editions installed by scripts/reference.py belong on a new drive.
REFERENCE_BOOKS = {f'{i}.sqlite' for i in (28255, 32950, 39791, 7123, 13510, 70874)}
USER_FOLDERS = {'naip', 'settings', 'pdf annotations', 'updates', 'personal documents',
                'fieldbook personal.sparsebundle'}
USER_DATABASES = ('activity.sqlite', 'savedplaces.sqlite', 'trips.sqlite',
                  'dangerzones.sqlite', 'personal.sqlite')


def shared_archive(relative):
    parts = [part.casefold() for part in relative.parts]
    first = parts[0]
    # Include SQLite journals and sidecars in the exclusion.
    if first in USER_FOLDERS or first.startswith(USER_DATABASES) or first.endswith(('.bak', '.lock')):
        return False
    if any(part.lstrip('.').startswith(('ifixit_', 'ifixit.')) for part in parts):
        return False
    if first == 'books' and len(parts) > 1:
        return len(parts) == 2 and parts[1] in REFERENCE_BOOKS
    return True


def digest(path):
    with path.open('rb') as f:
        checksum = hashlib.sha256()
        while chunk := f.read(BLOCK):
            checksum.update(chunk)
        return checksum.digest()


def check(path):
    info = path.lstat()
    if stat.S_ISLNK(info.st_mode) or getattr(info, 'st_file_attributes', 0) & stat.FILE_ATTRIBUTE_REPARSE_POINT:
        raise ValueError(f'Link or reparse point: {path}')
    if not (stat.S_ISDIR(info.st_mode) or stat.S_ISREG(info.st_mode)):
        raise ValueError(f'Unsupported entry: {path}')


def inventory(source, target, *, mount=None, archive_root=None):
    check(source)
    # A Mac or Linux mount prefix becomes a drive letter on Windows.
    windows_path = str(target) if mount is None or os.name=='nt' else 'X:/' + target.relative_to(mount).as_posix()
    if len(windows_path.encode('utf-16-le')) // 2 >= 260:
        raise ValueError(f'Long Windows path: {target}')
    if source.is_file():
        yield source, target
        return
    seen = set()
    for item in source.iterdir():
        name = item.name
        if name == '.DS_Store' or name.startswith('._'):
            continue
        if archive_root is not None and not shared_archive(item.relative_to(archive_root)):
            continue
        folded = unicodedata.normalize('NFC', name).casefold()
        if folded in seen or RESERVED.match(name) or name.endswith((' ', '.')) or re.search(r'[<>:"/\\|?*\x00-\x1f]', name):
            raise ValueError(f'Incompatible name or collision: {item}')
        seen.add(folded)
        yield from inventory(item, target / name, mount=mount, archive_root=archive_root)
    yield source, target


MANIFEST = 'Fieldbook.sha256.json'


def platform_set(names):
    if not isinstance(names, list) or not names or any(n not in PLATFORMS for n in names) or len(set(names)) != len(names):
        raise ValueError('Invalid runtime platforms')
    return [n for n in PLATFORMS if n in names]


def kit_entries(platforms):
    return [name for name in KIT if name != 'Fieldbook.app' or 'mac' in platforms]


def expected_hashes(kit, platforms):
    index = json.loads((kit/MANIFEST).read_text(encoding='utf8'))
    omitted = tuple(prefix for name in PLATFORMS if name not in platforms
                    for prefix in (('Fieldbook.app/', 'Runtime/mac-x64/') if name == 'mac' else ('Runtime/'+name+'/',)))
    if 'mac' not in platforms and os.path.lexists(kit/'Fieldbook.app'):
        raise ValueError('Unexpected Mac application')
    return {path: value for path,value in index.items() if not path.startswith(omitted)}


def installed_platforms(kit):
    stamp = kit/'Fieldbook.release.json'
    if not stamp.exists():
        return list(PLATFORMS)
    check(stamp)
    return platform_set(json.loads(stamp.read_text()).get('platforms',list(PLATFORMS)))


def kit_hashes(kit, platforms=PLATFORMS):
    return {src.relative_to(kit).as_posix(): digest(src).hex()
            for name in kit_entries(platforms) for src, _ in inventory(kit / name, Path(name)) if src.is_file()}


def write_manifest(kit):
    (kit / MANIFEST).write_text(json.dumps(kit_hashes(kit), sort_keys=True, indent=2) + '\n', encoding='utf8')


def prepare(kit, library, target, dry=False, *, kit_only=False):
    kit, library, target = (p.resolve(strict=True) for p in (kit, library, target))
    for root in (kit, library):
        if target == root or target in root.parents or root in target.parents:
            raise ValueError('Use a separate destination')
    check(kit / MANIFEST)
    platforms = installed_platforms(kit)
    if expected_hashes(kit, platforms) != kit_hashes(kit, platforms):
        raise ValueError('Runtime checksum mismatch. Use a trusted, intact kit.')
    entries = [(kit / MANIFEST, target / MANIFEST)]
    stamp = kit/'Fieldbook.release.json'
    if stamp.exists():
        check(stamp)
        if json.loads(stamp.read_text())['index_sha256'] != digest(kit/MANIFEST).hex():
            raise ValueError('Release does not match the runtime')
        entries.append((stamp, target/stamp.name))
    for root, names in ((library, () if kit_only else DATA), (kit, kit_entries(platforms))):
        for name in names:
            if name == 'Phone Library' and not (root / name).exists():
                continue
            entries.extend(inventory(root / name, target / name, mount=target,
                                     archive_root=root / name if name == 'Archives' else None))
    for name in ('Personal Documents', 'Personal.sqlite', 'Fieldbook Personal.sparsebundle'):
        if os.path.lexists(target / name):
            raise ValueError('Personal already exists at destination')
    archive = target / 'Archives'
    if not kit_only and archive.exists():
        check(archive)
        for entry in archive.iterdir():
            if not shared_archive(entry.relative_to(archive)):
                raise ValueError('Destination contains user data. Use an empty drive.')
            if entry.name.casefold() in ('books', 'vectors'):
                check(entry)
                if any(not shared_archive(child.relative_to(archive)) for child in entry.iterdir()
                       if not child.name.startswith('._') and child.name != '.DS_Store'):
                    raise ValueError('Destination contains user data. Use an empty drive.')
    required = 0
    for src, dest in reversed(entries):
        if os.path.lexists(dest):
            check(dest)
            if src.is_dir() != dest.is_dir() or (src.is_file() and
                    (src.stat().st_size != dest.stat().st_size or digest(src) != digest(dest))):
                raise FileExistsError(f'Destination differs: {dest}')
        elif src.is_file():
            required += src.stat().st_size
    free = shutil.disk_usage(target).free
    print(f'Destination {target} · {len(entries)} entries · {required:,} bytes remaining · {free:,} free')
    print('Offline copy. No downloads. Temporary files use the destination space counted above.', flush=True)
    if required > free:
        raise OSError('Not enough free space')
    if dry:
        return
    stage = target / '.fieldbook-copy'
    stage.mkdir(exist_ok=True)
    check(stage)
    for src, dest in entries:
        if src.is_dir():
            dest.mkdir(parents=True, exist_ok=True)
            continue
        if dest.exists():
            continue
        dest.parent.mkdir(parents=True, exist_ok=True)
        temp = stage / hashlib.sha256(dest.relative_to(target).as_posix().encode()).hexdigest()
        if os.path.lexists(temp):
            check(temp)
            if not temp.is_file():
                raise ValueError(temp)
            temp.unlink()
        checksum = hashlib.sha256()
        with src.open('rb') as reader, temp.open('xb') as writer:
            while chunk := reader.read(BLOCK):
                checksum.update(chunk)
                writer.write(chunk)
            writer.flush()
            os.fsync(writer.fileno())
        if digest(temp) != checksum.digest() or src.stat().st_size != temp.stat().st_size:
            raise OSError(f'Copy failed verification: {src}')
        if os.name != 'nt' and src.stat().st_mode & 0o111:
            temp.chmod(0o755)
        if os.path.lexists(dest):
            raise FileExistsError(dest)
        temp.rename(dest)
    stage.rmdir()
    print('Verified copy complete. Personal starts empty.')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('library', nargs='?', type=Path)
    parser.add_argument('target', nargs='?', type=Path)
    parser.add_argument('--kit', type=Path, default=Path(__file__).resolve().parents[1])
    parser.add_argument('--dry-run', action='store_true')
    args = parser.parse_args()
    if args.library is None:
        args.library = args.kit
        print('Copy this Fieldbook library to another formatted drive. Close Fieldbook first.')
        target = input('Destination drive path (blank cancels): ').strip().strip('"')
        if not target:
            raise SystemExit()
        args.target = Path(target)
        prepare(args.kit, args.library, args.target, True)
        if args.dry_run:
            raise SystemExit()
        if input('Type COPY to proceed: ') != 'COPY':
            raise SystemExit()
    if args.target is None:
        parser.error('Supply both the library and the target')
    prepare(args.kit, args.library, args.target, args.dry_run)
