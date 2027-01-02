"""Build state search/display shards and a single cross-state Valhalla graph."""
from pathlib import Path
from contextlib import closing
from concurrent.futures import ThreadPoolExecutor,wait,FIRST_COMPLETED
from graphlib import TopologicalSorter
from heapq import heappush,heappop
import signal
from build_pressure import critical,wait_for_clear
import subprocess,os,json,sys,shutil,hashlib,sqlite3,time,fcntl,argparse
from regions import states,CODES,nationwide_order
repo=Path(__file__).resolve().parents[1]
py=sys.executable
url='https://download.geofabrik.de/north-america/'
def acquire(cache,name,remote):
    path=cache/(name+'.osm.pbf')
    if path.is_file():return path
    src=url+remote+'-latest.osm.pbf'
    partial=path.with_suffix('.part')
    for attempt in range(3):
        digest=subprocess.check_output(['curl','-fsSL','--retry','4',src+'.md5'],text=True).split()[0]
        subprocess.run(['curl','-fsSL','--retry','4','--speed-time','120','--speed-limit','2048','-C','-',src,'-o',partial],check=True)
        with partial.open('rb') as f:
            if hashlib.file_digest(f,'md5').hexdigest()==digest:
                partial.rename(path)
                return path
        partial.rename(cache/(name+'.mismatch-'+str(time.time_ns())))
    raise ValueError('Publisher checksum mismatch '+name)
def check(folder):
    if shutil.disk_usage(folder).free<90*1024**3:raise OSError('Less than 90 GiB free for map staging')
    if sys.platform=='darwin':wait_for_clear()
def run(args,work):
    if args[0]==py and os.getenv('FIELD_IMPORT_WORKER'):
        args=[py,'-IB',os.environ['FIELD_IMPORT_WORKER'],*args[2:]]
    check(work)
    print(Path(str(args[2] if args[1]=='-B' else args[1])).name,flush=True)
    if sys.platform!='darwin' or 'state-' not in work.name:
        subprocess.run(args,cwd=work,check=True)
        return
    # Each state stage owns an isolated process group including transform workers.
    env=os.environ.copy()
    if shutil.disk_usage('/private/tmp').free>80*1024**3:
        env.update(TMPDIR='/private/tmp',SQLITE_TMPDIR='/private/tmp')
    with subprocess.Popen(args,cwd=work,env=env,start_new_session=True) as proc:
        paused=False
        healthy=0
        try:
            while proc.poll() is None:
                if critical():
                    healthy=0
                    if not paused:
                        os.killpg(proc.pid,signal.SIGSTOP)
                        paused=True
                        print(work.name,'paused for memory pressure',flush=True)
                elif paused:
                    healthy+=1
                    if healthy>=1:
                        os.killpg(proc.pid,signal.SIGCONT)
                        paused=False
                        print(work.name,'resumed',flush=True)
                try:proc.wait(timeout=2)
                except subprocess.TimeoutExpired:pass
        finally:
            if proc.poll() is None:
                os.killpg(proc.pid,signal.SIGKILL)
                proc.wait()
        if proc.returncode:raise subprocess.CalledProcessError(proc.returncode,args)
def validate(path):
    with closing(sqlite3.connect(path.as_uri()+'?mode=ro',uri=True)) as db:
        if db.execute('pragma quick_check').fetchone()[0]!='ok':raise RuntimeError('Bad database '+str(path))
