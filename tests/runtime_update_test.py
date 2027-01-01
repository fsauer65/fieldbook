import json
from pathlib import Path
import sqlite3
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch

sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'scripts'))
import runtime_update as worker
import runtime_release_test


class Checks(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.drive = Path(temp.name)
        self.root = self.drive/'Archives'
        self.root.mkdir()
        (self.drive/worker.release.STAMP).write_text('{"tag":"runtime-v1.0.0"}')

    def db(self, name, sql):
        db = sqlite3.connect(self.root/worker.FILES[name])
        db.executescript(sql)
        db.close()

    def test_version(self):
        tags = ['1.0.0-preview.9','1.0.0-preview.10','1.0.0','1.0.1-preview.1','1.1.0']
        values = [worker.version('runtime-v'+s) for s in tags]
        self.assertEqual(sorted(set(values)),values)

    def test_required_rebuild_without_publisher_change(self):
        rules = {'dailymed':dict(format=2,action='reindex'), 'ifixit':dict(format=2,action='download')}
        self.assertEqual(worker.changes(self.root,rules),{})
        self.db('dailymed',"create table info(k,v); insert into info values ('sections','1');")
        self.assertEqual(worker.changes(self.root,rules),{'dailymed':'reindex'})
        self.db('dailymed',"update info set v='2';")
        self.assertEqual(worker.changes(self.root,rules),{})
        (self.root/worker.FILES['ifixit']).touch()
        with self.assertRaisesRegex(ValueError,'safe conversion'):
            worker.changes(self.root,rules)

    def test_unknown_source_and_new_data_without_runtime(self):
        self.db('usda',"create table fieldbook_source(release); insert into fieldbook_source values('2024-01-01');")
        self.db('world-foods','pragma user_version=3')
        def read(url, *args):
            if url.endswith('runtime-stable.json'):
                return 'null'
            self.assertTrue(url.endswith('/download-datasets/'))
            return '/fdc-datasets/FoodData_Central_branded_food_csv_2025-01-01.zip'
        with patch.object(worker,'metadata',side_effect=read) as get:
            report = worker.check(self.drive,'stable')
            self.assertEqual(get.call_count,2)
            self.assertEqual(report,dict(data={'usda':'available','world-foods':'unknown'},incomplete=False))
        with patch.object(worker,'metadata',side_effect=TimeoutError):
            report = worker.check(self.drive,'stable')
            self.assertTrue(report['incomplete'])
            self.assertEqual(report['data']['usda'],'unknown')

    def test_preview_selection_and_unreadable_data(self):
        (self.root/'DailyMed.sqlite').write_bytes(b'not a database')
        pin = dict(tag='runtime-v1.1.0-preview.2',requirements={'dailymed':dict(format=2)},assets={})
        with patch.object(worker,'candidate',side_effect=lambda name: None if 'stable' in name else pin):
            self.assertNotIn('pin', worker.check(self.drive,'stable'))
            report = worker.check(self.drive,'preview')
            self.assertEqual(report['pin'],pin)
            self.assertIn('blocked',report)

    def installed_trial(self):
        fixture = runtime_release_test.Release()
        fixture.setUp()
        self.addCleanup(fixture.doCleanups)
        fixture.tiny()
        kit = worker.release.install(fixture.pin,fixture.cache,fixture.out)
        work = kit/'.fieldbook-update'
        work.mkdir()
        (work/'manifest.json').write_bytes(fixture.pin.read_bytes())
        (work/'ready.json').write_text('[]')
        (kit/'Archives').mkdir()
        return kit, work

    def test_trial_verifies_installed_bytes_before_cleanup(self):
        kit, work = self.installed_trial()
        worker.validate(kit)
        (kit/'Runtime/linux-x64/Fieldbook').write_bytes(b'changed')
        with self.assertRaisesRegex(ValueError,'checksum mismatch'):
            worker.validate(kit)
        worker.release.PREP['write_manifest'](kit)
        stamp = json.loads((kit/worker.release.STAMP).read_text())
        stamp['index_sha256'] = worker.release.sha(kit/worker.release.INDEX)
        (kit/worker.release.STAMP).write_text(json.dumps(stamp))
        with self.assertRaisesRegex(ValueError,'metadata mismatch'):
            worker.validate(kit)

    def test_trial_requires_only_scheduled_replacements(self):
        kit, work = self.installed_trial()
        (work/'ready.json').write_text('["OpenFoodFacts.sqlite"]')
        with self.assertRaisesRegex(ValueError,'Missing required'):
            worker.validate(kit)
        with sqlite3.connect(kit/'Archives/OpenFoodFacts.sqlite') as db:
            db.execute('pragma user_version=3')
        db.close()
        worker.validate(kit)
        (work/'ready.json').write_text('["unrecognized.sqlite"]')
        with self.assertRaisesRegex(ValueError,'Invalid update inventory'):
            worker.validate(kit)

    def test_mac_verifies_team_notarization_and_external_intel_files(self):
        kit, _ = self.installed_trial()
        app = kit/'Fieldbook.app'
        intel = kit/'Runtime/mac-x64/resources/app'
        inventory = app/'Contents/Resources/app/mac-x64.json'
        inventory.write_text(json.dumps({p.relative_to(intel).as_posix(): worker.release.sha(p)
                                         for p in intel.rglob('*') if p.is_file()}))
        with patch.object(worker.subprocess,'run') as run:
            worker.verify_mac(kit)
            args = run.call_args.args[0]
            self.assertEqual(args[0],'/usr/bin/codesign')
            self.assertTrue(run.call_args.kwargs['check'])
            requirement = args[args.index('-R')+1]
            self.assertIn('9BADX7984Y',requirement)
            self.assertIn('and notarized',requirement)
            (intel/'extra').write_bytes(b'changed')
            with self.assertRaisesRegex(ValueError,'signed inventory'):
                worker.verify_mac(kit)

    @patch.object(worker.sys,'platform','darwin')
    def test_failed_mac_check_precedes_importer(self):
        kit, work = self.installed_trial()
        pin = json.loads((work/'manifest.json').read_text())
        self.db('world-foods','pragma user_version=1')
        request = dict(pin=pin,required={'world-foods':'download'},space=1)
        with patch.object(worker.release,'install',return_value=kit), patch.object(
                worker.subprocess,'run',side_effect=subprocess.CalledProcessError(3,'codesign')) as run:
            with self.assertRaisesRegex(ValueError,'Developer ID'):
                worker.stage(self.drive,request)
            self.assertEqual(run.call_count,1)
            self.assertEqual(run.call_args.args[0][0],'/usr/bin/codesign')
        self.assertFalse((self.drive/'.fieldbook-update/ready.json').exists())

    @patch.object(worker,'verify_mac',return_value=None)
    def test_failed_required_rebuild_keeps_original_and_can_retry(self, verify_mac):
        self.db('dailymed',"create table info(k,v); insert into info values('sections','1');")
        fixture = runtime_release_test.Release()
        fixture.setUp()
        self.addCleanup(fixture.doCleanups)
        fixture.tiny()
        pin = json.loads(fixture.pin.read_text())
        request = dict(pin=pin,required={'dailymed':'reindex'},space=100000)
        install = worker.release.install
        work = self.drive/'.fieldbook-update'
        def rebuild(cmd, **kwargs):
            self.assertEqual(cmd[-1],'--reindex-local')
            self.assertNotEqual(cmd[-2],self.root)
            with sqlite3.connect(cmd[-2]/'DailyMed.sqlite') as db:
                db.execute("update info set v='2'")
            db.close()
        with patch.object(worker.release,'install',side_effect=lambda path,cache:install(path,cache,fixture.out)):
            with patch.object(worker.subprocess,'run',return_value=None):
                with self.assertRaisesRegex(ValueError,'Incompatible'):
                    worker.stage(self.drive,request)
            self.assertFalse((work/'ready.json').exists())
            with patch.object(worker.subprocess,'run',side_effect=rebuild):
                worker.stage(self.drive,request)
        self.assertEqual(json.loads((work/'ready.json').read_text()),['DailyMed.sqlite'])
        self.assertEqual(worker.changes(self.root,pin['requirements']),{'dailymed':'reindex'})
        self.assertEqual(worker.changes(work/'next/Archives',pin['requirements']),{})

    @patch.object(worker,'verify_mac',return_value=None)
    def test_prepare_universal_kit_without_touching_active_drive(self, verify_mac):
        fixture = runtime_release_test.Release()
        fixture.setUp()
        self.addCleanup(fixture.doCleanups)
        fixture.tiny()
        pin = json.loads(fixture.pin.read_text())
        request = dict(pin=pin,required={},space=100000)
        install = worker.release.install
        with patch.object(worker.release,'install',side_effect=lambda path,cache:install(path,cache,fixture.out)):
            with self.assertRaisesRegex(ValueError,'Insufficient'):
                worker.stage(self.drive,dict(request,space=10**20))
            worker.stage(self.drive,request)
        work = self.drive/'.fieldbook-update'
        self.assertEqual(json.loads((work/'ready.json').read_text()),[])
        self.assertEqual(json.loads((work/'next'/worker.release.STAMP).read_text())['tag'],pin['tag'])
        dest = self.drive/'copy'
        dest.mkdir()
        worker.release.PREP['prepare'](work/'next',work/'next',dest,kit_only=True)
        self.assertEqual(json.loads((dest/worker.release.STAMP).read_text())['tag'],pin['tag'])
        self.assertEqual(json.loads((self.drive/worker.release.STAMP).read_text())['tag'],'runtime-v1.0.0')


if __name__=='__main__':
    unittest.main()
