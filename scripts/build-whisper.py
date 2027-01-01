"""Build a standalone whisper.cpp CLI without host-specific CPU optimizations."""
import argparse
import hashlib
import os
from pathlib import Path
import shutil
import subprocess
import sys

root = Path(__file__).resolve().parents[1]
cache = root / '.build' / 'whisper'
version = 'v1.9.6'
digest = '7ab15dc88022d2425ad94dcffd8abbf1b6d7018089b4e48d6b40780738e0b445'


def build(target):
    system, arch = target.split('-')
    if system != {'darwin': 'mac', 'linux': 'linux', 'win32': 'win'}[sys.platform]:
        raise SystemExit('Build on the target OS')
    cache.mkdir(parents=True, exist_ok=True)
    archive = cache / (version + '.tar.gz')
    if not archive.exists():
        tmp = archive.with_suffix('.part')
        subprocess.run(['curl', '--retry', '3', '-fsSL', '--proto', '=https',
                        'https://codeload.github.com/ggml-org/whisper.cpp/tar.gz/refs/tags/' + version,
                        '-o', tmp], check=True)
        tmp.replace(archive)
    if hashlib.sha256(archive.read_bytes()).hexdigest() != digest:
        raise ValueError('Whisper source checksum mismatch')
    source = cache / ('src-' + version)
    source.mkdir(exist_ok=True)
    subprocess.run(['tar', '-xf', archive, '-C', source, '--strip-components=1'], check=True)
    shutil.copy2(root/'scripts/whisper-map.cpp', source)
    with (source/'CMakeLists.txt').open('a', encoding='utf8') as cmake_file:
        cmake_file.write('\nadd_executable(whisper-map whisper-map.cpp)\ntarget_link_libraries(whisper-map PRIVATE whisper)\n')
    directory = cache / (target + '-' + version)
    flags = ['-DCMAKE_BUILD_TYPE=Release', '-DBUILD_SHARED_LIBS=OFF',
             '-DGGML_METAL=OFF', '-DGGML_OPENMP=OFF', '-DWHISPER_BUILD_SERVER=OFF',
             '-DWHISPER_BUILD_TESTS=OFF', '-DWHISPER_CURL=OFF']
    if target == 'win-arm64':
        # ggml in v1.9.6 requires the native probe path for ARM64 MSVC.
        # Pin optional probes off so the runner cannot raise the CPU baseline.
        flags += ['-DGGML_NATIVE=ON', '-DGGML_MACHINE_SUPPORTS_fma:BOOL=ON']
        flags += [f'-DGGML_MACHINE_SUPPORTS_{feature}:BOOL=OFF'
                  for feature in ('dotprod', 'i8mm', 'sve', 'sme')]
    else:
        flags.append('-DGGML_NATIVE=OFF')
    if arch == 'x64':
        flags += ['-DGGML_' + flag + '=OFF' for flag in ('AVX', 'AVX2', 'FMA', 'F16C', 'SSE42')]
    if system == 'mac':
        flags += ['-DCMAKE_OSX_ARCHITECTURES=' + ('arm64' if arch == 'arm64' else 'x86_64'),
                  '-DCMAKE_OSX_DEPLOYMENT_TARGET=13.5']
    if system == 'win':
        flags += ['-A', 'ARM64' if arch == 'arm64' else 'x64', '-DCMAKE_MSVC_RUNTIME_LIBRARY=MultiThreaded']
    cmake = os.environ.get('CMAKE', 'cmake')
    subprocess.run([cmake, '-S', source, '-B', directory, *flags], check=True)
    subprocess.run([cmake, '--build', directory, '--config', 'Release', '--target', 'whisper-cli', 'whisper-map',
                    '--parallel', '3'], check=True)
    out = cache / target
    out.mkdir(exist_ok=True)
    for name in ('whisper-cli', 'whisper-map'):
        binary = name + ('.exe' if system == 'win' else '')
        executable, = (directory/'bin').rglob(binary)
        shutil.copy2(executable, out / binary)
    license_text = (source / 'LICENSE').read_text(encoding='utf8')
    (out / 'whisper-LICENSE').write_text(license_text + '\n' +
        (root / 'scripts/whisper-model-LICENSE').read_text(encoding='utf8'), encoding='utf8')


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('target', choices=[s+'-'+a for s in ('mac','win','linux') for a in ('arm64','x64')])
    build(parser.parse_args().target)
