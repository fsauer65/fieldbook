"""Add two self-contained Linux desktops to a link-free Fieldbook kit."""
import io
import json
import tarfile
from pathlib import Path
import runpy
import shutil
import subprocess
import tempfile
import zipfile

repo = Path(__file__).resolve().parents[1]
build = repo / '.build/portable'


def install_linux_x64_luajit(app):
    # Valhalla 3.9.3's bundled LuaJIT crashes when initializing the x64 tile
    # builder under emulation. Keep its exact library lookup name and ABI.
    packages = app / 'core/runtime/reader/lib/python3.12/site-packages'
    library, = (packages / 'pyvalhalla.libs').glob('libluajit-5-*.so.2.1.0')
    data = subprocess.check_output(['tar', 'xOf', build / 'linux-luajit-amd64.deb', 'data.tar.xz'])
    with tarfile.open(fileobj=io.BytesIO(data), mode='r:xz') as archive:
        for member, dest in [
            ('./usr/lib/x86_64-linux-gnu/libluajit-5.1.so.2.1.1737090214', library),
            ('./usr/share/doc/libluajit-5.1-2/copyright', app / 'licenses/LuaJIT.txt'),
        ]:
            with archive.extractfile(member) as reader:
                dest.write_bytes(reader.read())


def assemble(dest, source):
    tools = dest / 'Prepare Fieldbook'
    tools.mkdir(exist_ok=True)
    for name in ['ubuntu-desktop.py', 'Ubuntu.txt']:
        shutil.copy2(repo / 'scripts' / name, tools)
    shutil.copy2(repo / 'scripts/prepare-linux.sh', tools / 'Prepare.sh')
    shutil.copy2(repo / 'scripts/Start Fieldbook.sh', dest)
    portable = runpy.run_path(str(repo / 'scripts/package-portable.py'))
    for arch, cpu in [('arm64', 'aarch64'), ('x64', 'x86_64')]:
        parent = dest / 'Runtime' / ('linux-' + arch)
        parent.mkdir(parents=True)
        with zipfile.ZipFile(build / f'electron-v45.8.2-linux-{arch}.zip') as z:
            z.extractall(parent)
        (parent / 'electron').rename(parent / 'Fieldbook')
        for name in ['Fieldbook', 'chrome_crashpad_handler']:
            (parent / name).chmod(0o755)
        app = parent / 'resources/app'
        shutil.copytree(source, app, ignore=shutil.ignore_patterns(
            'node', 'runtime', '__pycache__', 'x64', 'universal.cjs', 'mac-x64.json'))
        portable['refresh'](app)
        meta = json.loads((app / 'package.json').read_text())
        meta['main'] = 'desktop.cjs'
        (app / 'package.json').write_text(json.dumps(meta) + '\n')
        core = app / 'core'
        runtime = core / 'runtime'
        reader = runtime / 'reader'
        shutil.copytree(source / 'core/runtime/magnet', runtime / 'magnet')
        node = f'node-v24.24.0-linux-{arch}'
        with tempfile.TemporaryDirectory() as folder:
            tmp = Path(folder)
            for name in [node, f'cpython-3.12.11+20250612-{cpu}-unknown-linux-gnu-install_only',
                         f'llama-b13669-bin-ubuntu-{arch}']:
                subprocess.run(['tar', 'xf', build / (name + '.tar.gz'), '-C', tmp], check=True)
            shutil.copy2(tmp / node / 'bin/node', core)
            shutil.copytree(tmp / 'python/lib/python3.12', reader / 'lib/python3.12',
                            ignore=shutil.ignore_patterns('__pycache__', '*.pyc', 'test', 'tests'))
            (reader / 'bin').mkdir()
            shutil.copy2(tmp / 'python/bin/python3.12', reader / 'bin/python3')
            for lib in (tmp / 'python/lib').glob('libpython*.so*'):
                shutil.copy2(lib, reader / 'lib')
            binaries = runtime / 'bin'
            binaries.mkdir()
            for f in (tmp / 'llama-b13669').iterdir():
                if '.so' in f.name or f.name.startswith(('LICENSE', 'llama-completion', 'llama-mtmd-cli')):
                    shutil.copy2(f, binaries)
        portable['piper']['bundle'](core, 'linux-'+arch)
        portable['install_elevation'](core, 'linux-'+arch)
        portable['install_whisper'](core, 'linux-'+arch)
        packages = reader / 'lib/python3.12/site-packages'
        for name in json.loads((repo / 'scripts/portable-inputs.json').read_text()):
            if name.startswith(f'linux_{cpu}/'):
                with zipfile.ZipFile(build / name) as z:
                    z.extractall(packages)
        if arch == 'x64':
            install_linux_x64_luajit(app)
        # Keep the wheel's relative library lookup paths intact on exFAT.
        for tool in (packages / 'valhalla/bin').iterdir():
            tool.chmod(0o755)
        roads = runtime / 'roads'
        roads.mkdir()
        for alias, tool in [('router', 'valhalla_service'), ('valhalla_build_tiles', 'valhalla_build_tiles')]:
            wrapper = roads / alias
            wrapper.write_text('#!/bin/sh\nexec "$(dirname "$0")/../reader/lib/python3.12/site-packages/valhalla/bin/'
                               + tool + '" "$@"\n')
            wrapper.chmod(0o755)
