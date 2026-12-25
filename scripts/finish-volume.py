"""Recheck an installed nationwide build before pruning reproducible downloads."""
import argparse, json, os, subprocess, time, sqlite3
from contextlib import closing
from pathlib import Path
from cleanup import cleanup, CODES

def complete(archives):
    if not (archives/'Maps/ready').is_file() or (archives/'Maps.building').exists():return False
    if not (archives/'Sentinel/coverage.json').is_file():return False
    sources=[*archives.glob('*.zim'),*(archives/'Sections').glob('*.sections')]
    for source in sources:
        if source.suffix=='.zim' and source.name.startswith('zimgit-'):continue
        path=archives/'Vectors'/source.name
        if not (path/'state.json').is_file():return False
        data=json.loads((path/'state.json').read_text())
        if data['cursor']!=data['total'] or (data['count']>=100000 and not (path/'clusters').is_file()):return False
    return bool(sources)

def verify_data(archives,cache):
    for code in CODES:
        for db in [archives/'US'/(code+'.sqlite'),*(archives/'Maps'/code/(name+'.sqlite') for name in ['addresses','map','overview'])]:
            with closing(sqlite3.connect(db.as_uri()+'?mode=ro',uri=True)) as conn:
                if conn.execute('pragma quick_check').fetchone()!=('ok',):raise ValueError(db)
    plan=json.loads((cache/'sentinel/manifest.json').read_text())['tiles']
    for code,*_ in plan:
        db=archives/'Sentinel'/(code+'.sqlite')
        with closing(sqlite3.connect(db.as_uri()+'?mode=ro',uri=True)) as conn:
            if conn.execute('select count(*) from tiles').fetchone()!=(765,):raise ValueError(db)

def main():
    ap=argparse.ArgumentParser(description=__doc__)
    ap.add_argument('volume',type=Path)
    ap.add_argument('--wait',action='store_true')
    ap.add_argument('--apply',action='store_true')
    args=ap.parse_args()
    root=args.volume.resolve(strict=True)
    app=root/'Fieldbook.app'
    archives=root/'Archives'
    cache=root/'.FieldbookBuild'
    ev=archives.stat()
    while not complete(archives):
        if not args.wait:raise SystemExit('Unfinished build. No cleanup.')
        print(time.ctime(),'Waiting for maps, full search and satellite publication',flush=True)
        time.sleep(300)
        if not os.path.samestat(ev,archives.stat()):raise SystemExit('Volume changed')
    os.environ.update(FIELD_AUTO_NAIP='0',FIELD_ARCHIVES=str(archives))
    node=app/'Contents/Resources/app/core/node'
    def run(*cmd):subprocess.run(cmd,check=True)
    run('codesign','--verify','--deep','--strict',app)
    run('runtime/reader/bin/python3','-IB','scripts/release-search.py',archives)
    run(node,'scripts/check-us-routing.mjs',archives/'Maps')
    run(node,'scripts/check-addresses.mjs',app)
    run(node,'scripts/check-medication.cjs',app,archives)
    verify_data(archives,cache)
    if not os.path.samestat(ev,archives.stat()):raise SystemExit('Volume changed')
    cleanup(root,True,args.apply,installed=True)

if __name__=='__main__':main()
