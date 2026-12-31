"""Create a detailed offline vector map and place index. No remote tiles."""
import json,sys,os
from map_stage import building
os.environ.setdefault('OSMIUM_MAX_OUTPUT_QUEUE_SIZE','2')
from pathlib import Path
from map_workers import transform
levels={'motorway':0,'trunk':0,'primary':1,'secondary':2,'tertiary':3,'unclassified':4,'residential':4,'living_street':4,'service':5,'footway':5,'cycleway':5,'path':5,'track':5,'steps':5,'bridleway':5,'pedestrian':5,'road':5,'corridor':5}
places=['city','town','village','hamlet','suburb','neighbourhood','locality']

def road_label(tags):
    name=(tags.get('name') or '').strip()
    refs=list(dict.fromkeys(r.strip() for r in (tags.get('ref') or '').split(';') if r.strip()))
    key=lambda s:''.join(c for c in s.casefold() if c.isalnum())
    refs=[r for r in refs if key(r)!=key(name)]
    ref=' / '.join(refs)
    return f'{name} ({ref})' if name and ref else name or ref

def area_kind(tags):
    if tags.get('natural')=='water' or tags.get('waterway')=='riverbank' or tags.get('landuse')=='reservoir':return 'water'
    if tags.get('leisure') in ('park','garden','nature_reserve') or tags.get('landuse')=='recreation_ground':return 'park'

    if tags.get('natural')=='wood' or tags.get('landuse')=='forest':return 'wood'
    if tags.get('natural')=='wetland':return 'wetland'
    if tags.get('landuse') in ('farmland','farmyard','orchard','vineyard','meadow'):return 'farm'
    if tags.get('amenity')=='parking':return 'parking'
    if tags.get('building') not in (None,'no','construction'):return 'building'

def road_style(t):
    result={}
    if t.get('bridge') not in (None,'no'):result['bridge']=1
    if t.get('tunnel') not in (None,'no'):result['tunnel']=1
    try:layer=int(t.get('layer','0'))
    except ValueError:layer=0
    if layer:result['layer']=max(-10,min(10,layer))
    one=t.get('oneway')
    if one in ('yes','true','1','-1') or (not one and (t.get('junction')=='roundabout' or t.get('highway')=='motorway')):
        result['one']=-1 if one=='-1' else 1
    if t.get('access') in ('private','no') or t.get('motor_vehicle') in ('private','no'):result['restricted']=1
    if t.get('surface') in ('unpaved','gravel','fine_gravel','dirt','earth','ground','mud','sand','compacted','grass','rock','pebblestone'):result['dirt']=1
    if t.get('service')=='parking_aisle':result['aisle']=1
    if t.get('highway') in ('path','footway','bridleway','track') and t.get('foot')!='no':result['trail']=1
    return json.dumps(result,separators=(',',':')) if result else None

def landmark(t):
    h=t.get('highway')
    if h=='motorway_junction':
        return 'exit',' · '.join(filter(None,['Exit '+t.get('ref',''),t.get('name') or t.get('exit_to')]))
    if t.get('railway') in ('level_crossing','crossing'):return 'crossing','Rail crossing'
    if t.get('natural')=='peak':
        return 'peak',' · '.join(filter(None,[t.get('name') or 'Peak',t['ele']+' m' if t.get('ele') else None]))
    if t.get('barrier') in ('gate','lift_gate','swing_gate','bollard','block','chain','cattle_grid','cycle_barrier','stile'):
        return 'obstacles',t['barrier'].replace('_',' ').capitalize()
    if h=='ford' or t.get('ford') not in (None,'no'):return 'obstacles','Ford'
    for key,values,group in (
        ('natural',('spring',),'sources'),('man_made',('water_well','water_tap'),'sources'),
        ('amenity',('drinking_water',),'sources'),('water',('reservoir',),'sources'),('landuse',('reservoir',),'sources'),
        ('amenity',('fire_station','police','emergency_shelter','ambulance_station'),'emergency'),
        ('emergency',('defibrillator','ambulance_station','assembly_point','phone','shelter'),'emergency'),
        ('highway',('trailhead',),'backcountry'),('tourism',('camp_site','alpine_hut','wilderness_hut'),'backcountry'),
        ('amenity',('shelter',),'backcountry')):
        if t.get(key) in values:
            label=t[key].replace('_',' ').capitalize()
            if t.get('shelter_type')=='emergency_shelter':return 'emergency','Emergency shelter'
            return group,label
    if t.get('drinking_water')=='yes':return 'sources','Drinking water'

