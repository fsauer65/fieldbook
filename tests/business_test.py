"""Offline business import, direct addresses, reuse and safe restart."""
from pathlib import Path
import os,sys,sqlite3,tempfile,unittest,runpy
from contextlib import closing
from unittest.mock import patch
app=os.environ.get('FIELD_TEST_APP')
scripts=(Path(app)/'core' if app else Path(__file__).resolve().parents[1])/'scripts'
sys.path.insert(0,str(scripts))
from businesses import feature
place=runpy.run_path(str(scripts/'place-vectors.py'))
from business_vectors import enrich,np,attributes

class BusinessTest(unittest.TestCase):
    def test_drive_through_without_atm(self):
        item=feature(dict(name='Branch',amenity='bank',atm='no',drive_through='yes'))
        tags=attributes(item[4],item[5])
        self.assertIn('atm=no',tags)
        self.assertIn('drive_through=yes',tags)

    def test_features(self):
        self.assertEqual(feature({'name':'Mountain','natural':'peak'})[4],'natural=peak')
        item=feature({'shop':'outdoor','name':'Trail','addr:housenumber':'10',
                      'addr:street':'Pine St','wheelchair':'yes','contact:phone':'123',
                      'opening_hours':'Mo-Fr','contact:website':'https://example.org'})
        self.assertEqual(item[1],'10 Pine St')
        self.assertIn('shop=outdoor',item[4])
        for key in ['wheelchair','phone','hours','website']:self.assertIn(key,item[5])

    def test_nationwide_resume(self):
        from contextlib import ExitStack
        import update_business as updater
        import json
        with tempfile.TemporaryDirectory() as folder, ExitStack() as stack:
            root=Path(folder).resolve()
            out=root/'Updates'
            calls=[]
            def acquire(cache,key):
                path=cache/(key+'.pbf')
                path.touch()
                return path
            def publish(path,stage):stage.touch()
            def refresh(root,key,stage,encode):
                calls.append(key)
                if len(calls)==2:raise InterruptedError()
                stage.unlink()
            stack.enter_context(patch.object(updater,'CODES',['AZ','DC','WY']))
            stack.enter_context(patch.object(updater,'acquire',side_effect=acquire))
            stack.enter_context(patch.object(updater,'publish',side_effect=publish))
            stack.enter_context(patch.object(updater,'refresh',side_effect=refresh))
            stack.enter_context(patch.object(updater.shutil,'disk_usage',return_value=type('Disk',(),{'free':20*1024**3})))
            with self.assertRaises(InterruptedError):updater.run(root,'US')
            job=out/'business-job.json'
            self.assertEqual(json.loads(job.read_text())['remaining'],['DC','WY'])
            self.assertEqual(updater.run(root,'resume'),0)
            self.assertEqual(calls,['AZ','DC','DC','WY'])
            self.assertFalse(job.exists())

    def test_refresh(self):
        # The production indexer reserves 8 GiB. This synthetic index has three rows.
        with tempfile.TemporaryDirectory() as folder, patch('shutil.disk_usage') as usage:
            usage.return_value.free = 20 * 1024**3
            root=Path(folder).resolve()
            source=root/'Maps/AZ/addresses.sqlite'
            source.parent.mkdir(parents=True)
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
            # A small batch can finish within one Windows timer tick.
            with patch('time.monotonic',return_value=1):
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
            from update_business import refresh as update
            (root/'Updates').mkdir()
            stage=root/'incoming.sqlite'
            published=root/'Updates/business-AZ.sqlite'
            def incoming(values):
                with closing(sqlite3.connect(stage)) as db:
                    db.executescript("create table catalog(version,total);create table business(osm,lat,lon,name,address,city,category,details);")
                    db.executemany("insert into business values(?,?,?,?,?,?,?,?)",values)
                    db.execute("insert into catalog values('v2',?)",(len(values),))
                    db.commit()
            values=[('n12',34,-111,'Trail','10 Pine St','Mesa','shop=outdoor','{"accessibility":{"wheelchair":"yes"}}'),
                    ('w13',35,-111,'Tools','','','shop=hardware','{}'),
                    ('n55',33,-111,'Mountain','','','natural=peak','{}')]
            incoming(values)
            texts.clear()
            update(root,'AZ',stage,track)
            self.assertEqual(len(texts),1)
            before=published.read_bytes()
            incoming([('n12',32,-110,'Trail','20 Pine St','Mesa','shop=outdoor','{"hours":"24/7","accessibility":{"wheelchair":"yes"}}'),
                      ('w13',35,-111,'New Tools','','','shop=hardware','{}'),
                      ('n66',39,-111,'Gas','','','amenity=fuel','{}')])
            with self.assertRaises(InterruptedError):update(root,'AZ',stage,stop)
            self.assertEqual(before,published.read_bytes())
            texts.clear()
            update(root,'AZ',stage,track)
            self.assertEqual(len(texts),2)
            self.assertFalse(any('Trail' in t for t in texts))
            with closing(sqlite3.connect(published)) as db:
                self.assertEqual(db.execute("select lat,address from poi where osm='n12'").fetchone(),(32,'20 Pine St'))
                self.assertIsNone(db.execute("select osm from poi where osm='n55'").fetchone())
            target.unlink()
            refresh(encode)
            with closing(sqlite3.connect(target)) as db:
                self.assertEqual(db.execute('select processed,total,done from status').fetchone(),(3,3,1))

if __name__=='__main__':unittest.main()
