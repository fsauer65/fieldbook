"""Validate complete indexes and install one collection at a time."""
import argparse, ctypes, fcntl, json, os, sqlite3, sys
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from embedding import MODEL, libzim, sqlite_id, np
from clustered import candidates
from scripts.vectors import sources

def validate(folder, source):
    s=json.loads((folder/'state.json').read_text())
    n=s['count']
    if source.suffix=='.zim':
        archive=libzim.reader.Archive(str(source))
        uid,total=str(archive.uuid),archive.entry_count
    else:
        uid=sqlite_id(source)
        with sqlite3.connect(source.resolve().as_uri()+'?mode=ro',uri=True) as db:
            total=db.execute('select coalesce(max(rowid),0) from passages').fetchone()[0]
    if (s['source'],s['model'],s['uid'],s['cursor'],s['total'])!=(source.name,MODEL,uid,total,total) or n<=0:
        raise ValueError(f'Incomplete or stale index: {source.name}')
    practical=source.suffix=='.zim' and not source.name.startswith('wikipedia_')
    for name,width in [('vectors',384),('signs',48),('ids',8 if practical else 4)]:
        if (folder/name).stat().st_size!=n*width:raise ValueError(f'Invalid {folder/name}')
    if n>=100000:
        with (folder/'vectors').open('rb') as f:
            for row in (0,n//2,n-1):
                f.seek(row*384)
                q=np.fromfile(f,'i1',384).astype('f4')
                hits=candidates(folder,n,q)
                if hits is None or not len(hits) or row not in hits:
                    raise ValueError(f'Cluster lookup failed: {folder} row {row}')
    print('Validated',source.name,n,flush=True)
    return s

def install(folder,live,source):
    with (live.parent/('.'+live.name+'.lock')).open('a') as lock:
        fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
        backup=live.with_name('.'+live.name+'.previous')
        if backup.exists() and not live.exists():backup.rename(live)
        state=validate(folder,source)
        if live.exists():
            old=json.loads((live/'state.json').read_text())
            if old['uid']!=state['uid'] or old['count']>state['count']:
                raise ValueError('Refusing incompatible replacement')
            backup=live.with_name('.'+live.name+'.previous')
            if backup.exists():raise FileExistsError(backup)
            live.rename(backup)
            try:folder.rename(live)
            except BaseException:
                backup.rename(live)
                raise
            backup.rename(folder)
        else:folder.rename(live)
        print('Installed',live,flush=True)

if __name__=='__main__':
    ap=argparse.ArgumentParser()
    ap.add_argument('root',type=Path)
    ap.add_argument('--stage',type=Path)
    ap.add_argument('--only',default='')
    args=ap.parse_args()
    items=[src for src in sources(args.root) if src.name.startswith(args.only)]
    if not items:ap.error('No matching collections')
    for src in items:
        live=args.root/'Vectors'/src.name
        if args.stage:install(args.stage/'Vectors'/src.name,live,src)
        else:validate(live,src)
