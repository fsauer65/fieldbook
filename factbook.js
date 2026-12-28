import {readerPath} from './runtime-paths.js'
import {DatabaseSync} from 'node:sqlite'
import {statSync} from 'node:fs'
import {join} from 'node:path'
import {execFile} from 'node:child_process'
import {promisify} from 'node:util'
import {indicators,values,ranking,number,norm,matching} from './public/world-data.js'

let cache
function load(file,stat,db){
 const stamp=file+':'+stat.ino+':'+stat.mtimeMs
 if(cache?.stamp!==stamp){
  const rows=db.prepare('SELECT info FROM profiles').all().map(r=>JSON.parse(r.info)).sort((a,b)=>a.name.localeCompare(b.name))
  const names=[]
  for(const d of rows){
   const aliases=[d.name,d.alias,d.mapName,...({us:['USA','United States of America'],uk:['UK','Britain'],tu:['Türkiye'],bm:['Myanmar']}[d.id]||[])]
   for(const alias of new Set(aliases.filter(Boolean).map(norm)))names.push([alias,d])
  }
  cache={stamp,rows,names:names.sort((a,b)=>b[0].length-a[0].length)}
 }
 return cache
}
function mentioned(names,q){
 let text=' '+norm(q.replace(/\bU\.?S\.?(?:A\.?)?\b/g,'USA'))+' '
 const found=[]
 for(const [name,d] of names){
  if(name==='world'||!text.includes(' '+name+' '))continue
  text=text.replace(' '+name+' ',' ')
  if(!found.includes(d))found.push(d)
 }
 return found.slice(0,4)
}
async function semantic(root,q){
 const task=promisify(execFile)(readerPath,['-IB','factbook.py',root,'search'],{timeout:25000})
 task.child.stdin.on('error',()=>{})
 task.child.stdin.end(q)
 return JSON.parse((await task).stdout)
}
export async function factbook({action='index',q='',id},root=process.env.FIELD_ARCHIVES||'runtime/archives'){
 const file=join(root,'Factbook.sqlite'),stat=statSync(file,{throwIfNoEntry:false})
 if(!stat)return {missing:true}
 const db=new DatabaseSync(file,{readOnly:true})
 try{
  const {rows,names}=load(file,stat,db)
  const get=code=>JSON.parse(db.prepare('SELECT sections FROM profiles WHERE id=?').get(code)?.sections||'{}')
  if(action==='index'){
   const {meta,shapes}=db.prepare('SELECT * FROM atlas').get()
   return {rows,meta:JSON.parse(meta),shapes:JSON.parse(shapes)}
  }
  if(action==='profile')return get(id)
  if(action==='lookup')return {matches:matching(rows,q).slice(0,6).map(({id,name})=>({id,name}))}
  if(action!=='question'||typeof q!=='string'||!q.trim())return {}
  const text=q.toLowerCase(),explicit=/\b(?:world )?factbook\b/.test(text)
  if(!explicit&&/\b(route|drive|directions|nearby|book|books|novel|travel from)\b/.test(text))return {}
  const places=mentioned(names,q)
  const keys=Object.keys(indicators).filter(k=>indicators[k][2].test(text))
  const year=q.match(/\b(?:19|20)\d\d\b/)?.[0]
  const across=/\b(countries|nations|economies)\b/.test(text)
  if(!explicit&&!places.length&&!across)return {}
  if(!explicit&&/\b(per capita|growth|density|forecast|projection|inflation|change in|by state)\b/.test(text))return {}
  if(!places.length&&keys.length){
   const key=keys[0],asc=/lowest|smallest|least|energy independence/.test(text)
   const rank=ranking(rows,key,year,asc)
   const note=key==='food'?' · Share of merchandise imports, not dietary dependence':key==='energy'?' · Negative values indicate net exports':''
   return {heading:indicators[key][0]+' · '+(rank.year||'No data'),source:'World Bank · '+rank.rows.length+' reporting countries and territories · '+(asc?'Lowest':'Highest')+' first'+note,results:rank.rows.slice(0,10).map(d=>({id:d.id,title:d.name,body:number(key,d.series[key][rank.year])}))}
  }
  if(places.length&&(keys.length||/\b(compare|versus|vs|capital|land area|total area)\b/.test(text))){
   const fields=keys.length?keys:/capital|area/.test(text)?[]:Object.keys(indicators)
   return {heading:'World Factbook',source:'World Bank indicators · Factbook geography and capitals',results:places.map((d,i)=>({id:d.id,title:d.name,body:[d.capital&&'Capital: '+d.capital,d.area&&'Total area: '+d.area,...fields.map(k=>indicators[k][0]+': '+values(places,k,year)[i].label)].filter(Boolean).join('\n')}))}
  }
  const topics=[[/hazard|disaster|earthquake|volcano/,'Natural hazards'],[/climate|weather/,'Climate'],[/terrain|topography/,'Terrain'],[/natural resources/,'Natural resources'],[/agricultur|crops/,'Agricultural products'],[/econom/,'Economic overview'],[/language/,'Languages'],[/religion/,'Religions'],[/government/,'Government type'],[/time zone/,'Capital'],[/geography/,'Location'],[/border/,'Land boundaries'],[/military/,'Military and security forces'],[/history|background/,'Background']]
  const topic=topics.find(([pattern])=>pattern.test(text))?.[1]
  if(!places.length&&!explicit&&!topic)return {}
  if(!topic&&!explicit&&!places.some(d=>norm(q)===norm(d.name)))return {}
  const candidates=places.length?places.map(d=>[d.id,topic||'Background']):await semantic(root,q)
  const results=[]
  for(const [code,field] of candidates){
   if(across&&code==='xx')continue
   const d=rows.find(p=>p.id===code)
   const info=Object.assign({},...Object.values(get(code)))
   if(d&&info[field])results.push({id:code,title:d.name+' · '+field,body:info[field].slice(0,1600)})
  }
  return results.length?{heading:'World Factbook',source:'Factbook country profiles · Offline snapshot',results:results.slice(0,5),narrative:true}:{}
 }finally{db.close()}
}
