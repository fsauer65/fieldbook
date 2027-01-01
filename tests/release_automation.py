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
import zipfile
import runtime_release_test
from unittest.mock import patch

repo = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(repo / '.github/release'))
import apple_runner
import candidate
import changes
import publish
import local_release as local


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

    def test_only_interactive_owner_can_publish(self):
        with patch.dict(os.environ, GITHUB_ACTIONS='true'):
            with self.assertRaisesRegex(ValueError,'outside CI'):
                local.local_only()
        with patch.dict(os.environ,{},clear=True), patch.object(sys,'platform','darwin'), \
             patch.object(sys.stdin,'isatty',return_value=True),patch.object(shutil,'which',return_value='gh'), \
             patch.object(local,'command'),patch.object(local,'api',return_value={'login':'other'}):
            with self.assertRaisesRegex(ValueError,'owner'):
                local.local_only()
        workflow=(repo/'.github/workflows/runtime.yml').read_text()
        self.assertNotIn('contents: write',workflow)
        self.assertNotIn('publish.py',workflow)

    def test_preflight_and_cancel_do_not_sign_or_upload(self):
        run_id = 999999999999
        artifact = {'name': 'fixture'}
        with patch.object(local,'local_only',return_value='identity'), patch.object(local,'check_source'), \
             patch.object(local,'candidate_info',return_value=artifact), patch.object(local,'prepare') as prepare, \
             patch.object(local,'publish') as upload, patch('builtins.input',return_value='no'), \
             patch.object(local,'git',return_value=b'sha'),patch.object(sys,'argv',['release',str(run_id)]):
            local.main()
            sys.argv.append('--publish')
            with self.assertRaisesRegex(ValueError,'Cancelled'):
                local.main()
            prepare.assert_not_called()
            upload.assert_not_called()

    def test_origin_and_host_checks(self):
        run=dict(path='.github/workflows/runtime.yml', head_branch='main',
                 head_repository={'full_name':publish.REPO},head_sha='ref',event='push',conclusion='success')
        step=dict(name='Test candidate with synthetic data',conclusion='success')
        jobs=dict(jobs=[dict(name=target,conclusion='success',steps=[step]) for target in local.TARGETS])
        jobs['jobs'][0].update(name=apple_runner.NAME,steps=[step,dict(name='Confirm Apple silicon tests passed',conclusion='success')])
        jobs['jobs'].append(dict(name=apple_runner.GATE,conclusion='success'))
        artifact=dict(name='runtime-42-1',expired=False,digest='sha256:'+'a'*64)
        with patch.object(local,'api',side_effect=[run,jobs,dict(artifacts=[artifact])]):
            self.assertEqual(local.candidate_info(42,'ref'),artifact)
        with patch.object(local,'api',return_value=run):
            with self.assertRaisesRegex(ValueError,'exact main'):
                local.candidate_info(42,'other')
        timeout = dict(name=apple_runner.NAME,conclusion='cancelled',runner_id=0,runner_name='',steps=[],id=1)
        jobs['jobs'][0] = timeout
        annotations = [dict(message=apple_runner.TIMEOUT)]
        with patch.object(local,'api',side_effect=[run,jobs,annotations,dict(artifacts=[artifact])]):
            self.assertEqual(local.candidate_info(42,'ref'),artifact)
        jobs['jobs'].pop(1)
        with patch.object(local,'api',side_effect=[run,jobs,annotations]):
            with self.assertRaisesRegex(ValueError,'required candidate'):
                local.candidate_info(42,'ref')

    def test_apple_runner_never_waives_started_or_failed_jobs(self):
        job = dict(name=apple_runner.NAME,conclusion='cancelled',runner_id=0,runner_name='',steps=[],id=1)
        for change in [dict(runner_id=42),dict(steps=[dict(conclusion='failure')]),
                       dict(conclusion='failure'),dict(conclusion='success'),
                       dict(conclusion='success',steps=[dict(name='Tests',conclusion='failure')])]:
            with self.subTest(change=change), self.assertRaises(ValueError):
                apple_runner.check_apple([dict(job,**change)],'repo',lambda path:[dict(message=apple_runner.TIMEOUT)])
        with self.assertRaises(ValueError):
            apple_runner.check_apple([job],'repo',lambda path:[dict(message='Cancelled by user')])

    def test_signed_kit_repackaging_and_retry(self):
        fixture = runtime_release_test.Release()
        fixture.setUp()
        self.addCleanup(fixture.doCleanups)
        fixture.tiny()
        candidate_dir = fixture.root/'input'
        tag = candidate.preview_tag(42)
        changes.release.package(fixture.kit,candidate_dir,tag)
        archive = fixture.root/'download.zip'
        with zipfile.ZipFile(archive,'w') as z:
            for f in candidate_dir.iterdir():
                z.write(f,f.name)
        artifact = dict(id=1,digest='sha256:'+changes.release.sha(archive))
        def fake_download(args,stdout,check):
            stdout.write(archive.read_bytes())
        def signed(kit,signer,temp):
            (kit/'Fieldbook.app/Contents/MacOS/Electron').write_bytes(b'signed fixture')
        def stapled(kit,temp,profile):
            (kit/'Fieldbook.app/Contents/CodeResources').write_bytes(b'stapled fixture')
            return 'receipt'
        def verify(kit):
            self.assertEqual((kit/'Fieldbook.app/Contents/CodeResources').read_bytes(),b'stapled fixture')
            self.assertEqual((kit/'Fieldbook.app/Contents/MacOS/Electron').read_bytes(),b'signed fixture')
        with patch.object(subprocess,'run',side_effect=fake_download), patch.object(local,'sign_kit',side_effect=signed), \
             patch.object(local,'notarize',side_effect=stapled) as submit, patch.object(local,'verify_signed',side_effect=verify), \
             patch.object(shutil,'disk_usage',return_value=type('Disk',(),{'free':10**12})):
            args = (artifact,42,'source','runtime-v1.0.0','certificate','profile',fixture.root)
            output = local.prepare(*args)
            meta = json.loads((output/'manifest.json').read_text())
            self.assertEqual(meta['notarization_id'],'receipt')
            self.assertEqual(meta['tag'],'runtime-v1.0.0')
            self.assertNotEqual(meta['index_sha256'],json.loads(fixture.pin.read_text())['index_sha256'])
            self.assertEqual(output,local.prepare(*args))
            self.assertEqual(submit.call_count,1)

    def test_notarization_rejection_never_staples(self):
        with tempfile.TemporaryDirectory() as d, patch.object(local.release,'archive'), \
                patch.object(subprocess,'check_output',return_value=b'{"status":"Invalid","id":"example"}'), \
                patch.object(local,'command') as call:
            with self.assertRaisesRegex(ValueError,'Invalid'):
                local.notarize(Path(d),Path(d),'Fieldbook')
            call.assert_not_called()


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
                        patch.object(publish, 'gh', self.gh)):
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
            self.remote = dict(tagName=self.tag, isDraft=True, isPrerelease='--prerelease' in args, assets=[])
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
            publish.publish(self.source,self.folder,self.tag)
        self.assertTrue(self.remote['isDraft'])
        self.assertEqual(publish.remote_ref('refs/heads/main'), self.source)
        self.assertEqual(changes.git('rev-parse','HEAD').decode().strip(),self.source)
        self.corrupt = False
        publish.publish(self.source,self.folder,self.tag)
        self.assertFalse(self.remote['isDraft'])
        self.assertEqual(publish.remote_ref('refs/heads/main'), publish.remote_ref('refs/tags/'+self.tag))
        self.assertEqual(changes.git('show', 'HEAD:'+publish.PIN).decode(), self.pin)

    def test_stable_release_preserves_preview_pin(self):
        self.tag='runtime-v1.0.0'
        old=(self.work/publish.PIN).read_bytes()
        pin=self.folder/'manifest.json'
        pin.write_text(json.dumps(dict(json.loads(self.pin),tag=self.tag)))
        publish.publish(self.source,self.folder,self.tag,stable=True)
        self.assertEqual((self.work/publish.PIN).read_bytes(),old)
        self.assertEqual((self.work/publish.STABLE).read_bytes(),pin.read_bytes())
        self.assertFalse(self.remote['isPrerelease'])
        with patch.object(candidate,'ROOT',self.work):
            self.assertEqual(candidate.preview_tag(43),'runtime-v1.0.1-preview.43')

    def test_stale_run(self):
        with patch.object(publish, 'remote_ref', return_value='newer'), self.assertRaisesRegex(ValueError,'Main changed'):
            publish.publish(self.source,self.folder,self.tag)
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
