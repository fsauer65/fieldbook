import {data} from './data-paths.js'
import {DatabaseSync} from 'node:sqlite'
import {existsSync,readdirSync,readFileSync} from 'node:fs'
import {join} from 'node:path'
import {library} from './library.js'

import {expressions,evidence,orphanWarning,withContext} from './relevance.js'
function shelfOrder(name){
 // Append new guides so saved document IDs keep pointing to the same titles.
 if(name.startsWith('field-food-preparation - Food Safety - '))return 3
 if(/\.(fieldnotes|regional)\.sqlite$/.test(name))return 2
 return name.startsWith('field-wilderness')?1:0
}
export function collections(root=join(data,'library')){
 const base=library()
 const folders=[root]
 if(process.env.FIELD_ARCHIVES)folders.push(join(process.env.FIELD_ARCHIVES,'Indexed'),join(process.env.FIELD_ARCHIVES,'Reference'))
 if(process.env.FIELD_OUTDOORS)folders.push(join(process.env.FIELD_OUTDOORS,'Reference'))
 const indexes=folders.flatMap(dir=>(existsSync(dir)?readdirSync(dir):[]).filter(name=>!name.startsWith('._')&&name.endsWith('.sqlite')).sort().map(name=>({dir,name})))
  // Append new wilderness manuals after older shelves to keep existing reading history valid.
  .sort((a,b)=>shelfOrder(a.name)-shelfOrder(b.name))
  .map(({dir,name},i)=>{
  const db=new DatabaseSync(join(dir,name),{readOnly:true})
  const count=t=>db.prepare('select count(*) n from '+t).get().n
  const stats={name:name.slice(0,-7),docs:count('docs'),gaps:count('gaps'),passages:count('passages')}
  const path=join(process.env.FIELD_ARCHIVES||'runtime/archives','Sections',name+'.sections')
  const section=existsSync(path)?new DatabaseSync(path,{readOnly:true}):null
  return {db,stats,id:i,dir,section}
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
  const name=indexes[Number(key.split(':')[0])].stats.name
  const book=name.match(/\.history-(\d+)$/)
  if(book)d.edition=Number(book[1])
  if(name.startsWith('ref-'))d.reference=true
  if(name.includes(' - CDC'))d.source+=' · CDC materials are free on the agency website. No endorsement by CDC, ATSDR, HHS or the U.S. Government is implied.'
  const {db,number,...meta}=d
  if(/^[0-9a-f]{64}\.pdf$/.test(d.original)){
   const file=join(process.env.FIELD_ARCHIVES||'runtime/archives','Contents',d.original.slice(0,-4)+'.json')
   try{
    const toc=JSON.parse(readFileSync(file,'utf8'))
    if(Number.isInteger(toc.count)&&Array.isArray(toc.pages)&&Array.isArray(toc.entries)&&toc.entries.length&&
       toc.entries.every(e=>typeof e.title==='string'&&Number.isInteger(e.page)&&e.page>0&&e.page<=toc.count))meta.toc=toc
   }catch(error){
    if(error.code!=='ENOENT')console.warn('Cannot load PDF contents',file)
   }
   meta.source=d.source.replace(/^(.+?\.pdf) • \1(?= · |$)/,meta.toc?meta.toc.count+'-page PDF':'PDF')
  }
  const section=indexes[Number(key.split(':')[0])].section
  if(section){
   const rows=section.prepare('select * from sections where doc=? order by para').all(number)
   return {...meta,body:rows.map(r=>r.body),labels:rows.map(r=>
    (r.page?'Page '+r.page+(r.last!==r.page?'–'+r.last:'')+' · ':'')+(r.heading||'Section '+(r.para+1))+(r.kind==='OCR'?' · OCR':''))}
  }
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
   // Thousands of topic articles belong in search, not the initial shelf.
   if(!filter&&/^ref-.*\.(topics|tests|genetics|recipes|regional)$/.test(stats.name))continue
   const aliases={'ref-medicine.topics':'health topics','ref-medicine.tests':'medical tests','ref-medicine.genetics':'genetics','ref-food-preparation.recipes':'recipes'}
   const query=aliases[stats.name]===filter.toLowerCase()?'':filter
   const rows=db.prepare('select id,title,source,original from docs where instr(lower(title),lower(?))>0 order by title').all(query)
   for(const r of rows)items.push({...r,collection:stats.name,id:id+':'+r.id})
  }
  return {docs:items,collections:indexes.map(x=>x.stats),count:indexes.reduce((s,x)=>s+x.stats.docs,base.docs.length)}
 }
 function context(hit){
  if(typeof hit.doc!=='string'||!/[•♦▪]/u.test(hit.body))return hit
  const [i,doc]=hit.doc.split(':').map(Number)
  const section=indexes[i]?.section
  if(!section)return hit
  const row=section.prepare('select body from sections where doc=? and para=?').get(doc,hit.para)
  return row?withContext(hit,row.body):hit
 }
 function safePassage(hit){
  if(typeof hit.doc!=='string'||!hit.para||!/^.{0,45}[•♦▪]/u.test(hit.body))return true
  if(indexes[Number(hit.doc.split(':')[0])]?.section)return true
  const doc=lookup(hit.doc)
  if(!doc?.db)return true
  const previous=doc.db.prepare('select body from passages where doc=? and para=? limit 1').get(doc.number,hit.para-1)
  return !orphanWarning(previous?.body||'',hit.body)
 }
 function search(q,plan){
  const terms=[...new Set(q.toLowerCase().match(/[a-z0-9]{2,}/g)||[])].filter(x=>!('the an how can could what would is of do before does my should about for to from we are it if when me in where which with and or at you tell'.split(' ').includes(x))).slice(0,10)
  if(!terms.length)return []
  const rows=base.search(q).map(h=>({...h,title:base.docs[h.doc].title}))
  for(const {db,id,section} of indexes){
   const find=(section||db).prepare('select doc,para,body,page,kind from passages where passages match ? order by rank limit 16')
   const matches=terms.length>1?find.all('"'+terms.join(' ')+'"'):[]
   if(plan)for(const query of expressions(plan))matches.push(...find.all(query))
   matches.push(...find.all(terms.join(' OR ')))
   const seen=new Set()
   for(const m of matches){
    const key=m.doc+':'+m.para+(section?':'+m.body:'')
    if(seen.has(key))continue
    seen.add(key)
    const doc=id+':'+m.doc
    const heading=section?.prepare('select heading from sections where doc=? and para=?').get(m.doc,m.para)?.heading
    rows.push({...m,doc,heading,title:lookup(doc).title})
   }
  }
  const weights=new Map()
  if(plan)for(const row of rows)weights.set(row,evidence(row,plan).score)
  function score(r){
   if(plan)return weights.get(r)
   const s=(r.title+' '+r.body).toLowerCase()
   return terms.filter(t=>s.includes(t)).length+terms.filter(t=>r.title.toLowerCase().includes(t)).length*.2
  }
  return rows.sort((a,b)=>score(b)-score(a)).slice(0,plan?30:15)
 }
 function resolveVector(hit){
  if(!hit.collection)return hit
  const fresh=hit.collection.endsWith('.sections')
  const index=indexes.find(x=>x.stats.name+'.sqlite'===hit.collection.replace(/\.sections$/,''))
  if(!index)return
  const db=fresh?index.section:index.db
  if(!db)return
  let row=db.prepare('select doc,para,body,page,kind from passages where rowid=?').get(hit.row)
  if(!row)return
  if(!fresh&&index.section){
   // Old vectors locate a page. Re-anchor to the best overlapping text in
   // the new index; never use the original page fragment as answer evidence.
   const choices=index.section.prepare('select p.* from pages x join passages p on p.rowid=x.window where x.doc=? and x.page=?').all(row.doc,row.page)
   if(!choices.length)return
   const words=new Set(row.body.toLowerCase().match(/[a-z0-9]+/g))
   const weight=r=>[...new Set(r.body.toLowerCase().match(/[a-z0-9]+/g))].filter(t=>words.has(t)).length
   row=choices.map(r=>({r,w:weight(r)})).sort((a,b)=>b.w-a.w)[0].r
  }
  const doc=index.id+':'+row.doc
  const heading=index.section?.prepare('select heading from sections where doc=? and para=?').get(row.doc,row.para)?.heading
  return {...row,doc,heading,title:lookup(doc).title,similarity:hit.similarity}
 }
 return {document,pdf,catalog,search,resolveVector,safePassage,context}
}
