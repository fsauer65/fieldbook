import {DatabaseSync} from 'node:sqlite'
import {existsSync} from 'node:fs'
import {join} from 'node:path'
import {businessLabel,norm} from './geocode.js'

// Read only the handful of matches returned to the user. Open per request
// so newly published state catalogs become available without restarting.
export function businessResults(rows,geo,root=process.env.FIELD_ARCHIVES||'runtime/archives'){
 const opened=new Map()
 try{
  const enriched=rows.map(row=>{
   const title=row.business||row.label
   if(!title||row.source!=='OpenStreetMap'||!/^[A-Z]{2}$/.test(row.state))return businessLabel(row,geo)
   const updated=join(root,'Updates','business-'+row.state+'.sqlite')
   const path=existsSync(updated)?updated:join(root,'Businesses',row.state+'.sqlite')
   const merged=!existsSync(updated)&&geo?.extra?.details(row)
   if(merged){
    const info=JSON.parse(merged.details||'{}'),address=merged.address||row.address
    return businessLabel({...row,business:merged.name,osm:merged.osm,category:merged.category,info,
     address:address&&info.unit?address+' #'+info.unit:address,city:merged.city||row.city,zip:merged.zip||row.zip},geo)
   }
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
  return mergeBusinesses(enriched,geo)
 }finally{for(const db of opened.values())db.close()}
}

// One branch can have a building centroid, a storefront pin and a retailer
// record. Never collapse tenants simply because they share a building.
export function branchName(row){
 let name=row.business||(row.kind==='landmark'?row.label:'')
 if(row.source?.startsWith('USDA'))name=name?.replace(/\s+\d{3,}$/,'')
 return name?.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase()
  .replace(/\s+#\s*\d+$/,'').replace(/\s+coffee (?:company|co\.?)$/,'').replace(/[^\p{L}\p{N}]/gu,'')
}
function branchStreet(row){
 const [street,unit]=(row.address||'').split(/\s*(?:#|\b(?:suite|ste|unit)\s+)\s*/i)
 return {street:norm(street.split(',')[0]),unit:norm(unit?.split(',')[0]||row.info?.unit||'')}
}

export function sameBranch(a,b,near=120){
 if(a.state&&b.state&&a.state!==b.state)return false
 const meters=leg([a.lat,a.lon],[b.lat,b.lon]).meters
 const left=branchStreet(a),right=branchStreet(b)
 if(left.unit&&right.unit&&left.unit!==right.unit)return false
 // A shopping center's address pin may be across a large parking lot.
 if(/^\d/.test(left.street)&&/^\d/.test(right.street)){
  return left.street===right.street&&meters<=350
 }
 return meters<=near
}

// For a store-name lookup, omit its own in-store counters. A more specific
// query or a street-address lookup still returns the individual departments.
export function placeMatches(rows,query){
 const term=norm(query.split(',')[0].trim())
 if(!term||/^\d/.test(term))return rows
 return rows.filter(row=>{
  if(!row.business)return true
  const name=norm(row.business)
  const parent=name.replace(/ (pharmacy|bakery|deli|floral|vision center|garden center|photo center)$/,'')
  if(parent===name||!parent.startsWith(term))return true
  return !rows.some(r=>r.business&&norm(r.business)===parent&&sameBranch(row,r,35))
 })
}

// Autocomplete combines the map's town index with geocoder results. Keep
// nearby businesses ahead of distant towns even while typing a partial name.
export function placeSuggestions(q,origin,geo,region,limit){
 const city=(q.split(',')[1]||'').trim().replace(/ [a-z]{2}( \d{5})?$/i,'')
 const results=geo?.search(q,city?region?.places(city):[],origin,limit)||[]
 const rows=placeMatches(businessResults(results,geo),q)
 const term=q.trim().toLowerCase()
 if(/^\d/.test(term))return rows
 if(q.includes(',')){
  const name=term.split(',')[0].trim()
  const match=r=>r.kind==='Town'&&r.k===name
  return [...rows.filter(match),...rows.filter(r=>!match(r))]
 }
 const towns=rows.filter(r=>r.kind==='Town')
 const mapped=(region?.places(q)||[]).slice(0,4)
 if(!mapped.length&&!towns.length)return rows
 const choices=[...mapped]
 for(const town of towns){
  const i=choices.findIndex(t=>(t.k||t.name.toLowerCase())===town.k&&
   Math.abs(t.lat-town.lat)+Math.abs(t.lon-town.lon)<.03)
  if(i<0)choices.push(town)
  else if(town.k===term)choices[i]=town
 }
 const exact=t=>(t.k||t.name.toLowerCase())===term
 const meters=r=>origin?leg(origin,[r.lat,r.lon]).meters:0
 const local=r=>meters(r)<=40000
 const others=rows.filter(r=>r.kind!=='Town')
 const nearby=origin?others.filter(r=>r.business&&local(r)):[]
 const first=t=>exact(t)&&(!nearby.length||local(t))
 choices.sort((a,b)=>meters(a)-meters(b))
 return [...choices.filter(first),...nearby,...choices.filter(t=>!first(t)),...others.filter(r=>!nearby.includes(r))]
}

// Voice routing has no result picker. Use the same deduplicated local index
// as typed destinations, but never pick a town, prefix or semantic neighbor.
function namedCandidates(q,origin,nearest,geo){
 const key=branchName({business:q})
 if(!key||key.length<3)return {message:'Say the full business name'}
 const queries=new Set([q,key])
 // Whisper may omit a possessive apostrophe or split a single-word brand.
 if(/^[a-z]{4,}s$/.test(q))queries.add(q.slice(0,-1)+' s')
 const matches=[]
 for(const query of queries){
  for(const row of placeSuggestions(query,origin,geo,null,128)){
   if(!row.business||branchName(row)!==key)continue
   const meters=leg(origin,[row.lat,row.lon]).meters
   if(meters<=40000)matches.push({...row,meters})
  }
 }
 matches.sort((a,b)=>a.meters-b.meters)
 const first=matches[0]
 if(!first)return {message:'No nearby offline match for '+q}
 if(!nearest&&matches.some(row=>!sameBranch(first,row)))return {message:'Several matches. Say “take me to the nearest '+q+'”'}
 return {results:mergeBusinesses(matches,geo).slice(0,128)}
}

export function mergeBusinesses(rows,geo){
 const out=[],byName=new Map(),byOsm=new Map()
 for(const row of rows){
  const key=branchName(row)
  if(!key){out.push(row);continue}
  if(!byName.has(key))byName.set(key,[])
  const group=byName.get(key)
  const index=(row.osm?byOsm.get(row.osm):undefined)??group.find(i=>sameBranch(out[i],row))
  if(row.osm)byOsm.set(row.osm,index??out.length)
  if(index===undefined){group.push(out.length);out.push(row);continue}
  const previous=out[index]
  // Keep the first result's position in the ranking, favor a mapped
  // storefront for routing and fill missing address fields from its peer.
  const rank=r=>Number(!!r.osm)*4+Number(!!r.address)*2+Number(r.source==='OpenStreetMap')
  const [pin,other]=rank(row)>rank(previous)?[row,previous]:[previous,row]
  const merged={...pin}
  for(const field of ['business','address','city','state','zip','info','category','driveThrough']){
   if(!merged[field]&&other[field])merged[field]=other[field]
  }
  if(other.atmConfirmed&&(!merged.atmConfirmed||!other.atmInferred)){
   merged.atmConfirmed=true
   merged.atmInferred=other.atmInferred
  }
  out[index]=businessLabel(merged,geo)
 }
 return out
}

// Unlike Find Nearby, shopping needs every chain in range, including those
// beyond the top eight. Group all branches by chain, nearest first.
import {chainFor,branchKey} from './public/stores.js'
import {leg} from './public/route.js'
export function groceryStores(origin,miles,root=process.env.FIELD_ARCHIVES||'runtime/archives',extra){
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
  function* branches(){
   const dx=dy/Math.max(.001,Math.cos(Math.min(90,Math.abs(origin[0])+dy)*Math.PI/180))
   const merged=!existsSync(updated)&&extra?.branches?.([origin[1]-dx,origin[0]-dy,origin[1]+dx,origin[0]+dy])
   for(const row of query.iterate(origin[0]-dy,origin[0]+dy)){
    if(!merged||!merged.has(row.state))yield row
   }
   if(merged)for(const rows of merged.values())yield* rows
  }
  for(const row of branches()){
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

export function waypointName(point,geo,root=process.env.FIELD_ARCHIVES||'runtime/archives',extra){
 const rows=geo?.landmarks?.(point)||[]
 if(extra)rows.push(...extra.landmarks(point))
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
   rows.push(...query.all(...cells,lat-.0006,lat+.0006,lon-dx,lon+dx).filter(r=>!extra?.covers?.(r.state)||existsSync(updated)))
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
 hospital:['amenity=hospital','healthcare=hospital','healthcare=emergency_ward','healthcare=emergency_department'],water:['amenity=drinking_water'],
 lodging:['tourism=hotel','tourism=motel','tourism=hostel'],camp:['tourism=camp_site','tourism=caravan_site'],
 atm:['amenity=atm','amenity=bank','amenity=credit_union','office=credit_union','atm=yes'],toilets:['amenity=toilets'],repair:['shop=car_repair','shop=tyres']
}
const byTag=new Map(Object.entries(mapKinds).flatMap(([key,tags])=>tags.map(tag=>[tag,key])))

const cryptoKiosk=/bitcoin|crypto|coinflip|coin cloud|coinstar|\bbtc\b/i
export function cashInfo(name,tags){
 if(cryptoKiosk.test(name)||/\batm=(no|false|0)\b/.test(tags))return null
 const machine=/\bamenity=atm\b/.test(tags)
 const explicit=machine||/\batm=yes\b/.test(tags)||/\batm\b/i.test(name)
 const driveThrough=/\bdrive_through=yes\b/.test(tags)?(machine?'atm':'branch'):undefined
 if(!explicit&&/\b(mortgage|investments?|wealth management)\b/i.test(name))return null
 return {atmConfirmed:explicit||!!driveThrough,atmInferred:!explicit&&!!driveThrough,driveThrough}
}

const destinationTypes=new Map(Object.entries({
 hospital:['hospital','general hospital'],
 er:['emergency room','emergency department','hospital emergency room','hospital emergency department','er','e r'],
 pharmacy:['pharmacy','drugstore','drug store'],coffee:['coffee shop','coffeehouse','cafe'],
 food:['restaurant'],groceries:['grocery store','supermarket'],toilets:['restroom','bathroom','public toilet'],
 lodging:['hotel','motel'],camp:['campground','campsite'],repair:['auto repair shop','mechanic'],
 charging:['charging station','ev charger','ev charging station'],water:['drinking water','water fountain'],
 fuel:['gas station','fuel station','petrol station','gas','fuel'],atm:['atm','a t m','cash machine','cashpoint']
}).flatMap(([type,names])=>names.map(name=>[name,type])))

export async function destinationCandidates(q,origin,nearest,geo,area,lookup,confirmed=true){
 const type=destinationTypes.get(q.replace(/^(?:the|an?) /,''))
 if(!type)return namedCandidates(q,origin,nearest,geo)
 const data=await nearbyCategory(origin,area,lookup,type,128,confirmed)
 if(!data.results.length)data.message=type==='er'?'No emergency department identified in nearby offline maps':'No nearby mapped '+q
 return data
}

export async function mapDestination(q,origin,nearest,geo,area,lookup,rank){
 const data=await destinationCandidates(q,origin,nearest,geo,area,lookup)
 if(data.message)return {message:data.message}
 const [row]=await rank(origin,data.results)
 if(!row)return {message:'No reachable route to '+q}
 return {destination:{name:row.business||q,address:row.streetLine||[row.address,row.city,row.state].filter(Boolean).join(', '),lat:row.lat,lon:row.lon}}
}

export async function rankStores(origin,data,rank){
 const groups=new Map()
 for(const row of await rank(origin,data.results.flatMap(group=>group.locations))){
  if(!groups.has(row.chain))groups.set(row.chain,{...row,locations:[]})
  groups.get(row.chain).locations.push(row)
 }
 return {...data,results:[...groups.values()]}
}

// A directory category alone can include offices, vendors and outpatient
// facilities. Require mapped facility tags for automatic medical routing.
function medicalFacility(name,tags){
 const hospital=/\b(?:amenity|healthcare)=hospital\b/.test(tags)
 const department=/\bhealthcare=emergency_(?:ward|department)\b/.test(tags)
 if(!hospital&&!department)return
 if(/animal|veterinar|\b(pet|vet|equine|dental|rehab|rehabilitation|psychiatric|psychiatry|behavioral|hospice|outpatient|closed|parking|heliport|helipad)\b/i.test(name+' '+tags))return
 const emergency=!/\bemergency=no\b/.test(tags)&&(department||/\bemergency=yes\b/.test(tags)||/\bemergency (room|department)\b/i.test(name))
 return {hospital,emergency}
}

// Use the same merged markers and confidence rules as the map. Start small
// in cities, and tile larger searches to stay within the map query bounds.
export function nearbyATMs(origin,area,lookup){
 return nearbyCategory(origin,area,lookup,'atm',128,false)
}
async function nearbyCategory([lat,lon],area,lookup,type,limit,confirmed=true){
 const category=type==='er'?'hospital':type
 for(const radius of [5000,40000]){
  const dy=radius/110000,dx=dy/Math.max(.25,Math.cos((Math.abs(lat)+dy)*Math.PI/180))
  const results=new Map()
  let partial=false
  for(let s=Math.max(-90,lat-dy);s<Math.min(90,lat+dy);s+=.34){
   for(let w=Math.max(-180,lon-dx);w<Math.min(180,lon+dx);w+=.34){
    const box=[w,s,Math.min(w+.34,lon+dx,180),Math.min(s+.34,lat+dy,90)]
    // Let navigation and GPS requests run between tiles.
    await new Promise(resolve=>setImmediate(resolve))
    const data=lookup(box,[category],area)
    partial||=data.partial
    for(const row of data.results){
     if(type==='er'&&!row.facility?.emergency)continue
     if(type==='hospital'&&!row.facility?.hospital)continue
     if(type==='pharmacy'&&!row.mappedPharmacy)continue
     if(type==='atm'&&confirmed&&!row.atmConfirmed)continue
     const meters=Math.round(leg([lat,lon],[row.lat,row.lon]).meters)
     if(meters<=radius)results.set(row.osm||[row.name,row.lat,row.lon].join(','),{
      ...row,business:row.name,meters,source:row.source||'OpenStreetMap'})
    }
   }
  }
  if(results.size>=limit||radius===40000)return {results:[...results.values()].sort((a,b)=>a.meters-b.meters).slice(0,limit),partial}
 }
}

// Use indexed map cells and OSM tags. No embeddings or network needed.
export function mapPlaces(box,types,area,root=process.env.FIELD_ARCHIVES||'runtime/archives'){
 if(!Array.isArray(box)||box.length!==4||!box.every(Number.isFinite)||
    !Array.isArray(types)||types.length>byTag.size||!types.every(t=>Object.hasOwn(mapKinds,t)))throw Error('Invalid place filters.')
 const [w,s,e,n]=box
 if(w>=e||s>=n||w< -180||e>180||s< -90||n>90||e-w>.35||n-s>.35)throw Error('Zoom in to see places.')
 const cells=[],results=[],wanted=new Set(types),seen=new Map()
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
   const osm=db.prepare('PRAGMA table_info(poi)').all().some(c=>c.name==='osm')?'osm':'NULL AS osm'
   const query=db.prepare('SELECT name,address,city,state,lat,lon,kind,'+osm+' FROM poi WHERE cell IN ('+cells.map(()=>'?').join(',')+') AND lat BETWEEN ? AND ? AND lon BETWEEN ? AND ?')
   for(const row of query.iterate(...cells,s,n,w,e)){
    const type=row.kind?.split(' ').map(tag=>byTag.get(tag)).find(t=>wanted.has(t))
    if(!type)continue
    const info=type==='atm'?cashInfo(row.name,row.kind):
     type==='hospital'?{facility:medicalFacility(row.name,row.kind)}:
     type==='pharmacy'?{mappedPharmacy:true}:{}
    if(!info)continue
    const key=[row.lat,row.lon,type].join(',')
    const place={type,osm:row.osm,lat:row.lat,lon:row.lon,name:row.name,address:row.address,city:row.city,state:row.state,...info}
    const prior=seen.get(key)
    if(prior){
     if(info.atmConfirmed&&(!prior.atmConfirmed||prior.atmInferred&&!info.atmInferred))Object.assign(prior,place)
     continue
    }
    seen.set(key,place)
    results.push(place)
   }
   covered=true
  }catch{partial=true}finally{db?.close()}
 }
 return {results,partial:partial||!covered}
}

// Search only the upcoming leg. Project onto segments so sparse highway
// geometry works as well as a city street with a vertex at every corner.
export function fuelCandidates({origin,path,covered,end,remaining},area,lookup=mapPlaces,type='fuel'){
 const [lat,lon]=origin,scale=111195*Math.cos(lat*Math.PI/180)
 const segments=[]
 let x=0,y=0,distance=0,w=0,e=0,s=0,n=0
 const side=type==='atm'?1609:805,reach=Math.min(16093,.349*scale-2*side)
 for(let i=Math.floor(covered)+1;i<=end&&distance<reach;i++){
  const dx=(path[i][1]-lon)*scale-x,dy=(path[i][0]-lat)*111195-y
  const length=Math.hypot(dx,dy)
  if(!length)continue
  const span=Math.min(length,reach-distance)
  segments.push({x,y,distance,ux:dx/length,uy:dy/length,span})
  x+=dx*span/length;y+=dy*span/length;distance+=span
  w=Math.min(w,x);e=Math.max(e,x);s=Math.min(s,y);n=Math.max(n,y)
 }
 if(!segments.length)return []
 const box=[lon+(w-side)/scale,lat+(s-side)/111195,lon+(e+side)/scale,lat+(n+side)/111195]
 const candidates=[]
 for(const row of lookup(box,[type],area).results){
  // Unconfirmed branches can be selected manually, never by an automatic detour.
  if(type==='atm'&&(row.atmConfirmed===false||cryptoKiosk.test(row.name)))continue
  const a=(row.lon-lon)*scale,b=(row.lat-lat)*111195
  const scheduled=remaining.findIndex(([u,v])=>Math.hypot((v-row.lon)*scale,(u-row.lat)*111195)<35)
  if(scheduled===0)throw Error(type==='atm'?'An ATM is already at the next stop.':'A gas station is already the next stop.')
  if(scheduled>0)continue
  let best=Infinity,along=0
  for(const seg of segments){
   const dx=a-seg.x,dy=b-seg.y
   const t=Math.min(seg.span,Math.max(0,dx*seg.ux+dy*seg.uy))
   const offset=Math.hypot(dx-t*seg.ux,dy-t*seg.uy)
   if(offset<best){best=offset;along=seg.distance+t}
  }
  // An ATM inside a shopping center can lie just beyond the snapped
  // parking entrance. Let the road-distance check decide on that detour.
  const atEnd=type==='atm'&&along===distance&&distance<reach&&best<=350
  if(best<=side&&along>0&&(along<distance||atEnd))candidates.push({row,score:along+2*best,direct:Math.hypot(a,b)})
 }
 return candidates.sort((a,b)=>a.score-b.score)
}

// Compare driving time to the stop, retaining the detour limit. A station on
// the opposite carriageway may require driving miles to the next exit.
export async function planFuelStop(context,options,candidates,plan,type='fuel'){
 const {origin,remaining,meters}=context
 if(remaining.length>8)throw Error('Route full. Remove a stop before adding another stop.')
 const tail=options.places?.slice(-remaining.length)||remaining.map(()=>null)
 let best
 for(const {row} of candidates.slice(0,8)){
  const points=[origin,[row.lat,row.lon],...remaining]
  const places=[null,{name:row.name||(type==='atm'?'ATM':'Gas station'),address:row.address},...tail]
  let result
  try{result=await plan({...options,points,places})}catch{continue}
  const extra=result.km*1000-meters
  if(result.snaps[0]>40||result.snaps[1]>120||extra>3219)continue
  let drive=0
  for(const step of result.steps){
   if(step.arrival)break
   drive+=step.seconds
  }
  if(!Number.isFinite(drive))continue
  if(!best||drive<best.drive||drive===best.drive&&extra<best.extra)best={result,points,places,station:row,drive,extra}
 }
 if(!best)throw Error(type==='atm'?'No nearby ATM confirmed ahead. Check banks in Places. Route unchanged.':'No nearby gas stop found ahead. Route unchanged.')
 return best
}
