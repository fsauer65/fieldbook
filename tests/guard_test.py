import sys,unittest,tempfile
from pathlib import Path
from unittest.mock import patch
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from scripts.guard import reason,lock,supervise,WARNING,WarningTimer,recovered
class GuardTest(unittest.TestCase):
    def test_pressure(self):
        self.assertFalse(reason(1,2,0))
        for level in [0,2,4]:self.assertTrue(reason(level,1,1))
        self.assertTrue(reason(1,8,1))
        self.assertFalse(reason(1,1,640*1024))
        self.assertTrue(reason(1,1,640*1024+1))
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
