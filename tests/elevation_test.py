import json
from pathlib import Path
import sqlite3
import sys
import tempfile
import unittest
from unittest.mock import patch

sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'scripts'))
import elevation as dem
import numpy as np


class TerrainTest(unittest.TestCase):
    def test_codec_and_voids(self):
        heights=np.random.default_rng(42).integers(-500,6500,(256,256),dtype=np.int16)
        heights[:8,:8]=dem.EMPTY
        heights[4:8,4:8]=-15
        heights[4,4]=dem.EMPTY
        frame=dem.encode(heights,dem.zstd.ZstdCompressor(write_checksum=True))
        np.testing.assert_array_equal(dem.decode(frame),heights)
        coarse=dem.reduce4(heights)
        self.assertEqual(coarse[0,0],dem.EMPTY)
        self.assertEqual(coarse[1,1],-15)

    def test_upgrade_checks_space_and_only_retires_legacy_tiles_on_success(self):
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp)
            (root/'ready').touch()
            folder=root/'elevation'
            folder.mkdir()
            old=folder/'9-432.bin'
            other=folder/'notes.bin'
            for f in [other,old]:f.write_bytes(bytes(131072))
            with patch.object(dem.shutil,'disk_usage') as usage,patch.object(dem,'build') as build:
                usage.return_value.free=1024
                with self.assertRaises(SystemExit):dem.install(root,None,2,True)
                build.assert_not_called()
                usage.return_value.free=50*1024**3
                build.side_effect=OSError('network')
                with self.assertRaises(OSError):dem.install(root,None,2,True)
                self.assertTrue(old.exists())
                build.side_effect=None
                build.return_value=True
                dem.install(root,None,2,True)
                self.assertFalse(old.exists())
                self.assertTrue(other.exists())

    def test_add_states_then_complete_nationwide_reusing_shared_sources(self):
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp)
            (root/'ready').touch()
            (root/'region.json').write_text(json.dumps({'states':['AZ','NM','CO']}))
            folder=root/'elevation'
            folder.mkdir()
            old=folder/'50-100.bin'
            old.write_bytes(bytes(131072))
            names=['n34w110','n34w109','n34w108']
            def select(work,states):
                chosen={'AZ':names[:1],'NM':names[:2]}.get(states[0],names) if len(states)==1 else names
                return {n:[34,-110+i,1] for i,n in enumerate(chosen)},[]
            def source(work,name,spec):
                tile=np.full((256,256),500,dtype=np.int16)
                return [(0,2200+names.index(name),2200,dem.encode(tile,dem.zstd.ZstdCompressor()))]
            with patch.object(dem,'select',side_effect=select),patch.object(dem,'source',side_effect=source) as read,patch.object(dem.shutil,'disk_usage') as space:
                space.return_value.free=5*1024**3
                for area in ['AZ','NM','AZ']:
                    dem.install(root,None,1,True,area)
                    self.assertTrue(old.exists())
                    self.assertTrue((folder/('terrain-'+area+'.sqlite')).exists())
                    self.assertFalse((folder/'terrain.sqlite').exists())
                self.assertEqual(read.call_count,2)
                space.return_value.free=50*1024**3
                dem.install(root,None,1,True)
                self.assertFalse(old.exists())
                self.assertTrue((folder/'terrain.sqlite').exists())
                self.assertEqual([call.args[1] for call in read.call_args_list],names)

    def test_resume_and_publish(self):
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp)
            (root/'region.json').write_text(json.dumps({'states':['AZ']}))
            path=root/'elevation'/'terrain.sqlite'
            def source(folder,name,spec):
                if name=='n34w113' and not ready:
                    raise OSError('interrupted')
                tile=np.full((256,256),590,dtype=np.int16)
                return [(0,2174,2252+(name=='n33w113'),dem.encode(tile,dem.zstd.ZstdCompressor()) )]
            inventory={'n33w113':[33,-113,1],'n34w113':[34,-113,1]}
            with patch.object(dem,'select',return_value=(inventory,[])),patch.object(dem,'source',side_effect=source) as read:
                ready=False
                with self.assertRaises(RuntimeError):dem.build(root,root/'work',1)
                self.assertFalse(path.exists())
                ready=True
                dem.build(root,root/'work',1)
                self.assertEqual(read.call_count,3)
            with sqlite3.connect(path) as db:
                self.assertEqual(db.execute('pragma user_version').fetchone(),(1,))
                self.assertEqual(db.execute('select count(distinct level) from tiles').fetchone(),(7,))
                for (blob,) in db.execute('select data from tiles'):
                    a=dem.decode(blob)
                    self.assertEqual(set(a[a!=dem.EMPTY]),{590})


if __name__=='__main__':
    unittest.main()
