"""Assemble local test runtimes from a trusted link-free Mac package and pinned build inputs."""
import argparse
import re
from pathlib import Path
import shutil
import subprocess
import tempfile
import zipfile
import runpy

repo = Path(__file__).resolve().parents[1]
build = repo / '.build/portable'
piper = runpy.run_path(str(repo / 'scripts/package-piper.py'))
prepare = runpy.run_path(str(repo / 'scripts/prepare-exfat-mac.py'))['prepare']


def unpack(archive, dest):
    with zipfile.ZipFile(archive) as z:
        z.extractall(dest)


def install_elevation(core, target):
    # Optional imports must work even if the preparation folder was removed.
    for folder, package in [('common','pyshp'),(target,'zstandard')]:
        wheel, = (build/'init'/folder).glob(package+'-*.whl')
        unpack(wheel,core/'runtime/bulk')


def install_whisper(core, target):
    source = repo / '.build/whisper' / target
    suffix = '.exe' if target.startswith('win-') else ''
    dest = core / 'runtime/bin'
    for name in ('whisper-cli'+suffix, 'whisper-map'+suffix):
        if not (source/name).exists():
            raise FileNotFoundError(f'Run scripts/build-whisper.py {target} on its build host and stage {source}')
        shutil.copy2(source/name, dest/name)
        (dest/name).chmod(0o755)
    shutil.copy2(source/'whisper-LICENSE', dest)


def intel_routing_libraries(roads):
    # Ventura's system libc++ lacks std::pmr::new_delete_resource. Both
    # executables must use the same bundled libc++ as their dependencies.
    library = roads / 'libc++.1.dylib'
    exports = subprocess.check_output(['nm', '-gU', library], text=True)
    if '__ZNSt3__13pmr19new_delete_resourceEv' not in exports.split():
        raise ValueError('Intel routing libc++ is missing std::pmr::new_delete_resource')
    system = '/usr/lib/libc++.1.dylib'
    bundled = '@rpath/libc++.1.dylib'
    worker = roads / 'router-worker'
    shutil.copy2(build.parent / 'resident/native/valhalla_service', worker)
    paths = subprocess.check_output(['otool', '-l', worker], text=True)
    changes = ['install_name_tool']
    for path in re.findall(r'cmd LC_RPATH\s+cmdsize \d+\s+path (.+?) \(offset', paths):
        changes.extend(['-delete_rpath', path])
    subprocess.run([*changes, '-add_rpath', '@executable_path', worker], check=True)
    for name in ('router', 'valhalla_build_tiles', 'router-worker'):
        tool = roads / name
        subprocess.run(['install_name_tool', '-change', system, bundled, tool], check=True)
        deps = subprocess.check_output(['otool', '-L', tool], text=True).split()
        commands = subprocess.check_output(['otool', '-l', tool], text=True)
        paths = re.findall(r'cmd LC_RPATH\s+cmdsize \d+\s+path (\S+)', commands)
        if system in deps or bundled not in deps or paths[:1] != ['@executable_path']:
            raise ValueError(f'Expected bundled Intel routing libc++ in {tool}')
        for dep in deps:
            if dep.startswith('@rpath/') and not (roads / Path(dep).name).is_file():
                raise ValueError(f'Missing Intel dependency {dep}')
        subprocess.run(['codesign', '--force', '--sign', '-', tool], check=True)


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
        for name in archive.namelist():
            if name.startswith('valhalla/') and not name.startswith('valhalla/bin/'):
                archive.extract(name, target.parent / 'bindings')
    target.chmod(0o755)


