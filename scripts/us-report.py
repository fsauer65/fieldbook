"""Publish coverage statistics after every state file and index has been checked."""
from pathlib import Path
import sys,sqlite3,json
from regions import CODES
folder=Path(sys.argv[1])
def count(file,table,index):
    path=folder/(file+'.sqlite')
    db=sqlite3.connect(path.resolve().as_uri()+'?mode=ro',uri=True)
    db.executescript("pragma cache_size=-1024;pragma mmap_size=0;")
    if not db.execute("select 1 from sqlite_master where type='index' and name=?",(index,)).fetchone():
        raise ValueError('Incomplete index '+str(path))
    total=db.execute('select count(*) from '+table).fetchone()[0]
    db.close()
    if not total:raise ValueError('Empty '+str(path))
    return total
stats={'census':'2025','nad':'24','retailers':count('stores','stores','storesZip'),'landmarks_and_towns':count('places','places','p1'),'zip_localities':count('places','zip','z1'),'states':{}}
for state in CODES:
    points='points-'+state
    stats['states'][state]={'ranges':count(state,'ranges','postal'),'points':count(points,'points','postal') if (folder/(points+'.sqlite')).is_file() else 0}
    detail='detail-'+state
    stats['states'][state]['detail']=count(detail,'points','town') if (folder/(detail+'.sqlite')).exists() else 0
for k in ('ranges','points','detail'):
    stats[k]=sum(r[k] for r in stats['states'].values())
    print(k,stats[k])
if stats['points']<50000000:raise ValueError('NAD import is incomplete')
(folder/'coverage.json').write_text(json.dumps(stats,indent=2)+'\n')
