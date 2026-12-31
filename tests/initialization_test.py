"""Offline contract tests for the portable preparation kit."""
import json
import os
from pathlib import Path
import sys
import unittest
from unittest.mock import patch
from tempfile import TemporaryDirectory
from types import SimpleNamespace

repo = Path(__file__).resolve().parents[1]
sys.path[:0] = [str(repo), str(repo/'scripts')]
if os.name == 'nt':
    # Mirror the fcntl shim installed into the packaged Windows interpreter.
    import types
    import runpy
    lock = types.ModuleType('fcntl')
    lock.__dict__.update(runpy.run_path(str(repo/'scripts/windows-lock.py')))
    sys.modules['fcntl'] = lock
from init import host, runtime
from importers import command
from initialize import Build, initialize, schedule, REQUIRES, INDEXERS
from threading import Barrier, Lock, get_ident


class Preparation(unittest.TestCase):
    def test_parallel_priority_and_dependencies(self):
        stages = dict(Build(repo,{},repo,repo).stages(False))
        for name in ('dependencies','foundation','phone-library'):
            del stages[name]
        first = ['food-images','sentinel','maps','archives']
        self.assertEqual(list(stages)[:4],first)
        gate = Barrier(4,timeout=3)
        coordinator = get_ident()
        active,finished = set(),[]
        lock = Lock()

        def run(name):
            with lock:
                active.add(name)
                self.assertLessEqual(len(active),4)
                self.assertLessEqual(len(active & INDEXERS),1)
                self.assertTrue(REQUIRES.get(name,set()) <= set(finished))
            if name in first:
                gate.wait()
            with lock:
                active.remove(name)

        def finish(name):
            self.assertEqual(get_ident(),coordinator)
            with lock:
                finished.append(name)

        schedule([(n,lambda n=n:run(n)) for n in stages],finished,finish,4)
        self.assertCountEqual(finished,stages)

    def test_failure_blocks_dependents_and_resume_skips_finished(self):
        done,started = [],[]
        def run(name):
            started.append(name)
            if name=='world-download' and started.count(name)==1:
                raise OSError('interrupted')
        stages = [(n,lambda n=n:run(n)) for n in ('world-download','world-foods','models')]
        with self.assertRaisesRegex(RuntimeError,'world-download'):
            schedule(stages,done,done.append,2)
        self.assertEqual(done,['models'])
        self.assertNotIn('world-foods',started)
        schedule(stages,done,done.append,1)
        self.assertEqual(done,['models','world-download','world-foods'])
        self.assertEqual(started.count('models'),1)

    def test_fresh_photo_import_uses_48_workers(self):
        with TemporaryDirectory() as tmp:
            work = Path(tmp)
            build = Build(repo,{},work,work)
            build.cache.mkdir()
            build.root.mkdir()
            with patch.dict(os.environ,FIELD_PYTHON_TARGET='mac-arm64'), \
                    patch('initialize.download') as download, patch.object(build,'run') as run:
                build.food_images()
                wheel = download.call_args.args[1]
                run.assert_called_once_with('scripts/food-images.py',build.cache/'food-photos.csv',
                                            build.root/'FoodImages.sqlite','--workers','48',
                                            '--source',build.cache/'food.parquet','--wheel',wheel)

    def test_resume_photos_reuses_manifest(self):
        with TemporaryDirectory() as tmp:
            work = Path(tmp)
            build = Build(repo,{},work,work)
            build.cache.mkdir()
            build.root.mkdir()
            manifest = build.cache/'food-photos.csv'
            manifest.write_text('0854837006151,26,25')
            with patch('initialize.download') as download,patch.object(build,'run') as run:
                build.food_images()
                download.assert_not_called()
                run.assert_called_once_with('scripts/food-images.py',manifest,build.root/'FoodImages.sqlite','--workers','48')
                self.assertTrue((build.root/'OpenFoodFacts-NOTICE.txt').exists())

    def test_mac_runtime_layout(self):
        import tempfile
        with tempfile.TemporaryDirectory() as folder:
            kit = Path(folder)
            app = kit/'Fieldbook.app/Contents/Resources/app'
            external = kit/'Runtime/mac-x64/resources/app/core/node'
            self.assertEqual(runtime(kit,'mac','arm64')['node'], app/'core/node')
            self.assertEqual(runtime(kit,'mac','x64')['node'], external)
            (app/'x64').mkdir(parents=True)
            self.assertEqual(runtime(kit,'mac','x64')['node'], app/'x64/core/node')
            (app/'mac-x64.json').write_text('{}')
            self.assertEqual(runtime(kit,'mac','x64')['node'], external)

    def test_native_host(self):
        for system, cpu, expected in [
            ('Darwin','arm64',('mac','arm64')), ('Darwin','x86_64',('mac','x64')),
            ('Linux','aarch64',('linux','arm64')), ('Linux','x86_64',('linux','x64')),
            ('Windows','AMD64',('win','x64')), ('Windows','ARM64',('win','arm64'))
        ]:
            self.assertEqual(host(system,cpu,{}), expected)
            self.assertTrue(runtime(repo,*expected)['python'].is_absolute())
        for env in [{'PROCESSOR_ARCHITEW6432':'ARM64'}, {'PROCESSOR_IDENTIFIER':'ARMv8'}]:
            self.assertEqual(host('Windows','AMD64',env), ('win','arm64'))
        with self.assertRaises(ValueError):
            host('Linux','i386',{})

    def test_dispatch(self):
        for name in ('places','business','overture','stores','dailymed','outdoors','wikimed','factbook','naip','ifixit'):
            for initial in (True,False):
                script,*args = command(name,repo,'CO',initial=initial,cache=repo)
                self.assertTrue((repo/script).is_file(),script)
                self.assertIn(str(repo), ' '.join(args))
        with self.assertRaises(ValueError):
            command('business',repo,'none')
        with self.assertRaises(ValueError):
            command('../custom',repo)

    def test_failed_sample_does_not_publish_partial_tiles(self):
        with TemporaryDirectory() as folder:
            work = Path(folder)
            tools = work/'tools'
            for name in ('library','magnetic'):
                (tools/'source'/name).mkdir(parents=True)
            (tools/'source/fieldbook.json').write_text('{}')
            build = Build(tools,{},work,work)

            def generate(sample,script,root):
                self.assertEqual(script,'scripts/smoke_import.py')
                (root/'Data/roads').mkdir()
                if fail:
                    raise InterruptedError()

            with patch.object(Build,'run',generate):
                fail = True
                with self.assertRaises(InterruptedError):
                    build.fixtures()
                self.assertFalse(build.root.exists())
                fail = False
                build.fixtures()
                self.assertTrue((build.data/'roads').is_dir())

    @patch.dict(os.environ)
    def test_explicit_resume(self):
        with TemporaryDirectory() as folder:
            base = Path(folder)
            kit = base/'kit'
            tools = kit/'Prepare Fieldbook'
            tools.mkdir(parents=True)
            (tools/'prepare-drive.py').write_bytes((repo/'scripts/prepare-drive.py').read_bytes())
            manifest = kit/'Fieldbook.sha256.json'
            manifest.write_text('{}')
            dest = base/'dest'
            dest.mkdir()
            args = SimpleNamespace(action='smoke',paths=[dest],resume=False,data_only=True)
            bins = dict.fromkeys(['core','python','builder','router','node'],base)
            def start():
                initialize(kit,bins,'linux-x64',args)
            def first(build,smoke):
                yield 'data',build.root.mkdir
                yield 'phone',lambda:(_ for _ in ()).throw(InterruptedError())
            with patch.object(Build,'stages',first),self.assertRaises(InterruptedError):
                start()
            self.assertFalse((dest/'Archives').exists())
            with self.assertRaises(FileExistsError):
                start()
            args.resume = True
            manifest.write_text('changed')
            with self.assertRaises(ValueError):
                start()
            manifest.write_text('{}')
            def second(build,smoke):
                yield 'data',lambda:self.fail('repeated completed stage')
                yield 'phone',(build.work/'Phone Library').mkdir
            with patch.object(Build,'stages',second):
                start()
            self.assertTrue((dest/'Archives').is_dir())
            with patch.object(Build,"stages",second): start()
            self.assertEqual(json.loads((dest/'.fieldbook-init/build.json').read_text())['completed'].count('Archives'),1)


