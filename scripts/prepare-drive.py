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
DATA = ('Archives', 'Phone Library')
RESERVED = re.compile(r'^(?:CON|PRN|AUX|NUL|COM[1-9¹²³]|LPT[1-9¹²³])(?:\.|$)', re.I)
BLOCK = 4 * 1024**2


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


def inventory(source, target, *, mount=None):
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
        folded = unicodedata.normalize('NFC', name).casefold()
        if folded in seen or RESERVED.match(name) or name.endswith((' ', '.')) or re.search(r'[<>:"/\\|?*\x00-\x1f]', name):
            raise ValueError(f'Incompatible name or collision: {item}')
        seen.add(folded)
        yield from inventory(item, target / name, mount=mount)
    yield source, target


MANIFEST = 'Fieldbook.sha256.json'


def kit_hashes(kit):
    return {src.relative_to(kit).as_posix(): digest(src).hex()
            for name in KIT for src, _ in inventory(kit / name, Path(name)) if src.is_file()}


def write_manifest(kit):
    (kit / MANIFEST).write_text(json.dumps(kit_hashes(kit), sort_keys=True, indent=2) + '\n', encoding='utf8')


def prepare(kit, library, target, dry=False, *, kit_only=False):
    kit, library, target = (p.resolve(strict=True) for p in (kit, library, target))
    for root in (kit, library):
        if target == root or target in root.parents or root in target.parents:
            raise ValueError('Use a separate destination')
    check(kit / MANIFEST)
    if json.loads((kit / MANIFEST).read_text(encoding='utf8')) != kit_hashes(kit):
        raise ValueError('Runtime checksum mismatch. Use a trusted, intact kit.')
    entries = [(kit / MANIFEST, target / MANIFEST)]
    for root, names in ((library, () if kit_only else DATA), (kit, KIT)):
        for name in names:
            if name == 'Phone Library' and not (root / name).exists():
                continue
            entries.extend(inventory(root / name, target / name, mount=target))
    for name in ('Personal Documents', 'Personal.sqlite', 'Fieldbook Personal.sparsebundle'):
        if os.path.lexists(target / name):
            raise ValueError('Personal already exists at destination')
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
