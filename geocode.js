import {area,mapsRoot} from './data-paths.js'
import {join} from 'node:path'
import {nationwide} from './nationwide.js'
import {DatabaseSync} from 'node:sqlite'
import {existsSync} from 'node:fs'
const abbrev={avenue:'ave',street:'st',road:'rd',drive:'dr',boulevard:'blvd',lane:'ln',court:'ct',highway:'hwy',parkway:'pkwy',circle:'cir',place:'pl',terrace:'ter',trail:'trl',north:'n',east:'e',south:'s',west:'w'}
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
export function geocoder(file=join(mapsRoot,'addresses.sqlite'),us=nationwide()){
 if(area?.nationwide&&file===join(mapsRoot,'addresses.sqlite')){
  const open=new Map()
  function shard(state){
   if(!area.states.includes(state))return
   const item=open.get(state)||geocoder(join(mapsRoot,state,'addresses.sqlite'),null)
   if(!item)return
   open.delete(state);open.set(state,item)
   if(open.size>8){const oldest=open.keys().next().value;open.get(oldest).close();open.delete(oldest)}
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
  function search(raw,places=[]){
   const parsed=us?.parse(raw)
   if(parsed?.invalid)return []
   const national=us?.search(raw,parsed)||[]
   const states=new Set(parsed?.state?[parsed.state]:[...(parsed?.loc||[]).map(p=>p.state),...national.map(p=>p.region),...places.map(p=>p.region)])
   const local=[]
   for(const st of [...states].slice(0,5)){
    const query=[parsed?.street||raw,parsed?.city,st].filter(Boolean).join(', ')
    for(const r of shard(st)?.search(query,places)||[]){
     if(parsed?.zip&&!parsed.loc.some(p=>Math.hypot(p.lat-r.lat,p.lon-r.lon)<.35))continue
     if(/^\d+\s/.test(raw)&&r.kind==='address'&&r.label.split(' ')[0]!==raw.trim().split(' ')[0])continue
     local.push({...r,source:'OpenStreetMap'})
    }
   }
   return [...national.slice(0,4),...local.slice(0,6),...national.slice(4)].slice(0,12)
  }
  return {near,search,reload(){us=nationwide()}}
 }
 if(!existsSync(file))return
 const db=new DatabaseSync(file,{readOnly:true})
 const find=db.prepare('select p.rowid,p.* from aliases a join points p on p.rowid=a.id where a.k>=? and a.k<? limit 500')
 const around=db.prepare('select p.* from nearby n join points p on p.rowid=n.id where n.a<=? and n.b>=? and n.c<=? and n.d>=?')
 function near([lat,lon]){
  const rows=around.all(lon+.003,lon-.003,lat+.002,lat-.002)
  for(const r of rows)r.distance=Math.round(111195*Math.hypot(r.lat-lat,(r.lon-lon)*Math.cos(lat*Math.PI/180)))
  return rows.filter(r=>r.distance<=200).sort((a,b)=>a.distance-b.distance)[0]
 }
 function regional(raw,places=[]){
  const [street,...rest]=raw.slice(0,120).split(',')
  const [a,b]=street.split(/\s*(?:&|@|\/|\band\b)\s*/i)
  const prefix=norm(a)
  if(prefix.length<2)return []
  const state=rest.join(' ').match(/\b([A-Za-z]{2})(?:\s+\d{5})?\s*$/)?.[1].toLowerCase()
  const city=norm(rest[0]||'').replace(/(^| )[a-z]{2}( \d+)?$/,'')
  const ref=city?places.find(p=>norm(p.name)===city):null
  const seen=new Set(),out=[]
  const start=b===undefined?prefix:prefix+' & '+norm(b)
  for(const row of find.all(start,start+'~')){
   if(seen.has(row.lat+','+row.lon+row.label)||state&&state!==row.state.toLowerCase()||city&&row.city&&!norm(row.city).startsWith(city))continue
   if(b!==undefined&&(row.kind!=='intersection'||!keys(row.label,row.kind).some(k=>k.startsWith(prefix)&&k.split(' & ')[1]?.startsWith(norm(b)))))continue
   if(ref&&!row.city){
    row.km=Math.round(111*Math.hypot(row.lat-ref.lat,(row.lon-ref.lon)*Math.cos(ref.lat*Math.PI/180)))
    if(row.km>60)continue
   }
   seen.add(row.lat+','+row.lon+row.label)
   out.push({...row,name:[row.label,row.city||(row.km!=null?row.km+' km from '+ref.name:'')].filter(Boolean).join(', '),region:row.state})
  }
  return out.sort((a,b)=>Number(!a.city)-Number(!b.city)||(a.km||0)-(b.km||0)||a.label.length-b.label.length).slice(0,10)
 }
 function search(raw,places=[]){
  if(!us)return regional(raw,places)
  const parsed=us.parse(raw)
  if(parsed.invalid)return []
  const {street,state,city,zip}=parsed
  const house=street.match(/^(\d+)\s+/)?.[1]
  if(zip&&!street)return us.search(raw,parsed)
  const query=[street,city,state].filter(Boolean).join(', ')
  const regionalRows=regional(query,places).filter(r=>{
   if(house&&r.kind==='address'&&r.label.split(' ')[0]!==house)return false
   if(zip&&house&&r.kind==='address'&&!r.city)return false
   if(zip&&!parsed.loc.some(p=>Math.hypot(p.lat-r.lat,p.lon-r.lon)<.35))return false
   return true
  }).map(r=>({...r,source:'OpenStreetMap',name:r.name+(r.kind==='address'?' · Mapped point':'')}))
  const strong=house&&!zip&&city&&regionalRows.some(r=>r.kind==='address'&&norm(r.label)===norm(street)&&norm(r.city)===norm(city))
  const national=us.search(raw,parsed,!strong)
  if(zip&&house&&national.length)return national
  const points=national.filter(r=>r.kind==='Town'&&r.k===street.toLowerCase()+' city'||r.kind==='retailer'||r.accuracy==='Address point'&&r.score<10||r.name.split(' · ')[0].toLowerCase()===street.toLowerCase())
  return [...points,...regionalRows,...national.filter(r=>!points.includes(r))].slice(0,10)
 }
 return {search,near,close(){db.close()},reload(){
  const next=nationwide()
  if(!next)throw Error('Missing US data')
  us?.close?.()
  us=next
 }}
}