class InPlaceBuild(unittest.TestCase):
    def setUp(self):
        import runpy
        temp = TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.kit = Path(temp.name).resolve()/'kit'
        self.tools = self.kit/'Prepare Fieldbook'
        self.tools.mkdir(parents=True)
        for name in ('Fieldbook.app','Runtime'):
            (self.kit/name).mkdir()
        for name in ('Start Fieldbook.cmd','Start Fieldbook.sh'):
            (self.kit/name).write_text('launcher')
        for src in (repo/'init.py',repo/'scripts/prepare-drive.py'):
            (self.tools/src.name).write_bytes(src.read_bytes())
        self.prep = runpy.run_path(str(self.tools/'prepare-drive.py'))
        self.prep['write_manifest'](self.kit)
        self.args = SimpleNamespace(action='build',paths=[self.kit],resume=False,
                                    data_only=False,in_place=True)
        self.bins = dict.fromkeys(['core','python','builder','router','node'],self.kit)

    @patch.dict(os.environ)
    def start(self):
        initialize(self.kit,self.bins,'linux-x64',self.args)

    def test_full_build_reuses_runtime_and_resumes_after_interruption(self):
        before = self.prep['kit_hashes'](self.kit)
        calls = []
        def stages(build,smoke):
            self.assertFalse(smoke)
            yield 'dependencies',lambda:calls.append('checked')
            yield 'foundation',build.root.mkdir
            def phone():
                if not self.args.resume:
                    raise InterruptedError()
                (build.work/'Phone Library').mkdir()
            yield 'phone-library',phone
        with patch.object(Build,'stages',stages):
            with self.assertRaises(InterruptedError):
                self.start()
            self.assertFalse((self.kit/'Archives').exists())
            self.args.resume = True
            self.start()
        self.assertEqual(calls,['checked'])
        self.assertEqual(before,self.prep['kit_hashes'](self.kit))
        for name in self.prep['DATA']:
            self.assertTrue((self.kit/name).is_dir())

    def test_refuses_existing_data_and_mismatched_runtime(self):
        for name in ('Personal.sqlite','Personal Documents','Fieldbook Personal.sparsebundle',
                     'Archives','Phone Library'):
            path = self.kit/name
            path.write_text('keep')
            with self.assertRaises(FileExistsError):
                self.start()
            self.assertEqual(path.read_text(),'keep')
            path.unlink()
        self.args.in_place = False
        with self.assertRaisesRegex(ValueError,'separate'):
            self.start()
        self.args.in_place = True
        (self.kit/'Start Fieldbook.sh').write_text('changed')
        with self.assertRaisesRegex(ValueError,'checksum'):
            self.start()
        self.assertFalse((self.kit/'.fieldbook-init').exists())

    def test_bundled_menu_uses_kit_and_confirms_resume(self):
        import init
        self.bins['python'] = Path(sys.executable)
        with patch.object(init,'__file__',str(self.tools/'init.py')), \
             patch.object(init,'runtime',return_value=self.bins), \
             patch('initialize.initialize') as run, \
             patch('builtins.input',side_effect=['L','','L','BUILD','L','BUILD']):
            self.assertEqual(init.main([]),0)
            run.assert_not_called()
            init.main([])
            args = run.call_args.args[-1]
            self.assertEqual(args.paths,[self.kit.resolve()])
            self.assertTrue(args.in_place)
            self.assertFalse(args.resume)
            marker = self.kit/'.fieldbook-init/build.json'
            marker.parent.mkdir()
            marker.write_text('{}')
            init.main([])
            self.assertTrue(run.call_args.args[-1].resume)


