"""One dispatch table for initial imports and desktop refreshes."""
from pathlib import Path
import runpy
import sys


def command(name, root, scope=None, *, initial=False, cache=None):
    root = Path(root).resolve()
    commands = {
        'elevation': ('scripts/elevation.py', root/'Maps', '--work', root/'Updates'/'elevation', '--upgrade','--area',scope if scope is not None else 'US'),
        'dailymed': ('scripts/dailymed.py', root),
        'factbook': ('factbook.py', root),
        'wikimed': ('medications.py', root, '--wiki' if initial else '--update-wiki'),
        'outdoors': ('scripts/outdoor_release.py', root),
        'ifixit': ('scripts/install-ifixit.py', root),
        'overture': ('scripts/update-overture.py', root),
        'business': ('scripts/update_business.py', root, scope),
        'stores': ('scripts/update-data.py', root, 'stores'),
        'places': ('scripts/update-data.py', root, 'places'),
        'naip': ('scripts/naip-bulk.py', root),
    }
    if not initial and name in ('usda', 'world-foods', 'food-images'):
        return ('scripts/update-food.py', name, str(root))
    if initial:
        commands.update(
            overture=('scripts/update-overture.py', root, '--build'),
            business=('scripts/businesses.py', root, cache/'us-maps'),
            stores=('scripts/us-stores.py', cache/'us', root/'US'),
            places=('scripts/us-places.py', cache/'us', root/'US'),
            outdoors=('scripts/outdoors.py', cache/'outdoors', root/'Outdoors'),
        )
    elif name == 'business':
        from regions import CODES
        if scope not in ['US', *CODES]:
            raise ValueError('Choose a state or US')
    if name not in commands:
        raise ValueError('Unknown importer')
    return tuple(map(str, commands[name]))


if __name__ == '__main__':
    scripts = Path(__file__).resolve().parent
    sys.path.insert(0, str(scripts))
    file, *args = command(*sys.argv[1:])
    if file == 'scripts/elevation.py':
        sys.path.insert(0,str(scripts.parent/'runtime/bulk'))
    sys.argv = [str(scripts.parent/file), *args]
    runpy.run_path(sys.argv[0], run_name='__main__')
