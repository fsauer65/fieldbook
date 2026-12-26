"""Run using the portable Python after setup. No network or downloads."""
import sys,tempfile,sqlite3,json,unittest
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from unittest.mock import patch
from types import SimpleNamespace
from scripts.vectors import generate
from scripts.encoder_memory import unpack_weights,token_groups
from scripts.read_ahead import prefetch
from threading import Event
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
    def test_read_ahead_is_bounded(self):
        advanced=Event()
        seen=[]
        def source():
            for i in range(10):
                seen.append(i)
                if i==1:advanced.set()
                yield i
        stream=prefetch(source())
        self.assertEqual(next(stream),0)
        self.assertTrue(advanced.wait(2))
        stream.close()
        self.assertEqual(seen,[0,1])

    def test_wikipedia_prefetch_resume(self):
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp)
            archive=SimpleNamespace(uuid='test',entry_count=300,
                get_entry_by_id=lambda i:SimpleNamespace(is_redirect=False,path='article',title=str(i)))
            def extract(e):
                if e.title=='200':raise RuntimeError('read failed')
                return '' if int(e.title)%10==0 else 'summary'
            src=root/'wikipedia_test.zim'
            out=self.folder(root)
            def encode(rows):return np.ones((len(rows),384),dtype='f')
            with patch('scripts.vectors.libzim.reader.Archive',return_value=archive):
                with patch('scripts.vectors.lead',side_effect=extract),self.assertRaisesRegex(RuntimeError,'read failed'):
                    generate(src,out,encode)
                state=out/src.name/'state.json'
                checkpoint=json.loads(state.read_text())
                self.assertEqual((checkpoint['count'],checkpoint['skipped'],checkpoint['cursor']),(128,15,143))
                with patch('scripts.vectors.lead',side_effect=lambda e:'' if int(e.title)%10==0 else 'summary'):
                    generate(src,out,encode)
                final=json.loads(state.read_text())
                self.assertEqual((final['count'],final['skipped'],final['cursor']),(270,30,300))
                self.assertEqual(sorted(np.fromfile(out/src.name/'ids','<u4')),[i for i in range(300) if i%10])

    def test_ifixit_profile_skip_on_resume(self):
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp)
            src=root/'ifixit_en_all_test.zim'
            paths=['Guide/1','User/2/Name','Device/3','User/4/Name']
            archive=SimpleNamespace(uuid='test',entry_count=len(paths),
                get_entry_by_id=lambda i:SimpleNamespace(is_redirect=False,path=paths[i],title=str(i)))
            out=self.folder(root)
            def encode(rows):return np.ones((len(rows),384),dtype='f')
            with patch('scripts.vectors.libzim.reader.Archive',return_value=archive),patch('scripts.vectors.read',return_value=['x'*50]) as read:
                generate(src,out,encode,1)
                generate(src,out,encode)
                self.assertEqual([c.args[1] for c in read.call_args_list],['Guide/1','Device/3'])
                self.assertEqual(list(np.fromfile(out/src.name/'ids','<u8')),[0,2<<32])
                self.assertEqual(json.loads((out/src.name/'state.json').read_text())['cursor'],4)

    def test_weight_blocks(self):
        w=np.arange(1024*384,dtype='u1').reshape(-1,384)
        zero=np.array(127,dtype='u1')
        scale=np.array(.00098,dtype='f')
        np.testing.assert_array_equal(unpack_weights(w,zero,scale),((w.astype('f')-zero)*scale).astype('f2'))

    def test_token_batches(self):
        from embedding import ROOT,Tokenizer
        tok=Tokenizer.from_file(str(ROOT/'tokenizer.json'))
        tok.enable_truncation(max_length=384)
        tok.no_padding()
        texts=['testing '*n for n in (1,4,30,50,98,170,180,350)]
        groups=list(token_groups(tok.encode_batch(texts)))
        tok.enable_padding()
        start=0
        for ids,mask in groups:
            items=tok.encode_batch(texts[start:start+len(ids)])
            np.testing.assert_array_equal(ids,[x.ids for x in items])
            np.testing.assert_array_equal(mask,[x.attention_mask for x in items])
            start+=len(ids)
        self.assertEqual(start,len(texts))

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
