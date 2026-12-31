"""Build offline map overlays and reference guides. Run with cache and Archives paths."""
import json,subprocess,urllib.parse,sys,os,hashlib
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parent))
cache=Path(sys.argv[1])
cache.mkdir(parents=True,exist_ok=True)
pad='https://services.arcgis.com/v01gqwM5QqNysAAi/arcgis/rest/services/Fee_Managers_PADUS/FeatureServer/0/query'
fws='https://services.arcgis.com/QVENGdaPbd4LUkLV/arcgis/rest/services/FWS_NWRS_HQ_HuntFishCentroids/FeatureServer/0/query'
def get(url,**params):
    url+='?'+urllib.parse.urlencode(params)
    file=cache/hashlib.sha256(url.encode()).hexdigest()
    if not file.exists():
        tmp=file.with_suffix('.tmp')
        subprocess.run(['curl','--compressed','-fsSL','--retry','3','--max-time','120',url,'-o',tmp],check=True)
        result=json.loads(tmp.read_bytes())
        if 'error' in result:raise ValueError(result['error'])
        tmp.replace(file)
    return json.loads(file.read_bytes())
def land():
    where="Own_Type IN ('FED','STAT','LOC','TERR') AND GIS_Acres>=1000"
    ids=sorted(get(pad,where=where,returnIdsOnly='true',f='json')['objectIds'])
    if len(ids)<5000:raise ValueError('Incomplete land inventory')
    from concurrent.futures import ThreadPoolExecutor
    def batch(start):
        group=ids[start:start+120]
        result=get(pad,objectIds=','.join(map(str,group)),outFields='OBJECTID,Own_Type,Unit_Nm,State_Nm,Pub_Access,Loc_Mang',outSR=4326,maxAllowableOffset=0.001,geometryPrecision=4,f='geojson')
        if sorted(i['properties']['OBJECTID'] for i in result['features'])!=group:raise ValueError('Missing land polygons')
        print('Outdoor maps · Public land',start,'of',len(ids),flush=True)
        return result['features']
    with ThreadPoolExecutor(2) as pool:
        for first in range(0,len(ids),480):
            for group in pool.map(batch,range(first,min(first+480,len(ids)),120)):yield from group
species={
 'Wildlife':{'Mule deer':'Odocoileus hemionus','White-tailed deer':'Odocoileus virginianus','Elk':'Cervus canadensis','Moose':'Alces alces','Pronghorn':'Antilocapra americana','Collared peccary':'Pecari tajacu','Wild boar':'Sus scrofa','Eastern gray squirrel':'Sciurus carolinensis','Eastern cottontail':'Sylvilagus floridanus','Wild turkey':'Meleagris gallopavo','Mallard':'Anas platyrhynchos','Gambel’s quail':'Callipepla gambelii','Ring-necked pheasant':'Phasianus colchicus','American black bear':'Ursus americanus','Mountain lion':'Puma concolor'},
 'Fishing':{'Rainbow trout':'Oncorhynchus mykiss','Brook trout':'Salvelinus fontinalis','Channel catfish':'Ictalurus punctatus','Bluegill':'Lepomis macrochirus','Walleye':'Sander vitreus','Northern pike':'Esox lucius','Smallmouth bass':'Micropterus dolomieu'},
 'Foraging':{'Common pawpaw':'Asimina triloba','Black walnut':'Juglans nigra','American persimmon':'Diospyros virginiana','American hazelnut':'Corylus americana','Pinyon pine':'Pinus edulis','Velvet mesquite':'Prosopis velutina','Engelmann prickly pear':'Opuntia engelmannii','Wild strawberry':'Fragaria virginiana','Lowbush blueberry':'Vaccinium angustifolium','American plum':'Prunus americana'}}
def all_species():
    from concurrent.futures import ThreadPoolExecutor
    with ThreadPoolExecutor(3) as pool:
        return [row for rows in pool.map(lambda kind:list(observations(kind)),species) for row in rows]