def state_tasks(tasks,code,cache,root,node):
    final=root/code
    work=cache/('state-'+code)
    rt=work/'runtime'
    name=states[code]
    def prepare():
        check(root)
        print('Preparing',code,flush=True)
        rt.mkdir(parents=True,exist_ok=True)
        (work/'fieldbook.json').write_text(json.dumps({'detailedMaps':[code]}))
        acquire(cache,name,'us/'+name)

    def index(script,output,stamp=None):
        if (rt/output).exists():return
        if stamp:(rt/stamp).unlink(missing_ok=True)
        run([py,'-B',repo/'scripts'/script,cache/(name+'.osm.pbf')],work)

    def aliases():
        if not (rt/'.aliases').exists():
            run([node,repo/'scripts/aliases.js'],work)
            (rt/'.aliases').touch()

    def preview():
        if not (rt/'overview.sqlite').exists() or not (rt/'.overview').exists():
            run([py,'-B',repo/'scripts/overview.py'],work)
            (rt/'.overview').touch()

    def publish():
        for file in rt.glob('*.sqlite'):validate(file)
        (rt/'ready').touch()
        if (final/'ready').exists():return
        rt.rename(final)
        print('Ready',code,flush=True)

    tasks[code+'.source']=((),prepare)
    tasks[code+'.map']=((code+'.source',),lambda:index('basemap.py','map.sqlite','.overview'))
    tasks[code+'.addresses']=((code+'.source',),lambda:index('addresses.py','addresses.sqlite','.aliases'))
    tasks[code+'.aliases']=((code+'.addresses',),aliases)
    tasks[code+'.preview']=((code+'.map',),preview)
    tasks[code+'.metadata']=((code+'.map',),lambda:run([py,'-B',repo/'scripts/regions.py','--metadata'],work))
    tasks[code]=((code+'.aliases',code+'.preview',code+'.metadata'),publish)

def overview(root):
    target=root/'national.sqlite'
    if target.is_file():return
    tmp=target.with_suffix('.building')
    tmp.unlink(missing_ok=True)
    with sqlite3.connect(tmp) as out:
        out.executescript('''
        pragma journal_mode=off;
        create table cities(name,region,lat,lon,level);
        create table roads(minx,maxx,miny,maxy,level,name,path);
        ''')
        for code in CODES:
            check(root)
            with closing(sqlite3.connect((root/code/'map.sqlite').as_uri()+'?mode=ro',uri=True)) as db:
                out.executemany('insert into cities values(?,?,?,?,?)',
                    ((name,code,lat,lon,level) for name,lat,lon,level in db.execute('select name,lat,lon,level from places where level<=2 order by level')))
            with closing(sqlite3.connect((root/code/'overview.sqlite').as_uri()+'?mode=ro',uri=True)) as db:
                for name,path in db.execute('select name,path from layer where level=0 and z=0'):
                    line=[]
                    for x,y in json.loads(path):
                        point=(round(x*20)/20,round(y*20)/20)
                        if not line or point!=line[-1]:line.append(point)
                    if len(line)<2:continue
                    x,y=zip(*line)
                    out.execute('insert into roads values(?,?,?,?,0,?,?)',(min(x),max(x),min(y),max(y),name,json.dumps(line)))
            out.commit()
        out.execute('create index cityname on cities(name collate nocase)')
    out.close()
    validate(tmp)
    tmp.replace(target)

def build_graph(cache,root):
    if (root/'roads/config.json').exists():return
    usa=acquire(cache,'us','us')
    run([py,'-B',repo/'scripts/roads.py',root/'roads',usa],cache)

# Start smaller map shards early for incremental display on a nationwide build.
SMALL='VT WY HI ND SD NH ME ID MT WV NE DE CT'.split()

def pending(codes,root,active=None):
    return [c for c in dict.fromkeys(codes)
            if not (root/c/'ready').exists()
            and not (active and (active/('state-'+c)).exists())]

def schedule(tasks,workers):
    """Run ready jobs in declaration priority, with one shared worker budget."""
    dependencies={name:deps for name,(deps,_) in tasks.items()}
    missing={dep for deps in dependencies.values() for dep in deps if dep not in tasks}
    if missing:raise ValueError(f'Missing map prerequisites {missing}')
    if workers<1:raise ValueError('At least one map worker required')
    graph=TopologicalSorter(dependencies)
    graph.prepare()
    order={name:i for i,name in enumerate(tasks)}
    ready=[]
    active={}
    failed=set()
    errors=[]
    with ThreadPoolExecutor(max_workers=workers) as pool:
        while graph.is_active():
            for name in graph.get_ready():
                if failed.intersection(dependencies[name]):
                    failed.add(name)
                    graph.done(name)
                else:heappush(ready,(order[name],name))
            while ready and len(active)<workers:
                _,name=heappop(ready)
                active[pool.submit(tasks[name][1])]=name
            if active:
                for job in wait(active,return_when=FIRST_COMPLETED).done:
                    name=active.pop(job)
                    try:job.result()
                    except Exception as err:
                        print(name,'failed',err,flush=True)
                        errors.append(name)
                        failed.add(name)
                    graph.done(name)
    if errors:raise RuntimeError('Retry unfinished components '+str(errors))

