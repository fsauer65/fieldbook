"""Page USDA SNAP-authorized retailer records and index searchable businesses."""
import os,sqlite3,sys,subprocess,json,re,unicodedata
from urllib.parse import urlencode
from pathlib import Path
from regions import CODES
if hasattr(os,'nice'):os.nice(16)
cache,out=map(Path,sys.argv[1:3])
cache=cache/'stores'
cache.mkdir(exist_ok=True,parents=True)
url='https://services1.arcgis.com/RLQu0rK7h4kbsBq5/arcgis/rest/services/snap_retailer_location_data/FeatureServer/0/query?'
def key(s):return ' '.join(re.findall('[a-z0-9]+',unicodedata.normalize('NFKD',s or '').encode('ascii','ignore').decode().lower()))
tmp=out/'stores.building'
tmp.unlink(missing_ok=True)
db=sqlite3.connect(tmp)
db.executescript('pragma cache_size=-2048;pragma temp_store=file;pragma journal_mode=off;create table stores(k text,name text,address text,city text,state text,zip text,lat real,lon real);')
last=0
while True:
    page=cache/(str(last)+'.json')
    if not page.exists():
        q=urlencode(dict(where=f'ObjectId>{last}',f='json',orderByFields='ObjectId ASC',returnGeometry='false',resultRecordCount=1000,outFields='ObjectId,Store_Name,Store_Street_Address,City,State,Zip_Code,Latitude,Longitude'))
        data=json.loads(subprocess.check_output([('curl.exe' if os.name=='nt' else '/usr/bin/curl'),'-q','-fsSL','--proto','=https','--retry','2','--connect-timeout','10','--max-filesize','5000000','--max-time','60',url+q]))
        if 'features' not in data:raise ValueError(data.get('error'))
        temp=page.with_suffix('.tmp')
        temp.write_text(json.dumps(data))
        temp.replace(page)
    data=json.loads(page.read_text())
    prev=last
    for entry in data['features']:
        a={k.lower():v for k,v in entry['attributes'].items()}
        if a['objectid']<=last:raise ValueError('Unordered retailer feed')
        last=a['objectid']
        if a['state'] not in CODES:continue
        try:lat,lon=float(a['latitude']),float(a['longitude'])
        except (ValueError,TypeError):continue
        if not 17<lat<73 or not 60<abs(lon)<=180:continue
        db.execute('insert into stores values(?,?,?,?,?,?,?,?)',(key(a['store_name']),a['store_name'],a['store_street_address'],a['city'],a['state'],str(a['zip_code']).zfill(5),lat,lon))
    print('records',db.total_changes,flush=True)
    if not data.get('exceededTransferLimit'):break
    if last<=prev:raise ValueError('Unexpected page order')
db.executescript('create index storesName on stores(k);create index storesZip on stores(zip,k);create index storesCity on stores(state,city collate nocase,k);')
count=db.execute('select count(*) from stores').fetchone()[0]
print(count)
if count<100000:raise ValueError('Incomplete retailer layer')
db.close()
tmp.replace(out/'stores.sqlite')
