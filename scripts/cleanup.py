"""Remove reproducible map inputs only after a successful full build."""
import argparse
import fcntl
import json
from contextlib import ExitStack
from pathlib import Path

from regions import CODES, selection, states


def cleanup(root, nationwide, apply=False, installed=False, dataset=None):
    if dataset not in (None,"maps","satellite"):raise ValueError("Unknown cleanup dataset")
    root = root.resolve()
    cache = root / ('.FieldbookBuild' if installed else '.build')
    archives = root / ('Archives' if installed else 'dist/Archives')

    def local(path):
        if path.resolve() != path:
            raise ValueError(f'Refusing linked path {path}')
        return path

    def require(path, marker=False):
        if not local(path).is_file() or (not marker and not path.stat().st_size):
            raise ValueError(f'Missing or incomplete output {path}')
        return path

    def read(path):
        return json.loads(require(path).read_text())

    if installed:
        if not nationwide or not local(root/'Fieldbook.app').is_dir():
            raise ValueError('Expected installed Fieldbook drive')
        if dataset!='satellite' and not read(archives/'Maps/region.json').get('nationwide'):
            raise ValueError('Missing validated national graph')
        if dataset is None:
            for code in CODES:require(archives/'US'/(code+'.sqlite'))
    elif require(root / 'runtime/.mode').read_text().strip() != 'full':
        raise ValueError('Cleanup requires a full build')
    with ExitStack() as stack:
        def lock(path):
            handle = stack.enter_context(require(path, marker=True).open('rb'))
            fcntl.flock(handle, fcntl.LOCK_EX | fcntl.LOCK_NB)

        lock(cache / 'sentinel/lock')
        for name in ('sentinel/prefetch.lock','search-release/release.lock'):
            if (cache/name).exists():lock(cache/name)
        if nationwide and dataset!='satellite':
            lock(cache / 'us-maps/build.lock')
            for name in ('assist-graph.lock','assist-states.lock'):
                if (cache/'us-maps'/name).exists():lock(cache/'us-maps'/name)
        if dataset!='satellite' and local(archives / 'Maps.building').exists():
            raise ValueError('Map build is unfinished')
        if dataset is None:
            require(archives / 'US/coverage.json')
            tiles = read(cache / 'sentinel/manifest.json')['tiles']
            if not tiles or read(archives / 'Sentinel/coverage.json')['published'] != len(tiles):
                raise ValueError('Incomplete Sentinel coverage')
            for code, *_ in tiles:
                require(archives / 'Sentinel' / (code + '.sqlite'))

            wiki = list(archives.glob('wikipedia_en_all*.zim'))
            if not wiki:
                raise ValueError('Missing Wikipedia archive')
            for source in wiki:
                require(source)
                lock(archives / 'Vectors' / ('.' + source.name + '.lock'))
                dest = archives / 'Vectors' / source.name
                state = read(dest / 'state.json')
                if state['cursor'] != state['total'] or state['count'] <= 0:
                    raise ValueError('Incomplete Wikipedia index')
                if state['count']>=100000:require(dest/'clusters')
                for name, width in [('vectors', 384), ('signs', 48), ('ids', 4)]:
                    if require(dest / name).stat().st_size != width * state['count']:
                        raise ValueError(f'Invalid Wikipedia {name}')

        candidates = []
        if dataset!='maps':
            satellite = archives / 'Satellite'
            require(satellite / 'ready', marker=True)
            require(satellite / 'world.jpg')
            candidates = [cache / 'nasa/5400x2700.jpg']
            for area in ('A1', 'B1'):
                require(satellite / area / '5/31/31.jpg')
                candidates.append(cache / 'nasa' / f'21600x21600.{area}.jpg')
        if nationwide and dataset!='satellite':
            maps = archives / 'Maps'
            require(maps / 'ready', marker=True)
            require(maps / 'national.sqlite')
            require(maps / 'roads/config.json')
            for code in CODES:
                require(maps / code / 'ready', marker=True)
                for db in ('map', 'addresses', 'overview'):
                    require(maps / code / (db + '.sqlite'))
            candidates.extend(cache / 'us-maps' / (name + '.osm.pbf')
                              for name in ['us', *states.values()])
            candidates.extend(cache / 'us-maps/parallel' / (name + '.osm.pbf')
                              for name in states.values())

        # Check the entire allowlist before the first unlink. Never recurse.
        files = [require(p) for p in candidates if local(p).exists()]
        size = sum(p.stat().st_size for p in files)
        if apply:
            for path in files:
                path.unlink()
        print('Removed' if apply else 'Would remove', len(files),
              f'cached inputs ({size / 2**30:.2f} GiB logical)')
        return files


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--apply', action='store_true')
    args = parser.parse_args()
    root = Path(__file__).resolve().parents[1]
    if Path.cwd() != root:
        parser.error('Run from the build checkout')
    cleanup(root, len(selection()) == len(CODES), args.apply)
