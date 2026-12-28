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
from initialize import Build, initialize


class Preparation(unittest.TestCase):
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
        for name in ('places','business','stores','dailymed','outdoors','wikimed','factbook','naip','ifixit'):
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


if __name__=='__main__':
    unittest.main()
