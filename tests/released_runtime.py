"""Exercise the pinned release with one host's bundled binaries and tiny fixtures."""
import argparse
import os
from pathlib import Path
import platform
import shutil
import subprocess
import sys
import tempfile

repo = Path(__file__).resolve().parents[1]
sys.path.insert(0,str(repo))
from init import host, runtime
from scripts.runtime_release import install


def verify_universal_mac(kit):
    """Check both architecture slices and their helpers in the actual extracted ZIP."""
    app = kit / 'Fieldbook.app'
    subprocess.run(['codesign', '--verify', '--deep', '--strict', '--all-architectures', app], check=True)
    subprocess.run(['lipo', app/'Contents/MacOS/Electron', '-verify_arch', 'arm64', 'x86_64'], check=True)
    for arch, cpu in [('x64', 'x86_64'), ('arm64', 'arm64')]:
        paths = runtime(kit, 'mac', arch)
        paths['completion'] = paths['core']/'runtime/bin/llama-completion'
        for key in ('node', 'python', 'builder', 'router', 'completion'):
            subprocess.run(['lipo', paths[key], '-verify_arch', cpu], check=True)
    print('Verified universal Mac signatures, Electron slices and both sets of helpers', flush=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--expect', help='Expected runtime, e.g. linux-arm64')
    parser.add_argument('--candidate', type=Path, help='Local folder with six ZIPs and manifest.json')
    args = parser.parse_args()
    system, cpu = host(platform.system(),platform.machine(),os.environ)
    selected = f'{system}-{cpu}'
    if args.expect and selected != args.expect:
        parser.error(f'Expected {args.expect}, detected {selected}')
    if args.candidate:
        kit = install(args.candidate/'manifest.json',repo/'.build/candidate-cache',args.candidate)
    else:
        kit = install(repo/'runtime-release.json',repo/'.build/releases')
    if system == 'mac':
        verify_universal_mac(kit)
    binaries = runtime(kit,system,cpu)
    env = dict(os.environ,FIELD_TEST_APP=str(binaries['core'].parent))
    env.pop('FIELD_TEST_SOURCE',None)
    def run(*cmd):
        subprocess.run(cmd,check=True,cwd=repo,env=env,timeout=600)
    if args.candidate:
        core = binaries['core']
        # Simulate the trial journal for a kit with no installed collections.
        work = kit/'.fieldbook-update'
        work.mkdir()
        try:
            shutil.copyfile(args.candidate/'manifest.json', work/'manifest.json')
            (work/'ready.json').write_text('[]')
            run(binaries['python'], '-IB', core/'scripts/runtime_update.py', 'validate', kit)
        finally:
            shutil.rmtree(work)
        run(binaries['node'], '--input-type=module', '-e', 'await import(process.argv[1])',
            (core/'runtime-updates.js').as_uri())
    worker = binaries['core'] / 'piper-worker.py'
    if args.candidate or worker.is_file():
        run(binaries['python'], '-IB', worker, '--check')
    with tempfile.TemporaryDirectory() as folder:
        run(binaries['python'],'-IB',kit/'Prepare Fieldbook/init.py','smoke',folder,'--data-only')
        if not (Path(folder)/'Archives/Data/roads/config.json').is_file():
            raise RuntimeError('Sample routing graph missing')
    run(binaries['python'],'-IB',repo/'tests/portable-importers.py')
    run(binaries['node'],'--test',repo/'tests/portable-regression.mjs')


if __name__=='__main__':
    main()
