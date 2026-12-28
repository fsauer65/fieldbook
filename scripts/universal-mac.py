"""Combine link-free Electron bundles in a fresh staging kit on macOS."""
from pathlib import Path
import filecmp
import json
import plistlib
import shutil
import subprocess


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

    app = contents / 'Resources/app'
    # Keep each core at the same relative path from its desktop and vault code.
    shutil.copytree(other / 'Resources/app', app / 'x64')
    package = app / 'package.json'
    meta = json.loads(package.read_text())
    meta['main'] = 'universal.cjs'
    package.write_text(json.dumps(meta) + '\n')
    (app / 'universal.cjs').write_text(
        "require(process.arch==='x64'?'./x64/desktop.cjs':'./desktop.cjs')\n")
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
