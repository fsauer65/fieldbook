import os
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import Mock, patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]/'scripts'))
import routing_storage as rs


class RoutingStorage(unittest.TestCase):
    def test_runtime_cache_on_resume(self):
        import json
        self.target.mkdir()
        config = self.target / 'config.json'
        for old in (128000000, 192000000, 768000000):
            data = {'mjolnir': {'max_cache_size': old, 'tile_dir': 'tiles', 'lru_mem_cache_hard_control': True}}
            config.write_text(json.dumps(data))
            rs.prepare_route_cache(self.root)
            data['mjolnir']['max_cache_size'] = max(old, 512000000)
            self.assertEqual(json.loads(config.read_text()), data)

    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        self.target = self.root / 'roads'
        self.source = self.root / 'us.osm.pbf'
        self.source.write_bytes(b'graph')
        self.base = self.root / 'local'
        self.base.mkdir()

    def test_threads(self):
        self.assertEqual([rs.thread_count(n) for n in (None,1,2,4,6,8,9,12)], [1,1,1,3,4,5,6,6])

    def test_stage_threads(self):
        for stage in ('initialize','parsenodes','build','enhance','hierarchy','shortcuts'):
            self.assertEqual(rs.thread_count(8,stage),5)
            self.assertEqual(rs.thread_count(12,stage),6)
        for stage in ('restrictions','elevation','validate','cleanup'):
            self.assertEqual([rs.thread_count(n,stage) for n in (1,4,8,12)], [1,3,4,4])

    def test_capacity_and_resume(self):
        with patch.object(rs,'internal_base',return_value=self.base), patch.object(rs.shutil,'disk_usage') as disk, patch.dict(os.environ, FIELD_MAP_SCRATCH='1'):
            disk.return_value.free = rs.required_space(5)-1
            self.assertIsNone(rs.workspace(self.target,self.source))
            disk.return_value.free += 1
            local = rs.workspace(self.target,self.source)
            self.assertTrue(local.is_dir())
            disk.return_value.free = 0
            self.assertEqual(rs.workspace(self.target,self.source),local)
            (self.root/'roads.guarded.before-.done-build').mkdir()
            self.assertIsNone(rs.workspace(self.target,self.source))

    def test_fallback(self):
        build = Mock()
        with patch.object(rs,'internal_base',return_value=None):
            rs.staged_build(self.target,self.source,build,Mock())
        build.assert_called_once_with(self.target,[self.source],True)

    def test_partial_input(self):
        tmp = self.base / '.us.osm.pbf.partial'
        tmp.write_bytes(b'grxx')
        rs.verified_copy(self.source,self.base/self.source.name)
        self.assertEqual((self.base/self.source.name).read_bytes(),b'graph')
        self.assertFalse(tmp.exists())

    def test_publication_retry(self):
        def generate(folder,files,external):
            self.assertEqual(files[0].read_bytes(), b'graph')
            folder.mkdir()
            (folder/'config.json').write_text('{}')
            for n in range(130):
                (folder/str(n)).write_text(str(n))
        builder=Mock(side_effect=generate)
        validate=Mock(side_effect=[None,ValueError('validation'),None,None])
        with patch.object(rs,'workspace',return_value=self.base), patch.object(rs.shutil,'disk_usage',return_value=Mock(free=200*rs.GIB)):
            with self.assertRaisesRegex(ValueError,'validation'):
                rs.staged_build(self.target,self.source,builder,validate)
            self.assertFalse(self.target.exists())
            partial=self.root/'.routing-copy-local/roads'
            inode=(partial/'1').stat().st_ino
            (partial/'2').write_text('x')
            rs.staged_build(self.target,self.source,builder,validate)
            self.assertEqual((self.target/'1').stat().st_ino,inode)
            self.assertEqual((self.target/'2').read_text(),'2')
            self.assertFalse(self.base.exists())
            builder.assert_called_once()


if __name__=='__main__':
    unittest.main()
