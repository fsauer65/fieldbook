import {DatabaseSync} from 'node:sqlite'
import {existsSync} from 'node:fs'
import {join} from 'node:path'
import {businessLabel,norm} from './geocode.js'

// Read only the handful of matches returned to the user. Open per request
// so newly published state catalogs become available without restarting.
export function businessResults(rows,geo,root=process.env.FIELD_ARCHIVES||'runtime/archives'){
 const opened=new Map()
 try{
  return rows.map(row=>{
   const title=row.business||row.label
   if(!title||row.source!=='OpenStreetMap'||!/^[A-Z]{2}$/.test(row.state))return businessLabel(row,geo)
   const updated=join(root,'Updates','business-'+row.state+'.sqlite')
   const path=existsSync(updated)?updated:join(root,'Businesses',row.state+'.sqlite')
   if(!existsSync(path))return businessLabel(row,geo)
   if(!opened.has(path))opened.set(path,new DatabaseSync(path,{readOnly:true}))
   const db=opened.get(path)
   const matches=row.osm
    ?db.prepare('select * from business where osm=? and name=? and lat=? and lon=?').all(row.osm,title,row.lat,row.lon)
    :db.prepare('select * from business where lat=? and lon=? and name=? limit 2').all(row.lat,row.lon,title)
   if(matches.length!==1)return businessLabel(row,geo)
   const b=matches[0],info=JSON.parse(b.details)
   const address=b.address||row.address
   return businessLabel({...row,osm:b.osm,category:b.category,info,
    address:address&&info.unit?address+' #'+info.unit:address,
    city:b.city||row.city,zip:b.zip||row.zip},geo)
  })
 }finally{for(const db of opened.values())db.close()}
}

// Unlike Find Nearby, shopping needs every chain in range, including those
// beyond the top eight. Group all branches by chain, nearest first.
import {chainFor,branchKey} from './public/stores.js'
import {leg} from './public/route.js'
export function groceryStores(origin,miles,root=process.env.FIELD_ARCHIVES||'runtime/archives'){
 if(!Array.isArray(origin)||origin.length!==2||!origin.every(Number.isFinite)||Math.abs(origin[0])>90||Math.abs(origin[1])>180||
    !Number.isFinite(miles)||miles<=0)throw Error('Choose a position and a positive radius in miles.')
 const updated=join(root,'Updates','stores.sqlite')
 const path=existsSync(updated)?updated:join(root,'US','stores.sqlite')
 if(!existsSync(path))return {installed:false,results:[]}
 const db=new DatabaseSync(path,{readOnly:true,allowExtension:false})
 const groups=new Map()
 try{
  db.exec('PRAGMA trusted_schema=OFF')
  const dy=Math.min(180,miles*1609.344/110000)
  const query=db.prepare('SELECT name,address,city,state,lat,lon FROM stores WHERE lat BETWEEN ? AND ?')
  for(const row of query.iterate(origin[0]-dy,origin[0]+dy)){
   if(!Number.isFinite(row.lon))continue
   const distance=leg(origin,[row.lat,row.lon]).meters/1609.344
   if(distance>miles)continue
   const chain=chainFor(row.name)
   if(!chain)continue
   if(!groups.has(chain))groups.set(chain,new Map())
   const locations=groups.get(chain),key=branchKey(row)
   if(!locations.has(key)||locations.get(key).distance>distance)locations.set(key,{...row,chain,distance,key})
  }
  const byDistance=(a,b)=>a.distance-b.distance
  const results=Array.from(groups.values(),group=>{
   const locations=[...group.values()].sort(byDistance)
   return {...locations[0],locations}
  })
  return {installed:true,results:results.sort(byDistance)}
 }finally{db.close()}
}

// A pin stays exactly where it was dropped. Only supply a name if one
// business or landmark clearly wins over other nearby candidates.
export function matchWaypoint(point,rows){
 const candidates=rows.map(row=>{
  const name=row.kind==='retailer'?chainFor(row.name)||row.name:row.label
  return {...row,business:name,distance:leg(point,[row.lat,row.lon]).meters}
 }).filter(r=>r.business&&r.distance<=60).sort((a,b)=>a.distance-b.distance)
 const best=candidates[0]
 if(!best||best.distance>40)return
 const other=candidates.find(r=>r.business.toLowerCase()!==best.business.toLowerCase())
 if(other&&other.distance-best.distance<12)return
 return best
}

export function waypointName(point,geo,root=process.env.FIELD_ARCHIVES||'runtime/archives'){
 const rows=geo?.landmarks?.(point)||[]
 const updated=join(root,'Updates','search-stores.sqlite')
 const file=existsSync(join(root,'Updates','stores.sqlite'))?updated:join(root,'PlaceSearch','stores.sqlite')
 if(existsSync(file)){
  let db
  try{
   db=new DatabaseSync(file,{readOnly:true})
   const [lat,lon]=point,cells=[]
   const dx=.0006/Math.max(.01,Math.cos(lat*Math.PI/180))
   for(let a=Math.floor((lat-.0006)*10);a<=Math.floor((lat+.0006)*10);a++){
    for(let b=Math.floor((lon-dx)*10);b<=Math.floor((lon+dx)*10);b++)cells.push(a*10000+b)
   }
   const query=db.prepare('SELECT name,address,city,state,lat,lon,kind FROM poi WHERE cell IN ('+cells.map(()=>'?').join(',')+') AND lat BETWEEN ? AND ? AND lon BETWEEN ? AND ?')
   rows.push(...query.all(...cells,lat-.0006,lat+.0006,lon-dx,lon+dx))
  }catch{}finally{db?.close()}
 }
 const best=matchWaypoint(point,rows)
 if(best)return businessLabel(best,geo)
}

