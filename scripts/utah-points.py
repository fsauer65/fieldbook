"""Cache county-labelled statewide Utah UGRC features in stable object order."""
import concurrent.futures,json,sys,subprocess,os,gzip
from pathlib import Path
from urllib.parse import urlencode
os.nice(16)
root=Path(sys.argv[1])
root.mkdir(exist_ok=True,parents=True)
url='https://services1.arcgis.com/99lidPhWCzftIe9K/arcgis/rest/services/UtahAddressPoints/FeatureServer/0/query?'
def get(**opts):
    query=urlencode(dict(where='1=1',f='json',**opts))
    data=json.loads(subprocess.check_output(['curl','--compressed','-fsSL','--retry','4','--max-time','80',url+query]))
    if 'error' in data:raise ValueError(data['error'])
    return data
def page(offset):
    dest=root/(str(offset)+'.gz')
    if dest.exists():return
    rows=get(orderByFields='OBJECTID ASC',resultOffset=offset,resultRecordCount=2000,outFields='OBJECTID,AddNum,AddNumSuffix,PrefixDir,StreetName,StreetType,SuffixDir,City,ZipCode,CountyID,AddSource,LandmarkName',outSR=4326,returnGeometry='true')['features']
    if len(rows)!=min(2000,count-offset):raise ValueError('Utah address layer changed')
    tmp=dest.with_suffix('.tmp')
    tmp.write_bytes(gzip.compress(json.dumps(rows).encode(),compresslevel=1))
    tmp.replace(dest)
import fcntl
lock=(root/'.lock').open('a')
fcntl.flock(lock,fcntl.LOCK_EX)
if not (root/'complete').exists():
    count=get(returnCountOnly='true')['count']
    with concurrent.futures.ThreadPoolExecutor(3) as pool:
        for i,_ in enumerate(pool.map(page,range(0,count,2000)),1):
            if i%50==0:print(i*2000,count,flush=True)
    (root/'complete').write_text(str(count))
