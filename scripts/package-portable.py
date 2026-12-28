"""Assemble local test runtimes from a trusted link-free Mac package and pinned build inputs."""
import argparse
from pathlib import Path
import shutil
import subprocess
import tempfile
import zipfile
import runpy

repo = Path(__file__).resolve().parents[1]
build = repo / '.build/portable'
prepare = runpy.run_path(str(repo / 'scripts/prepare-exfat-mac.py'))['prepare']


def unpack(archive, dest):
    with zipfile.ZipFile(archive) as z:
        z.extractall(dest)


def windows_libraries(core):
    # Each process needs app-local C++ runtimes on a clean Windows machine.
    runtime = core / 'runtime'
    reader = runtime / 'reader'
    for folder in (reader, runtime / 'roads', runtime / 'bin', core):
        for name in ('msvcp140', 'msvcp140_1'):
            dll, = (reader / 'pyvalhalla.libs').glob(name + '-*.dll')
            shutil.copy2(dll, folder / (name + '.dll'))
            # The wheel's MSVCP140_1 imports MSVCP140 by its hashed filename.
            if name == 'msvcp140':
                shutil.copy2(dll, folder / dll.name)
        if folder != reader:
            for dll in reader.glob('vcruntime*.dll'):
                shutil.copy2(dll, folder)


def arm_builder(core):
    wheel, = (build / 'macosx_15_0_arm64').glob('pyvalhalla-*.whl')
    target = core / 'runtime/roads/valhalla_build_tiles'
    with zipfile.ZipFile(wheel) as archive:
        target.write_bytes(archive.read('valhalla/bin/valhalla_build_tiles'))
    target.chmod(0o755)


def refresh(app):
    core = app / 'core'
    shutil.copy2(repo / 'USER_GUIDE.md', core)
    for name in ('desktop', 'notebook', 'personal-preload', 'vault'):
        shutil.copy2(repo / (name + '.cjs'), app)
    for pattern in ('*.js', '*.py', 'scripts/*.py', 'scripts/*.json'):
        for src in repo.glob(pattern):
            out = core / src.relative_to(repo)
            if out.exists() or src.name in ('runtime-paths.js', 'thumbnail.py', 'serial-port.py',
                                            'document-text.py', 'install-ifixit.py', 'startup-windows.js'):
                shutil.copy2(src, out)
    shutil.copytree(repo / 'public', core / 'public', dirs_exist_ok=True)


def assemble(template, dest):
    dest.mkdir()
    tools = dest / 'Prepare Fieldbook'
    tools.mkdir()
    shutil.copy2(repo / 'scripts/prepare-drive.py', tools)
    for filename in ('Prepare.command', 'Prepare.cmd'):
        shutil.copy2(repo / 'scripts' / filename, tools)
    arm = dest / 'Fieldbook.app'
    shutil.copytree(template, arm)
    source = arm / 'Contents/Resources/app'
    refresh(source)
    arm_builder(source / "core")
    for wheel in (build / 'macosx_15_0_arm64').glob('*.whl'):
        if wheel.name.startswith(('pypdfium2-', 'striprtf-')):
            unpack(wheel, source / 'core/runtime/documents')
    subprocess.run(['codesign', '--force', '-s', '-', arm], check=True)
    for win in (False, True):
        with tempfile.TemporaryDirectory() as stage:
            tmp = Path(stage)
            if win:
                parent = dest / 'Runtime/win-x64'
                unpack(build / 'electron-v45.8.2-win32-x64.zip', parent)
                (parent / 'electron.exe').rename(parent / 'Fieldbook.exe')
                app = parent / 'resources/app'
                platform = 'win_amd64'
            else:
                subprocess.run(['ditto', '-xk', build / 'electron-v45.8.2-darwin-x64.zip', tmp], check=True)
                parent = tmp / 'Electron.app'
                plist = parent / 'Contents/Info.plist'
                for key, value in [('CFBundleIdentifier', 'org.fieldbook.offline.pilot'),
                                   ('CFBundleName', 'Fieldbook'), ('CFBundleDisplayName', 'Fieldbook'),
                                   ('LSMinimumSystemVersion', '13.5')]:
                    subprocess.run(['plutil', '-replace', key, '-string', value, plist], check=True)
                app = parent / 'Contents/Resources/app'
                platform = 'macosx_13_0_x86_64'
            shutil.copytree(source, app, ignore=shutil.ignore_patterns('node', 'runtime', '__pycache__'))
            core = app / 'core'
            runtime = core / 'runtime'
            reader = runtime / 'reader'
            shutil.copytree(source / 'core/runtime/magnet', runtime / 'magnet')
            if win:
                unpack(build / 'python-3.12.10-embed-amd64.zip', reader)
                unpack(build / 'node-v24.24.0-win-x64.zip', tmp)
                shutil.copy2(tmp / 'node-v24.24.0-win-x64/node.exe', core)
                unpack(build / 'llama-b13669-bin-win-cpu-x64.zip', runtime / 'bin')
                packages = reader
                shutil.copy2(build / 'FieldbookStartup.exe', core)
                shutil.copy2(repo / 'scripts/windows-lock.py', reader / 'fcntl.py')
            else:
                for pattern in ('node-*.tar.gz', 'cpython-*.tar.gz'):
                    subprocess.run(['tar', 'xf', next(build.glob(pattern)), '-C', tmp], check=True)
                shutil.copy2(tmp / 'node-v24.24.0-darwin-x64/bin/node', core)
                shutil.copytree(tmp / 'python', reader, ignore=shutil.ignore_patterns('__pycache__', '*.pyc', 'include', 'share'))
                packages = reader / 'lib/python3.12/site-packages'
                shutil.copytree(build.parent / 'intel-valhalla-probe/standalone', runtime / 'roads')
                (runtime / 'roads/valhalla_service').rename(runtime / 'roads/router')
                shutil.copytree(build / 'llama-build/bin', runtime / 'bin')
            for wheel in (build / platform).glob('*.whl'):
                unpack(wheel, packages)
            if win:
                roads = runtime / 'roads'
                shutil.copytree(reader / 'valhalla/bin', roads)
                for dll in (reader / 'pyvalhalla.libs').glob('*.dll'):
                    shutil.copy2(dll, roads)
                windows_libraries(core)
                (dest / 'Start Fieldbook.cmd').write_bytes(b'@start "" "%~dp0Runtime\\win-x64\\Fieldbook.exe"\r\n')
            else:
                prepare(parent, dest / 'Fieldbook Intel.app')


if __name__ == '__main__':
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument('template', type=Path)
    p.add_argument('destination', type=Path)
    args = p.parse_args()
    assemble(args.template.resolve(strict=True), args.destination.resolve())
    runpy.run_path(str(repo / 'scripts/prepare-drive.py'))['write_manifest'](args.destination.resolve())
