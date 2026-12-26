import fcntl
import runpy
from unittest.mock import patch
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'scripts'))
from cleanup import cleanup, CODES


class CleanupTest(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name).resolve()
        self.cache = self.root / '.build'
        self.out = self.root / 'dist/Archives'
        self.put(self.root / 'runtime/.mode', 'full')
        self.put(self.cache / 'sentinel/lock')
        self.put(self.cache / 'sentinel/manifest.json', '{"tiles":[["cell"]]}')
        self.put(self.cache / 'us-maps/build.lock')
        self.put(self.out / 'Sentinel/coverage.json', '{"published":1}')
        self.put(self.out / 'wikipedia_en_all.zim')
        self.put(self.out / 'Vectors/.wikipedia_en_all.zim.lock')
        self.index = self.out / 'Vectors/wikipedia_en_all.zim'
        self.put(self.index / 'state.json', '{"total":2,"cursor":2,"count":1}')
        for name, size in [('ids', 4), ('vectors', 384), ('signs', 48)]:
            self.put(self.index / name, 'x' * size)
        for name in ['US/coverage.json', 'Sentinel/cell.sqlite', 'Satellite/ready',
                     'Satellite/world.jpg', 'Satellite/A1/5/31/31.jpg', 'Satellite/B1/5/31/31.jpg',
                     'Maps/ready', 'Maps/national.sqlite', 'Maps/roads/config.json']:
            self.put(self.out / name)
        for code in CODES:
            for name in ['ready', 'map.sqlite', 'addresses.sqlite', 'overview.sqlite']:
                self.put(self.out / 'Maps' / code / name)
        self.jpg = self.put(self.cache / 'nasa/5400x2700.jpg')
        self.pbf = self.put(self.cache / 'us-maps/us.osm.pbf')

    def put(self, path, data='x'):
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(data)
        return path

    def test_allowlist(self):
        for path in [self.cache / 'us-maps/us.osm.part', self.cache / 'us-maps/custom.osm.pbf',
                     self.out / 'Personal Documents/test', self.out / 'NAIP/tile']:
            self.put(path)
        before = set(self.root.rglob('*'))
        self.assertEqual(cleanup(self.root, True), [self.jpg, self.pbf])
        self.assertEqual(before, set(self.root.rglob('*')))
        cleanup(self.root, True, True)
        self.assertEqual(set(self.root.rglob('*')), before - {self.jpg, self.pbf})
        self.assertEqual(cleanup(self.root, True, True), [])

    def test_installed_drive_needs_validated_outputs_and_idle_helpers(self):
        self.out.rename(self.root/'Archives')
        self.cache.rename(self.root/'.FieldbookBuild')
        (self.root/'Fieldbook.app').mkdir()
        self.put(self.root/'Archives/Maps/region.json','{"nationwide":true}')
        for code in CODES:self.put(self.root/'Archives/US'/(code+'.sqlite'))
        cache=self.root/'.FieldbookBuild'
        source=cache/'us-maps/us.osm.pbf'
        for name in ['sentinel/prefetch.lock','us-maps/assist-graph.lock','search-release/release.lock']:
            with self.put(cache/name).open('rb') as handle:
                fcntl.flock(handle,fcntl.LOCK_EX)
                with self.assertRaises(BlockingIOError):
                    cleanup(self.root,True,True,installed=True)
                self.assertTrue(source.exists())
        self.assertIn(source,cleanup(self.root,True,installed=True))
        self.assertTrue(source.exists())

    def test_regional(self):
        self.assertEqual(cleanup(self.root, False, True), [self.jpg])
        self.assertTrue(self.pbf.exists())

    def test_unfinished(self):
        for path in [self.out / 'Maps/WY/ready', self.index / 'ids', self.out / 'Sentinel/cell.sqlite']:
            original = path.read_bytes()
            path.unlink()
            with self.assertRaises(ValueError):
                cleanup(self.root, True, True)
            path.write_bytes(original)
        self.put(self.index / 'state.json', '{"total":2,"cursor":1,"count":1}')
        with self.assertRaises(ValueError):
            cleanup(self.root, True, True)
        self.assertTrue(self.jpg.exists())
        self.assertTrue(self.pbf.exists())

    def test_address_failure_reports_error_but_allows_validated_outputs(self):
        import subprocess
        script=Path(__file__).resolve().parents[1]/'scripts/finish-volume.py'
        main=runpy.run_path(str(script))['main']
        self.out.rename(self.root/'Archives')
        self.cache.rename(self.root/'.FieldbookBuild')
        (self.root/'Fieldbook.app').mkdir()
        self.put(self.root/'Archives/Maps/region.json','{"nationwide":true}')
        def simulate(cmd,check):
            if 'scripts/check-addresses.mjs' in cmd:
                raise subprocess.CalledProcessError(1,cmd)
        with patch.object(sys,'argv',[str(script),str(self.root),'--apply']), patch.dict('os.environ'), \
             patch('subprocess.run',side_effect=simulate), patch.dict(main.__globals__,{
                'verify_databases':lambda *args: None,'verify_sentinel':lambda *args: None}):
            with self.assertRaisesRegex(SystemExit,'Failed validation: addresses'):
                main()
        self.assertFalse((self.root/'.FieldbookBuild/us-maps/us.osm.pbf').exists())
        self.assertFalse((self.root/'.FieldbookBuild/nasa/5400x2700.jpg').exists())
        self.assertTrue((self.root/'Archives/US/coverage.json').exists())

    def test_independent_cleanup(self):
        (self.out/'US/coverage.json').unlink()
        (self.index/'ids').unlink()
        (self.out/'Maps/WY/ready').unlink()
        with self.assertRaises(ValueError):
            cleanup(self.root,True,True,dataset='maps')
        self.assertEqual(cleanup(self.root,True,True,dataset='satellite'),[self.jpg])
        self.assertTrue(self.pbf.exists())
        self.put(self.out/'Maps/WY/ready')
        (self.out/'Satellite/ready').unlink()
        self.assertEqual(cleanup(self.root,True,True,dataset='maps'),[self.pbf])

    def test_busy(self):
        for path in [self.cache / 'us-maps/build.lock', self.cache / 'sentinel/lock',
                     self.out / 'Vectors/.wikipedia_en_all.zim.lock']:
            with path.open('rb') as handle:
                fcntl.flock(handle, fcntl.LOCK_EX)
                with self.assertRaises(BlockingIOError):
                    cleanup(self.root, True, True)
        self.assertTrue(self.jpg.exists())

    def test_link(self):
        (self.pbf.parent / 'wyoming.osm.pbf').symlink_to(self.jpg)
        with self.assertRaises(ValueError):
            cleanup(self.root, True, True)
        self.assertTrue(self.jpg.exists())
        self.assertTrue(self.pbf.exists())


if __name__ == '__main__':
    unittest.main()
