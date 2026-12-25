"""Build state search/display shards and a single cross-state Valhalla graph."""
from pathlib import Path
from contextlib import closing
from concurrent.futures import ThreadPoolExecutor,as_completed
import signal
from routing_guard import pressure
import subprocess,os,json,sys,shutil,hashlib,sqlite3,time,fcntl,argparse
from regions import states,CODES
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
    if sys.platform=='darwin':
        while int(subprocess.check_output(['sysctl','-n','kern.memorystatus_vm_pressure_level']))!=1 or os.getloadavg()[0]>6:
            print('Waiting for normal load',flush=True);time.sleep(30)
def run(args,work):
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
                if pressure(work)!=1:
                    healthy=0
                    if not paused:
                        os.killpg(proc.pid,signal.SIGSTOP)
                        paused=True
                        print(work.name,'paused for memory pressure',flush=True)
                elif paused:
                    healthy+=1
                    if healthy>=15:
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
def shard(code,cache,root,node):
    final=root/code
    if (final/'ready').exists():return
    check(root)
    name=states[code]
    print('Preparing',code,flush=True)
    src=acquire(cache,name,'us/'+name)
    work=cache/('state-'+code)
    rt=work/'runtime'
    rt.mkdir(parents=True,exist_ok=True)
    (work/'fieldbook.json').write_text(json.dumps({'detailedMaps':[code]}))
    for script,output in [('basemap.py','map.sqlite'),('addresses.py','addresses.sqlite')]:
        if not (rt/output).exists():
            for temp in ('map.building','addresses.build'):
                (rt/temp).unlink(missing_ok=True)
            run([py,'-B',repo/'scripts'/script,src],work)
    if not (rt/'.aliases').exists():
        run([node,repo/'scripts/aliases.js'],work)
        (rt/'.aliases').touch()
    if not (rt/'overview.sqlite').exists() or not (rt/'.overview').exists():
        run([py,'-B',repo/'scripts/overview.py'],work);(rt/'.overview').touch()
    run([py,'-B',repo/'scripts/regions.py','--metadata'],work)
    for file in rt.glob('*.sqlite'):validate(file)
    (rt/'ready').touch()
    if (final/'ready').exists():return
    rt.rename(final)
    print('Ready',code,flush=True)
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

SMALL='VT WY HI ND SD NH ME ID MT WV NE DE CT'.split()

def pending(codes,root,active=None):
    return [c for c in dict.fromkeys(SMALL+list(codes)) if c in codes
            and not (root/c/'ready').exists()
            and not (active and (active/('state-'+c)).exists())]

def pipeline(codes,cache,root,node,workers,graph=False,assist=False):
    failures=[]
    scratch=cache/'parallel' if assist else cache
    scratch.mkdir(exist_ok=True)
    def state(code):
        if assist and (cache/('state-'+code)).exists():return
        shard(code,scratch,root,node)
    def routing():
        build_graph(cache,root)
        run([node,repo/'scripts/check-us-routing.mjs',root],repo)
        print('Routing validated',flush=True)
    with ThreadPoolExecutor(max_workers=workers) as pool, ThreadPoolExecutor(max_workers=1) as routes:
        jobs={}
        if graph:jobs[routes.submit(routing)]='routing'
        for code in pending(codes,root,cache if assist else None):
            jobs[pool.submit(state,code)]=code
        for future in as_completed(jobs):
            name=jobs[future]
            try:future.result()
            except Exception as err:
                print(name,'failed',err,flush=True)
                failures.append(name)
    if failures:raise RuntimeError('Retry unfinished components '+str(failures))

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
    os.environ.update(FIELD_EXTERNAL_MAPS='1',FIELD_ARCHIVES=str(args.archives.resolve()),OSMIUM_POOL_THREADS='2',OSMIUM_MAX_INPUT_QUEUE_SIZE='4',FIELD_LOCATION_INDEX='sparse_file_array',TMPDIR=str(cache),SQLITE_TMPDIR=str(cache))
    node=args.node.resolve()
    os.environ.setdefault('FIELD_MAP_WORKERS','2')
    lockname=('assist-graph.lock' if args.graph else 'assist-states.lock') if args.assist else 'build.lock'
    with (cache/lockname).open('a') as lock:
        if args.wait:print('Waiting for exclusive map build lock',flush=True)
        fcntl.flock(lock,fcntl.LOCK_EX if args.wait else fcntl.LOCK_EX|fcntl.LOCK_NB)
        if (root.with_name('Maps')/'ready').exists():return
        root.mkdir(exist_ok=True,parents=True)
        pipeline([] if args.graph else args.states or CODES,cache,root,node,
                 args.workers,graph=not args.states,assist=args.assist)
        if args.graph or args.states:return
        overview(root)
        boxes=[json.loads((root/c/'region.json').read_text())['boxes'][0] for c in CODES]
        meta=dict(states=CODES,boxes=boxes,center=[39,-98],span=65,example=[[33.4484,-112.074],[35.1983,-111.6513]],nationwide=True)
        (root/'region.json').write_text(json.dumps(meta))
        temp=cache/'terrain'
        temp.mkdir(exist_ok=True)
        if not (temp/'runtime').exists():(temp/'runtime').symlink_to(root,target_is_directory=True)
        run([py,'-B',repo/'scripts/elevation.py'],temp)
        (root/'ready').touch()
        root.rename(root.with_name('Maps'))
        print('US maps installed',flush=True)
if __name__=='__main__':main()