// Require an independent, unambiguous name and street address match.
export function storefrontPoint(pin,{name,address}={},geo,root){
 if(typeof address!=='string'||typeof name!=='string'||!name)return
 const street=norm(address.split(',')[0])
 if(!/^\d+ /.test(street))return
 try{
  const key=name.toLowerCase()
  const matches=geo.landmarks(pin).filter(p=>{
   const label=p.label.toLowerCase()
   return (label===key||label===key+' foods'&&chainFor(name))&&leg(pin,[p.lat,p.lon]).meters<=250
  })
  if(matches.length!==1)return
  const store=matches[0]
  const [record]=businessResults([{...store,business:store.label,source:'OpenStreetMap'}],null,root)
  if(record.address&&norm(record.address)===street)return [store.lat,store.lon]
 }catch{} // Optional business archive missing or being updated.
}
export function storefrontSide(path,place,geo,root){
 if(path.length<2)return
 const pin=path.at(-1),point=storefrontPoint(pin,place,geo,root)
 if(!point)return
 let i=path.length-2
 while(i>0&&leg(path[i],pin).meters<15)i--
 const road=leg(path[i],pin),building=leg(pin,point)
 const cross=building.meters*Math.sin((building.bearing-road.bearing)*Math.PI/180)
 if(road.meters>=5&&Math.abs(cross)>=Math.max(12,building.meters*.65))return cross>0?'right':'left'
}

const mapKinds={
 fuel:['amenity=fuel'],food:['amenity=restaurant','amenity=fast_food','amenity=food_court'],
 coffee:['amenity=cafe'],groceries:['shop=supermarket','shop=grocery','shop=convenience'],
 charging:['amenity=charging_station'],pharmacy:['amenity=pharmacy','healthcare=pharmacy'],
 hospital:['amenity=hospital','healthcare=hospital'],water:['amenity=drinking_water'],
 lodging:['tourism=hotel','tourism=motel','tourism=hostel'],camp:['tourism=camp_site','tourism=caravan_site'],
 toilets:['amenity=toilets'],repair:['shop=car_repair','shop=tyres']
}
const byTag=new Map(Object.entries(mapKinds).flatMap(([key,tags])=>tags.map(tag=>[tag,key])))

// Use indexed map cells and OSM tags. No embeddings or network needed.
export function mapPlaces(box,types,area,root=process.env.FIELD_ARCHIVES||'runtime/archives'){
 if(!Array.isArray(box)||box.length!==4||!box.every(Number.isFinite)||
    !Array.isArray(types)||types.length>byTag.size||!types.every(t=>Object.hasOwn(mapKinds,t)))throw Error('Invalid place filters.')
 const [w,s,e,n]=box
 if(w>=e||s>=n||w< -180||e>180||s< -90||n>90||e-w>.35||n-s>.35)throw Error('Zoom in to see places.')
 const cells=[],results=[],wanted=new Set(types),seen=new Set()
 for(let a=Math.floor(s*10);a<=Math.floor(n*10);a++)
  for(let b=Math.floor(w*10);b<=Math.floor(e*10);b++)cells.push(a*10000+b)
 let partial=false,covered=false
 for(const [i,state] of (area?.nationwide?area.states:['places']).entries()){
  if(area?.nationwide){
   const [west,south,east,north]=area.boxes[i]
   if(east<w||west>e||north<s||south>n)continue
  }
  const updated=join(root,'Updates','business-'+state+'.sqlite')
  const file=existsSync(updated)?updated:join(root,'PlaceSearch',state+'.sqlite')
  let db
  try{
   db=new DatabaseSync(file,{readOnly:true})
   const query=db.prepare('SELECT name,address,city,state,lat,lon,kind FROM poi WHERE cell IN ('+cells.map(()=>'?').join(',')+') AND lat BETWEEN ? AND ? AND lon BETWEEN ? AND ?')
   for(const row of query.iterate(...cells,s,n,w,e)){
    const type=row.kind?.split(' ').map(tag=>byTag.get(tag)).find(t=>wanted.has(t))
    if(!type)continue
    const key=[row.lat,row.lon,type].join(',')
    if(seen.has(key))continue
    seen.add(key)
    results.push({type,lat:row.lat,lon:row.lon,name:row.name,address:row.address,city:row.city,state:row.state})
   }
   covered=true
  }catch{partial=true}finally{db?.close()}
 }
 return {results,partial:partial||!covered}
}
