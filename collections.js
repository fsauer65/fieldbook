import {DatabaseSync} from 'node:sqlite'
import {existsSync,readdirSync} from 'node:fs'
import {join} from 'node:path'
import {library} from './library.js'

export function collections(root='runtime/library'){
 const base=library()
 const folders=[root]
 if(process.env.FIELD_ARCHIVES)folders.push(join(process.env.FIELD_ARCHIVES,'Indexed'))
 const indexes=folders.flatMap(dir=>(existsSync(dir)?readdirSync(dir):[]).filter(name=>name.endsWith('.sqlite')).sort().map(name=>({dir,name}))).map(({dir,name},i)=>{
  const db=new DatabaseSync(join(dir,name),{readOnly:true})
  const count=t=>db.prepare('select count(*) n from '+t).get().n
  const stats={name:name.slice(0,-7),docs:count('docs'),gaps:count('gaps'),passages:count('passages')}
  return {db,stats,id:i,dir}
 })
 function lookup(key){
  if(Number.isInteger(key))return base.docs[key]
  const match=/^(\d+):(\d+)$/.exec(key)
  if(!match||!indexes[+match[1]])return
  const {db}=indexes[+match[1]]
  const doc=db.prepare('select * from docs where id=?').get(+match[2])
  if(doc)return {...doc,id:key,db,number:+match[2]}
 }
 function document(key){
  const d=lookup(key)
  if(!d)throw Error('Source missing')
  if(!d.db)return d
  const {db,number,...meta}=d
  const rows=db.prepare('select para,page,kind,body from passages where doc=? order by para').all(number)
  return {...meta,body:rows.map(r=>r.body),labels:rows.map(r=>r.page?'Page '+r.page+(r.kind==='OCR'?' · OCR':''):'')}
 }
 function pdf(key){
  const name=lookup(key)?.original
  if(typeof name==='string'&&/^[0-9a-f]{64}\.pdf$/.test(name))return join(indexes[Number(key.split(':')[0])].dir,name)
 }
 function catalog(filter='',browse=true){
  const items=!browse?[]:base.docs.filter(d=>d.title.toLowerCase().includes(filter.toLowerCase())).map(({id,title,source})=>({id,title,source}))
  if(browse)for(const {db,id,stats} of indexes){
   const rows=db.prepare('select id,title,source,original from docs where instr(lower(title),lower(?))>0 order by title').all(filter)
   for(const r of rows)items.push({...r,collection:stats.name,id:id+':'+r.id})
  }
  return {docs:items,collections:indexes.map(x=>x.stats),count:indexes.reduce((s,x)=>s+x.stats.docs,base.docs.length)}
 }
 function search(q){
  const terms=[...new Set(q.toLowerCase().match(/[a-z0-9]{2,}/g)||[])].filter(x=>!('the an how can could what would is of do before does my should about for to from we are it if when me in where which with and or at you tell'.split(' ').includes(x))).slice(0,10)
  if(!terms.length)return []
  const rows=base.search(q).map(h=>({...h,title:base.docs[h.doc].title}))
  for(const {db,id} of indexes){
   const find=db.prepare('select doc,para,body,page,kind from passages where passages match ? order by rank limit 8')
   const matches=terms.length>1?find.all('"'+terms.join(' ')+'"'):[]
   matches.push(...find.all(terms.join(' OR ')))
   const seen=new Set()
   for(const m of matches){
    const key=m.doc+':'+m.para
    if(seen.has(key))continue
    seen.add(key)
    const doc=id+':'+m.doc
    rows.push({...m,doc,title:lookup(doc).title})
   }
  }
  function score(r){
   const s=(r.title+' '+r.body).toLowerCase()
   return terms.filter(t=>s.includes(t)).length+terms.filter(t=>r.title.toLowerCase().includes(t)).length*.2
  }
  return rows.sort((a,b)=>score(b)-score(a)).slice(0,15)
 }
 function resolveVector(hit){
  if(!hit.collection)return hit
  const index=indexes.find(x=>x.stats.name+'.sqlite'===hit.collection)
  if(!index)return
  const row=index.db.prepare('select doc,para,body,page,kind from passages where rowid=?').get(hit.row)
  if(!row)return
  const doc=index.id+':'+row.doc
  return {...row,doc,title:lookup(doc).title,similarity:hit.similarity}
 }
 return {document,pdf,catalog,search,resolveVector}
}
