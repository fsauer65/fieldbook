import {routerPath} from './runtime-paths.js'
import {execFile} from 'node:child_process'
import {promisify} from 'node:util'
import {join,resolve} from 'node:path'
import {mapsRoot} from './data-paths.js'
const execute=promisify(execFile)
const compact=s=>s.toUpperCase().replace(/[^A-Z0-9]/g,'')
const numbered=s=>/^(?:[A-Z]{1,5}[ .-]*){0,3}\d+[A-Z]?(?:[ -](?:BUS|ALT|SPUR|LOOP|BYP|TRUCK|BUSINESS))?$/i.test(s)
export function combined(ref,names){
 const refs=ref.split(';').map(s=>s.trim()).filter(Boolean)
 if(!refs.length||!refs.every(numbered))return ref
 const name=names.find(s=>s&&!numbered(s)&&!refs.some(r=>compact(s)===compact(r))&&!/\b(?:highway|route|interstate|road)\s+\d+[a-z]?$/i.test(s))
 return name?name+' ('+refs.join(' / ')+')':ref
}
export function numberedWays(roads){
 return roads.filter(([,ref,,id])=>id&&ref&&ref.split(';').every(s=>numbered(s.trim())))
}
const aliases=new Map()
function remember(id,value){
 if(aliases.size>=20000)aliases.delete(aliases.keys().next().value)
 aliases.set(id,value)
}
let active
// Older maps store the route reference alone. Only join by exact OSM way ID.
export async function roadNames(roads,box){
 const result={},pending=new Map()
 for(const [,ref,path,id] of roads){
  if(aliases.has(id)){
   const name=combined(ref,aliases.get(id))
   if(name!==ref)result[id]=name
   continue
  }
  let longest=0
  for(let i=1;i<path.length;i++){
   const [a,b]=path[i-1],[c,d]=path[i]
   if(Math.min(a,c)>box[2]||Math.max(a,c)<box[0]||Math.min(b,d)>box[3]||Math.max(b,d)<box[1])continue
   const length=(a-c)**2+(b-d)**2
   if(length>longest){longest=length;pending.set(id,{lon:(a+c)/2,lat:(b+d)/2})}
  }
 }
 if(!pending.size)return result
 if(active)await active
 if(active)return result
 active=(async()=>{
  const entries=[...pending].filter(([id])=>!aliases.has(id)).slice(0,96)
  for(let i=0;i<entries.length;i+=32){
   const batch=entries.slice(i,i+32)
   const request={locations:batch.map(([,p])=>p),costing:'auto',verbose:true}
   const {stdout}=await execute(resolve(routerPath),['config.json','locate',JSON.stringify(request)],{cwd:join(mapsRoot,'roads'),timeout:3500,maxBuffer:12*1024*1024})
   for(const location of JSON.parse(stdout)){
    for(const {edge_info:edge} of location.edges||[]){
     if(edge&&pending.has(edge.way_id)&&Array.isArray(edge.names))remember(edge.way_id,edge.names)
    }
   }
  }
 })().catch(()=>{}) // Leave existing labels intact if routing data is unavailable.
 await active
 active=null
 for(const [,ref,,id] of roads){
  if(!pending.has(id)||!aliases.has(id))continue
  const name=combined(ref,aliases.get(id))
  if(name!==ref)result[id]=name
 }
 return result
}
