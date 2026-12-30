"""Run a trusted build module under the bundled isolated Python."""
import os
from pathlib import Path
import runpy
import sys


def main():
    src = Path(__file__).resolve().parents[1]
    core = Path(os.environ['FIELD_IMPORT_CORE'])
    modules = Path(os.environ.get('FIELD_IMPORT_MODULES',src.parent/'modules'))
    paths = [src/'scripts', src, modules/'common', modules/os.environ['FIELD_PYTHON_TARGET']]
    paths.extend(core/'runtime'/d for d in ('embedders', 'bulk', 'business', 'documents'))
    sys.path[:0] = [str(p) for p in paths if p.is_dir()]
    script = (src/sys.argv[1]).resolve(strict=True)
    if script.parent not in (src, src/'scripts') or script.suffix != '.py':
        raise ValueError('Unknown build module')
    sys.argv = [str(script), *sys.argv[2:]]
    runpy.run_path(str(script), run_name='__main__')


if __name__ == '__main__':
    main()
