"""Offline geographic shortlist followed by BGE and name matching."""
import json, sys, math, sqlite3, re, hashlib, os
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parent))
from embedding import np, encoder, MODEL

def extra_places(root,lat,lon,query,branches,state,dx):
    # Literal matches avoid a second set of 384-byte vectors.
    if not re.fullmatch('[A-Z]{2}',state):return
    file=root/'Overture'/(state+'.sqlite')
    if not file.is_file():return
    db=sqlite3.connect(file.as_uri()+'?mode=ro',uri=True)
    try:
        db.execute('pragma trusted_schema=off')
        version=db.execute('select version from metadata').fetchone()
        if version not in ((1,),(2,)):return
        if version==(2,) and not (root/'Updates/stores.sqlite').exists():
            for name,x,y,title,a,b,osm in db.execute('''select r.name,r.lat,r.lon,p.name,p.lat/1e6,p.lon/1e6,f.osm
                    from retailer r join place p using(pid) left join feature f using(pid)
                    where r.lat between ? and ? and r.lon between ? and ?''',(lat-.4,lat+.4,lon-.5,lon+.5)):
                branches[name,x,y]=(title,a,b,osm)
        table='place' if version==(1,) else '(select p.*,f.osm from place p left join feature f using(pid) where id is not null)'
        identity='null' if version==(1,) else 'osm'
        cur=db.execute(f'''select name,address,city,?,lat/1e6,lon/1e6,category,{identity},null
            from {table} where lat between ? and ? and lon between ? and ?
            and (instr(lower(name),?) or replace(category,'_',' ')=? or (?='pharmacy' and category='pharmacy_and_drug_store'))''',
            (state,int((lat-.37)*1e6),int((lat+.37)*1e6),int((lon-dx)*1e6),int((lon+dx)*1e6),query,query,query))
        while rows:=cur.fetchmany(1024):
            yield rows,'Overture'
    except sqlite3.Error:
        yield None,False
    finally:db.close()

def candidates(root,lat,lon,query):
    branches={}
    dy=40/110
    dx=dy/max(.01,math.cos(math.radians(lat-dy if lat<0 else lat+dy)))
    area=json.loads((root/'Maps/region.json').read_text())
    keys=['stores','places']
    if area.get('nationwide'):
        keys.extend(k for k,(w,s,e,n) in zip(area['states'],area['boxes'])
                    if w-dx<=lon<=e+dx and s-dy<=lat<=n+dy)
    for state in keys[2:]:
        yield from extra_places(root,lat,lon,query,branches,state,dx)
    cells=[a*10000+(b+1800)%3600-1800 for a in range(math.floor((lat-dy)*10),math.floor((lat+dy)*10)+1)
           for b in range(math.floor((lon-dx)*10),math.floor((lon+dx)*10)+1)]
    for key in keys:
        national=key in ('stores','places')
        src=root/'US'/(key+'.sqlite') if national else root/'Maps'/key/'addresses.sqlite'
        index=root/'PlaceSearch'/(key+'.sqlite')
        refreshed=root/'Updates'/('business-'+key+'.sqlite')
        if not national and refreshed.is_file():index=refreshed
        if national and (root/'Updates'/src.name).exists():
            src=root/'Updates'/src.name
            index=root/'Updates'/('search-'+src.name)
        if not index.exists() or not src.exists() or index.stat().st_size==0:
            yield None,False
            continue
        db=sqlite3.connect(index.as_uri()+'?mode=ro',uri=True,timeout=3)
        try:
            with src.open('rb') as f:
                stamp=MODEL+':1:'+str(src.stat().st_size)+':'+hashlib.sha256(f.read(4096)).hexdigest()
            status=db.execute('select stamp,done from status').fetchone()
            if not status or status[0]!=stamp:
                yield None,False
                continue
            yield None,bool(status[1])
            identity='osm' if any(c[1]=='osm' for c in db.execute('pragma table_info(poi)')) else 'null'
            sql=f'select name,address,city,state,lat,lon,kind,{identity},vector from poi where cell in ('+','.join('?'*len(cells))+') order by id'
            cur=db.execute(sql,cells)
            source={'stores':'USDA','places':'GeoNames'}.get(key,'OpenStreetMap')
            while rows:=cur.fetchmany(2048):
                if key=='stores' and branches:
                    for i,(name,address,city,state,x,y,kind,osm,vector) in enumerate(rows):
                        if (name,x,y) in branches:
                            title,a,b,ref=branches[name,x,y]
                            rows[i]=(title,address,city,state,a,b,kind,ref,vector)
                yield rows,source
        finally:db.close()

