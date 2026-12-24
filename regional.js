import {DatabaseSync} from 'node:sqlite'
import {existsSync,readFileSync} from 'node:fs'
import {execFile} from 'node:child_process'
import {promisify} from 'node:util'
import {resolve} from 'node:path'
import {leg} from './public/route.js'
const run=promisify(execFile)
export function valid(p){
 return Array.isArray(p)&&p.length===2&&p.every(Number.isFinite)&&Math.abs(p[0])<=90&&Math.abs(p[1])<=180
}
export function decode(line){
 const path=[]
 let i=0,a=0,b=0
 function delta(){
  let value=0,shift=0,c
  do{
   if(i>=line.length||shift>30)throw Error('Invalid geometry')
   c=line.charCodeAt(i++)-63
   value|=(c&31)<<shift
   shift+=5
  }while(c>=32)
  return (value&1)?~(value>>>1):value>>>1
 }
 while(i<line.length){a+=delta();b+=delta();path.push([a/1e6,b/1e6])}
 return path
}
export function maps(path='runtime/map.sqlite'){
 if(!existsSync(path))return null
 const db=new DatabaseSync(path,{readOnly:true})
 const overview=existsSync('runtime/overview.sqlite')?new DatabaseSync('runtime/overview.sqlite',{readOnly:true}):null
 function places(q){
  return db.prepare('select name,region,lat,lon from places where name like ? order by level,length(name) limit 12').all(q.trim().slice(0,80).replace(/[%_]/g,'')+'%')
 }
 function draw({box}){
  if(!Array.isArray(box)||box.length!==4||!box.every(Number.isFinite))throw Error('Invalid bounds')
  const [w,s,e,n]=box,span=e-w
  if(span<=0||n<=s)throw Error('Empty area')
  const level=span>.022?4:5
  const wide=span>.065
  const roads=wide?(overview?overview.prepare('select level,name,path from layer not indexed where z=? and maxx>=? and minx<=? and maxy>=? and miny<=?').all(span>4?0:span>.65?1:2,w,e,s,n):[]):db.prepare('select level,name,path from bounds cross join roads using(id) where maxX>=? and minX<=? and maxY>=? and minY<=? and level<=? order by level limit 6500').all(w,e,s,n,level)
  const labels=db.prepare('select name,lat,lon from places where lon between ? and ? and lat between ? and ? order by level limit 80').all(w,e,s,n)
  return {labels,limited:wide?!overview:roads.length===6500,roads:roads.map(r=>[r.level,r.name,JSON.parse(r.path)])}
 }
 return {draw,places}
}
let routing=false
export async function plan({points,mode,avoid=[]},folder='runtime/roads'){
 if(!['auto','pedestrian','bicycle'].includes(mode)||!Array.isArray(points)||points.length<2||points.length>10||!points.every(valid)||!Array.isArray(avoid)||avoid.length>12||!avoid.every(valid))throw Error('Check coordinates and mode.')
 const loc=([lat,lon])=>({lat,lon,search_cutoff:500})
 const req={locations:points.map(loc),costing:mode,units:'kilometers',exclude_locations:avoid.map(loc),shape_format:'polyline6'}
 if(!existsSync(folder+'/router'))throw Error('Routing data is not installed.')
 if(routing)throw Error('Still calculating the previous route.')
 routing=true
 try{
  const {stdout}=await run(resolve(folder,'router'),['config.json','route',JSON.stringify(req)],{cwd:folder,timeout:40000,maxBuffer:24*1024*1024})
  const {trip}=JSON.parse(stdout)
  if(!trip?.legs?.length)throw Error()
  const paths=trip.legs.map(l=>decode(l.shape))
  const snaps=[paths[0][0],...paths.map(p=>p.at(-1))].map((p,i)=>Math.round(leg(p,points[i]).meters))
  return {path:paths.flat(),snaps,km:trip.summary.length,seconds:trip.summary.time,steps:trip.legs.flatMap((l,i)=>l.maneuvers.map(m=>({instruction:m.instruction,km:m.length,point:paths[i][m.begin_shape_index]})))}
 }catch{throw Error('No route returned. Check coverage, distance to mapped paths, exclusions and travel mode.')}
 finally{routing=false}
}