class InventoryUpdates(unittest.TestCase):
    def setUp(self):
        import runpy
        self.food = runpy.run_path(str(repo/'scripts/update-food.py'))
        self.env = self.food['update'].__globals__

    def test_food_dispatch_and_release_selection(self):
        for name in ['usda','world-foods','food-images']:
            self.assertEqual(command(name,repo), ('scripts/update-food.py',name,str(repo)))
        prefix='/fdc-datasets/FoodData_Central_branded_food_csv_'
        self.assertEqual(self.food['branded_release'](prefix+'2026-10-29.zip '+prefix+'2025-04-24.zip'),'2026-10-29')
        with self.assertRaises(ValueError):
            self.food['branded_release']('missing release')

    def test_world_catalog_validation_and_repeat(self):
        import gzip
        import runpy
        import sqlite3
        from contextlib import closing
        fields = runpy.run_path(str(repo/'scripts/open-food-facts.py'))['FIELDS']
        row = ['027000500118','Pasta','House','500 g','Pasta','20','20 g','500','5','60','25','front','','']
        blob = gzip.compress(('\t'.join(fields)+'\n'+'\t'.join(row)+'\n').encode())
        with TemporaryDirectory() as tmp, patch.dict(self.env, download=lambda url,p,limit:p.write_bytes(blob),space=lambda *args:None):
            root=Path(tmp).resolve()
            catalog=root/'OpenFoodFacts.sqlite'
            catalog.write_bytes(b'old')
            with self.assertRaisesRegex(ValueError,'Incomplete'):
                self.food['update']('world-foods',root)
            self.assertEqual(catalog.read_bytes(),b'old')
            with patch.dict(self.env['CATALOGS'],{'world-foods':(catalog.name,'open-food-facts.py',1,3)}):
                self.assertTrue(self.food['update']('world-foods',root))
                self.assertFalse(self.food['update']('world-foods',root))
            with closing(sqlite3.connect(catalog)) as db:
                self.assertEqual(db.execute('SELECT name FROM products').fetchone(),('Pasta',))

    def test_resuming_photos_reuses_manifest_and_existing_database(self):
        import sqlite3
        from contextlib import closing
        version='a'*64
        info={'sha':'b'*40,'siblings':[{'rfilename':'food.parquet','lfs':{'sha256':version}}]}
        def download(url,path,limit):
            self.assertEqual(path.name,'metadata')
            path.write_text(json.dumps(info))
        with TemporaryDirectory() as tmp, patch.dict(self.env, download=download,space=lambda *args:None):
            root=Path(tmp).resolve()
            folder=root/'Updates/food'
            folder.mkdir(parents=True)
            manifest=folder/(version+'.csv')
            manifest.write_text('sample')
            output=root/'FoodImages.sqlite'
            with closing(sqlite3.connect(output)) as db:
                db.execute('CREATE TABLE thumbnails(code TEXT)')
            with patch.object(sys,'argv',[]), patch.object(sys,'path',sys.path.copy()), patch('runpy.run_path') as run:
                run.side_effect=RuntimeError('interrupted')
                with self.assertRaises(RuntimeError):
                    self.food['update']('food-images',root)
                self.assertTrue(manifest.exists())
                run.side_effect=None
                self.assertTrue(self.food['update']('food-images',root))
                self.assertEqual(sys.argv[1:],[str(manifest),str(output),'--workers','48'])
                self.assertFalse(manifest.exists())
                self.assertFalse(self.food['update']('food-images',root))
                self.assertEqual(run.call_count,2)


if __name__=='__main__':
    unittest.main()
