"""Recheck an installed nationwide build before pruning reproducible downloads."""
import argparse, json, os, subprocess, time, sqlite3
from contextlib import closing
from pathlib import Path
from cleanup import cleanup, CODES

def complete(archives):
    if not (archives/'Maps/ready').is_file() or (archives/'Maps.building').exists():return False
    if not (archives/'Sentinel/coverage.json').is_file():return False
    sources=[*archives.glob('*.zim'),*(archives/'Sections').glob('*.sections'),*(archives/'Reference').glob('ref-*.sqlite')]
    for source in sources:
        if source.suffix=='.zim' and source.name.startswith('zimgit-'):continue
        path=archives/'Vectors'/source.name
        if not (path/'state.json').is_file():return False
        data=json.loads((path/'state.json').read_text())
        if data['cursor']!=data['total'] or (data['count']>=100000 and not (path/'clusters').is_file()):return False
    return bool(sources)

def verify_databases(archives,group):
    for code in CODES:
        paths=[archives/'US'/(code+'.sqlite')] if group=='addresses' else [
            archives/'Maps'/code/(name+'.sqlite') for name in ('addresses','map','overview')]
        for db in paths:
            with closing(sqlite3.connect(db.as_uri()+'?mode=ro',uri=True)) as conn:
                if conn.execute('pragma quick_check').fetchone()!=('ok',):raise ValueError(db)
        print('Checked',group,code,flush=True)

def verify_sentinel(archives,cache):
    plan=json.loads((cache/'sentinel/manifest.json').read_text())['tiles']
    coverage=json.loads((archives/'Sentinel/coverage.json').read_text())
    if not plan or coverage['published']!=len(plan):raise ValueError('Incomplete Sentinel coverage')
    for code,*_ in plan:
        db=archives/'Sentinel'/(code+'.sqlite')
        with closing(sqlite3.connect(db.as_uri()+'?mode=ro',uri=True)) as conn:
            if conn.execute('select count(*) from tiles').fetchone()!=(765,):raise ValueError(db)

def verify_places(archives):
    for key in ['stores','places',*CODES]:
        path=archives/'PlaceSearch'/(key+'.sqlite')
        if key in ('stores','places') and (archives/'Updates'/path.name).exists():
            path=archives/'Updates'/('search-'+path.name)
        with closing(sqlite3.connect(path.as_uri()+'?mode=ro',uri=True)) as db:
            processed,total,done=db.execute('select processed,total,done from status').fetchone()
            if not done or not total or processed!=total:
                raise ValueError(f'Incomplete place search index for {key}')
            if db.execute('select count(*) from poi where length(vector)=384').fetchone()[0]!=total:
                raise ValueError(f'Invalid place vectors for {key}')
            if key in CODES:
                catalog=archives/'Businesses'/(key+'.sqlite')
                with closing(sqlite3.connect(catalog.as_uri()+'?mode=ro',uri=True)) as data:
                    version,n=data.execute('select version,total from catalog').fetchone()
                    if not n or db.execute('select version from enrichment').fetchone()!=(version,) or db.execute('select count(distinct osm) from poi').fetchone()[0]!=n:
                        raise ValueError(f'Incomplete business coverage for {key}')

def main():
    ap=argparse.ArgumentParser(description=__doc__)
    ap.add_argument('volume',type=Path)
    ap.add_argument('--wait',action='store_true')
    ap.add_argument('--apply',action='store_true')
    ap.add_argument('--checkout',action='store_true',help='Check dist and .build in the current full build checkout')
    args=ap.parse_args()
    root=args.volume.resolve(strict=True)
    if args.checkout and root!=Path(__file__).resolve().parents[1]:
        ap.error('--checkout requires the repository root')
    volume=root/'dist' if args.checkout else root
    app=volume/'Fieldbook.app'
    archives=volume/'Archives'
    cache=root/('.build' if args.checkout else '.FieldbookBuild')
    ev=archives.stat()
    while args.wait and not complete(archives):
        print(time.ctime(),'Waiting for maps, full search and satellite publication',flush=True)
        time.sleep(300)
        if not os.path.samestat(ev,archives.stat()):raise SystemExit('Volume changed')
    os.environ.update(FIELD_AUTO_NAIP='0',FIELD_ARCHIVES=str(archives))
    node=app/'Contents/Resources/app/core/node'
    def run(*cmd):subprocess.run(cmd,check=True)
    run('codesign','--verify','--deep','--strict',app)
    failures=[]
    def check(name,validate=None,dataset=None):
        if not os.path.samestat(ev,archives.stat()):raise SystemExit('Volume changed')
        print(time.ctime(),'Checking',name,flush=True)
        try:
            if validate:validate()
            if dataset:
                if not os.path.samestat(ev,archives.stat()):raise SystemExit('Volume changed')
                cleanup(root,True,args.apply,installed=not args.checkout,dataset=dataset)
        except Exception as exc:
            print(name,'failed:',exc,flush=True)
            failures.append(name)
    def addresses():
        run(node,'scripts/check-addresses.mjs',app)
        verify_databases(archives,'addresses')
    def maps():
        run(node,'scripts/check-us-routing.mjs',archives/'Maps')
        verify_databases(archives,'maps')
    check('search',lambda:run('runtime/reader/bin/python3','-IB','scripts/release-search.py',archives))
    check('medications',lambda:run(node,'scripts/check-medication.cjs',app,archives))
    check('Sentinel',lambda:verify_sentinel(archives,cache))
    check('addresses',addresses)
    if args.checkout or (archives/'PlaceSearch').exists():
        check('nearby places',lambda:verify_places(archives))
    check('NASA imagery',dataset='satellite')
    check('maps',maps,'maps')
    if failures:raise SystemExit('Failed validation: '+', '.join(failures))
    print('All datasets verified',flush=True)

if __name__=='__main__':main()
