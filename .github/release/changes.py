"""Gate native builds by the inputs since the release pinned in this checkout."""
import json
import os
from pathlib import Path, PurePosixPath
import subprocess
import sys

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / 'scripts'))
import runtime_release as release

# package-importers.py ships even the Python build helpers and JSON catalogs.
# The installer downloader and this workflow are outside the USB payload.
EXTRA = {
    'LICENSE', 'NOTICE.md', 'USER_GUIDE.md', 'package.json', 'fieldbook.json',
    'scripts/Prepare.command', 'scripts/Prepare.cmd', 'scripts/prepare-linux.sh',
    'scripts/Start Fieldbook.sh', 'scripts/Ubuntu.txt', 'scripts/windows/start.cmd',
    'scripts/windows/startup.go', 'scripts/aliases.js', 'scripts/check-us-routing.mjs',
    'scripts/ocr.cjs', 'scripts/install-ifixit.sh', 'scripts/download.sh',
    'scripts/build-portable.sh', 'scripts/whisper-model-LICENSE', '.github/release/bootstrap.py',
}


def runtime_input(name):
    path = PurePosixPath(name)
    if name in EXTRA or name.startswith(('public/', 'library/', 'docs/screenshots/')):
        return True
    if path.parent == PurePosixPath('.'):
        return path.suffix in ('.js', '.py', '.cjs')
    return (path.parent == PurePosixPath('scripts') and
            path.suffix in ('.py', '.json') and name != 'scripts/runtime_release.py')


def git(*args):
    return subprocess.check_output(['git', *args], cwd=ROOT)


def changed_paths(base, head):
    # Include both sides of moves, including moves out of the runtime.
    names = git('diff', '--no-renames', '--name-only', '-z', base, head, '--')
    return [name for name in names.decode().split('\0') if name]


def changes(base, head):
    return [name for name in changed_paths(base, head) if runtime_input(name)]


def plan():
    # Check the whole push before looking for older unpublished runtime changes.
    # Use the full Git diff so large mixed pushes keep their runtime checks.
    if os.environ.get('GITHUB_EVENT_NAME') == 'push':
        event = json.loads(Path(os.environ['GITHUB_EVENT_PATH']).read_text(encoding='utf-8'))
        before = event['before']
        if before != '0' * 40 and all(
                name.startswith('hardware/') for name in changed_paths(before, 'HEAD')):
            print('No changes outside hardware in this push.', file=sys.stderr)
            print('changed=false')
            return

    pin = json.loads((ROOT / 'runtime-release.json').read_text())
    release.validate_manifest(pin)
    base = 'refs/tags/' + pin['tag']
    if json.loads(git('show', base + ':runtime-release.json')) != pin:
        raise ValueError('Pinned manifest differs from the tagged release')
    touched = changes(base, 'HEAD')
    print('Runtime inputs:', *touched[:20], file=sys.stderr)
    print('changed=' + ('true' if touched else 'false'))


if __name__ == '__main__':
    plan()
