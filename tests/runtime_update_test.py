import json
from pathlib import Path
import sqlite3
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

    def test_failed_required_rebuild_keeps_original_and_can_retry(self):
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

    def test_prepare_universal_kit_without_touching_active_drive(self):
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
