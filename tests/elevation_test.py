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
