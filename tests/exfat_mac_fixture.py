"""Create only a tiny, new Archives folder for the Mac launch probe."""
import argparse
import json
import sqlite3
from pathlib import Path

from intel_valhalla_probe import grid, invoke


def prepare(archives, config, builder):
    archives.mkdir()
    for folder in ('Data/guides', 'Data/library', 'Settings', 'Maps/CO', 'Maps/roads'):
        (archives / folder).mkdir(parents=True)
    # The current Fieldbook --fieldbook-check explicitly expects a km result.
    (archives / 'Settings/units.txt').write_text('metric\n')
    maps = archives / 'Maps'
    roads = maps / 'roads'
    config['mjolnir'].update(tile_dir='tiles', tile_extract='', traffic_extract='',
                             concurrency=1, id_table_size=10000, admin='admins.sqlite',
                             timezone='timezones.sqlite')
    (roads / 'config.json').write_text(json.dumps(config))
    grid(roads / 'grid.osm.pbf')
    invoke(roads, builder, '-c', 'config.json', '-j', '1', 'grid.osm.pbf')
    region = dict(states=['CO'], boxes=[[-105, 39.73, -104.96, 39.76]],
                  center=[39.743, -104.977], span=.012, nationwide=True,
                  example=[[39.74, -104.9799], [39.746, -104.9741]])
    (maps / 'region.json').write_text(json.dumps(region))
    with sqlite3.connect(maps / 'CO/map.sqlite') as db:
        db.executescript("""
            CREATE TABLE roads(id,level,name,path);
            CREATE TABLE bounds(id,minX,maxX,minY,maxY);
            CREATE TABLE places(name,region,lat,lon,level);
        """)
        for i in range(8):
            coords = [[39.74 + .002 * (i if i < 4 else j),
                       -104.98 + .002 * (j if i < 4 else i-4)] for j in range(4)]
            db.execute('INSERT INTO roads VALUES(?,?,?,?)',
                       (100+i, 3, f'Probe Street {i}', json.dumps(coords)))
            db.execute('INSERT INTO bounds VALUES(?,?,?,?,?)',
                       (100+i, coords[0][1], coords[-1][1], coords[0][0], coords[-1][0]))
    (maps / 'ready').touch()


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('destination', type=Path, help='Empty test directory')
    parser.add_argument('config', type=Path, help='Trusted Fieldbook roads/config.json')
    parser.add_argument('builder', type=Path, help='Valhalla 3.9.3 valhalla_build_tiles')
    args = parser.parse_args()
    prepare(args.destination / 'Archives', json.loads(args.config.read_text()),
            args.builder.resolve(strict=True))
