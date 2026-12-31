"""Fetch pinned inputs for the Mac developer build. Does not download any library data."""
import hashlib
import json
from pathlib import Path
import subprocess
import sys

repo = Path(__file__).resolve().parents[1]
build = repo / '.build/portable'
build.mkdir(parents=True, exist_ok=True)
inputs = json.loads((repo / 'scripts/portable-inputs.json').read_text())
if __name__ == '__main__' and len(sys.argv) == 3 and sys.argv[1] == '--piper':
    targets = ('common', 'source', sys.argv[2])
    inputs = {k: v for k, v in inputs.items() if k.startswith('piper/') and k.split('/')[1] in targets}
for name, spec in inputs.items():
    out = build / name
    out.parent.mkdir(parents=True, exist_ok=True)
    temp = out.with_name(out.name + '.part')
    if not out.exists():
        if 'url' in spec:
            subprocess.run(['curl', '--proto', '=https', '-fsSL', '--retry', '3', spec['url'], '-o', temp], check=True)
        else:
            package, version = out.name.split('-')[:2]
            url = f'https://pypi.org/pypi/{package}/{version}/json'
            metadata = json.loads(subprocess.check_output(['curl', '--proto', '=https', '-fsSL', url]))
            wheel, = [w for w in metadata['urls'] if w['filename'] == out.name]
            subprocess.run(['curl', '--proto', '=https', '-fsSL', '--retry', '3', wheel['url'], '-o', temp], check=True)
    source = out if out.exists() else temp
    if hashlib.sha256(source.read_bytes()).hexdigest() != spec['sha256']:
        sys.exit(f'Checksum failure for {source}')
    if source == temp:
        temp.rename(out)
print('Verified', len(inputs), 'runtime inputs')
