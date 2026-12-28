"""Make a new link-free, ad hoc signed local test copy of a trusted Fieldbook.app."""
import argparse
import os
from pathlib import Path
import shutil
import subprocess


def copy_entry(source, target, root):
    if source.is_symlink():
        source = source.resolve(strict=True)
        source.relative_to(root)
        if not source.is_file():
            raise ValueError(f'Unexpected directory alias: {source}')
    if source.is_dir():
        target.mkdir()
        if source.suffix == '.framework' and (source / 'Versions').is_dir():
            # Electron's rpaths point at the unversioned framework root. Put the
            # actual files there once, without Versions/Current or alias copies.
            versions = source / 'Versions'
            current = (versions / 'Current').resolve(strict=True)
            if current.parent != versions or not current.is_dir():
                raise ValueError(f'Unexpected framework version: {current}')
            for item in source.iterdir():
                if item != versions and not item.is_symlink() and item.name != '.DS_Store':
                    raise ValueError(f'Unexpected framework content: {item}')
            source = current
        for child in source.iterdir():
            if child.name != '.DS_Store' and not child.name.startswith('._'):
                copy_entry(child, target / child.name, root)
    elif source.is_file():
        with source.open('rb') as reader, target.open('xb') as writer:
            shutil.copyfileobj(reader, writer, length=1024*1024)
        target.chmod(0o755 if os.access(source, os.X_OK) else 0o644)
    else:
        raise ValueError(f'Unsupported file: {source}')


def prepare(source, target):
    source = source.resolve(strict=True)
    target = target.resolve()
    if not (source / 'Contents/MacOS/Electron').is_file():
        raise ValueError('Expected a packaged Fieldbook app')
    if target.suffix != '.app' or source in target.parents or target.exists():
        raise ValueError('Choose a new .app path outside the source bundle')
    copy_entry(source, target, source)
    frameworks = target / 'Contents/Frameworks'
    for pattern in ('*.framework/Helpers/*', '*.framework/Libraries/*.dylib',
                    '*.framework', '*.app'):
        for part in sorted(frameworks.glob(pattern)):
            subprocess.run(['codesign', '--force', '--sign', '-', part], check=True)
    subprocess.run(['codesign', '--force', '--sign', '-', target], check=True)
    subprocess.run(['codesign', '--verify', '--deep', '--strict', target], check=True)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('source', type=Path)
    parser.add_argument('target', type=Path)
    args = parser.parse_args()
    prepare(args.source, args.target)
