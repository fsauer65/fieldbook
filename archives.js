import {data} from './data-paths.js'
import {analyze,evidence,select,subqueries} from './relevance.js'
import {score as neuralScore,order} from './rerank.js'
import {execFile} from 'node:child_process'
import {existsSync,readdirSync,statSync,readFileSync} from 'node:fs'
import {join} from 'node:path'
const root=process.env.FIELD_ARCHIVES||'runtime/archives'
export function inventory(){
 if(!existsSync(root))return []
 const files=readdirSync(root), medicine=files.filter(f=>/^wikipedia_en_medicine.*\.zim$/.test(f)).sort().at(-1)
 return files.filter(f=>!f.startsWith("wikipedia_en_medicine")||f===medicine).filter(f=>/\.zim(\.part)?$/.test(f)).map(name=>{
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
export const article=doc=>doc[0]==='DailyMed'?reader({doc},'medications.py'):reader({file:doc[0],path:doc[1]})
export const medicines=(q,browse=true)=>reader({q:q.slice(0,240),browse},'medications.py')
export function clearResults(){recent=undefined}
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
   if(rows.has(key)){entry.match='Keyword + semantic';entry.queries=hit.queries;entry.similarity=hit.similarity}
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
export function diversify(ranked,limit=8,perDoc=2){
 const hits=[],seen=new Set(),counts=new Map()
 for(const hit of ranked){
  const doc=JSON.stringify(hit.doc),count=counts.get(doc)||0
  const fingerprint=hit.body?.toLowerCase().replace(/\W+/g,' ').trim()
  if(fingerprint?.length>180&&hits.some(h=>{
   const a=h.body.toLowerCase().replace(/\W+/g,' ').trim()
   return a.includes(fingerprint.slice(45,175))||a.length>180&&fingerprint.includes(a.slice(45,175))
  }))continue
  if(count>=perDoc||(fingerprint&&seen.has(fingerprint)))continue
  counts.set(doc,count+1);seen.add(fingerprint);hits.push(hit)
  if(hits.length===limit)break
 }
 return hits
}
export function fuse(keyword,semantic,terms=[]){
 return diversify(candidates(keyword,semantic,terms))
}
export async function shortlist(q,lib){
 const plan=analyze(q),{terms}=plan
 const local=lib.search(terms.join(' '),plan)
 const hasZim=terms.length&&inventory().some(f=>f.name.endsWith('.zim')&&!f.name.startsWith('zimgit-'))
 const useVectors=q.trim()&&coverage().some(c=>c.count>0)
 const [text,vec,med]=await Promise.allSettled([

  hasZim?reader({q:(plan.needs.length?terms.filter(t=>plan.topic.some(g=>g.includes(t))):terms).join(' '),terms}):[],
  useVectors?reader({q,parts:subqueries(plan)},'semantic.py'):[],
  terms.length&&(existsSync(join(root,'DailyMed.sqlite'))||existsSync(join(root,'WikiMed.sqlite')))?medicines(q,false):[]
 ])
 const extra=text.value||[]
 const keyword=[...local,...extra].map(hit=>({hit,score:evidence(hit,plan).score}))
  .sort((a,b)=>b.score-a.score).map(x=>x.hit)
 const semantic=[...(vec.value||[]).map(h=>{
  const resolved=lib.resolveVector(h)
  return resolved&&{...resolved,queries:h.queries}
 }).filter(Boolean),...(med.value||[])]
 const official=semantic.filter(h=>h.official&&h.priority).slice(0,1)
 const overview=semantic.find(h=>h.overview)
 if(overview)official.push(overview)
 const mode=(semantic.length?'Hybrid':'Keyword')+(vec.reason?' · vector search unavailable':'')+(text.reason?' · archive text unavailable':'')
 return {pool:diversify(select(candidates(keyword,semantic,terms).filter(h=>lib.safePassage?.(h)!==false),plan,26),16,4).map(h=>lib.context?.(h)??h),mode:mode+(med.reason?' · medication index unavailable':''),official}
}
let recent
export async function retrieve(q,lib){
 if(recent?.lib===lib&&recent.q===q&&Date.now()-recent.time<45000)return recent.value
 const {pool,mode,official}=await shortlist(q,lib)
 const value={hits:pool,mode}
 if(pool.length>1&&process.env.FIELD_RERANK!=='0'&&existsSync(data+'/rerank/model_quantized.onnx')){
  try{
   const {scores}=await neuralScore(q,pool)
   value.hits=order(pool,scores,'blend')
   value.mode+=' + MiniLM'
  }catch{value.mode+=' · reranker unavailable'}
 }
 value.hits=diversify(select(value.hits,analyze(q)),8,3)
 if(official.length){
  const pinned=official.map(h=>({...h,match:h.official?'DailyMed · '+h.section:'WikiMed'}))
  value.hits=diversify([...pinned,...value.hits.filter(h=>!h.official)])
 }
 recent={q,lib,time:Date.now(),value}
 return value
}
