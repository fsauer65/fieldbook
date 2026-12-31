"""Exercise first build, an interrupted refresh, and retry without networking."""
import json
from pathlib import Path
import runpy
import sqlite3
import sys
import tempfile
import unittest
from unittest.mock import patch

scripts=Path(__file__).resolve().parents[1]/'scripts'
if sys.platform=='win32':
    import types
    lock=types.ModuleType('fcntl')
    lock.__dict__.update(runpy.run_path(str(scripts/'windows-lock.py')))
    sys.modules['fcntl']=lock
api=runpy.run_path(str(scripts/'update-overture.py'))
ov=api['overture']


def database(path, sql):
    path.parent.mkdir(exist_ok=True,parents=True)
    db=sqlite3.connect(path)
    db.executescript(sql)
    db.close()


class Directory(unittest.TestCase):
    def test_resume(self):
        with tempfile.TemporaryDirectory() as tmp, patch.object(ov,'STATES',['HI','DC']), patch.object(ov,'RELEASE','2026-12-16.0'):
            root=Path(tmp)
            cache=root/'Updates/overture'
            release=cache/ov.RELEASE
            for kind in ['addresses','places']:
                (release/kind/'0').mkdir(parents=True)
                (release/kind/'complete').write_text('1')
            (cache/'initial-release').write_text(ov.RELEASE)
            (root/'Maps').mkdir()
            (root/'Maps/region.json').write_text(json.dumps(dict(states=ov.STATES,boxes=[[-160,18,-155,23],[-78,38,-76,40]])))
            database(root/'US/stores.sqlite','create table stores(name,address,city,zip,lat,lon,state)')
            for state,coords in [('HI','21200000,-157900000'),('DC','38900000,-77000000')]:
                folder=release/'places/0'/('st='+state)
                folder.mkdir()
                (folder/'data.csv').write_text('ATM,1 Main St,,,atm,1,00000000-0000-0000-0000-000000000001,'+coords+'\n')
                database(root/'Businesses'/(state+'.sqlite'),'create table business(osm,lat,lon,name,address,city,zip,category,details)')
            dc=root/'Overture/DC.sqlite'
            database(dc,"create table metadata(version,release);insert into metadata values(2,'previous')")
            old=dc.read_bytes()
            with self.assertRaisesRegex(ValueError,'Missing addresses'):
                api['update'](root,'--build')
            self.assertEqual(dc.read_bytes(),old)
            hi=root/'Overture/HI.sqlite'
            self.assertEqual(api['installed'](hi),(ov.RELEASE,))
            stamp=hi.stat().st_mtime_ns
            folder=release/'addresses/0/st=DC'
            folder.mkdir()
            (folder/'data.csv').write_text('1,Main St,Washington,20001,38900000,-77000000\n')
            api['update'](root,'--build')
            self.assertEqual(hi.stat().st_mtime_ns,stamp)
            self.assertEqual(api['installed'](dc),(ov.RELEASE,))
            self.assertFalse(release.exists())


if __name__=='__main__':
    unittest.main()
