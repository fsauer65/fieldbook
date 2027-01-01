import {area,mapsRoot} from './data-paths.js'
import {join} from 'node:path'
import {leg} from './public/route.js'
import {nationwide,nearestMatches,streetParts,match,numberedStreet} from './nationwide.js'
import {DatabaseSync} from 'node:sqlite'
import {existsSync} from 'node:fs'
const abbrev={avenue:'ave',street:'st',str:'st',road:'rd',drive:'dr',boulevard:'blvd',lane:'ln',court:'ct',highway:'hwy',parkway:'pkwy',circle:'cir',place:'pl',terrace:'ter',trail:'trl',north:'n',east:'e',south:'s',west:'w'}
export function norm(text){
 return (text.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().match(/[a-z0-9]+/g)||[]).map(w=>Object.hasOwn(abbrev,w)?abbrev[w]:w).join(' ')
}
export function keys(label,kind){
 if(kind==='landmark')return [norm(label)]
 const parts=kind==='intersection'?label.split(' & ').map(norm):[norm(label)]
 const shortened=parts.map(s=>s.replace(/^(\d+\s+)?[nsew] /,'$1'))
 const list=new Set()
 for(const p of [parts,shortened]){
  list.add(p.join(' & '))
  if(p.length===2)list.add([...p].reverse().join(' & '))
 }
 return [...list]
}
// Address and landmark rows from the same OSM feature share their coordinates.
// A neighboring building's house number is never a business address.
export function streetHint(rows,lat,lon){
 const addresses=rows.filter(r=>r.kind==='address'&&r.label)
 const exact=new Set(addresses.filter(r=>r.lat===lat&&r.lon===lon).map(r=>r.label))
 if(exact.size===1)return [...exact][0]
 const closest=addresses.map(r=>({label:r.label,d:leg([lat,lon],[r.lat,r.lon]).meters}))
  .filter(r=>r.d<=120).sort((a,b)=>a.d-b.d)[0]
 const street=closest?.label.match(/^\d+[A-Za-z]?(?:[-/]\d+)?\s+([^\d].*|\d+(?:st|nd|rd|th)\s+.+)$/i)?.[1]
 return street?'Near '+street:''
}
export function businessLabel(row,geo){
 if(!row.business&&row.kind!=='landmark'&&row.kind!=='retailer')return row
 const business=row.business||row.label
 if(!business)return row
 const street=row.address||geo?.street?.(row.lat,row.lon,row.state)||''
 const streetLine=[street,row.city,[row.state,row.zip].filter(Boolean).join(' ')].filter(Boolean).join(', ')
 return {...row,business,streetLine,name:[business,streetLine].filter(Boolean).join(', ')}
}
export function geocoder(file=join(mapsRoot,'addresses.sqlite'),us=nationwide(),extra){
 if(area?.nationwide&&file===join(mapsRoot,'addresses.sqlite')){
  const open=new Map()
  function shard(state){
   if(!area.states.includes(state))return
   if(open.has(state))return open.get(state)
   const item=geocoder(join(mapsRoot,state,'addresses.sqlite'),null)
   if(!item)return
   open.set(state,item)
   // Retain prepared prefix queries across keystrokes. Each shard has a small page cache.
   return item
  }
  function near([lat,lon]){
   const found=[]
   area.boxes.forEach(([w,s,e,n],i)=>{
    if(lat<s||lat>n||lon<w||lon>e)return
    const row=shard(area.states[i])?.near([lat,lon])
    if(row)found.push(row)
   })
   return found.sort((a,b)=>a.distance-b.distance)[0]||null
  }
  function search(raw,places=[],origin=null,businessLimit){
   const parsed=us?.parse(raw)
   if(parsed?.invalid)return []
   const national=us?.search(raw,parsed,true,origin)||[]
   const states=new Set(parsed?.state?[parsed.state]:[...(parsed?.loc||[]).map(p=>p.state),...national.map(p=>p.region),...places.map(p=>p.region)])
   const local=[]
   // Without a locality the national ZIP index cannot select a state.
   // Query indexed OSM prefixes only once we have a meaningful street fragment.
   const address=parsed?.street.match(/^(\d+)\s+(.+)$/)
   const parts=address&&streetParts(address[2])
   const ordinal=parts&&numberedStreet(parts.name)
   const unqualified=parsed&&!parsed.state&&!parsed.city&&!parsed.zip&&
    (ordinal||/^\d+ (?:[nsew]{1,2} )?[a-z0-9]{3}/.test(norm(parsed.street)))
   // A partial business name can match towns in unrelated states. Search
   // the local map shards even when the national index has no matching town.
   const localName=origin&&parsed&&!parsed.state&&!parsed.city&&!parsed.zip&&!address&&
    /^[a-z].{2}/.test(norm(parsed.street))&&!/[&@/]/.test(parsed.street)
   const nearbyStates=localName?area.states.filter((st,i)=>{
    const [w,s,e,n]=area.boxes[i]
    return origin[0]>=s-.35&&origin[0]<=n+.35&&origin[1]>=w-.35&&origin[1]<=e+.35
   }):[]
   const targets=unqualified?area.states:nearbyStates.length?nearbyStates:[...states].slice(0,5)
   const distance=r=>origin?leg(origin,[r.lat,r.lon]).meters:0
   for(const st of targets){
    // Search the numeric prefix, then require the entire street number.
    const prefix=ordinal?[address[1],parts.dir.split('/')[0],parts.name].filter(Boolean).join(' '):parsed?.street||raw
    const query=[prefix,parsed?.city,st].filter(Boolean).join(', ')
    for(const r of shard(st)?.search(query,places,origin,!!ordinal)||[]){
     if(ordinal&&(r.kind!=='address'||!Number.isFinite(match(parts,streetParts(r.label.replace(/^\d+ /,''))))))continue
     if(parsed?.zip&&!parsed.loc.some(p=>Math.hypot(p.lat-r.lat,p.lon-r.lon)<.35))continue
     if(/^\d+\s/.test(raw)&&r.kind==='address'&&r.label.split(' ')[0]!==raw.trim().split(' ')[0])continue
     local.push({...r,source:'OpenStreetMap'})
    }
   }
   // Only relax the street spelling after exact and prefix lookups fail.
   // A house number, street direction and numbered road must still agree.
   const house=parsed?.street.match(/^(\d+)\s+(.+)$/)
   if(house&&!local.length&&!national.length){
    const target=streetParts(house[2])
    if(target.name.length>=4&&!/\d/.test(target.name)){
     for(const st of targets){
      const short=[house[1],target.dir.split('/')[0],target.name.slice(0,1)].filter(Boolean).join(' ')
      const query=[short,parsed.city,st].filter(Boolean).join(', ')
      for(const r of shard(st)?.search(query,places,null,true)||[]){
       if(r.kind!=='address'||r.label.split(' ')[0]!==house[1])continue
       if(parsed.zip&&!parsed.loc.some(p=>Math.hypot(p.lat-r.lat,p.lon-r.lon)<.35))continue
       const parts=streetParts(r.label.replace(/^\d+ /,''))
       if(!Number.isFinite(match(target,parts))||target.dir&&target.dir!==parts.dir)continue
       local.push({...r,source:'OpenStreetMap · Similar spelling'})
      }
     }
    }
   }
   if(localName)local.sort((a,b)=>distance(a)-distance(b))
   if(unqualified){
    const key=norm(parsed.street)
    const rank=r=>Number(!keys(r.label,r.kind).includes(key))*2+Number(!r.city)
    local.sort((a,b)=>rank(a)-rank(b)||distance(a)-distance(b)||a.label.length-b.label.length)
   }
   const results=[...national.slice(0,4),...local.slice(0,6),...national.slice(4)].slice(0,12)
   return extra&&parsed?extra.search(parsed,origin,results,businessLimit):results
  }
  function landmarks([lat,lon]){
   const rows=[]
   area.boxes.forEach(([w,s,e,n],i)=>{
    if(lat>=s&&lat<=n&&lon>=w&&lon<=e)rows.push(...(shard(area.states[i])?.landmarks([lat,lon])||[]))
   })
   return rows
  }
  function addressPoints(box){
   const [w,s,e,n]=box
   const rows=area.boxes.flatMap(([a,b,c,d],i)=>a>e||c<w||b>n||d<s?[]:shard(area.states[i])?.addressPoints(box)||[])
   if(!extra)return rows
   const known=new Set(rows.map(r=>norm(r.label)))
   return rows.concat(extra.buildings(box).filter(r=>!known.has(norm(r.label))))
  }
  return {extra,near,search,landmarks,addressPoints,street:(lat,lon,state)=>shard(state)?.street(lat,lon),reload(){for(const item of open.values())item.close();open.clear();us?.close();us=nationwide()}}
 }
 if(!existsSync(file))return
 const db=new DatabaseSync(file,{readOnly:true})
 if(!us)db.exec('PRAGMA cache_size=-128')
 const prefixSql='select p.rowid,p.* from aliases a join points p on p.rowid=a.id where a.k>=? and a.k<?'
 const find=db.prepare(prefixSql+' limit 500')
 const named=db.prepare(prefixSql)
 const around=db.prepare('select p.* from nearby n join points p on p.rowid=n.id where n.a<=? and n.b>=? and n.c<=? and n.d>=?')
 function near([lat,lon]){
  const rows=around.all(lon+.003,lon-.003,lat+.002,lat-.002)
  for(const r of rows)r.distance=Math.round(111195*Math.hypot(r.lat-lat,(r.lon-lon)*Math.cos(lat*Math.PI/180)))
  return rows.filter(r=>r.distance<=200).sort((a,b)=>a.distance-b.distance)[0]
 }
 function regional(raw,places=[],wide=false,origin=null){
  const [street,...rest]=raw.slice(0,120).split(',')
  const [a,b]=street.split(/\s*(?:&|@|\/|\band\b)\s*/i)
  const prefix=norm(a)
  if(prefix.length<2)return []
  const state=rest.join(' ').match(/\b([A-Za-z]{2})(?:\s+\d{5})?\s*$/)?.[1].toLowerCase()
  const city=norm(rest[0]||'').replace(/(^| )[a-z]{2}( \d+)?$/,'')
  const ref=city?places.find(p=>norm(p.name)===city):null
  const seen=new Set(),out=[]
  const start=b===undefined?prefix:prefix+' & '+norm(b)
  const nearby=origin&&!wide&&b===undefined&&/^[a-z].{2}/.test(prefix)
  const matches=row=>(!state||state===row.state.toLowerCase())&&(!city||!row.city||norm(row.city).startsWith(city))
  const rows=nearby?nearestMatches(named.iterate(start,start+'~'),origin,500,matches):find.all(start,start+'~')
  for(const row of rows){
   if(seen.has(row.lat+','+row.lon+row.label)||!matches(row))continue
   if(b!==undefined&&(row.kind!=='intersection'||!keys(row.label,row.kind).some(k=>k.startsWith(prefix)&&k.split(' & ')[1]?.startsWith(norm(b)))))continue
   if(ref&&!row.city){
    row.km=Math.round(111*Math.hypot(row.lat-ref.lat,(row.lon-ref.lon)*Math.cos(ref.lat*Math.PI/180)))
    if(row.km>60)continue
   }
   seen.add(row.lat+','+row.lon+row.label)
   out.push({...row,name:[row.label,row.city||(row.km!=null?row.km+' km from '+ref.name:'')].filter(Boolean).join(', '),region:row.state})
  }
  if(nearby)return out.slice(0,10)
  return out.sort((a,b)=>Number(!a.city)-Number(!b.city)||(a.km||0)-(b.km||0)||a.label.length-b.label.length).slice(0,wide?500:10)
 }
 function search(raw,places=[],origin=null,wide=false){
  if(!us)return regional(raw,places,wide,origin)
  const parsed=us.parse(raw)
  if(parsed.invalid)return []
  const {street,state,city,zip}=parsed
  const house=street.match(/^(\d+)\s+/)?.[1]
  if(zip&&!street)return us.search(raw,parsed)
  const query=[street,city,state].filter(Boolean).join(', ')
  const regionalRows=regional(query,places,false,origin).filter(r=>{
   if(house&&r.kind==='address'&&r.label.split(' ')[0]!==house)return false
   if(zip&&house&&r.kind==='address'&&!r.city)return false
   if(zip&&!parsed.loc.some(p=>Math.hypot(p.lat-r.lat,p.lon-r.lon)<.35))return false
   return true
  }).map(r=>({...r,source:'OpenStreetMap',name:r.name+(r.kind==='address'?' · Mapped point':'')}))
  const strong=house&&!zip&&city&&regionalRows.some(r=>r.kind==='address'&&norm(r.label)===norm(street)&&norm(r.city)===norm(city))
  const national=us.search(raw,parsed,!strong,origin)
  if(zip&&house&&national.length)return national
  const points=national.filter(r=>r.kind==='Town'&&r.k===street.toLowerCase()+' city'||r.kind==='retailer'||r.accuracy==='Address point'&&r.score<10||r.name.split(' · ')[0].toLowerCase()===street.toLowerCase())
  return [...points,...regionalRows,...national.filter(r=>!points.includes(r))].slice(0,10)
 }
 function street(lat,lon){
  return streetHint(around.all(lon+.005,lon-.005,lat+.002,lat-.002),lat,lon)
 }
 function landmarks([lat,lon]){
  return around.all(lon+.003,lon-.003,lat+.002,lat-.002).filter(r=>r.kind==='landmark')
 }
 const addresses=db.prepare(`select p.label,p.city,p.state,p.lat,p.lon from nearby n cross join points p on p.rowid=n.id
  where n.a<=? and n.b>=? and n.c<=? and n.d>=? and p.kind='address'`)
 function addressPoints([w,s,e,n]){
  return addresses.all(e,w,n,s)
 }
 return {search,near,street,landmarks,addressPoints,close(){db.close()},reload(){
  const next=nationwide()
  if(!next)throw Error('Missing US data')
  us?.close?.()
  us=next
 }}
}