def observations(category):
    import math,time
    for kind,names in species.items():
        if kind!=category:continue
        for name,latin in names.items():
            match=get('https://api.gbif.org/v1/species/match',name=latin)
            if match.get('matchType')!='EXACT' or match.get('rank')!='SPECIES':
                print('check',latin,match.get('canonicalName'));continue
            key=match.get('acceptedUsageKey',match['usageKey'])
            year=datetime.date.today().year
            query=dict(taxonKey=key,country='US',license='CC0_1_0',hasCoordinate='true',hasGeospatialIssue='false',occurrenceStatus='PRESENT',year=f'1990,{year}')
            url='https://api.gbif.org/v1/occurrence/search'
            cells=set()
            sources=set()
            n=min(99900,get(url,limit=0,**query)['count'])
            for i in range(6):
                if n>10000:
                    result=get(url,limit=200,offset=0,**dict(query,year=f'{1990+6*i},{1995+6*i if i<5 else year}'))
                else:
                    result=get(url,limit=200,offset=round(max(0,n-200)*i/5),**query)
                for a in result['results']:
                    if not (a.get('license') or '').startswith(('http://creativecommons.org/publicdomain/zero/1.0/','https://creativecommons.org/publicdomain/zero/1.0/')):continue
                    if (a.get('coordinateUncertaintyInMeters') or 0)>25000 or a.get('basisOfRecord')=='FOSSIL_SPECIMEN':continue
                    cells.add((math.floor(a['decimalLatitude']*2)/2,math.floor(a['decimalLongitude']*2)/2))
                    sources.add(a['datasetKey'])
            print('Outdoor maps · Observations · '+name,flush=True)
            if cells:yield dict(kind=kind,name=name,latin=latin,key=key,cells=sorted(cells),sources=sorted(sources))

import sqlite3,datetime,re
from collections import defaultdict
FREQ='https://www.weather.gov/source/nwr/JS/ccl-data.js'
def radio():
    file=cache/'nwr.js'
    if not file.exists():
        tmp=file.with_suffix('.tmp')
        subprocess.run(['curl','-fsSL','--retry','3',FREQ,'-o',tmp],check=True)
        tmp.replace(file)
    # Parse the static JSON assignment, never execute remote JS.
    rows=json.JSONDecoder().raw_decode(file.read_text().split('=',1)[1].lstrip())[0]
    result=[]
    for x in rows:
        if not re.fullmatch(r'162\.(400|425|450|475|500|525|550)',x['freq']):continue
        if not x['lat'] or not x['lon']:continue
        result.append(dict(name=x['sitename']+' · '+x['callsign']+' · '+x['freq']+' MHz',
            pos=[float(x['lat']),float(x['lon'])],state=x['sitestate'],
            areas=sorted(set(c['county']+', '+c['st'] for c in x['counties']))))
    if len(result)<900:raise ValueError('Incomplete NWR directory')
    return result

def refuges():
    rows=get(fws,where='1=1',outFields='*',outSR=4326,f='geojson')
    if len(rows['features'])<500 or rows.get('properties',{}).get('exceededTransferLimit'):raise ValueError('Incomplete refuge directory')
    result=[]
    for f in rows['features']:
        a=f['properties']
        def flags(fields):return [v for k,v in fields.items() if a[k]=='yes']
        game=flags(dict(BigGame='Big game',SmallGame='Small game',Waterfowl='Waterfowl',MigratoryB='Migratory birds',UplandBird='Upland birds',Turkey='Turkey'))
        fish=flags(dict(Freshwater='Freshwater',TidalFishi='Tidal',Shellfishi='Shellfish'))
        if not fish and a['FishingOpe']=='yes':fish=['Fishing']
        if not game and not fish:continue
        result.append(dict(name=a['OrgName'],state=a['State'],pos=f['geometry']['coordinates'][::-1],
                           game=game,fish=fish,link=a['UrlStation']))
    return result

