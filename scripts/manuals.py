"""Download the pinned federal guides and build the existing PDF indexes."""
import hashlib, json, subprocess, sys, os
from pathlib import Path

cache = Path(sys.argv[1])
cache.mkdir(parents=True, exist_ok=True)
files = []
for entry in json.loads(Path(__file__).with_suffix('.json').read_text()):
    path = cache / entry['file']
    if not path.exists() or hashlib.sha256(path.read_bytes()).hexdigest() != entry['sha256']:
        tmp = path.with_suffix('.part')
        subprocess.run(['curl','-fsSL','--retry','3',entry['url'],'-o',tmp],check=True)
        if hashlib.sha256(tmp.read_bytes()).hexdigest() != entry['sha256']:
            raise SystemExit(f'Unexpected edition of {path.name}. Review the source before updating the checksum.')
        tmp.replace(path)
    if not (Path(os.getenv('FIELD_INDEX','runtime/library')) / (path.name+'.sqlite')).exists():
        files.append(path)
if files:
    subprocess.run([sys.executable,'-IB',*([os.environ['FIELD_IMPORT_WORKER']] if os.getenv('FIELD_IMPORT_WORKER') else []),Path(__file__).with_name('index.py'),*files],check=True)
