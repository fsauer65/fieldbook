"""Remove reproducible map inputs only after a successful full build."""
import argparse
import os
import shutil
import fcntl
import json
from contextlib import ExitStack
from pathlib import Path

from regions import CODES, selection, states


def cleanup(root, nationwide, apply=False, installed=False, dataset=None, finish=False):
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
        if finish:
            if installed or dataset is not None or apply:
                raise ValueError("Final cleanup requires a full checkout validation")
            finish_build(root)
            return files
        if apply:
            for path in files:
                path.unlink()
        print('Removed' if apply else 'Would remove', len(files),
              f'cached inputs ({size / 2**30:.2f} GiB logical)')
        return files


def finish_build(root):
    """Called only after successful validation, with the builder locks held."""
    cache, runtime, dist = root/'.build', root/'runtime', root/'dist'
    for path in (cache, runtime, dist, dist/'Archives', dist/'Fieldbook.app',
                 dist/'Archives/Data'):
        if path.is_symlink() or not path.is_dir():
            raise ValueError(f"Missing or linked build directory: {path}")

    # Refuse to strand output links into the disposable workspace.
    def fail(error):
        raise error

    for parent, dirs, files in os.walk(dist, onerror=fail):
        for name in dirs + files:
            path = Path(parent)/name
            if path.is_symlink() and not path.resolve().is_relative_to(dist):
                raise ValueError(f"Output depends on an external link: {path}")

    # Preserve prior packaged apps and any developer-owned runtime collections.
    backups = list(cache.glob('Fieldbook-*.app'))
    for path in backups:
        target = dist/path.name
        if path.is_symlink() or target.exists() or target.is_symlink():
            raise ValueError(f"Cannot safely preserve backup: {path}")
    for path in backups:
        path.rename(dist/path.name)
    generated = set("""
        .mode .map-selection .map-ready .dylibs addresses.sqlite bin bulk elevation
        embed embedders engine.tgz library magnet map.sqlite metal models
        overview.sqlite reader region.json rerank roads
    """.split())
    for path in runtime.iterdir():
        if path.name not in generated:
            continue
        if path.is_symlink() or not path.is_dir():
            path.unlink()
        else:
            shutil.rmtree(path)
    if not any(runtime.iterdir()):
        runtime.rmdir()
    # The build Python itself is in .build. Remove this directory last.
    shutil.rmtree(cache)
    print("Removed temporary build files. Finished output is in dist.")


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--apply', action='store_true')
    parser.add_argument('--finish-build', action='store_true', help=argparse.SUPPRESS)
    args = parser.parse_args()
    root = Path(__file__).resolve().parents[1]
    if Path.cwd() != root:
        parser.error('Run from the build checkout')
    cleanup(root, len(selection()) == len(CODES), args.apply, finish=args.finish_build)
