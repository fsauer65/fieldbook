import sys,os,unittest,tempfile,json
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from clustered import np,build,candidates
from semantic import shortlist
from acceleration import cosine

class TestIVF(unittest.TestCase):
    def test_snapshot(self):
        with tempfile.TemporaryDirectory() as tmp:
            p=Path(tmp)
            rng=np.random.default_rng(31)
            n=100001
            with (p/'vectors').open('wb') as v,(p/'signs').open('wb') as s:
                for i in range(0,n,2048):
                    a=rng.integers(-127,128,size=(min(2048,n-i),384),dtype='i1')
                    a.tofile(v)
                    np.packbits(a>=0,axis=1).tofile(s)
            q=a[-1].astype('f4')
            state=p/'state.json'
            state.write_text(json.dumps(dict(count=n,uid='x')))
            # Simulate memory pressure after a complete assignment block.
            from unittest.mock import patch
            with patch('builtins.print',side_effect=InterruptedError):
                with self.assertRaises(InterruptedError):build(p)
            self.assertEqual(next(p.glob('.assign-*')).stat().st_size,65536*2)
            self.assertFalse((p/'clusters').exists())
            build(p)
            self.assertFalse(list(p.glob('.assign-*')))
            self.assertIn(n-1,candidates(p,n,q))
            self.assertEqual(len(candidates(p,n,q)),2048)
            self.assertIsNone(candidates(p,n+1,q))
            state.write_text(json.dumps(dict(count=n,uid='y')))
            self.assertIsNone(candidates(p,n,q))
            (p/'clusters').write_bytes(b'bad')
            self.assertIn(n-1,shortlist(p,n,q))

    def test_cosine(self):
        q=np.eye(1,384,dtype='f4')[0]
        np.testing.assert_allclose(cosine(np.stack((q,-q,q*0)),q),[1,-1,0])
if __name__=='__main__':unittest.main()