def refresh(app):
    core = app / 'core'
    if (core/'runtime/bulk').is_dir():
        install_elevation(core,'mac-arm64')
    shutil.copy2(repo / 'USER_GUIDE.md', core)
    shutil.copy2(repo / 'OpenFoodFacts-NOTICE.txt', core)
    shutil.copytree(repo / 'docs/screenshots', core / 'docs/screenshots', dirs_exist_ok=True)
    for name in ('desktop', 'food-catalog', 'speech', 'dictation', 'notebook', 'personal', 'personal-preload', 'vault'):
        shutil.copy2(repo / (name + '.cjs'), app)
    for module in ('activate.cjs', 'runtime-updates.js', 'init.py', 'scripts/runtime_update.py',
                   'scripts/runtime_release.py', 'scripts/prepare-drive.py', 'scripts/runtime-data.json',
                   'scripts/dailymed.py', 'speech.cjs', 'field-speech.js', 'piper.js', 'piper-catalog.js', 'piper-worker.py', 'direction-languages.js', 'navigation-settings.js', 'route-translation.js'):
        shutil.copy2(repo / module, core / module)
    for pattern in ('*.js', '*.py', 'scripts/*.py', 'scripts/*.json'):
        for src in repo.glob(pattern):
            out = core / src.relative_to(repo)
            if out.exists() or src.name in ('map-intent.js', 'map-intent.py', 'overture.js', 'overture.py', 'overture-download.py', 'update-overture.py', 'unify-places.py', 'map-corrections.js', 'router-runner.js', 'router-worker.py', 'pantry-catalog.js', 'runtime-paths.js', 'translate.js', 'vision.js', 'models.json', 'thumbnail.py', 'serial-port.py',
                                            'update-food.py', 'food-catalog.py', 'open-food-facts.py', 'food-images.py', 'food-wheels.json',
                                            'document-text.py', 'importers.py', 'elevation.py', 'elevation_sources.py', 'elevation-areas.json', 'install-ifixit.py', 'startup-windows.js', 'safety-notice.js'):
                shutil.copy2(src, out)
    shutil.copytree(repo / 'public', core / 'public', dirs_exist_ok=True)


# Windows 10/11 system interfaces. Third-party libraries, including the
# Visual C++ redistributables, must resolve beside each helper executable.
WINDOWS_SYSTEM = frozenset("""
advapi32 bcrypt bcryptprimitives cabinet cfgmgr32 crypt32 d3d11 d3dcompiler_47
dbghelp dwrite dxgi gdi32 iphlpapi kernel32 msi ntdll ole32 oleaut32 propsys
psapi rpcrt4 secur32 shell32 user32 userenv version winmm ws2_32
""".split())


def verify_windows_imports(folder, objdump, machine, extensions=()):
    """Check static imports in one process directory, including DLL dependencies."""
    binaries = {p.name.lower(): p for p in folder.iterdir()
                if p.suffix.lower() in ('.exe', '.dll', '.pyd')}
    binaries.update({p.name.lower(): p for p in extensions})
    required = {name for name in binaries if not name.endswith('.dll')}
    exports, imports, forwards = {}, [], {}
    for name, file in binaries.items():
        text = subprocess.check_output([objdump, '-p', file], text=True, errors='replace')
        before, _, table = text.partition('Export Table:')
        exports[name] = set()
        for ordinal, address, symbol in re.findall(
                r'(?m)^[ \t]*(\d+)[ \t]+(0x[\da-fA-F]+)[ \t]*(\S*)', table):
            if int(address, 16):
                exports[name].add('#' + ordinal)
                if symbol:
                    exports[name].add(symbol)
        for ordinal, symbol, target, entry in re.findall(
                r'(?m)^[ \t]*(\d+)[ \t]+(\S+) \(forwarded to ([^.]+)\.([^)]+)\)', table):
            exports[name].update(('#' + ordinal, symbol))
            for key in ('#' + ordinal, symbol):
                forwards[name, key] = (target.lower() + '.dll', entry)
        if file.suffix.lower() == '.exe' and 'DLL Name:' not in before:
            raise ValueError(f'Cannot verify import table for {file}')
        for block in before.split('DLL Name:')[1:]:
            dll, _, rows = block.strip().partition('\n')
            dll = dll.strip().lower()
            # LLVM prints only the ordinal for imports without a name.
            symbols = {symbol or '#' + hint for hint, symbol in re.findall(
                r'(?m)^[ \t]*(\d+)[ \t]*(\S*)$', rows.split('\n\n')[0])}
            if not symbols:
                raise ValueError(f'Cannot verify {dll} imports in {file}')
            imports.append((file, dll, symbols))
    # Follow only referenced exports. The Python stable ABI shim also
    # advertises optional functions absent from release builds.
    while imports:
        file, dll, symbols = imports.pop()
        if dll.startswith(('api-ms-win-', 'ext-ms-win-')) or (
                dll.endswith('.dll') and dll[:-4] in WINDOWS_SYSTEM):
            continue
        if dll not in binaries:
            raise ValueError(f'{file} requires missing app-local library {dll}')
        required.add(dll)
        missing = symbols - exports[dll]
        if missing:
            raise ValueError(f'{file} needs {sorted(missing)[0]} missing from {dll}')
        for symbol in symbols:
            forward = forwards.pop((dll, symbol), None)
            if forward:
                imports.append((binaries[dll], forward[0], {forward[1]}))
    for name in required:
        with binaries[name].open('rb') as stream:
            stream.seek(60)
            stream.seek(int.from_bytes(stream.read(4), 'little'))
            if stream.read(6) != b'PE\0\0' + machine.to_bytes(2, 'little'):
                raise ValueError(f'Expected PE machine {machine:#x} at {binaries[name]}')


