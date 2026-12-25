"""Build state search/display shards and a single cross-state Valhalla graph."""
from pathlib import Path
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
    subprocess.run(args,cwd=work,check=True)
def validate(path):
    with sqlite3.connect(path.as_uri()+'?mode=ro',uri=True) as db:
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
            with sqlite3.connect((root/code/'map.sqlite').as_uri()+'?mode=ro',uri=True) as db:
                out.executemany('insert into cities values(?,?,?,?,?)',
                    ((name,code,lat,lon,level) for name,lat,lon,level in db.execute('select name,lat,lon,level from places where level<=2 order by level')))
            with sqlite3.connect((root/code/'overview.sqlite').as_uri()+'?mode=ro',uri=True) as db:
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

def main():
    ap=argparse.ArgumentParser()
    ap.add_argument('cache',type=Path)
    ap.add_argument('archives',type=Path)
    ap.add_argument('node',type=Path)
    ap.add_argument('--states',nargs='+',choices=CODES)
    ap.add_argument('--graph',action='store_true')
    args=ap.parse_args()
    cache=args.cache.resolve()
    cache.mkdir(exist_ok=True,parents=True)
    root=args.archives.resolve()/'Maps.building'
    if (root.with_name('Maps')/'ready').exists():return
    root.mkdir(exist_ok=True,parents=True)
    os.environ.update(FIELD_EXTERNAL_MAPS='1',FIELD_ARCHIVES=str(args.archives.resolve()),OSMIUM_POOL_THREADS='1',OSMIUM_MAX_INPUT_QUEUE_SIZE='4',FIELD_LOCATION_INDEX='sparse_file_array',TMPDIR=str(cache),SQLITE_TMPDIR=str(cache))
    node=args.node.resolve()
    with (cache/'build.lock').open('a') as lock:
        fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
        if args.states:
            for code in args.states:shard(code,cache,root,node)
            return
        failures=[]
        try:
            build_graph(cache,root)
            run([node,repo/'scripts/check-us-routing.mjs',root],repo)
        except Exception as err:
            if args.graph:raise
            print('Graph failed, keeping existing maps active',err,flush=True)
            failures.append('routing')
        if args.graph:return
        for code in CODES:
            try:shard(code,cache,root,node)
            except Exception as err:
                print(code,'failed',err,flush=True)
                failures.append(code)
        if failures:raise RuntimeError('Retry unfinished components '+str(failures))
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
