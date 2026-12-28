"""Run the staged native builder on a tiny existing test PBF in a scratch directory."""
import argparse
import json
import os
from pathlib import Path
import shutil
import subprocess
import tempfile


def run(core, roads):
    tools = core.resolve() / 'runtime/roads'
    service = tools / ('valhalla_service.exe' if os.name == 'nt' else 'router')
    builder = tools / ('valhalla_build_tiles.exe' if os.name == 'nt' else 'valhalla_build_tiles')
    fixture = roads / 'grid.osm.pbf'
    if fixture.stat().st_size > 100000:
        raise ValueError('Use the synthetic fixture only')
    with tempfile.TemporaryDirectory() as name:
        work = Path(name)
        config = json.loads((roads / 'config.json').read_text())
        config['mjolnir'].update(tile_dir='tiles', tile_extract='', traffic_extract='',
                                 admin='admins.sqlite', timezone='timezones.sqlite', concurrency=1)
        (work / 'config.json').write_text(json.dumps(config))
        shutil.copyfile(fixture, work / fixture.name)
        subprocess.run([builder, '-c', 'config.json', '-j', '1', fixture.name],
                       cwd=work, check=True, timeout=180, stdout=subprocess.DEVNULL)
        request = json.dumps(dict(costing='auto', locations=[
            dict(lat=39.74, lon=-104.9799), dict(lat=39.746, lon=-104.9741)]))
        result = subprocess.check_output([service, 'config.json', 'route', request], cwd=work, timeout=90)
        length = json.loads(result)['trip']['summary']['length']
        if abs(length - 1.181) > 0.002:
            raise ValueError(length)
        print(service, length, 'km')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('core', type=Path)
    parser.add_argument('roads', type=Path)
    run(**vars(parser.parse_args()))
