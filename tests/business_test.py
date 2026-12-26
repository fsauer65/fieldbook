"""Offline business import, direct addresses, reuse and safe restart."""
from pathlib import Path
import sys,sqlite3,tempfile,unittest,runpy
from contextlib import closing
scripts=Path(__file__).resolve().parents[1]/'scripts'
sys.path.insert(0,str(scripts))
from businesses import feature
place=runpy.run_path(str(scripts/'place-vectors.py'))
from business_vectors import enrich,np

class BusinessTest(unittest.TestCase):
    def test_features(self):
        self.assertIsNone(feature({'name':'Mountain','natural':'peak'}))
        item=feature({'shop':'outdoor','name':'Trail','addr:housenumber':'10',
                      'addr:street':'Pine St','wheelchair':'yes','contact:phone':'123',
                      'opening_hours':'Mo-Fr','contact:website':'https://example.org'})
        self.assertEqual(item[1],'10 Pine St')
        self.assertIn('shop=outdoor',item[4])
        for key in ['wheelchair','phone','hours','website']:self.assertIn(key,item[5])

    def test_refresh(self):
        with tempfile.TemporaryDirectory() as folder:
            root=Path(folder).resolve()
            source=root/'addresses.sqlite'
            catalog=root/'Businesses/AZ.sqlite'
            catalog.parent.mkdir()
            target=root/'PlaceSearch/AZ.sqlite'
            with closing(sqlite3.connect(source)) as db:
                db.executescript("""
                create table points(label,city,state,lat,lon,kind);
                insert into points values ('Mountain','','AZ',33,-111,'landmark'),('Trail','','AZ',34,-111,'landmark');
                """)
            with closing(sqlite3.connect(catalog)) as db:
                db.executescript("""
                create table catalog(version,total);
                insert into catalog values ('a',2);
                create table business(osm,lat,lon,name,address,city,category,details);
                insert into business values
                  ('n12',34,-111,'Trail','10 Pine St','Mesa','shop=outdoor','{"accessibility":{"wheelchair":"yes"}}'),
                  ('w13',35,-111,'Tools','','','shop=hardware','{}');
                """)
            def encode(batch):return np.ones((len(batch),384),dtype='f')
            def stop(batch):raise InterruptedError()
            place['build'](root,source,'AZ',encode)
            original=target.read_bytes()
            def refresh(fn):enrich(root,source,'AZ',fn,place['describe'])
            with self.assertRaises(InterruptedError):refresh(stop)
            self.assertEqual(target.read_bytes(),original)
            texts=[]
            def track(batch):
                texts.extend(batch)
                return encode(batch)
            refresh(track)
            refresh(stop)
            self.assertEqual(len(texts),2)
            self.assertTrue(any('wheelchair' in t for t in texts))
            self.assertFalse(any('Mountain' in t for t in texts))
            with closing(sqlite3.connect(target)) as db:
                self.assertEqual(db.execute('select count(*) from poi').fetchone(),(3,))
                self.assertEqual(db.execute("select address from poi where osm='n12'").fetchone(),('10 Pine St',))
            target.unlink()
            refresh(encode)
            with closing(sqlite3.connect(target)) as db:
                self.assertEqual(db.execute('select processed,total,done from status').fetchone(),(3,3,1))

if __name__=='__main__':unittest.main()
