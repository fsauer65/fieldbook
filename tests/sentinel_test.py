import unittest,sys,tempfile
from pathlib import Path
from unittest.mock import patch
from threading import Barrier
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'scripts'))
import sentinel

class Pipeline(unittest.TestCase):
    def test_bounded_and_ordered(self):
        both=Barrier(2,timeout=4)
        started=[]
        def get(row):
            started.append(row)
            if row<2:both.wait()
            return row
        with patch.object(sentinel,'download',get):
            for row,future in sentinel.pipeline(range(6)):
                self.assertEqual(row,future.result())
                self.assertLessEqual(len(started),row+3)
        self.assertEqual(sorted(started),list(range(6)))

    def test_preserves_completed_tiles(self):
        with tempfile.TemporaryDirectory() as tmp,patch.object(sentinel,'out',Path(tmp),create=True):
            (Path(tmp)/'a.sqlite').touch()
            self.assertEqual(list(sentinel.pending([('a',),('b',)])),[('b',)])
if __name__=='__main__':unittest.main()
