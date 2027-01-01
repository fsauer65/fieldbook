"""Upload an owner-approved release, then fast-forward the public installer pin."""
import json
import os
from pathlib import Path
import subprocess
import tempfile

from changes import ROOT, git, release

REPO = 'fsauer65/fieldbook'
PIN = 'runtime-release.json'
STABLE = 'runtime-stable.json'


def gh(*args):
    return subprocess.check_output(['gh', 'release', *args, '--repo', REPO], cwd=ROOT)


def verify_assets(manifest, expected, remote):
    actual = {a['name']: a for a in remote['assets']}
    if len(remote['assets']) != len(expected) or set(actual) != set(expected):
        raise ValueError('Unexpected release assets')
    if remote['tagName'] != manifest['tag']:
        raise ValueError('Unexpected release tag')
    for name, meta in expected.items():
        asset = actual[name]
        if (asset['state'] != 'uploaded' or asset['size'] != meta['size'] or
                asset['digest'] != 'sha256:' + meta['sha256']):
            raise ValueError(f'GitHub upload mismatch: {name}')


def remote_ref(ref):
    result = git('ls-remote', 'origin', ref).split()
    return result[0].decode() if result else None


def check_source(source):
    if git('rev-parse', 'HEAD').decode().strip() != source or remote_ref('refs/heads/main') != source:
        raise ValueError('Main changed. Use the candidate for the latest main commit.')


def pin_commit(source, name, contents, tag):
    # Write an isolated index. A failed upload leaves the owner's checkout unchanged.
    with tempfile.TemporaryDirectory() as folder:
        env = dict(os.environ, GIT_INDEX_FILE=str(Path(folder)/'index'))
        def run(*args, data=None):
            return subprocess.check_output(['git', *args], env=env, cwd=ROOT, input=data).decode().strip()
        run('read-tree', source)
        blob = run('hash-object', '-w', '--stdin', data=contents)
        run('update-index', '--add', '--cacheinfo', '100644', blob, name)
        return run('commit-tree', run('write-tree'), '-p', source, '-m', 'Pin '+tag)


def publish(source, folder, tag, stable=False):
    check_source(source)
    name = STABLE if stable else PIN
    pin = folder/'manifest.json'
    manifest = json.loads(pin.read_text())
    release.validate_manifest(manifest)
    if manifest['tag'] != tag or stable == ('-preview.' in tag):
        raise ValueError('Unexpected release version or channel')
    expected = dict(manifest['assets'])
    expected[pin.name] = dict(size=pin.stat().st_size, sha256=release.sha(pin))
    if set(p.name for p in folder.iterdir()) != set(expected):
        raise ValueError('Unexpected release contents')
    for file, meta in expected.items():
        path = folder/file
        if path.is_symlink() or path.stat().st_size != meta['size'] or release.sha(path) != meta['sha256']:
            raise ValueError(f'Bad release asset: {file}')

    ref = 'refs/tags/' + tag
    commit = remote_ref(ref)
    if commit:
        git('fetch', 'origin', ref)
        if (git('rev-parse', 'FETCH_HEAD^').decode().strip() != source or
                git('show', 'FETCH_HEAD:' + name) != pin.read_bytes() or
                git('diff', '--name-only', source, 'FETCH_HEAD').decode().splitlines() != [name]):
            raise ValueError('Refusing to reuse a tag with different contents')
    else:
        commit = pin_commit(source, name, pin.read_bytes(), tag)
        git('push', 'origin', commit+':'+ref)

    fields = 'tagName,isDraft,isPrerelease,assets'
    releases = json.loads(gh('list', '--limit', '100', '--json', 'tagName'))
    preview = [] if stable else ['--prerelease']
    if tag not in {r['tagName'] for r in releases}:
        notes = (ROOT / '.github/release/notes.md').read_text().replace('RUNTIME_TAG', tag)
        notes = notes.replace(' SETUP_FLAGS', ' --stable' if stable else '')
        gh('create', tag, '--verify-tag', '--draft', *preview,
           '--title', 'Fieldbook Universal Runtime ' + tag.removeprefix('runtime-v'),
           '--notes', notes)
    remote = json.loads(gh('view', tag, '--json', fields))
    if remote['isDraft']:
        gh('upload', tag, '--clobber', *(str(folder / file) for file in expected))
        verify_assets(manifest, expected, json.loads(gh('view', tag, '--json', fields)))
        check_source(source)
        gh('edit', tag, '--draft=false', '--prerelease=false' if stable else '--prerelease')
        remote = json.loads(gh('view', tag, '--json', fields))
    verify_assets(manifest, expected, remote)
    if remote['isDraft'] or remote['isPrerelease'] == stable:
        raise RuntimeError('Incorrect release visibility or channel')
    git('push', 'origin', commit+':refs/heads/main')
    git('merge', '--ff-only', commit)
    print(f'Published https://github.com/{REPO}/releases/tag/{tag}')


if __name__ == '__main__':
    raise SystemExit('Run scripts/publish-runtime.sh on the release Mac.')
