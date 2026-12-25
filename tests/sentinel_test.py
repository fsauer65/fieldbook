import unittest,sys,tempfile
from pathlib import Path
from unittest.mock import patch
from threading import Barrier,Event
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'scripts'))
import sentinel

class Pipeline(unittest.TestCase):
    def test_adaptive(self):
        limits=sentinel.Capacity().limits
        self.assertEqual(limits('1',4,0),(2,1))
        self.assertEqual(limits('1',4,30),(4,2))
        self.assertEqual(limits('1',4,60),(6,2))
        self.assertEqual(limits('1',5.6,61),(2,1))
        self.assertEqual(limits('2',4,62),(0,0))
        self.assertEqual(limits('4',4,63),(0,0))
        self.assertEqual(limits('1',6,64),(0,0))
        self.assertEqual(limits('1',4,80),(0,0))
        self.assertEqual(limits('1',4,110),(2,1))

    @patch.object(sentinel,'pressure_level',return_value='1')
    @patch.object(sentinel.os,'getloadavg',return_value=(3,))
    def test_slow_transfer_does_not_block(self,*_):
        release=Event()
        def get(row):
            if row[0]==0:self.assertTrue(release.wait(4))
            return row[0]
        def publish(row,file):
            if file==1:release.set()
            return file
        with patch.object(sentinel,'download',get),patch.object(sentinel,'publish',publish):
            self.assertEqual(sorted(sentinel.pipeline([(0,),(1,)])),[(0,0),(1,1)])

    @patch.object(sentinel,'pressure_level',return_value='1')
    @patch.object(sentinel.Capacity,'limits',return_value=(6,2))
    def test_bounded_parallelism(self,*_):
        downloads=Barrier(6,timeout=4)
        encoders=Barrier(2,timeout=4)
        started=[]
        def get(row):
            started.append(row)
            if row[0]<6:downloads.wait()
            return row[0]
        def publish(row,file):
            encoders.wait()
            return file
        with patch.object(sentinel,'download',get),patch.object(sentinel,'publish',publish):
            results=[]
            for code,size in sentinel.pipeline([(i,) for i in range(20)]):
                self.assertLessEqual(len(started),len(results)+8)
                results.append(code)
            self.assertEqual(sorted(results),list(range(20)))

    def test_staging_preserves_usb_transfers(self):
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp)
            with patch.object(sentinel,'cache',root,create=True),patch.object(sentinel,'scratch',root/'ssd'),patch.object(sentinel.shutil,'disk_usage') as disk:
                disk.return_value.free=20*2**30
                self.assertEqual(sentinel.input_path('a',10),root/'ssd/a.tif')
                (root/'a.tif.part').touch()
                self.assertEqual(sentinel.input_path('a',10),root/'a.tif')
                disk.return_value.free=100
                self.assertEqual(sentinel.input_path('b',10),root/'b.tif')

    def test_guard_waits_for_both_signals(self):
        with patch.object(sentinel,'out',Path.cwd(),create=True),patch.object(sentinel,'reserve',0,create=True),patch.object(sentinel.subprocess,'check_output',side_effect=['2','1','1']),patch.object(sentinel.os,'getloadavg',side_effect=[(2,),(7,),(4,)]),patch.object(sentinel.time,'sleep') as sleep:
            sentinel.guard()
            self.assertEqual(sleep.call_count,2)
            sleep.assert_called_with(5)

    def test_preserves_completed_tiles(self):
        with tempfile.TemporaryDirectory() as tmp,patch.object(sentinel,'out',Path(tmp),create=True):
            (Path(tmp)/'a.sqlite').touch()
            self.assertEqual(list(sentinel.pending([('a',),('b',)])),[('b',)])
if __name__=='__main__':unittest.main()