def search(root,query,lat,lon):
    query=re.sub(r'^(?:(?:where can i|find|the|nearest|nearby|closest|a|place to|buy|get)\s+)+|\s+near me$','',query.lower().strip()).strip(' ?.!')
    if query=='pharmacies':query='pharmacy'
    if len(query)<2:return dict(results=[],partial=False)
    human=not re.search(r'\b(animal|pet|vet|veterinary)\b',query)
    emergency=human and bool(re.search(r'\b(emergency (medical|room|department|care|hospital)|er)\b',query))
    care=human and (emergency or bool(re.search(r'\b(hospital|medical|urgent care|clinic|healthcare)\b',query)))
    shopping=bool(re.search(r'\b(camping|hiking|outdoor|backpacking)\s+(gear|equipment|supplies|store|shop)|\b(tents?|sleeping bags?)\b',query))
    water=bool(re.search(r'\b(drinking water|potable water|water fountain)\b',query))
    # A specific name containing a category should outrank closer category-only hits.
    named=len(query.split())>1 and not (emergency or shopping or water or re.fullmatch(
        r'(?:(?:medical|health|urgent|community|general|public|regional|family|walk in|local) )+(?:clinic|hospital|care|center|facility)',query))
    partial=False
    hits=[]
    vector=None
    for rows,source in candidates(root,lat,lon,query):
        if rows is None:
            partial|=not source
            continue
        if source=='Overture':
            scores=[1.0]*len(rows)
        else:
            if vector is None:
                vector=encoder(2)([query])[0]
            matrix=np.frombuffer(b''.join(r[-1] for r in rows),dtype=np.int8).reshape(-1,384).astype('f')
            scores=(matrix@vector)/np.maximum(np.linalg.norm(matrix,axis=1),1)
        for (name,address,city,state,x,y,kind,osm,_),score in zip(rows,scores):
            text=name.lower()
            tags=kind.replace('_',' ').lower() if kind not in ('Landmark','landmark','Town','retailer') else ''
            desc=text+' '+tags
            exact=query in text or (query=='pharmacy' and kind in ('pharmacy','pharmacy_and_drug_store','amenity=pharmacy','healthcare=pharmacy'))
            if care:
                if re.search(r'animal|veterinar|\b(pet|pets|dog|cat|bird|vet|equine|canine|feline)\b|dedication|heliport|helipad|aeroway=|parking|garage|bus stop|museum|historical|cemetery|dental|gift shop|pharmacy|closed|hospitality',desc):continue
                if not re.search(r'\bhospital\b|emergency (room|department|center|medical center)|urgent care|medical center|clinic|healthcare',desc):continue
                if emergency and 'emergency=no' in desc:continue
                if emergency and not re.search(r'\bemergency (room|department|center|medical center)\b|emergency=yes',desc):continue
                if emergency and re.search(r'forensic|rehabilitation|psychiatric|behavioral|long term|cancer institute',desc):continue
                if 'urgent care' in query and 'urgent care' not in desc:continue
                if 'hospital' in query and 'hospital' not in desc:continue
            if shopping and not re.search(r'\b(rei|cabela.?s|bass pro shops|sportsman.?s warehouse|outdoor gear|sporting goods|camping world|outdoor outfitters|outdoor equipment|camping supplies|outdoor store)\b|shop=(outdoor|sports)',desc):continue
            if water and not re.search(r'drinking water|water fountain|potable water|water refill',desc):continue
            if not exact and score<(.54 if care or shopping or water else .66):continue
            h=math.sin(math.radians(x-lat)/2)**2+math.cos(math.radians(lat))*math.cos(math.radians(x))*math.sin(math.radians(y-lon)/2)**2
            meters=round(12742000*math.asin(math.sqrt(min(h,1))))
            if meters>40000:continue
            # Category checks remove false positives. Favor clear semantic
            # matches within the same distance band for descriptive queries.
            rank=meters if exact or care or shopping or water else meters+40000+90000*(1-float(score))
            if named and exact and text.startswith(query):rank-=40001
            hits.append((rank,dict(name=', '.join(filter(None,[name,address,city,state])),business=name if source!='GeoNames' or kind!='Town' else '',address=address,city=city,state=state,osm=osm,lat=x,lon=y,meters=meters,source="OpenStreetMap" if osm else source)))
    output=[]
    for _,row in sorted(hits,key=lambda pair:pair[0]):
        if any((row['osm'] and row['osm']==p['osm']) or math.hypot(row['lat']-p['lat'],row['lon']-p['lon'])<.0015 and row['name'].split(',')[0].lower()==p['name'].split(',')[0].lower() for p in output):continue
        output.append(row)
        if len(output)==128:break
    return dict(results=output,partial=partial)

if __name__=='__main__':
    req=json.load(sys.stdin)
    print(json.dumps(search(Path(os.environ.get('FIELD_ARCHIVES','runtime/archives')).resolve(),req['q'],*req['origin'])))
