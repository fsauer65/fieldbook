"""Recover the two native prerequisites of build-portable.sh on a clean Mac."""
import json
from pathlib import Path
import shutil
import subprocess
import sys

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / 'scripts'))
import runtime_release as release

# Immutable bootstrap dependency, independent of the moving installer pin.
SEED = 'runtime-v0.1.0-preview.1'
MAC = 'mac-universal.zip'
META = dict(size=734872086, expanded=2118369360,
            sha256='0ce91738d958e602efe0cbb7a12a0031b7b10175b3aa75cc150168763b07b5b5')


def restore(build):
    archive = build / MAC
    release.fetch(f'{release.BASE}/{SEED}/{MAC}', archive, META)
    release.extract(archive, META, build)
    template = build / 'Fieldbook.app'
    contents = template / 'Contents'
    app = contents / 'Resources/app'
    router = build / 'intel-valhalla-probe/standalone'
    router.parent.mkdir()
    (app / 'x64/core/runtime/roads').rename(router)
    (router / 'router').rename(router / 'valhalla_service')
    shutil.rmtree(app / 'x64')
    (app / 'universal.cjs').unlink()
    package = app / 'package.json'
    meta = json.loads(package.read_text())
    meta['main'] = 'desktop.cjs'
    package.write_text(json.dumps(meta) + '\n')

    # universal-mac.py will add the current Intel slices and re-sign the result.
    for directory in ('Frameworks', 'MacOS'):
        for src in (contents / directory).rglob('*'):
            if not src.is_file():
                continue
            if src.name == 'v8_context_snapshot.x86_64.bin':
                src.unlink()
                continue
            with src.open('rb') as stream:
                if stream.read(4) not in (bytes.fromhex('cafebabe'), bytes.fromhex('cafebabf')):
                    continue
            tmp = src.with_suffix('.thin')
            subprocess.run(['lipo', src, '-thin', 'arm64', '-output', tmp], check=True)
            tmp.replace(src)
    return app


def refresh(app):
    # Replace whole source trees so renamed/deleted files cannot survive the seed.
    core = app / 'core'
    for folder in ('public', 'docs'):
        shutil.rmtree(core / folder)
    shutil.copytree(ROOT / 'docs/screenshots', core / 'docs/screenshots')
    (core / 'README.md').unlink(missing_ok=True)
    for target, patterns in ((app, ('*.cjs',)), (core, ('*.js', '*.py', 'package.json', 'LICENSE'))):
        for pattern in patterns:
            for old in target.glob(pattern):
                old.unlink()
            for src in ROOT.glob(pattern):
                if src.name != 'init.py':
                    shutil.copy2(src, target)
    for old in (core / 'scripts').iterdir():
        src = ROOT / 'scripts' / old.name
        if src.is_file():
            shutil.copy2(src, old)
        else:
            old.unlink()
    shutil.copy2(ROOT / 'NOTICE.md', app / 'licenses')


if __name__ == '__main__':
    build = ROOT / '.build'
    build.mkdir(exist_ok=True)
    refresh(restore(build))
