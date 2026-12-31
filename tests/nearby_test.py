"""Tiny offline place-search fixture. No downloads, GPU or user records."""
import json, runpy, sqlite3, sys, tempfile, unittest
from pathlib import Path
from unittest.mock import patch
repo=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(repo))
import nearby
from embedding import np
build=runpy.run_path(str(repo/'scripts/place-vectors.py'))['build']

def encode(batch):
    matrix=np.zeros((len(batch),384),dtype='f')
    for i,text in enumerate(batch):
        matrix[i,int('Pharmacy' in text or 'medicines' in text)]=1
    return matrix

class NearbyTest(unittest.TestCase):
    def setUp(self):
        tmp=tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root=Path(tmp.name).resolve()
        self.path=self.root/'Maps/WA/addresses.sqlite'
        self.path.parent.mkdir(parents=True)
        (self.root/'Maps/region.json').write_text(json.dumps(dict(nationwide=True,states=['WA'],boxes=[[-125,45,-116,49]])))
        db=sqlite3.connect(self.path)
        db.execute('create table points(label,city,state,lat,lon,kind,category)')
        db.executemany("insert into points values (?,'Seattle','WA',?,-122,?,?)",[
            ('12 Main Street',47.001,'address',''),
            ('Dog Hospital',47.002,'landmark',''),
            ('Emergency Room Parking',47.003,'landmark',''),
            ('County Emergency Department',47.020,'landmark',''),
            ('Hill Emergency Room',47.018,'landmark',''),
            ('Pharmacy',47.05,'landmark',''),
            ('Remote Emergency Room',48,'landmark',''),
            ('Mountain Store',47.04,'landmark','shop=outdoor')])
        db.commit()
        db.close()
        build(self.root,self.path,'WA',encode)

    def lookup(self,q):
        with patch.object(nearby,'encoder',return_value=encode):
            result=nearby.search(self.root,q,47,-122)
        self.assertTrue(result['partial'])
        return [p['name'].split(',')[0] for p in result['results']]

    def test_geo_filter_and_categories(self):
        self.assertEqual(self.lookup('emergency medical facility'),['Hill Emergency Room','County Emergency Department'])
        self.assertEqual(self.lookup('nearest place to buy camping supplies'),['Mountain Store'])
        self.assertEqual(self.lookup('medicines'),['Pharmacy'])

    def test_pharmacies_include_named_counters_and_category_only_listings(self):
        directory=self.root/'Overture'
        directory.mkdir()
        db=sqlite3.connect(directory/'WA.sqlite')
        db.executescript('''create table metadata(version);
            insert into metadata values(1);
            create table place(name,address,city,lat,lon,category);
            insert into place values('Market Pharmacy','','Seattle',47000080,-122000000,'pharmacy_and_drug_store'),
             ('Drug Mart','','Seattle',47000150,-122000000,'pharmacy_and_drug_store');''')
        db.close()
        for query in ('pharmacy','pharmacies','find nearby pharmacies'):
            self.assertEqual(self.lookup(query)[:2],['Market Pharmacy','Drug Mart'])

    def test_resume_and_changed_source(self):
        def unexpected(_):raise AssertionError('Re-encoded completed source')
        build(self.root,self.path,'WA',unexpected)
        db=sqlite3.connect(self.root/'PlaceSearch/WA.sqlite')
        self.assertEqual(db.execute('select processed,total,done from status').fetchone(),(7,7,1))
        db.execute('delete from poi where id>4')
        db.execute('update status set cursor=4,processed=3,done=0')
        db.commit()
        db.close()
        build(self.root,self.path,'WA',encode)
        self.assertEqual(self.lookup('medicines'),['Pharmacy'])
        db=sqlite3.connect(self.path)
        db.execute("update points set label='Renamed' where rowid=6")
        db.commit()
        db.close()
        self.assertEqual(self.lookup('medicines'),[])
        with self.assertRaises(ValueError):build(self.root,self.path,'WA',encode)

if __name__=='__main__':unittest.main()
