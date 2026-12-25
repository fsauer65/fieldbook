"""Guarded, read-only MLX batch comparison on identical Wikipedia leads."""
import argparse,sys,time,statistics,json,os
from pathlib import Path
sys.path[:0]=[str(Path(__file__).resolve().parent),str(Path(__file__).resolve().parents[1])]
import guard

def samples(path):
    from embedding import libzim,Tokenizer,ROOT,lead
    archive=libzim.reader.Archive(str(path))
    tok=Tokenizer.from_file(str(ROOT/'tokenizer.json'))
    mixed,short=[],[]
    for i in range(9000000,min(9020000,archive.entry_count)):
        e=archive.get_entry_by_id(i)
        if e.is_redirect:continue
        body=lead(e)
        if not body:continue
        text=e.title+' — '+body
        if len(mixed)<256:mixed.append(text)
        if len(short)<128 and len(tok.encode(text).ids)<=128:short.append(text)
        if len(mixed)==256 and len(short)==128:break
    if len(mixed)!=256 or len(short)!=128:raise ValueError('Need English Wikipedia Maxi')
    # Mirror sorted 128-row checkpoints and eight-row input slices.
    return {'short':sorted(short,key=len),
            'mixed':sorted(mixed[:128],key=len)+sorted(mixed[128:],key=len)}

def main(path):
    from embedding import np
    sets=samples(path)
    from metal import encoder,mx
    ref={}
    print('GPU',mx.device_info()['device_name'],flush=True)
    for size in (2,4,8):
        if guard.check():raise SystemExit('Preflight failed')
        encode=encoder(256*1024**2,size)
        for name,items in sets.items():
            encode(items[:8])
            mx.reset_peak_memory()
            times=[]
            for _ in range(3):
                start=time.perf_counter()
                out=np.concatenate([encode(items[i:i+8]) for i in range(0,len(items),8)])
                times.append(time.perf_counter()-start)
                if out.shape!=(len(items),384) or not np.allclose(np.linalg.norm(out,axis=1),1,atol=.001):
                    raise ValueError('Invalid embeddings')
            base=ref.setdefault(name,out)
            similarities=(base*out).sum(axis=1)
            result=dict(batch=size,case=name,rows=len(items),seconds=times,
                vectors_per_second=len(items)/statistics.median(times),
                peak_mib=mx.get_peak_memory()/2**20,
                min_cosine=float(similarities.min()),mean_cosine=float(similarities.mean()),
                top1_agreement=float(np.mean((out@base.T).argmax(axis=1)==(base@base.T).argmax(axis=1))))
            print(json.dumps(result),flush=True)
        del encode
        mx.clear_cache()

if __name__=='__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('archive',type=Path)
    parser.add_argument('--after-search',type=Path,help='Wait for finish-search.sh completion log')
    args=parser.parse_args()
    if args.after_search and 'FIELD_WORKER_FD' not in os.environ:
        print('Waiting for production indexing and search comparisons',flush=True)
        while 'Clustered indexes ready.' not in args.after_search.read_text():
            time.sleep(60)
    guard.enter('batch-benchmark')
    main(args.archive)
