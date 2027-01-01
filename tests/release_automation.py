"""Release gates, including a local Git round trip with a fake GitHub release."""
import hashlib
import io
import json
import os
from pathlib import Path
import runpy
import shutil
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch

repo = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(repo / '.github/release'))
import candidate
import changes
import publish


class Gates(unittest.TestCase):
    def test_fetch_into_empty_cache(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            scripts = root / 'scripts'
            scripts.mkdir()
            fetch = scripts / 'fetch-portable.py'
            shutil.copyfile(repo / 'scripts/fetch-portable.py', fetch)
            item = 'init/common/test.whl'
            spec = dict(url='https://example.org/test', sha256=hashlib.sha256(b'wheel').hexdigest())
            (scripts / 'portable-inputs.json').write_text(json.dumps({item: spec}))
            def download(args, check):
                Path(args[-1]).write_bytes(b'wheel')
            with patch('subprocess.run', side_effect=download) as curl:
                runpy.run_path(str(fetch))
                runpy.run_path(str(fetch))
            self.assertEqual(curl.call_count, 1)
            self.assertEqual((root / '.build/portable' / item).read_bytes(), b'wheel')

    def test_input_scope(self):
        for name in ('README.md', 'BUILD.md', 'docs/portable-preview.md', 'tests/sample.py',
                     'runtime-release.json', 'runtime-stable.json', 'scripts/test-suite.sh',
                     '.github/workflows/runtime.yml', 'hardware/demo.png', 'scripts/publish-runtime.sh'):
            self.assertFalse(changes.runtime_input(name), name)
        for name in ('USER_GUIDE.md', 'NOTICE.md', 'LICENSE', 'public/new/icon.png',
                     'docs/screenshots/new.png', 'desktop.cjs', 'personal.cjs', 'server.js', 'init.py',
                     'scripts/runtime_release.py', 'scripts/portable-inputs.json', 'scripts/initialize.py', 'scripts/Prepare.command',
                     'scripts/windows/startup.go', 'scripts/build-portable.sh', 'library/book.txt',
                     '.github/release/bootstrap.py'):
            self.assertTrue(changes.runtime_input(name), name)

    def test_payload_ignores_version_and_compression(self):
        old = dict(index_sha256='one', layout_sha256='two', tag='a')
        new = dict(old, tag='b', assets={'test.zip': {}})
        self.assertFalse(candidate.changed(old, new, None))
        self.assertTrue(candidate.changed(old, dict(new, requirements={'usda':{'format':4}}), None))
        self.assertTrue(candidate.changed(old, dict(new, index_sha256='other'), None))
        self.assertTrue(candidate.changed(old, dict(new, layout_sha256='other'), None))

    def test_forbid_manual_and_pr_publication(self):
        for event in ('workflow_dispatch', 'pull_request'):
            with patch.dict(os.environ, GITHUB_REPOSITORY='fsauer65/fieldbook', GITHUB_EVENT_NAME=event):
                with self.assertRaises(ValueError):
                    publish.publish()


class LocalRelease(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        root = Path(tmp.name)
        self.work = root / 'checkout'
        self.work.mkdir()
        self.folder = root / 'candidate'
        self.folder.mkdir()
        for patcher in (patch.object(changes, 'ROOT', self.work), patch.object(publish, 'ROOT', self.work),
                        patch.object(publish, 'FOLDER', self.folder), patch.object(publish, 'gh', self.gh)):
            patcher.start()
            self.addCleanup(patcher.stop)
        subprocess.run(['git', 'init', '-q', '--bare', str(root/'remote')], check=True)
        git = changes.git
        git('init', '-q', '-b', 'main')
        git('config', 'user.email', 'test@example.org')
        git('config', 'user.name', 'Test')
        git('config', 'commit.gpgsign', 'false')
        git('remote', 'add', 'origin', str(root / 'remote'))
        (self.work / publish.PIN).write_text(json.dumps({'index_sha256':'0'*64}))
        (self.work / 'server.js').write_text('app')
        git('add', '.')
        git('commit', '-qm', 'start')
        git('push', '-q', 'origin', 'main')
        self.source = git('rev-parse', 'HEAD').decode().strip()
        env = patch.dict(os.environ, GITHUB_REPOSITORY='fsauer65/fieldbook', GITHUB_EVENT_NAME='push',
                         GITHUB_SHA=self.source, GITHUB_REF='refs/heads/main', GITHUB_RUN_ID='42')
        env.start()
        self.addCleanup(env.stop)
        self.tag = 'runtime-v0.1.0-preview.42'
        self.remote = None
        self.corrupt = False
        notes = self.work / '.github/release/notes.md'
        notes.parent.mkdir(parents=True)
        notes.write_text('Install RUNTIME_TAG')
        assets = {}
        for name in changes.release.PARTS:
            path = self.folder / name
            path.write_bytes(b'fixture')
            assets[name] = dict(size=7, expanded=8, sha256=changes.release.sha(path))
        self.pin = json.dumps(dict(format=1, tag=self.tag, index_sha256='1'*64, assets=assets))
        (self.folder / 'manifest.json').write_text(self.pin)

    def gh(self, command, *args):
        if command == 'list':
            return json.dumps([self.remote] if self.remote else [])
        if command == 'create':
            self.assertIn('--draft', args)
            self.assertIsNone(self.remote)
            self.remote = dict(tagName=self.tag, isDraft=True, assets=[])
        elif command == 'upload':
            self.assertTrue(self.remote['isDraft'])
            self.remote['assets'] = [dict(name=p.name, state='uploaded', size=p.stat().st_size,
                                          digest='sha256:'+changes.release.sha(p)) for p in self.folder.iterdir()]
            if self.corrupt:
                self.remote['assets'][0]['digest'] = 'bad'
        elif command == 'edit':
            self.assertEqual(publish.remote_ref('refs/heads/main'), self.source)
            self.remote['isDraft'] = False
        elif command != 'view':
            self.fail(command)
        return json.dumps(self.remote)

    def test_bad_upload_stays_draft_then_retry(self):
        self.corrupt = True
        with self.assertRaisesRegex(ValueError, 'upload mismatch'):
            publish.publish()
        self.assertTrue(self.remote['isDraft'])
        self.assertEqual(publish.remote_ref('refs/heads/main'), self.source)
        changes.git('checkout', '-q', '--detach', self.source)
        self.corrupt = False
        publish.publish()
        self.assertFalse(self.remote['isDraft'])
        self.assertEqual(publish.remote_ref('refs/heads/main'), publish.remote_ref('refs/tags/'+self.tag))
        self.assertEqual(changes.git('show', 'HEAD:'+publish.PIN).decode(), self.pin)

    def test_stale_run(self):
        with patch.object(publish, 'remote_ref', return_value='newer'):
            publish.publish()
        self.assertIsNone(self.remote)

    def test_hardware_only_push_skips_pending_release(self):
        git = changes.git
        # Simulate an unpublished app change already on main.
        (self.work / publish.PIN).write_text(self.pin)
        git('commit', '-qam', 'pin release')
        git('tag', self.tag)
        (self.work / 'server.js').write_text('pending')
        git('commit', '-qam', 'pending app change')
        before = git('rev-parse', 'HEAD').decode().strip()
        event = self.work.parent / 'event.json'
        folder = self.work / 'hardware' / 'Duo'
        folder.mkdir(parents=True)
        for filename in ('case.3mf', 'enclosure.py', 'README.md'):
            (folder / filename).write_text('model')
            git('add', 'hardware')
            git('commit', '-qm', filename)

        def plan_for_push(start):
            event.write_text(json.dumps({'before': start}))
            with patch.dict(os.environ, GITHUB_EVENT_PATH=str(event)), \
                    patch('sys.stdout', new_callable=io.StringIO) as out:
                changes.plan()
                return out.getvalue()

        self.assertEqual(plan_for_push(before), 'changed=false\n')
        # An app edit earlier in the same push counts even if the tip is hardware.
        self.assertEqual(plan_for_push(git('rev-parse', self.tag).decode().strip()), 'changed=true\n')

    def test_rename_out_of_runtime(self):
        changes.git('mv', 'server.js', 'README.md')
        changes.git('commit', '-qm', 'move')
        self.assertEqual(changes.changes(self.source, 'HEAD'), ['server.js'])


if __name__ == '__main__':
    unittest.main()
