"""Read county-supplied records for configured detailed-map states only."""
import os,sys,sqlite3,json,zipfile,gzip,ctypes,time,itertools,subprocess
from pathlib import Path
from regions import selection
os.nice(16)
root,out=map(Path,sys.argv[1:3])
sys.path.insert(0,str(root/'geo'))
os.environ.update(OPENBLAS_NUM_THREADS='1',VECLIB_MAXIMUM_THREADS='1',GDAL_CACHEMAX='8')
import fiona
lib=ctypes.CDLL(None)
def pause():
    level=ctypes.c_int()
    size=ctypes.c_size_t(4)
    while not lib.sysctlbyname(b'kern.memorystatus_vm_pressure_level',ctypes.byref(level),ctypes.byref(size),None,0):
        if level.value==1 and os.getloadavg()[0]<5.5:return
        time.sleep(10)
def boundaries(state):
    with fiona.open('zip://'+str((root/'counties.zip').resolve())) as records:
        for r in records.filter(where="STATEFP = '"+state+"'"):
            yield r['properties']['GEOID'],r['properties']['NAME'],r.geometry
def clean(*fields):
    return ' '.join(str(x).strip() for x in fields if x is not None and str(x).strip())
def az(path):
    fields='county add_number addnum_pre addnum_suf st_premod st_predir st_pretyp st_presep st_name st_postyp st_posdir st_posmod post_comm inc_muni post_code state'.split()
    with fiona.open(str(next(path.glob('*.gdb'))),layer='AZ911_AddressPoints',include_fields=fields) as data:
        for entry in data:
            p=entry.properties
            if p['state']!='AZ' or p['addnum_pre'] or p['addnum_suf'] or not entry.geometry:continue
            x,y=entry.geometry.coordinates[:2]
            street=clean(*(p[k] for k in fields[4:12]))
            yield p['add_number'],street,p['post_comm'] or p['inc_muni'],p['post_code'],y,x,(p['county'] or '').removesuffix(' County')
def nm(path):
    import shapely
    from pyproj import Transformer
    polygons=[(name,shapely.geometry.shape(g)) for _,name,g in boundaries('35')]
    for _,geo in polygons:shapely.prepare(geo)
    with fiona.open(str(next(path.glob('*.shp'))),include_fields=['ADD_NUMBER','ADD_SUFFIX','STR_NAME_1','MSAG_COM','ZIPCODE']) as data:
        project=Transformer.from_crs(data.crs.to_wkt(),'EPSG:4326',always_xy=True)
        it=iter(data)
        while batch:=[e for e in itertools.islice(it,4096)]:
            items=[e for e in batch if e.geometry and not e.properties['ADD_SUFFIX']]
            if not items:continue
            xs,ys=project.transform(*zip(*(e.geometry.coordinates[:2] for e in items)))
            names=['']*len(xs)
            for name,geo in polygons:
                for i in shapely.contains_xy(geo,xs,ys).nonzero()[0]:names[i]=name
            for e,x,y,county in zip(items,xs,ys,names):
                a=e.properties
                yield a['ADD_NUMBER'],a['STR_NAME_1'],a['MSAG_COM'],a['ZIPCODE'],y,x,county
def ut():
    path=root/'UT-pages'
    if not (path/'complete').exists():
        subprocess.run([sys.executable,'-B','scripts/utah-points.py',str(path)],check=True)
    codes={code:name for code,name,_ in boundaries('49')}
    last=-1
    for offset in range(0,int((path/'complete').read_text()),2000):
        for row in json.loads(gzip.decompress((path/(str(offset)+'.gz')).read_bytes())):
            a=row['attributes']
            if last>=a['OBJECTID']:raise ValueError('Utah feed changed, refresh cache')
            last=a['OBJECTID']
            if not row.get('geometry') or a['AddNumSuffix']:continue
            yield a['AddNum'],clean(a['PrefixDir'],a['StreetName'],a['StreetType'],a['SuffixDir']),a['City'],a['ZipCode'],row['geometry']['y'],row['geometry']['x'],codes.get(str(a['CountyID']),str(a['CountyID'] or ''))
def rows(st):
    if st=='UT':yield from ut();return
    path=root/(st+'-extracted')
    if not path.is_dir():
        tmp=root/(st+'-partial')
        with zipfile.ZipFile(root/(st+'.zip')) as z:z.extractall(tmp)
        tmp.replace(path)
    yield from (az if st=='AZ' else nm)(path)
def run(st):
    dest=out/('detail-'+st+'.sqlite')
    if dest.exists():return
    pause()
    tmp=dest.with_suffix('.building')
    tmp.unlink(missing_ok=True)
    db=sqlite3.connect(tmp)
    db.executescript('pragma cache_size=-2048;pragma temp_store=file;pragma journal_mode=off;pragma synchronous=off;create table points(zip text,num integer,street text,city text,lat real,lon real,county text,derived integer);')
    local=sqlite3.connect((out/'places.sqlite').resolve().as_uri()+'?mode=ro',uri=True)
    towns=dict((name,z) for name,z in local.execute('select upper(city),min(zip) from zip where state=? group by upper(city) having count(distinct zip)=1',(st,)))
    count=0
    for i,(num,street,city,post,lat,lon,county) in enumerate(rows(st)):
        if i%5000==0:pause()
        if not str(num).strip().isdigit() or not street or not(30<lat<43 and -116<lon<-102):continue
        city=clean(city).upper()
        zipcode=str(post or '').strip()[:5]
        derived=int(not(zipcode.isdigit() and len(zipcode)==5))
        if derived:zipcode=towns.get(city,'')
        db.execute('insert into points values(?,?,?,?,?,?,?,?)',(zipcode,num,street,city,lat,lon,county or 'Unassigned',derived))
        count+=1
        if count%250000==0:print(st,count,flush=True)
    if count<100000:raise ValueError('Incomplete '+st)
    db.commit()
    db.executescript('create index postal on points(zip,num);create index town on points(city,num);')
    print(st,'final',count,db.execute('select count(distinct county) from points').fetchone(),flush=True)
    db.close()
    local.close()
    tmp.replace(dest)
if __name__=='__main__':
    for state in ('AZ','NM','UT'):
        if state in selection():run(state)