def verify_windows(dest):
    objdump = subprocess.check_output(['xcrun', '--find', 'objdump'], text=True).strip()
    # Fail packaging if a native component was copied from the wrong build.
    for arch, machine in [('x64', 0x8664), ('arm64', 0xaa64)]:
        parent = dest / 'Runtime' / ('win-' + arch)
        core = parent / 'resources/app/core'
        for folder in (parent, core, core / 'runtime/roads', core / 'runtime/bin', core / 'runtime/reader'):
            # Both Windows packages run the reader and routing tools as x64 processes.
            extensions = (core / 'runtime/piper').rglob('*.pyd') if folder.name == 'reader' else ()
            verify_windows_imports(folder, objdump, 0x8664 if folder.name in ('roads', 'reader') else machine,
                                   extensions)
        for file in [parent / 'Fieldbook.exe', core / 'node.exe', core / 'FieldbookStartup.exe',
                     core / 'runtime/bin/llama-completion.exe', core / 'runtime/bin/llama-mtmd-cli.exe',
                     core / 'runtime/bin/whisper-cli.exe', core / 'runtime/bin/whisper-map.exe', core / 'runtime/bin/mtmd.dll',
                     core / 'runtime/roads/valhalla_service.exe', core / 'runtime/roads/valhalla_build_tiles.exe']:
            if not file.is_file():
                raise FileNotFoundError(file)


def windows_arm64(dest):
    # Keep the full runtime self-contained for startup digest verification.
    # Python extensions and Valhalla run in separate x64 processes.
    source = dest / 'Runtime/win-x64/resources/app'
    parent = dest / 'Runtime/win-arm64'
    parent.mkdir()
    unpack(build / 'electron-v45.8.2-win32-arm64.zip', parent)
    (parent / 'electron.exe').rename(parent / 'Fieldbook.exe')
    app = parent / 'resources/app'
    def exclude(folder, names):
        if Path(folder) == source / 'core':
            return [n for n in names if n.endswith(('.exe', '.dll'))]
        return ['bin'] if Path(folder) == source / 'core/runtime' else []
    shutil.copytree(source, app, ignore=exclude)
    core = app / 'core'
    with zipfile.ZipFile(build / 'node-v24.24.0-win-arm64.zip') as z:
        (core / 'node.exe').write_bytes(z.read('node-v24.24.0-win-arm64/node.exe'))
    shutil.copy2(build / 'FieldbookStartup-arm64.exe', core / 'FieldbookStartup.exe')
    bin_dir = core / 'runtime/bin'
    unpack(build / 'llama-b13669-bin-win-cpu-arm64.zip', bin_dir)
    with zipfile.ZipFile(build / 'win_arm64/msvc_runtime-14.51.36231-cp312-cp312-win_arm64.whl') as z:
        for name in z.namelist():
            if '/data/Scripts/' in name and name.endswith('.dll'):
                (bin_dir / Path(name).name).write_bytes(z.read(name))
            if name.endswith('/licenses/LICENSE'):
                (bin_dir / 'LICENSE-msvc-runtime').write_bytes(z.read(name))
    install_whisper(core, 'win-arm64')
    launcher = (repo / 'scripts/windows/start.cmd').read_text()
    (dest / 'Start Fieldbook.cmd').write_bytes(launcher.replace('\n', '\r\n').encode('ascii'))


def camera_support(app):
    contents = app / 'Contents'
    subprocess.run(['plutil', '-replace', 'NSCameraUsageDescription', '-string',
                    'Scan supply barcodes and photograph product labels offline.', contents/'Info.plist'], check=True)
    for target in [app, *(contents/'Frameworks').glob('*.app')]:
        subprocess.run(['plutil', '-replace', 'NSCameraUseContinuityCameraDeviceType', '-bool', 'true',
                        target/'Contents/Info.plist'], check=True)
        if target != app:
            subprocess.run(['codesign', '--force', '-s', '-', target], check=True)


