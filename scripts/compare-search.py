"""Compare CPU flat, IVF and optional Metal on a fixed, private Wikipedia prefix."""
import os,sys,json,time,tempfile,argparse
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
sys.path.insert(0,str(Path(__file__).resolve().parent))
import guard
ap=argparse.ArgumentParser()
ap.add_argument('folder',type=Path)
ap.add_argument('archive',type=Path)
ap.add_argument('--gpu',action='store_true')
ap.add_argument('--wait-for',type=Path,help='Wait for a production state.json to reach its final cursor')
ap.add_argument('--queries',type=int,default=32)
ap.add_argument('--rows',type=int,default=132895)
ap.add_argument('--disasters',action='store_true')
args=ap.parse_args()
if 'COMPARE_FD' not in os.environ:
    # CPU-only checks use a single low-priority process. GPU trials require an idle indexer.
    if args.wait_for:
        print('Waiting for completed archive',args.wait_for,flush=True)
        while True:
            state=json.loads(args.wait_for.read_text())
            if state['cursor']>=state['total']:break
            time.sleep(60)
        time.sleep(10)
    with tempfile.TemporaryFile() as file:
        if args.gpu:
            lock=guard.lock(Path('/private/tmp'))
            file=lock
        os.environ.update(COMPARE_FD=str(file.fileno()),VECLIB_MAXIMUM_THREADS='1',
                          OPENBLAS_NUM_THREADS='1',OMP_NUM_THREADS='1',FIELD_GPU='0')
        why=guard.supervise([sys.executable,'-IB',*sys.argv],file.fileno(),300)
        if why:raise SystemExit(why)
    sys.exit()
os.nice(10)
if args.gpu:
    from acceleration import _owns_lock
    if not _owns_lock(Path('/private/tmp')/('fieldbook-index-'+str(os.getuid()))/'lock'):
        raise RuntimeError('Benchmark requires exclusive guard lock')
from semantic import np,top,encoder,libzim,lead
from clustered import build,unit
from acceleration import device
from time import perf_counter as clock

def run(p):
    state=json.loads((args.folder/'state.json').read_text())
    n=min(args.rows,state['count'])
    if n<100000:raise SystemExit('Need at least 100000 committed vectors')
    z=libzim.Archive(str(args.archive))
    assert str(z.uuid)==state['uid'] and args.queries>1
    state['count']=n
    (p/'state.json').write_text(json.dumps(state))
    for file in ('ids','signs','vectors'):(p/file).symlink_to((args.folder/file).resolve())
    start=clock()
    build(p)
    print('build seconds',round(clock()-start,2),'rows',n,'bytes',(p/'clusters').stat().st_size,flush=True)
    ids=np.memmap(p/'ids',dtype='<u4',mode='r',shape=(n,))
    vectors=np.memmap(p/'vectors',dtype='i1',mode='r',shape=(n,384))
    targets=ids[np.random.default_rng(47).choice(n,args.queries,replace=False)]
    queries=[z.get_entry_by_id(int(i)).title for i in targets]
    if args.disasters:
        cases=json.loads(Path('scripts/disaster-cases.json').read_text())
        wanted={title for _,title in cases}
        mapping={}
        for j in ids:
            title=z.get_entry_by_id(int(j)).title
            if title in wanted:mapping[title]=int(j)
            if len(mapping)==len(wanted):break
        queries=[q for q,title in cases if title in mapping]
        targets=[mapping[title] for _,title in cases if title in mapping]
        if len(queries)!=len(cases):raise RuntimeError('Missing references: '+str(wanted-mapping.keys()))
    print('queries',len(queries),flush=True)
    encode=encoder(1)
    qs=np.stack([encode(['Represent this sentence for searching relevant passages: '+q])[0] for q in queries])
    del encode
    exact=[]
    for q in qs:
        scores=np.concatenate([unit(vectors[i:i+4096])@q for i in range(0,n,4096)])
        exact.append(set(ids[np.argsort(-scores)[:8]]))
    samples={}
    requests={}
    modes=['flat','ivf']+(['metal'] if args.gpu else [])
    if args.gpu:
        os.environ.update(FIELD_GPU='all',FIELD_GPU_STRICT='1')
        t=clock()
        if device('search') is None:raise RuntimeError('Metal unavailable')
        print('Metal startup_ms',round((clock()-t)*1000,2),flush=True)
    for i,q in enumerate(qs):
        for mode in modes[i%len(modes):]+modes[:i%len(modes)]:
            os.environ.update(FIELD_IVF='0' if mode=='flat' else '1',FIELD_GPU='all' if mode=='metal' else '0',FIELD_GPU_STRICT='1')
            t=clock()
            pairs=top(p,n,q)
            ms=(clock()-t)*1000
            found=[j for _,j in pairs]
            samples.setdefault(mode,[]).append((ms,len(set(found)&exact[i])/8,int(targets[i] in found)))
            if mode in ('flat','ivf'):
                entries=[z.get_entry_by_id(int(j)) for j in found]
                requests.setdefault(mode,[]).append(dict(q=queries[i],texts=[e.title+'\n'+(lead(e) or '')[:2000] for e in entries],target=found.index(targets[i]) if targets[i] in found else -1))
    for mode,rows in samples.items():
        ms,recall,hit=zip(*rows)
        print(mode,'median_ms p95_ms recall8 title_hits',np.round([np.median(ms),np.percentile(ms,95),np.mean(recall),sum(hit)],4),flush=True)
    os.environ['FIELD_GPU']='0'
    import rerank
    cpu=[]
    for mode in (['flat','ivf','metal'] if args.gpu else ['flat','ivf']):
        if mode=='metal':
            os.environ['FIELD_GPU']='all'
            t=clock()
            rerank.gpu=rerank.ranker()
            print('Metal ranker load_ms',round((clock()-t)*1000,2),flush=True)
            assert rerank.gpu
        times=[];wins=[];same=[]
        for i,req in enumerate(requests["flat" if mode=="flat" else "ivf"]):
            t=clock()
            scores=rerank.score(req)
            times.append((clock()-t)*1000)
            if mode=='ivf':cpu.append(scores)
            if mode=='metal':same.append(np.argmax(scores)==np.argmax(cpu[i]))
            wins.append(np.argmax(scores)==req['target'])
        print('rerank',mode,'first_ms warm_median_ms warm_p95_ms top1_hits agreement',np.round([times[0],np.median(times[1:]),np.percentile(times[1:],95),sum(wins),np.mean(same) if same else -1],3),flush=True)
with tempfile.TemporaryDirectory() as tmp:
    p=Path(tmp)/args.folder.name
    p.mkdir()
    run(p)
