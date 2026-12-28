"""Offline checks using the target app's bundled interpreter and importer code."""
import json
import os
from pathlib import Path
import runpy
import sqlite3
import subprocess
import sys
import tempfile
import unittest
import zipfile
from contextlib import closing

app = Path(os.environ['FIELD_TEST_APP']).resolve(strict=True)
scripts = app / 'core/scripts'


def importer(name, path, **options):
    # Mirror update-data.py's isolated interpreter and sibling module search path.
    code = ("import runpy,sys;sys.argv=sys.argv[1:];"
            "runpy.run_path('scripts/update-data.py');"
            "runpy.run_path(sys.argv[0],run_name='__main__')")
    return subprocess.run([sys.executable, '-IB', '-c', code, scripts/name, path, path], **options)


class Places(unittest.TestCase):
    def test_postal_and_landmark(self):
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder)
            for file, record in [
                ('US.zip', ['US','85001','Phoenix','Arizona','AZ','','','','','33.45','-112.07']),
                ('places.zip', ['1','Example Peak','Example Peak','','33.5','-112','T','PK','US','','AZ','','','','0','','','America/Phoenix','2026-01-01']),
            ]:
                with zipfile.ZipFile(path / file, 'w') as z:
                    z.writestr('US.txt', '\t'.join(record)+'\n')
            importer('us-places.py', path, check=True)
            with closing(sqlite3.connect(path/'places.sqlite')) as db:
                self.assertEqual(db.execute('select zip,k from zip').fetchall(), [('85001','phoenix')])
                self.assertEqual(db.execute('select k,state from places').fetchall(), [('example peak','AZ')])

    def test_partial_retailer_feed_rejected(self):
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder)
            (path/'stores').mkdir()
            row = dict(objectid=1,store_name='Market',store_street_address='1 Main St',
                       city='Boston',state='MA',zip_code=2108,latitude=42.36,longitude=-71.06)
            (path/'stores/0.json').write_text(json.dumps({'features':[{'attributes':row}]}))
            published = path/'stores.sqlite'
            published.write_bytes(b'previous')
            proc = importer('us-stores.py', path, capture_output=True, text=True)
            self.assertNotEqual(proc.returncode, 0)
            self.assertIn('records 1', proc.stdout)
            self.assertIn('Incomplete retailer layer', proc.stderr)
            self.assertEqual(published.read_bytes(), b'previous')


if __name__ == '__main__':
    os.chdir(app / "core")
    suite = unittest.defaultTestLoader.loadTestsFromTestCase(Places)
    for module in ('business_test', 'medication_test', 'naip_bulk_test'):
        path = Path(__file__).with_name(module+'.py')
        for obj in runpy.run_path(str(path)).values():
            if isinstance(obj,type) and issubclass(obj, unittest.TestCase):
                suite.addTests(unittest.defaultTestLoader.loadTestsFromTestCase(obj))
    sys.exit(not unittest.TextTestRunner(verbosity=2).run(suite).wasSuccessful())