def assemble(template, dest):
    dest.mkdir()
    for catalog in ('BrandedFoods.sqlite', 'OpenFoodFacts.sqlite', 'FoodImages.sqlite'):
        src = repo / '.build/supplies' / catalog
        if src.is_file():
            archives = dest / 'Archives'
            archives.mkdir(exist_ok=True)
            shutil.copy2(src, archives)
            if catalog != 'BrandedFoods.sqlite':
                shutil.copy2(repo / 'OpenFoodFacts-NOTICE.txt', archives)
    tools = dest / 'Prepare Fieldbook'
    tools.mkdir()
    piper['sources'](tools / 'Piper source')
    shutil.copy2(repo / 'scripts/prepare-drive.py', tools)
    runpy.run_path(str(repo / 'scripts/package-importers.py'))['bundle'](tools)
    for filename in ('Prepare.command', 'Prepare.cmd'):
        shutil.copy2(repo / 'scripts' / filename, tools)
    arm = dest / 'Fieldbook.app'
    shutil.copytree(template, arm)
    source = arm / 'Contents/Resources/app'
    refresh(source)
    piper['bundle'](source / 'core', 'mac-arm64')
    arm_builder(source / "core")
    install_whisper(source/'core', 'mac-arm64')
    camera_support(arm)
    subprocess.run(['plutil', '-replace', 'NSMicrophoneUsageDescription', '-string',
                    'Fieldbook uses the microphone for offline dictation, Hey Map voice commands and live Morse decoding.', arm/'Contents/Info.plist'], check=True)
    # Keep the runtime interpreter intact. Import workers load third-party wheels.
    reader = source / 'core/runtime/reader/bin'
    shutil.copy2(reader/'python3', reader/'python-import')
    subprocess.run(['codesign', '--force', '-s', '-', reader/'python-import'], check=True)
    for wheel in (build / 'macosx_15_0_arm64').glob('*.whl'):
        if wheel.name.startswith(('pypdfium2-', 'striprtf-')):
            unpack(wheel, source / 'core/runtime/documents')
    subprocess.run(['codesign', '--force', '-s', '-', arm], check=True)
    # Copy the plain desktop entry for Windows before merging the Mac app.
    for win in (True, False):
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
                camera_support(parent)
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
                for pattern in ('node-*-darwin-x64.tar.gz', 'cpython-*-apple-darwin-*.tar.gz'):
                    subprocess.run(['tar', 'xf', next(build.glob(pattern)), '-C', tmp], check=True)
                shutil.copy2(tmp / 'node-v24.24.0-darwin-x64/bin/node', core)
                shutil.copytree(tmp / 'python', reader, ignore=shutil.ignore_patterns('__pycache__', '*.pyc', 'include', 'share'))
                packages = reader / 'lib/python3.12/site-packages'
                shutil.copytree(build.parent / 'intel-valhalla-probe/standalone', runtime / 'roads')
                (runtime / 'roads/valhalla_service').rename(runtime / 'roads/router')
                intel_routing_libraries(runtime / 'roads')
                shutil.copytree(build / 'llama-build/bin', runtime / 'bin')
            piper['bundle'](core, 'win-x64' if win else 'mac-x64')
            install_elevation(core, 'win-x64' if win else 'mac-x64')
            install_whisper(core, 'win-x64' if win else 'mac-x64')
            for wheel in (build / platform).glob('*.whl'):
                unpack(wheel, packages)
            if win:
                roads = runtime / 'roads'
                shutil.copytree(reader / 'valhalla/bin', roads)
                for dll in (reader / 'pyvalhalla.libs').glob('*.dll'):
                    shutil.copy2(dll, roads)
                windows_libraries(core)
            else:
                intel = tmp / 'Fieldbook Intel.app'
                prepare(parent, intel)
                runpy.run_path(str(repo / 'scripts/universal-mac.py'))['merge'](arm, intel)

    windows_arm64(dest)
    verify_windows(dest)
    runpy.run_path(str(repo / 'scripts/package-linux.py'))['assemble'](dest, source)


if __name__ == '__main__':
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument('template', type=Path)
    p.add_argument('destination', type=Path)
    args = p.parse_args()
    assemble(args.template.resolve(strict=True), args.destination.resolve())
    runpy.run_path(str(repo / 'scripts/prepare-drive.py'))['write_manifest'](args.destination.resolve())
