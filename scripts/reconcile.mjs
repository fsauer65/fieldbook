// Stream one postal area at a time. Reuse runtime normalization, never fuzzy-match audit data.
import {DatabaseSync} from 'node:sqlite'
import {join} from 'node:path'
import {existsSync,writeFileSync,renameSync,readFileSync,statSync} from 'node:fs'
import {streetParts,match} from '../nationwide.js'
import {leg} from '../public/route.js'
const [root,...states]=process.argv.slice(2)
const path=name=>join(root,name+'.sqlite')
const file=join(root,'reconciliation.csv')
const rows=[['state','source','county','records','inferred_zip','no_zip','nad_within_100m','nad_over_100m','nad_unmatched','census_range_match','census_range_unmatched']]
function open(name){
 const db=new DatabaseSync(path(name),{readOnly:true})
 db.exec('pragma cache_size=-1024;pragma mmap_size=0')
 return db
}
function audit(st){
 const name='detail-'+st,table='points'
 const cache=join(root,'.audit-'+name+'.json')
 const inputs=[path(name),path(st),path('points-'+st),import.meta.filename,new URL('../nationwide.js',import.meta.url)]
 const version=JSON.stringify(inputs.map(f=>existsSync(f)?statSync(f).mtimeMs:null))
 if(existsSync(cache)){
  const saved=JSON.parse(readFileSync(cache,'utf8'))
  if(saved.version===version){rows.push(...saved.rows);return}
 }
 const local=open(name),roads=open(st)
 const federal=existsSync(path('points-'+st))?open('points-'+st):null
 const pts=federal?.prepare('select num,street,lat,lon from points where zip=?')
 const ranges=roads.prepare('select street,a,b,parity from ranges where zip=?')
 const totals=new Map()
 let zip,streets,points,parts
 function parse(street){
  if(!parts.has(street))parts.set(street,streetParts(street))
  return parts.get(street)
 }
 function index(rows,numbered){
  const result=new Map()
  for(const r of rows){
   const p=parse(r.street),key=(numbered?r.num+'|':'')+p.name
   if(!result.has(key))result.set(key,[])
   result.get(key).push({...r,p})
  }
  return result
 }
 for(const r of local.prepare('select * from '+table+' order by zip,num').iterate()){
  const county=r.county
  if(!totals.has(county))totals.set(county,[st,st+' statewide',county,0,0,0,0,0,0,0,0])
  const t=totals.get(county)
  t[3]++
  if(!r.zip){t[5]++;continue}
  if(r.derived)t[4]++
  if(zip!==r.zip){
   zip=r.zip
   parts=new Map()
   points=index(pts?.iterate(zip)||[],true)
   streets=index(ranges.iterate(zip),false)
  }
  const p=parse(r.street)
  let nearest=Infinity
  for(const v of points.get(r.num+'|'+p.name)||[]){
   if(match(p,v.p)<10)nearest=Math.min(nearest,leg([r.lat,r.lon],[v.lat,v.lon]).meters)
  }
  t[nearest<=100?6:nearest<Infinity?7:8]++
  const parity=r.num%2?'E':'O'
  const hit=streets.get(p.name)?.some(v=>v.parity!==parity&&Math.min(v.a,v.b)<=r.num&&r.num<=Math.max(v.a,v.b)&&match(p,v.p)<10)
  t[hit?9:10]++
 }
 const summary=[...totals.values()].sort((a,b)=>a[2].localeCompare(b[2]))
 rows.push(...summary)
 writeFileSync(cache+'.tmp',JSON.stringify({version,rows:summary}))
 renameSync(cache+'.tmp',cache)
 console.log(name,totals.size,'reporting areas')
 local.close();roads.close();federal?.close()
}
for(const st of states)if(existsSync(path('detail-'+st)))audit(st)
writeFileSync(file+'.tmp',rows.map(row=>row.map(v=>'"'+String(v).replaceAll('"','""')+'"').join(',')).join('\n')+'\n')
renameSync(file+'.tmp',file)
