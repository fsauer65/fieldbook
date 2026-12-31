"""Stage the pinned speech engine beside Fieldbook's existing Python reader."""
import argparse
import hashlib
import json
from pathlib import Path
import shutil
import zipfile

repo = Path(__file__).resolve().parents[1]
inputs = json.loads((repo / 'scripts/portable-inputs.json').read_text())


def archives(group):
    for key, spec in inputs.items():
        if not key.startswith(f'piper/{group}/'):
            continue
        source = repo / '.build/portable' / key
        if hashlib.sha256(source.read_bytes()).hexdigest() != spec['sha256']:
            raise ValueError(f'Invalid Piper input {key}')
        yield source


def bundle(core, target):
    dest = core / 'runtime/piper'
    wheels = [*archives('common'), *archives(target)]
    if {wheel.name.split('-')[0] for wheel in wheels} != {
            'piper_tts', 'miniaudio', 'cffi', 'pycparser', 'pathvalidate'}:
        raise ValueError(f'Incomplete speech runtime for {target}')
    for wheel in wheels:
        with zipfile.ZipFile(wheel) as archive:
            archive.extractall(dest)
    suffix = '.pyd' if target.startswith('win-') else '.so'
    for pattern in ('piper_tts/espeakbridge', '_miniaudio', '_cffi_backend'):
        if not list(dest.glob(pattern + '*' + suffix)):
            raise ValueError(f'Missing {pattern} for {target}')
    if not (dest / 'piper_tts/espeak-ng-data/phontab').exists():
        raise ValueError('Missing Piper phoneme data')


def sources(folder):
    folder.mkdir(parents=True, exist_ok=True)
    for archive in archives('source'):
        shutil.copyfile(archive, folder / archive.name)
    shutil.copyfile(repo / 'NOTICE.md', folder / 'NOTICE.md')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('core', type=Path)
    parser.add_argument('target')
    parser.add_argument('--sources', type=Path)
    args = parser.parse_args()
    bundle(args.core, args.target)
    if args.sources:
        sources(args.sources)
