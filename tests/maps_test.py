import sys,unittest,json,tempfile,os
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'scripts'))
from regions import CODES,selection

class MapSettings(unittest.TestCase):
    def test_us_and_regional(self):
        before=os.getcwd()
        with tempfile.TemporaryDirectory() as temp:
            try:
                os.chdir(temp)
                def read(names):
                    Path('fieldbook.json').write_text(json.dumps({'detailedMaps':names}))
                    return selection()
                self.assertEqual(len(set(read(['US']))),51)
                self.assertEqual(read(['US']),CODES)
                self.assertEqual(read(['OR','wa']),['OR','WA'])
                with self.assertRaises(ValueError):read(['US','OR'])
                with self.assertRaises(ValueError):read(['FL','fl'])
            finally:os.chdir(before)
if __name__=='__main__':unittest.main()