def pedestrian_crossing(t,node):
    # Buttons on elevators, gates and vending machines do not imply a crossing.
    highway=t.get('highway')
    if t.get('crossing')=='no' or t.get('foot') in ('no','private') or t.get('railway') in ('crossing','level_crossing'):
        return False
    if not node and highway not in ('path','footway','pedestrian','cycleway'):return False
    explicit=highway=='crossing' or t.get('footway')=='crossing' or t.get('crossing') in ('traffic_signals','pelican','toucan','puffin')
    signal=t.get('crossing:signals')=='yes' or t.get('traffic_signals') in ('pedestrian_crossing','pedestrian')
    button=t.get('button_operated') in ('yes','only') or t.get('flashing_lights')=='button'
    return explicit or signal or (button and (highway=='traffic_signals' or bool(t.get('crossing'))))

def features(file):
    import osmium
    keys=('natural','waterway','landuse','leisure','building','amenity','emergency','tourism','water','man_made')
    fp=osmium.FileProcessor(file).with_locations(os.environ.get('FIELD_LOCATION_INDEX','sparse_mem_array'))
    fp.with_areas(osmium.filter.KeyFilter(*keys))
    fp.with_filter(osmium.filter.EntityFilter(osmium.osm.WAY|osmium.osm.AREA|osmium.osm.NODE)).with_filter(
        osmium.filter.KeyFilter('highway','crossing','crossing:signals','traffic_signals','footway','railway','barrier','ford','drinking_water',*keys))
    for obj in fp:
        t=dict(obj.tags)
        if obj.is_node():
            if not obj.location.valid():continue
            path=[(obj.location.lon,obj.location.lat)]
        elif obj.is_area():
            kind=area_kind(t)
            if not kind and not landmark(t):continue
            rings=[]
            for outer in obj.outer_rings():
                for ring in (outer,*obj.inner_rings(outer)):
                    rings.append([(n.lon,n.lat) for n in ring])
            if not rings:continue
            if kind:yield obj.id,None,kind,rings,None,None
            if obj.from_way():continue
            path=rings[0]
        else:
            path=[(n.lon,n.lat) for n in obj.nodes if n.location.valid()]
            if len(path)<2:continue
            highway=t.get('highway','')
            level=levels.get(highway.removesuffix('_link'))
            if level is not None and t.get('area')!='yes':
                kind='ramp' if highway.endswith('_link') else 'path' if highway in ('footway','cycleway','path','steps','bridleway','pedestrian','corridor') else None
                lanes=t.get('lanes','')
                lanes=int(lanes) if lanes.isdecimal() and len(lanes)<=2 and 0<int(lanes)<=16 else None
                yield obj.id,level,road_label(t),[path],lanes,kind,road_style(t)
            line=t.get('waterway')
            if t.get('railway') in ('rail','narrow_gauge','light_rail','tram'):line='rail'
            if line in ('rail','river','stream','canal','drain','ditch') and t.get('tunnel')!='culvert':
                yield obj.id,'feature',t.get('name',''),[path],None,line
        if not obj.is_area() and pedestrian_crossing(t,obj.is_node()):
            key=obj.id*3+(0 if obj.is_node() else 1)
            yield key,'feature','Pedestrian crossing',[path],None,'pedestrianCrossing'
        mark=landmark(t)
        if mark:
            kind,title=mark
            if kind not in ('exit','peak') and t.get('name'):title+=' · '+t['name']
            if kind=='sources' and (t.get('drinking_water')=='no' or (t.get('amenity')!='drinking_water' and t.get('drinking_water')!='yes')):
                title+=' · '+('Non-potable' if t.get('drinking_water')=='no' else 'Potability unknown')
            # Use a mapped node, never the middle of a reservoir.
            key=obj.id*3+(0 if obj.is_node() else 1 if obj.is_way() else 2)
            yield key,'feature',title,[[path[0]]],None,kind

