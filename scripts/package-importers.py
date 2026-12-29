"""Include shared source-build tools once in the cross-platform preparation folder."""
import json
from pathlib import Path
import shutil
import tarfile
import zipfile

repo = Path(__file__).resolve().parents[1]
inputs = repo / '.build/portable'


def bundle(tools):
    src = tools / 'source'
    scripts = src / 'scripts'
    scripts.mkdir(parents=True)
    shutil.copy2(repo/'init.py', tools)
    for pattern in ('*.py', '*.js', 'OpenFoodFacts-NOTICE.txt', 'package.json', 'fieldbook.json', 'scripts/*.py',
                    'scripts/*.json', 'scripts/aliases.js', 'scripts/check-us-routing.mjs',
                    'scripts/ocr.cjs', 'public/route.js'):
        for f in repo.glob(pattern):
            if f.name in ('init.py', 'runtime_release.py'):
                continue
            target = src / f.relative_to(repo)
            target.parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(f, target)
    shutil.copytree(repo/'library', src/'library', ignore=shutil.ignore_patterns('.*'))
    for item in json.loads((repo/'scripts/portable-inputs.json').read_text()):
        if item.startswith('init/') and item.endswith('.whl'):
            with zipfile.ZipFile(inputs/item) as z:
                z.extractall(tools/'modules'/Path(item).parent.name)
    # The build config is pure Python, and the executables already ship in each runtime.
    with zipfile.ZipFile(next((inputs/'linux_x86_64').glob('pyvalhalla-3.9.3-*.whl'))) as z:
        for name in ('config.py', 'valhalla_build_config.py'):
            z.extract('valhalla/'+name, tools/'modules/common')
    (tools/'modules/common/valhalla/__init__.py').write_text('from .config import get_config\n')
    for archive, folder, matches in [
        ('tesseract.tgz', scripts/'ocr', ('LICENSE','package.json','tesseract-core-lstm.js','tesseract-core-lstm.wasm')),
        ('wmm.tgz', src/'magnetic', ('data/',))]:
        folder.mkdir()
        with tarfile.open(inputs/'init'/archive) as z:
            for item in z:
                name = item.name.removeprefix('package/')
                if item.isfile() and (name in matches or name.startswith('data/') and archive=='wmm.tgz'):
                    (folder/Path(name).name).write_bytes(z.extractfile(item).read())
    shutil.copyfile(inputs/'init/eng.traineddata',scripts/'ocr/eng.traineddata')


if __name__ == '__main__':
    import sys
    bundle(Path(sys.argv[1]))