def metadata(root):
    regions=[json.loads((root/c/'region.json').read_text()) for c in CODES]
    boxes=[r['boxes'][0] for r in regions]
    center=[39,-98]
    # Use the local example closest to the national viewport center.
    trips=[r['example'] for r in regions if r.get('example') and len(r['example'])==2
           and r['example'][0]!=r['example'][1]]
    example=min(trips,key=lambda trip:sum((a-b)**2 for a,b in zip(trip[0],center)),default=[])
    meta=dict(states=CODES,boxes=boxes,center=center,span=65,example=example,nationwide=True)
    (root/'region.json').write_text(json.dumps(meta))

def terrain(cache,root):
    temp=cache/'terrain'
    temp.mkdir(exist_ok=True)
    run([py,'-B',repo/'scripts/elevation.py',root,'--work',temp],temp)

def pipeline(codes,cache,root,node,workers,graph=False,assist=False,full=False):
    tasks={}
    scratch=cache/'parallel' if assist else cache
    scratch.mkdir(exist_ok=True)
    def validate_graph():
        from routing_storage import prepare_route_cache
        prepare_route_cache(root)
        run([node,repo/'scripts/check-us-routing.mjs',root],repo)
        print('Routing validated',flush=True)
    if graph:
        # A single Valhalla writer owns the mutable routing tree. Its source
        # is the US extract, independent of the state display databases.
        tasks['routing']=((),lambda:build_graph(cache,root))
        tasks['route-check']=(('routing',),validate_graph)
    states_due=pending(codes,root,cache if assist else None)
    for code in states_due:state_tasks(tasks,code,scratch,root,node)
    if full:
        tasks['overview']=(states_due,lambda:overview(root))
        tasks['metadata']=(states_due,lambda:metadata(root))
        tasks['terrain']=(('metadata',),lambda:terrain(cache,root))
    schedule(tasks,workers)

def main():
    ap=argparse.ArgumentParser()
    ap.add_argument('cache',type=Path)
    ap.add_argument('archives',type=Path)
    ap.add_argument('node',type=Path)
    ap.add_argument('--states',nargs='+',choices=CODES)
    ap.add_argument('--wait',action='store_true',help='Queue behind an active map build')
    ap.add_argument('--graph',action='store_true')
    ap.add_argument('--assist',action='store_true',help='Build independent components alongside an older sequential run')
    ap.add_argument('--workers',type=int,choices=(1,2,3),default=2)
    args=ap.parse_args()
    if args.graph and args.states:ap.error('Choose graph or states')
    if args.assist and not (args.graph or args.states):ap.error('Specify --graph or --states for assistance')
    cache=args.cache.resolve()
    cache.mkdir(exist_ok=True,parents=True)
    root=args.archives.resolve()/'Maps.building'
    if (root.with_name('Maps')/'ready').exists():return
    os.environ.update(FIELD_EXTERNAL_MAPS='1',FIELD_ROUTING_NODE=str(args.node.resolve()),FIELD_ARCHIVES=str(args.archives.resolve()),OSMIUM_POOL_THREADS='2',OSMIUM_MAX_INPUT_QUEUE_SIZE='4',FIELD_LOCATION_INDEX='sparse_file_array',TMPDIR=str(cache),SQLITE_TMPDIR=str(cache))
    node=args.node.resolve()
    os.environ.setdefault('FIELD_MAP_WORKERS','2')
    lockname=('assist-graph.lock' if args.graph else 'assist-states.lock') if args.assist else 'build.lock'
    with (cache/lockname).open('a') as lock:
        if args.wait:print('Waiting for exclusive map build lock',flush=True)
        fcntl.flock(lock,fcntl.LOCK_EX if args.wait else fcntl.LOCK_EX|fcntl.LOCK_NB)
        if (root.with_name('Maps')/'ready').exists():return
        root.mkdir(exist_ok=True,parents=True)
        codes=[] if args.graph else args.states or nationwide_order(repo/'fieldbook.json',us_first=SMALL)
        pipeline(codes,cache,root,node,
                 args.workers,graph=not args.states,assist=args.assist,full=not (args.graph or args.states))
        if args.graph or args.states:return
        (root/'ready').touch()
        root.rename(root.with_name('Maps'))
        print('US maps installed',flush=True)
if __name__=='__main__':main()
