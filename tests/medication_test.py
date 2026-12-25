import sys,unittest,tempfile,sqlite3,zlib
from pathlib import Path
sys.path[:0]=[str(Path(__file__).resolve().parents[1]),str(Path(__file__).resolve().parents[1]/'scripts')]
import medications as m
import dailymed as d
xml=b'''<document xmlns="urn:hl7-org:v3"><setId root="example"/><title>Sample</title>
<effectiveTime value="20250101"/><component><section><subject>
<manufacturedProduct><name>ExampleBrand</name><genericMedicine><name>ExampleIngredient</name></genericMedicine></manufacturedProduct>
</subject><title>Warnings</title><text><paragraph>Consult source.</paragraph></text></section>
<section><title>Drug interactions</title><text><paragraph>Interaction statement.</paragraph></text></section>
<section><title>Dosage and administration</title><text><table><tbody><tr><td colspan="2">Sample</td></tr></tbody></table></text></section></component></document>'''
class Medication(unittest.TestCase):
    def setUp(self):
        tmp=tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root=Path(tmp.name)
        path=self.root/'DailyMed.sqlite'
        db=d.connect(path)
        db.execute('insert into labels values(1,?,?,?,?,?,?,?,?,?,?)',('a'*32,'rx',*d.metadata(xml)))
        db.execute('insert into originals values(1,?)',(zlib.compress(xml),))
        db.commit()
        db.close()
        m.label_vectors(path,[])
    def test_names_and_sections(self):
        for name in ['ExampleBrand','exampleingredient']:
            r=m.lookup(self.root,dict(q=name+' interactions'))[0]
            self.assertGreater(r['similarity'],0)
            self.assertEqual(r['section'],'Drug interactions')
            self.assertEqual(r['para'],1)
            doc=m.lookup(self.root,dict(doc=r['doc']))
            self.assertIn('colspan',str(doc['blocks']))
            self.assertIn('2025-01-01',doc['source'])
            self.assertIn('Interaction statement',doc['body'][1])
        self.assertFalse(m.lookup(self.root,dict(q='repair bicycle')))
    def test_product_identity(self):
        for name,question in [('Plan B','How do I plan a route?'),('Example 3','Example 4'),('Alpha-X','alpha')]:
            row=dict(brand=name,generic='ExampleIngredient')
            self.assertFalse(m.named_product(question,row))
            self.assertTrue(m.named_product(name+' warnings',row))
            self.assertTrue(m.named_product('exampleingredient interactions',row))
    def test_stale_reference(self):
        with self.assertRaises(ValueError):m.lookup(self.root,dict(doc=['DailyMed','1','b'*32]))
    def test_dtd(self):
        with self.assertRaises(ValueError):d.parse(b'<!DOCTYPE invalid><a/>')
if __name__=='__main__':unittest.main()
