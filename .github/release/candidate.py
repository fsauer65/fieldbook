"""Compare installed files independently of tag, compression and ZIP timestamps."""
import hashlib
import json
import os
from pathlib import Path
import zipfile

from changes import ROOT, release


def layout(folder):
    entries = []
    for name in release.PARTS:
        with zipfile.ZipFile(folder / name) as archive:
            entries.extend((item.filename, item.external_attr >> 16) for item in archive.infolist())
    return hashlib.sha256(json.dumps(sorted(entries)).encode()).hexdigest()


def changed(previous, candidate, folder):
    # The kit index hashes every file, but omits empty directories and executable bits.
    if previous.get('requirements') != candidate.get('requirements'):
        return True
    if previous['index_sha256'] != candidate['index_sha256']:
        return True
    old = previous.get('layout_sha256')
    if not old:  # First preview predates layout fingerprints.
        cache = folder.parent / 'previous'
        cache.mkdir(exist_ok=True)
        for name, meta in previous['assets'].items():
            release.fetch(f"{release.BASE}/{previous['tag']}/{name}", cache / name, meta)
        old = layout(cache)
    return old != candidate['layout_sha256']


def preview_tag(run_id):
    # Preview users must be able to advance beyond the most recent stable version.
    stable = json.loads((ROOT/'runtime-stable.json').read_text())
    base = '0.1.0'
    if stable:
        major,minor,patch = map(int,stable['tag'].removeprefix('runtime-v').split('.'))
        base = f'{major}.{minor}.{patch+1}'
    return f'runtime-v{base}-preview.{int(run_id)}'


def main():
    previous = json.loads((ROOT / 'runtime-release.json').read_text())
    tag = preview_tag(os.environ['GITHUB_RUN_ID'])
    folder = ROOT / '.build/candidate'
    release.package(ROOT / '.build/kit', folder, tag)
    pin = folder / 'manifest.json'
    candidate = json.loads(pin.read_text())
    candidate['layout_sha256'] = layout(folder)
    pin.write_text(json.dumps(candidate, indent=2, sort_keys=True) + '\n')
    different = changed(previous, candidate, folder)
    print('Runtime changed:', different)
    with open(os.environ['GITHUB_OUTPUT'], 'a') as output:
        print('changed=' + str(different).lower(), file=output)


if __name__ == '__main__':
    main()
