// Optional state directories. The runtime only reads a local SQLite file.
import {existsSync,readFileSync,readdirSync} from 'node:fs'
import {join} from 'node:path'
import {DatabaseSync} from 'node:sqlite'
import {leg} from './public/route.js'
import {branchName,cashInfo,mergeBusinesses,placeMatches,sameBranch} from './business.js'
import {nearestMatches} from './nationwide.js'
import {norm} from './geocode.js'

const source='Overture'
const legacyFields="name as business,name as label,address,city,zip,category,lat/1e6 lat,lon/1e6 lon,'AZ' state,'AZ' region,'landmark' kind,'Overture' source"
const overlay=new Map(Object.entries({
 atm:'atm',bank:'atm',credit_union:'atm',bank_or_credit_union:'atm',restaurant:'food',coffee_shop:'coffee',gas_station:'fuel',convenience_store:'groceries',
 ev_charging_station:'charging',pharmacy_and_drug_store:'pharmacy',hospital:'hospital',
 general_hospital:'hospital',campground:'camp',hotel:'lodging',motel:'lodging'
}))
const distance=(p,r)=>leg(p,[r.lat,r.lon]).meters
function cells([w,s,e,n],bucket=Math.trunc){
 const keys=[]
 for(let y=bucket(s*100);y<=bucket(n*100);y++)
  for(let x=bucket(w*100);x<=bucket(e*100);x++)keys.push(y*100000+x)
 return keys
}
function unique(rows){
 const out=[]
 for(const row of mergeBusinesses(rows)){
  if(row.business||row.kind==='landmark'){out.push(row);continue}
  const key=norm(row.business||row.label||'')
  if(out.some(p=>!p.business&&p.kind===row.kind&&norm(p.label||'')===key&&distance([p.lat,p.lon],row)<15))continue
  out.push(row)
 }
 return out
}

