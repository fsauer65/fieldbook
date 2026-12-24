"""Run using the portable Python after setup. No network or downloads."""
import sys,tempfile,sqlite3,json,unittest
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from scripts.vectors import generate
from semantic import np,shortlist,top

class TestIndex(unittest.TestCase):
    def test_resume_recovers_uncommitted_rows(self):
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp)
            p=root/'test.sqlite'
            with sqlite3.connect(p) as db:
                db.executescript("""
                create table docs(id,title);
                insert into docs values(1,'Test');
                create table passages(doc,body);
                insert into passages values(1,'a'),(1,'b'),(1,'c');
                """)
            vectors=np.eye(3,384,dtype=np.float32)
            def encode(texts):return vectors[[ord(t[-1])-97 for t in texts]]
            generate(p,self.folder(root),encode,2)
            dest=root/'out'/'test.sqlite'
            for file in ['ids','signs','vectors']:
                with (dest/file).open('ab') as f:f.write(b'partial')
            generate(p,root/'out',encode)
            self.assertEqual(json.loads((dest/'state.json').read_text())['count'],3)
            self.assertEqual(top(dest,3,vectors[2])[0],(1.0,3))
            with sqlite3.connect(p) as db:db.execute("update passages set body='updated'")
            with self.assertRaises(ValueError):generate(p,root/'out',encode)
    def folder(self,root):
        (root/'out').mkdir()
        return root/'out'
    def test_binary_shortlist(self):
        with tempfile.TemporaryDirectory() as tmp:
            p=Path(tmp)
            bits=np.zeros((100001,48),dtype='u1')
            bits[30000,:]=255
            bits.tofile(p/'signs')
            ids=shortlist(p,len(bits),np.ones(384))
            self.assertIn(30000,ids)
            self.assertEqual(len(ids),2048)
if __name__=='__main__':unittest.main()
