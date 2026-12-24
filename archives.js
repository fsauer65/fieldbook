import {score as neuralScore,order} from './rerank.js'
import {execFile} from 'node:child_process'
import {existsSync,readdirSync,statSync,readFileSync} from 'node:fs'
import {join} from 'node:path'
const root=process.env.FIELD_ARCHIVES||'runtime/archives'
export function inventory(){
 if(!existsSync(root))return []
 return readdirSync(root).filter(f=>/\.zim(\.part)?$/.test(f)).map(name=>{
  const size=statSync(join(root,name),{throwIfNoEntry:false})?.size||0
  return {name,mb:Math.floor(size/1048576)}
 })
}
export function coverage(){
 const dir=join(root,'Vectors')
 if(!existsSync(dir))return []
 return readdirSync(dir).flatMap(name=>{
  try{
   const {count,cursor,total,skipped}=JSON.parse(readFileSync(join(dir,name,'state.json'),'utf8'))
   return [{name,count,cursor,total,skipped}]
  }catch{return []}
 })
}
function reader(input,script='zim.py'){
 return new Promise((resolve,reject)=>{
  const child=execFile('runtime/reader/bin/python3',['-IB',script,root],{timeout:30000,maxBuffer:24000000},(err,data)=>{
   if(err)return reject(Error('Archive unavailable. Check the drive.'))
   try{resolve(JSON.parse(data))}catch{reject(Error('Invalid archive result'))}
  })
  child.stdin.on('error',()=>{})
  child.stdin.end(JSON.stringify(input))
 })
}
export const browseArchives=(q,names)=>reader({q:q.slice(0,120),names})
export const article=([file,path])=>reader({file,path})
// Reciprocal rank fusion keeps unrelated score scales separate.
export function candidates(keyword,semantic,terms=[]){
 const rows=new Map()
 for(const [list,method] of [[keyword,'Keyword'],[semantic,'Semantic']]){
  const seen=new Set()
  list.forEach((hit,i)=>{
   const key=JSON.stringify([hit.doc,Array.isArray(hit.doc)&&hit.doc[0].startsWith('wikipedia_')?0:hit.para])
   if(seen.has(key))return
   seen.add(key)
   const entry=rows.get(key)||{...hit,rank:0,match:method}
   if(rows.has(key))entry.match='Keyword + semantic'
   entry.rank+=1/(12+i)
   rows.set(key,entry)
  })
 }
 const ranked=[...rows.values()].sort((a,b)=>b.rank-a.rank).slice(0,30)
 // Re-rank a bounded set. Prefer whole tokens and preserve numbers and acronyms.
 for(const hit of ranked){
  const words=s=>(s||'').toLowerCase().match(/[a-z0-9]+/g)||[]
  const title=words(hit.title),body=words(hit.body)
  const all=new Set([...title,...body])
  const exact=terms.filter(t=>all.has(t)).length/Math.max(1,terms.length)
  const phrase=' '+terms.join(' ')+' '
  hit.rank+=.060*exact
  // Prefer a directly matching field guide over tangential forum threads.
  if(exact===1&&!Array.isArray(hit.doc))hit.rank+=.022
  if(exact===1&&typeof hit.doc==='number')hit.rank+=.055
  if(hit.page&&body.length<15)hit.rank-=.025
  if(terms.length>1&&[title,body].some(w=>(' '+w.join(' ')+' ').includes(phrase)))hit.rank+=.080
  if(terms.length&&terms.every(t=>title.includes(t)))hit.rank+=.025
 }
 return ranked.sort((a,b)=>b.rank-a.rank)
}
export function diversify(ranked,limit=8){
 const hits=[],seen=new Set(),counts=new Map()
 for(const hit of ranked){
  const doc=JSON.stringify(hit.doc),count=counts.get(doc)||0
  const fingerprint=hit.body?.toLowerCase().replace(/\W+/g,' ').trim()
  if(count>=2||(fingerprint&&seen.has(fingerprint)))continue
  counts.set(doc,count+1);seen.add(fingerprint);hits.push(hit)
  if(hits.length===limit)break
 }
 return hits
}
export function fuse(keyword,semantic,terms=[]){
 return diversify(candidates(keyword,semantic,terms))
}
export async function shortlist(q,lib){
 const local=lib.search(q)
 const terms=q.toLowerCase().match(/[a-z0-9]{2,}/g)?.filter(w=>!['how','what','where','why','who','does','with','for','the','and','can','about','are','was','from','an','it','be','is','do','to','of','on','in','my','or','as','me'].includes(w)).slice(0,8)||[]
 const hasZim=terms.length&&inventory().some(f=>f.name.endsWith('.zim')&&!f.name.startsWith('zimgit-'))
 const useVectors=q.trim()&&coverage().some(c=>c.count>0)
 const [text,vec]=await Promise.allSettled([
  hasZim?reader({q:terms.join(' ')}):[],
  useVectors?reader({q},'semantic.py'):[]
 ])
 const extra=text.value||[]
 const score=r=>terms.reduce((n,t)=>n+Number(r.body.toLowerCase().includes(t))+Number(r.title.toLowerCase().includes(t))*.45,0)
 const keyword=[...local,...extra].sort((a,b)=>score(b)-score(a))
 const semantic=(vec.value||[]).map(h=>lib.resolveVector(h)).filter(Boolean)
 const mode=(semantic.length?'Hybrid':'Keyword')+(vec.reason?' · vector search unavailable':'')+(text.reason?' · archive text unavailable':'')
 return {pool:diversify(candidates(keyword,semantic,terms),16),mode}
}
let recent
export async function retrieve(q,lib){
 if(recent?.lib===lib&&recent.q===q&&Date.now()-recent.time<45000)return recent.value
 const {pool,mode}=await shortlist(q,lib)
 const value={hits:pool.slice(0,8),mode}
 if(pool.length>1&&process.env.FIELD_RERANK!=='0'&&existsSync('runtime/rerank/model_quantized.onnx')){
  try{
   const {scores}=await neuralScore(q,pool)
   value.hits=order(pool,scores,'neural').slice(0,8)
   value.mode+=' + MiniLM'
  }catch{value.mode+=' · reranker unavailable'}
 }
 recent={q,lib,time:Date.now(),value}
 return value
}
