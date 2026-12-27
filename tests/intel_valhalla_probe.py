"""Manual Intel feasibility probe. Only temporary data is written. Requires pyosmium."""
import argparse
import json
import subprocess
import tempfile
from pathlib import Path

import osmium


def grid(path):
    # 16 intersections, 8 streets, no external downloads.
    with osmium.SimpleWriter(str(path)) as writer:
        for n in range(16):
            writer.add_node(osmium.osm.mutable.Node(
                id=n+1, version=1, location=(-104.98 + (n % 4)*.002, 39.74 + (n // 4)*.002)))
        for i in range(8):
            start, step = (1+i*4, 1) if i < 4 else (i-3, 4)
            writer.add_way(osmium.osm.mutable.Way(
                id=100+i, version=1, nodes=[start+j*step for j in range(4)],
                tags={'highway': 'residential', 'name': f'Probe Street {i}'}))


def invoke(folder, *command):
    result = subprocess.run(command, cwd=folder, capture_output=True, text=True, timeout=90)
    if result.returncode:
        raise RuntimeError(f'{command[0]} exited {result.returncode}: {result.stderr[-2000:]}')
    return result.stdout


def check(folder, router, coordinates):
    def query(action, **data):
        payload = json.dumps(dict(costing='auto', **data))
        return json.loads(invoke(folder, router, 'config.json', action, payload))

    points = [dict(lat=y, lon=x) for y, x in coordinates]
    trip = query('route', locations=points)['trip']
    shape = trip['legs'][0]['shape']
    nearby = query('locate', locations=points, verbose=True)
    ways = [sorted({e['edge_info']['way_id'] for e in p['edges']}) for p in nearby]
    trace = query('trace_attributes', encoded_polyline=shape, shape_match='edge_walk',
                  filters={'action': 'include', 'attributes': [
                      'edge.names', 'edge.use', 'edge.begin_shape_index', 'edge.end_shape_index', 'shape']})
    if not (trip['summary']['length'] > 0 and shape and len(ways) == 2 and all(ways)
            and trace['edges'] and trace['shape'] == shape):
        raise ValueError('Incomplete route, locate or trace response')
    return dict(km=trip['summary']['length'], shape=shape, ways=ways, trace=trace['edges'])


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ('roads', 'arm_router', 'intel_router', 'intel_builder'):
        parser.add_argument(name, type=lambda s: Path(s).resolve(strict=True))
    args = parser.parse_args()
    for executable, expected in [(args.arm_router, 'arm64'), (args.intel_router, 'x86_64'),
                                 (args.intel_builder, 'x86_64')]:
        actual = subprocess.check_output(['lipo', '-archs', executable], text=True).strip()
        if actual != expected:
            raise ValueError(f'{executable}: expected a thin {expected} binary, got {actual}')
    config = json.loads((args.roads/'config.json').read_text())
    with tempfile.TemporaryDirectory() as tmp:
        for name, points in [('Denver', [(39.73915, -104.9847), (39.746, -104.985)]),
                             ('grid', [(39.74, -104.9799), (39.746, -104.9741)])]:
            folder = Path(tmp)/name
            folder.mkdir()
            config['mjolnir'].update(tile_dir='tiles', tile_extract='', traffic_extract='',
                                     admin='admins.sqlite', timezone='timezones.sqlite', concurrency=1)
            if name == 'grid':
                config['mjolnir']['id_table_size'] = 10000
            (folder/'config.json').write_text(json.dumps(config))
            if name == 'Denver':
                (folder/'tiles').symlink_to(args.roads/'tiles', target_is_directory=True)
            else:
                grid(folder/'grid.osm.pbf')
                invoke(folder, args.intel_builder, '-c', 'config.json', '-j', '1', 'grid.osm.pbf')
            arm = check(folder, args.arm_router, points)
            intel = check(folder, args.intel_router, points)
            differences = [k for k in arm if arm[k] != intel[k]]
            if differences:
                raise ValueError(f'{name} mismatch in {differences}')
            print(f"{name}: {arm['km']} km, {len(arm['trace'])} edges, route/locate/trace match", flush=True)


if __name__ == '__main__':
    main()
