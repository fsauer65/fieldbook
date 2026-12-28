"""Exercise the pinned release with one host's bundled binaries and tiny fixtures."""
import argparse
import os
from pathlib import Path
import platform
import subprocess
import sys
import tempfile

repo = Path(__file__).resolve().parents[1]
sys.path.insert(0,str(repo))
from init import host, runtime
from scripts.runtime_release import install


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
    binaries = runtime(kit,system,cpu)
    env = dict(os.environ,FIELD_TEST_APP=str(binaries['core'].parent))
    env.pop('FIELD_TEST_SOURCE',None)
    def run(*cmd):
        subprocess.run(cmd,check=True,cwd=repo,env=env,timeout=600)
    with tempfile.TemporaryDirectory() as folder:
        run(binaries['python'],'-IB',kit/'Prepare Fieldbook/init.py','smoke',folder,'--data-only')
        if not (Path(folder)/'Archives/Data/roads/config.json').is_file():
            raise RuntimeError('Sample routing graph missing')
    run(binaries['python'],'-IB',repo/'tests/portable-importers.py')
    run(binaries['node'],'--test',repo/'tests/portable-regression.mjs')


if __name__=='__main__':
    main()