def encode(rows):
    result=[]
    for oid,level,name,rings,lanes,kind,*style in rows:
        paths=[[(round(lon,5),round(lat,5)) for lon,lat in ring] for ring in rings]
        if not paths[0] or (len(paths[0])<2 and level!='feature'):continue
        x,y=zip(*(point for ring in paths for point in ring))
        path=json.dumps(paths if level is None else paths[0],separators=(',',':'))
        if level=='feature':
            data=(oid,kind,name,path)
            table='features'
        elif level is None:
            data=(oid,name,path)
            table='buildings' if name=='building' else 'areas'
        else:
            data=(oid,level,name,path,lanes,kind,style[0] if style else None)
            table='roads'
        result.append((table,data,(oid,min(x),max(x),min(y),max(y))))
    return result

def main():
    import osmium
    out=Path('runtime/map.sqlite')
    with building(out,sys.argv[1:]) as db:
        db.executescript("""
        PRAGMA journal_mode=OFF;
        PRAGMA synchronous=OFF;
        PRAGMA temp_store=FILE;
        CREATE TABLE places (id INTEGER PRIMARY KEY,name,region,lat,lon,level);
        CREATE TABLE roads(id INTEGER PRIMARY KEY,level,name,path,lanes,kind,style);
        CREATE TABLE buildings(id INTEGER PRIMARY KEY,kind,rings);
        CREATE VIRTUAL TABLE building_bounds USING rtree(id,minX,maxX,minY,maxY);
        CREATE TABLE features(id INTEGER PRIMARY KEY,source,kind,name,path,UNIQUE(source,kind));
        CREATE VIRTUAL TABLE feature_bounds USING rtree(id,minX,maxX,minY,maxY);
        CREATE TABLE areas(id INTEGER PRIMARY KEY,kind,rings);
        CREATE VIRTUAL TABLE area_bounds USING rtree(id,minX,maxX,minY,maxY);
        CREATE VIRTUAL TABLE bounds USING rtree(id,minX,maxX,minY,maxY);
        """)
        for file in sys.argv[1:]:
            region=Path(file).name.split('.')[0].replace('-',' ').title()
            print('Places',region,flush=True)
            for p in osmium.FileProcessor(file,osmium.osm.NODE).with_filter(osmium.filter.KeyFilter('place')):
                kind=p.tags.get('place')
                if kind in places and p.tags.get('name') and p.location.valid():
                    db.execute('insert or ignore into places values(?,?,?,?,?,?)',(p.id,p.tags['name'],region,p.location.lat,p.location.lon,places.index(kind)))
            db.commit()
            print('Roads',region,flush=True)
            for table,data,bounds in transform(encode,features(file),lambda row:sum(map(len,row[3]))):
                if table=='features':
                    row=db.execute('insert or ignore into features(source,kind,name,path) values(?,?,?,?)',data)
                    if row.rowcount:db.execute('insert into feature_bounds values(?,?,?,?,?)',(row.lastrowid,*bounds[1:]))
                elif table=='buildings':
                    db.execute('insert or ignore into buildings values(?,?,?)',data)
                    db.execute('insert or ignore into building_bounds values(?,?,?,?,?)',bounds)
                elif table=='areas':
                    db.execute('insert or ignore into areas values(?,?,?)',data)
                    db.execute('insert or ignore into area_bounds values(?,?,?,?,?)',bounds)
                else:
                    db.execute('insert or ignore into roads values(?,?,?,?,?,?,?)',data)
                    db.execute('insert or ignore into bounds values(?,?,?,?,?)',bounds)
            db.commit()
            print(db.execute('select count(*) from roads').fetchone(),flush=True)
        db.execute('create index levels on roads(level)')
        db.execute('create index names on places(name collate nocase)')
        db.commit()

if __name__=='__main__':main()
