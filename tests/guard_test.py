import sys,unittest,tempfile
from pathlib import Path
from unittest.mock import patch
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from scripts.guard import reason,lock,supervise,WARNING,WarningTimer,recovered,run_guarded
class GuardTest(unittest.TestCase):
    def test_pressure(self):
        self.assertFalse(reason(1,2,0))
        for level in [0,2,4]:self.assertTrue(reason(level,1,1))
        self.assertTrue(reason(1,8,1))
        self.assertFalse(reason(1,1,640*1024))
        self.assertTrue(reason(1,1,640*1024+1))
    def test_index_pressure_only(self):
        from scripts.guard import check
        with patch('scripts.guard.subprocess.check_output',side_effect=[b'1',b'2',b'4']) as read:
            self.assertFalse(check(123,pressure_only=True))
            self.assertFalse(check(123,pressure_only=True))
            self.assertTrue(check(123,pressure_only=True))
            self.assertEqual(read.call_count,3)
    def test_warning(self):
        timer=WarningTimer()
        self.assertFalse(timer.check(WARNING,0))
        self.assertFalse(timer.check(WARNING,2.99))
        self.assertFalse(timer.check('',3))
        self.assertFalse(timer.check(WARNING,4))
        self.assertEqual(timer.check(WARNING,7),WARNING)
        for msg in [reason(4,0,0),reason(0,0,0),reason(2,7,0),reason(2,1,655361),'cannot verify resource headroom']:
            timer=WarningTimer()
            self.assertFalse(timer.check(WARNING,10))
            self.assertTrue(timer.check(msg,10.1))
    def test_recovery(self):
        with patch('scripts.guard.time.sleep') as sleep,patch('scripts.guard.check',side_effect=['']*5+[WARNING]+['']*6):
            self.assertTrue(recovered())
            self.assertEqual(sleep.call_count,12)
    def test_long_pressure_wait(self):
        with patch('scripts.guard.time.sleep') as sleep,patch('scripts.guard.check',side_effect=[WARNING]*80+['']*5+[WARNING]+['']*6):
            self.assertTrue(recovered())
            self.assertEqual(sleep.call_count,92)
    def test_repeated_restarts(self):
        with patch('scripts.guard.supervise',side_effect=[WARNING,reason(4,1,0),reason(1,7,0),WARNING,None]) as worker,patch('scripts.guard.recovered') as wait:
            with self.assertRaises(SystemExit) as result:run_guarded('vectors',[],0)
            self.assertEqual(result.exception.code,0)
            self.assertEqual(worker.call_count,5)
            self.assertEqual(wait.call_count,4)
    def test_missing_reading_resumes(self):
        for kind in ('vectors','clusters'):
            with patch('scripts.guard.supervise',side_effect=['cannot verify resource headroom',None]),patch('scripts.guard.recovered') as wait:
                with self.assertRaises(SystemExit) as result:run_guarded(kind,[],0)
                self.assertEqual(result.exception.code,0)
                wait.assert_called_once_with(pressure_only=True)

    def test_hard_stops(self):
        for kind,msg in [('vectors',reason(1,1,655361)),('bench',WARNING)]:
            with patch('scripts.guard.supervise',side_effect=[msg,None]),patch('scripts.guard.recovered') as wait:
                with self.assertRaises(SystemExit) as result:run_guarded(kind,[],0)
                self.assertNotEqual(result.exception.code,0)
                wait.assert_not_called()
    def test_lock(self):
        with tempfile.TemporaryDirectory() as d:
            with lock(d):
                with self.assertRaises(SystemExit):lock(d)
            with lock(d):pass
    def test_refuses_launch(self):
        with patch('scripts.guard.subprocess.Popen') as child:
            self.assertTrue(supervise([],0,probe=lambda:'pressure'))
            child.assert_not_called()
    def test_pressure_stops_running_worker(self):
        with tempfile.TemporaryDirectory() as d,lock(d) as f:
            self.assertEqual(supervise([sys.executable,'-c','import time;time.sleep(10)'],f.fileno(),probe=lambda pid=None:'warning' if pid else ''),'warning')
if __name__=='__main__':unittest.main()
