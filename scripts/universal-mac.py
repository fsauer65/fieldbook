"""Combine link-free Electron bundles in a fresh staging kit on macOS."""
from pathlib import Path
import filecmp
import json
import runpy
import plistlib
import shutil
import subprocess


def seal_runtime(bundle):
    app = bundle / 'Contents/Resources/app'
    intel = bundle.parent / 'Runtime/mac-x64/resources/app'
    prep = runpy.run_path(str(Path(__file__).with_name('prepare-drive.py')))
    hashes = {rel.as_posix(): prep['digest'](src).hex()
              for src, rel in prep['inventory'](intel, Path()) if src.is_file()}
    if 'desktop.cjs' not in hashes or 'core/node' not in hashes:
        raise ValueError('Incomplete Intel runtime')
    (app / 'mac-x64.json').write_text(json.dumps(hashes, sort_keys=True) + '\n')


def install_runtime(bundle, source):
    app = bundle / 'Contents/Resources/app'
    shutil.copytree(source, bundle.parent / 'Runtime/mac-x64/resources/app')
    package = app / 'package.json'
    meta = json.loads(package.read_text())
    meta['main'] = 'universal.cjs'
    package.write_text(json.dumps(meta) + '\n')
    shutil.copy2(Path(__file__).with_name('universal.cjs'), app)
    seal_runtime(bundle)


def merge(arm, intel):
    contents = arm / 'Contents'
    other = intel / 'Contents'
    # Both version-matched Electron distributions use the same resources,
    # except for V8 snapshots which already carry the architecture suffix.
    for folder in ('Frameworks', 'MacOS', 'Resources'):
        for src in (other / folder).rglob('*'):
            rel = src.relative_to(other)
            if not src.is_file() or '_CodeSignature' in rel.parts or rel.parts[:2] == ('Resources', 'app'):
                continue
            dst = contents / rel
            if src.name == 'v8_context_snapshot.x86_64.bin':
                shutil.copyfile(src, dst)
            elif not filecmp.cmp(src, dst, shallow=False):
                tmp = dst.with_name(dst.name + '.universal')
                subprocess.run(['lipo', '-create', dst, src, '-output', tmp], check=True)
                subprocess.run(['lipo', tmp, '-verify_arch', 'arm64', 'x86_64'], check=True)
                tmp.replace(dst)

    install_runtime(arm, other / 'Resources/app')
    plist = contents / 'Info.plist'
    info = plistlib.loads(plist.read_bytes())
    info['LSMinimumSystemVersion'] = '13.5'
    info['LSMinimumSystemVersionByArchitecture'] = {'x86_64': '13.5', 'arm64': '15.0'}
    plist.write_bytes(plistlib.dumps(info))

    for pattern in ('*.framework/Helpers/*', '*.framework/Libraries/*.dylib',
                    'Squirrel.framework/Resources/ShipIt', '*.framework', '*.app'):
        for part in sorted((contents / 'Frameworks').glob(pattern)):
            subprocess.run(['codesign', '--force', '-s', '-', part], check=True)
    subprocess.run(['codesign', '--force', '-s', '-', arm], check=True)
    subprocess.run(['codesign', '--verify', '--deep', '--strict', '--all-architectures', arm], check=True)
