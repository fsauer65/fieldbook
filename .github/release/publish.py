"""Publish tested archives before advancing main's trusted installer pin."""
import json
import os
from pathlib import Path
import subprocess

from changes import ROOT, git, release
from candidate import changed

PIN = 'runtime-release.json'
FOLDER = ROOT / '.build/candidate'


def gh(*args):
    return subprocess.check_output(['gh', 'release', *args], cwd=ROOT)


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


def publish():
    if (os.environ['GITHUB_REPOSITORY'] != 'fsauer65/fieldbook' or
            os.environ['GITHUB_EVENT_NAME'] != 'push' or os.environ['GITHUB_REF'] != 'refs/heads/main'):
        raise ValueError('Only a main push can publish')
    source = os.environ['GITHUB_SHA']
    if git('rev-parse', 'HEAD').decode().strip() != source:
        raise ValueError('Unexpected checkout')
    if remote_ref('refs/heads/main') != source:
        print('A newer main commit superseded this build.')
        return
    pin = FOLDER / 'manifest.json'
    manifest = json.loads(pin.read_text())
    release.validate_manifest(manifest)
    tag = manifest['tag']
    if tag != f"runtime-v0.1.0-preview.{int(os.environ['GITHUB_RUN_ID'])}":
        raise ValueError('Unexpected candidate version')
    if not changed(json.loads((ROOT / PIN).read_text()), manifest, FOLDER):
        raise ValueError('Unchanged runtime')
    expected = dict(manifest['assets'])
    expected[pin.name] = dict(size=pin.stat().st_size, sha256=release.sha(pin))
    if set(p.name for p in FOLDER.iterdir()) != set(expected):
        raise ValueError('Unexpected candidate contents')
    for name, meta in expected.items():
        if release.sha(FOLDER / name) != meta['sha256']:
            raise ValueError(f'Bad candidate: {name}')

    ref = 'refs/tags/' + tag
    existing = remote_ref(ref)
    if existing:
        # A retry can finish a draft or a previously interrupted pin push.
        git('fetch', 'origin', ref)
        if (git('rev-parse', 'FETCH_HEAD^').decode().strip() != source or
                git('show', 'FETCH_HEAD:' + PIN) != pin.read_bytes() or
                git('diff', '--name-only', source, 'FETCH_HEAD').decode().splitlines() != [PIN]):
            raise ValueError('Refusing to reuse a tag with different contents')
        git('checkout', '--detach', existing)
    else:
        (ROOT / PIN).write_bytes(pin.read_bytes())
        git('add', '--', PIN)
        git('-c', 'user.name=github-actions[bot]', '-c',
            'user.email=41898282+github-actions[bot]@users.noreply.github.com',
            'commit', '-m', f'Pin {tag}', '--', PIN)
        git('push', 'origin', 'HEAD:' + ref)

    fields = 'tagName,isDraft,assets'
    releases = json.loads(gh('list', '--limit', '100', '--json', 'tagName'))
    if tag not in {r['tagName'] for r in releases}:
        notes = (ROOT / '.github/release/notes.md').read_text().replace('RUNTIME_TAG', tag)
        gh('create', tag, '--verify-tag', '--draft', '--prerelease',
           '--title', 'Fieldbook Universal Runtime ' + tag.removeprefix('runtime-v'),
           '--notes', notes)
    remote = json.loads(gh('view', tag, '--json', fields))
    if remote['isDraft']:
        gh('upload', tag, '--clobber', *(str(FOLDER / name) for name in expected))
        verify_assets(manifest, expected, json.loads(gh('view', tag, '--json', fields)))
        if remote_ref('refs/heads/main') != source:
            raise RuntimeError('Main advanced during upload. Leaving this candidate in draft.')
        gh('edit', tag, '--draft=false', '--prerelease')
        remote = json.loads(gh('view', tag, '--json', fields))
    verify_assets(manifest, expected, remote)
    if remote['isDraft']:
        raise RuntimeError('Release still in draft')
    # Never force-push. Fresh clones only see a pin after every asset is public.
    git('push', 'origin', 'HEAD:refs/heads/main')


if __name__ == '__main__':
    publish()