states=dict(row.split(' ',1) for row in 'AL Alabama|AK Alaska|AZ Arizona|AR Arkansas|CA California|CO Colorado|CT Connecticut|DE Delaware|DC District of Columbia|FL Florida|GA Georgia|HI Hawaii|ID Idaho|IL Illinois|IN Indiana|IA Iowa|KS Kansas|KY Kentucky|LA Louisiana|ME Maine|MD Maryland|MA Massachusetts|MI Michigan|MN Minnesota|MS Mississippi|MO Missouri|MT Montana|NE Nebraska|NV Nevada|NH New Hampshire|NJ New Jersey|NM New Mexico|NY New York|NC North Carolina|ND North Dakota|OH Ohio|OK Oklahoma|OR Oregon|PA Pennsylvania|RI Rhode Island|SC South Carolina|SD South Dakota|TN Tennessee|TX Texas|UT Utah|VT Vermont|VA Virginia|WA Washington|WV West Virginia|WI Wisconsin|WY Wyoming|PR Puerto Rico|VI US Virgin Islands|GU Guam'.split('|'))
def regional(sites,stations):
    groups=defaultdict(list)
    for site in sites:
        for state in site['state'].split('/'):
            text=[site['name']+' ('+site['state']+')']
            if site['game']:text.append('Hunting categories · '+', '.join(site['game']))
            if site['fish']:text.append('Fishing · '+', '.join(site['fish']))
            groups[state].append(' — '.join(text))
    for state,places in sorted(groups.items()):
        yield 'Hunting and fishing · '+states.get(state,state)+' ('+state+') · Wildlife refuges','U.S. Fish and Wildlife Service · National Hunting and Fishing Opportunities',[
         'Use Navigation → Outdoor maps to locate sites. Check current refuge rules, closures, seasons, permits, species and boundaries with the station and state before visiting. The listings are historical leads, not permission or current open areas.',*sorted(places)]
    groups.clear()
    for station in stations:
        for place in station['areas']:
            groups[place.split(', ')[-1]].append(place+' · '+station['name'])
    for state,places in sorted(groups.items()):
        yield 'Weather radio · '+states.get(state,state)+' ('+state+') · County frequencies','NOAA National Weather Service · NWR station directory',[
         'Use a weather radio or compatible VHF receiver. These are broadcast frequencies for listening. Reception depends on terrain, power and station availability. Test reception before travel.',*sorted(places)]

def polygons(folder):
    dest=folder/'land.sqlite'
    if dest.exists():return
    tmp=dest.with_suffix('.building')
    tmp.unlink(missing_ok=True)
    db=sqlite3.connect(tmp)
    db.execute('create table parcels(w,s,e,n,name,owner,access,rings)')
    missing=0
    for feature in land():
        a=feature['properties']
        geo=feature.get('geometry')
        if not geo:missing+=1;continue
        if geo['type'] not in ('Polygon','MultiPolygon'):raise ValueError(geo['type'])
        for poly in geo['coordinates'] if geo['type']=='MultiPolygon' else [geo['coordinates']]:
            if not poly or len(poly[0])<4:continue
            x,y=zip(*poly[0])
            if max(x)-min(x)>180:missing+=1;continue
            db.execute('insert into parcels values(?,?,?,?,?,?,?,?)',(min(x),min(y),max(x),max(y),
                a['Unit_Nm'] or a['Loc_Mang'] or 'Unnamed unit',a['Own_Type'],a['Pub_Access'],json.dumps(poly,separators=(',',':'))))
    db.executescript('create virtual table bounds using rtree(id,w,e,s,n);insert into bounds select rowid,w,e,s,n from parcels;')
    db.commit()
    print('Parts',db.execute('select count(*) from parcels').fetchone(), 'missing or wrap',missing)
    if db.execute('pragma quick_check').fetchone()!=('ok',):raise ValueError('Land index failed')
    db.close()
    tmp.replace(dest)

def main(root):
    from reference_records import records
    from wildlife_ranges import build_ranges
    folder=root
    folder.mkdir(exist_ok=True,parents=True)
    (root/'Reference').mkdir(exist_ok=True)
    sites=refuges()
    stations=radio()
    obs=all_species()
    if len(obs)!=sum(map(len,species.values())):raise ValueError('Review missing species')
    build_ranges(cache,folder,obs)
    data=dict(date=datetime.date.today().isoformat(),sites=sites,stations=stations,species=obs)
    print(len(sites),len(stations),len(obs))
    tmp=folder/'index.tmp'
    tmp.write_text(json.dumps(data,ensure_ascii=False))
    tmp.replace(folder/'index.json')
    records(root/'Reference','outdoors.regional',regional(sites,stations))
    for name,items in json.loads(Path(__file__).with_name('outdoor-guides.json').read_text()).items():
        records(root/'Reference',name+'.fieldnotes',items)
    polygons(folder)
if __name__=='__main__':main(Path(sys.argv[2]))