const intersects=([w,s,e,n],[left,bottom,right,top])=>e>=left&&w<=right&&n>=bottom&&s<=top
export function overture(root=process.env.FIELD_ARCHIVES||'runtime/archives'){
 const dir=join(root,'Overture')
 if(!existsSync(dir))return
 const bounds=new Map(),opened=new Map()
 let region
 try{region=JSON.parse(readFileSync(join(root,'Maps','region.json'),'utf8'))}catch{}
 for(const file of readdirSync(dir)){
  if(!/^[A-Z]{2}\.sqlite$/.test(file))continue
  const state=file.slice(0,2),i=region?.states?.indexOf(state)
  bounds.set(state,region?.boxes?.[i]||(state==='AZ'?[-114.83,31.30,-109.03,37.01]:[-180,-90,180,90]))
 }
 if(!bounds.size)return
 function get(state){
  if(!bounds.has(state))return
  if(!opened.has(state)){
   if(opened.size>=8){
    const oldest=opened.keys().next().value
    opened.get(oldest)?.close()
    opened.delete(oldest)
   }
   opened.set(state,shard(join(dir,state+'.sqlite'),state))
  }
  return opened.get(state)
 }
 function states(box){
  return [...bounds].filter(([,b])=>intersects(box,b)||(b[0]< -170&&box[2]>170)).map(([st])=>st)
 }
 function search(q,origin,existing,businessLimit=6){
  const localities=(q.loc||[]).map(r=>r.state).filter(Boolean)
  const near=origin?states([origin[1]-.35,origin[0]-.35,origin[1]+.35,origin[0]+.35]):[]
  const targets=q.state?[q.state]:localities.length?localities:
   q.city||q.zip||!origin?[...new Set([...existing.map(r=>r.region||r.state).filter(Boolean),...near])]:near
  if(!targets.length&&bounds.size===1&&!origin)targets.push(...bounds.keys())
  const found=[]
  for(const state of new Set(targets)){
   const index=get(state)
   if(index)found.push(...index.search(q,origin,[]))
  }
  if(!found.length&&(!origin||!existing.some(r=>r.business)))return existing
  // Rank retailer and mapped landmark matches alongside directory listings.
  if(origin){
   for(const r of existing)if(r.business||r.kind==='landmark')found.push(r.business?r:{...r,business:r.label})
   existing=existing.filter(r=>!r.business&&r.kind!=='landmark')
  }
  if(origin)found.sort((a,b)=>distance(origin,a)-distance(origin,b))
  const house=/^\d+[a-z]? /i.test(norm(q.street||''))
  const businesses=placeMatches(unique(found.filter(r=>r.business)),q.street||'').slice(0,businessLimit)
  const addresses=unique([...found,...existing].filter(r=>r.kind==='address'))
  const first=house&&businesses.length>1?addresses.splice(0,1):[]
  return unique([...first,...businesses,...addresses,...existing]).slice(0,Math.max(12,businessLimit))
 }
 return {
  search,
  details:row=>get(row.state)?.details(row),
  branches(box){
   const result=new Map()
   for(const st of states(box)){
    const index=get(st)
    if(index?.retailers)result.set(st,[...index.retailers()])
   }
   return result
  },
  covers:st=>!!get(st)?.retailers,
  markers(box,types,rows){for(const st of states(box))get(st)?.markers(box,types,rows)},
  buildings:box=>states(box).flatMap(st=>get(st)?.buildings(box)||[]).slice(0,500),
  landmarks([a,b]){
   return states([b-.0008,a-.0006,b+.0008,a+.0006]).flatMap(st=>get(st)?.landmarks([a,b])||[])
  },
  close(){for(const index of opened.values())index?.close();opened.clear()}
 }
}
// Keep the object held by the geocoder stable during first install and refresh.
export function liveDirectory(root){
 let current=overture(root)
 return {
  reload(){current?.close();current=overture(root)},
  release(){current?.close()},
  search:(q,origin,existing,limit)=>current?.search(q,origin,existing,limit)??existing,
  details:r=>current?.details(r),
  branches:box=>current?.branches(box),
  covers:st=>current?.covers(st),
  markers:(...args)=>current?.markers(...args),
  buildings:box=>current?.buildings(box)??[],
  landmarks:point=>current?.landmarks(point)??[]
 }
}
function shard(file,code){
 let db,unified
 try{
  db=new DatabaseSync(file,{readOnly:true,allowExtension:false})
  db.exec('pragma trusted_schema=off;pragma cache_size=-4096')
  const version=db.prepare('select version from metadata').get()?.version
  unified=version===2
  if(!unified&&version!==1)throw Error('Unsupported Overture index')
 }catch{db?.close();return}
 const fields=unified?`name business,name label,address,city,zip,category,lat/1e6 lat,lon/1e6 lon,
  '${code}' state,'${code}' region,'landmark' kind,osm,
  case when osm is not null then 'OpenStreetMap' when id is not null then 'Overture' else 'USDA' end source`:legacyFields.replaceAll("'AZ'","'"+code+"'")
 const table=unified?'(select p.*,f.osm,f.category osmTags,f.details osmDetails from place p left join feature f using(pid))':'place'
 function details(row){
  if(!unified||row.state!==code)return
  const sql='select p.name,p.address,p.city,p.zip,f.* from feature f join place p using(pid) where '
  if(row.osm)return db.prepare(sql+'f.osm=?').get(row.osm)
  const cell=Math.floor(row.lat*100)*100000+Math.floor(row.lon*100)
  return db.prepare(sql+'p.cell=? and f.lat=? and f.lon=?').all(cell,row.lat,row.lon)
   .find(r=>norm(r.name)===norm(row.business||row.label))
 }
 function retailers(){
  return db.prepare(`select r.name,r.address,r.city,'${code}' state,p.lat/1e6 lat,p.lon/1e6 lon,
   p.name business,f.osm from retailer r join place p using(pid) left join feature f using(pid)`).iterate()
 }
 function search({street,city,state,zip},origin,existing){
  const k=norm(street||'')
  if(k.length<3||/[&@]/.test(street))return existing
  const house=k.match(/^(\d+[a-z]?) (.+)$/)
  const ok=r=>(!zip||r.zip===zip)&&(!city||norm(r.city)===norm(city))
  const rank=(a,b)=>origin?distance(origin,a)-distance(origin,b):0
  const prefix=unified?k.slice(0,house?8:7):k
  const select='select '+fields+' from '+table
  const rows=house?db.prepare(select+' where addr=?').iterate(prefix):
   db.prepare(select+' where k>=? and k<?').iterate(prefix,prefix+'~')
  const places=nearestMatches(rows,origin,200,row=>ok(row)&&
   (!unified||(house?norm(row.address)===k:norm(row.business).startsWith(k))))
  const points=[]
  if(house&&house[2].length>=2){
   const q=house[2]
   for(const row of db.prepare(`select num||' '||street label,city,zip,lat/1e6 lat,lon/1e6 lon
      from street cross join point on sid=street.rowid and num=?
      where k>=? and k<? limit 200`).iterate(house[1],q,q+'~')){
    if(!ok(row))continue
    points.push({...row,name:[row.label,row.city,code+' '+row.zip].filter(Boolean).join(', '),region:code,state:code,kind:'address',source,accuracy:'Address point'})
   }
   points.sort(rank)
  }
  return [...places,...points]
 }
 function inBox(box,types){
  const [w,s,e,n]=box,keys=cells(box,Math.floor)
  const categories=types&&[...overlay].filter(([,type])=>types.includes(type)).map(([k])=>k)
  if(categories&&!categories.length)return []
  const namedATM=types?.includes('atm')
  const cashFields=namedATM&&unified?',osmTags,osmDetails':''
  const sql='select '+fields+cashFields+' from '+table+' where cell in ('+keys.map(()=>'?')+') and lat between ? and ? and lon between ? and ?'+
   (categories?' and (category in ('+categories.map(()=>'?')+')'+
    (namedATM?" or category='financial_service'"+(unified?" or osmTags in ('amenity=bank','amenity=atm','amenity=credit_union','office=credit_union')":""):'')+')':'')
  return db.prepare(sql).all(...keys,s*1e6,n*1e6,w*1e6,e*1e6,...categories||[])
 }
 function buildings(box){
  const [w,s,e,n]=box,keys=cells(box)
  return db.prepare(`select distinct num||' '||street label,city,'${code}' state,lat/1e6 lat,lon/1e6 lon from point join street on sid=street.rowid
   where (lat/10000)*100000+(lon/10000) in (${keys.map(()=>'?')}) and lat between ? and ? and lon between ? and ? limit 500`)
   .all(...keys,s*1e6,n*1e6,w*1e6,e*1e6)
 }
 function markers(box,types,rows){
  const known=new Map()
  const key=r=>r.type+' '+branchName({business:r.name||''})
  for(const r of rows){
   if(!known.has(key(r)))known.set(key(r),[])
   known.get(key(r)).push(r)
  }
  const osm=new Map(rows.filter(r=>r.osm).map(r=>[r.osm,r]))
  for(const r of inBox(box,types)){
   const {osmTags,osmDetails,...place}=r
   const row={...place,name:r.business,type:overlay.get(r.category)??'atm'}
   if(row.type==='atm'){
    const services=JSON.parse(osmDetails||'{}').services||{}
    const tags=[osmTags,r.category==='atm'?'amenity=atm':'','atm='+services.atm,'drive_through='+services.drive_through].join(' ')
    const info=cashInfo(row.name,tags)
    if(!info)continue
    if((!info.atmConfirmed||info.atmInferred)&&!overlay.has(r.category)&&!/(amenity|office)=(bank|credit_union)\b/.test(tags)&&
       !/\b(bank|credit union)\b/i.test(row.name))continue
    Object.assign(row,info)
   }
   const k=key(row)
   if(!known.has(k))known.set(k,[])
   const match=osm.get(row.osm)||known.get(k).find(p=>sameBranch(p,row))
   if(match){
    // Keep the mapped pin and its edit key. Fill gaps for the place card
    // without replacing a short map label with the directory's full name.
    if(row.osm&&match.osm===row.osm)match.name=r.business
    for(const field of ['address','city','state','zip'])if(!match[field]&&row[field])match[field]=row[field]
    if(row.type==='atm'&&match.type==='atm'){
     if(row.atmConfirmed&&(!match.atmConfirmed||!row.atmInferred)){
      match.atmConfirmed=true
      match.atmInferred=row.atmInferred
     }
     match.driveThrough??=row.driveThrough
    }
    continue
   }
   known.get(k).push(row)
   rows.push(row)
  }
 }
 function landmarks([lat,lon]){
  return inBox([lon-.0008,lat-.0006,lon+.0008,lat+.0006])
 }
 return {details,retailers:unified?retailers:null,search,buildings,landmarks,markers,close:()=>db.close()}
}
