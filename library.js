import {completionPath} from './runtime-paths.js'
import {data,guides} from './data-paths.js'
import {analyze,excerpt} from './relevance.js'
import { DatabaseSync } from 'node:sqlite'
import { readFileSync,readdirSync,existsSync } from 'node:fs'
import { execFile,execFileSync } from 'node:child_process'
import {promisify} from 'node:util'
import os from 'node:os'
const run=promisify(execFile)
const engine=completionPath
const catalog=[['Qwen3 · 4B',data+'/models/qwen3-4b.gguf',8],['Qwen 2.5 · 1.5B',data+'/models/qwen-1.5b.gguf',8],['Qwen 2.5 · 0.5B',data+'/models/qwen-0.5b.gguf',4]]
export function memoryTier(gib,pressure){
 if(pressure>=4)return .5
 if(pressure>=2||gib<8)return 1.5
 return gib>=16?14:4
}
function models(){
 let pressure=1
 if(process.platform==='darwin')try{
  pressure=Number(execFileSync('/usr/sbin/sysctl',['-n','kern.memorystatus_vm_pressure_level'],{stdio:['ignore','pipe','ignore'],timeout:500}))
 }catch{}
 const tier=memoryTier(os.totalmem()/2**30,pressure)
 return catalog.filter(([,file],i)=>existsSync(engine)&&existsSync(file)&&[4,1.5,.5][i]<=tier)
}
export const modelName=()=>models()[0]?.[0]||'Search only'
export function library(dir=guides){
 const docs=readdirSync(dir,{withFileTypes:true}).filter(f=>f.isFile()&&!f.name.startsWith('._')&&/\.(txt|md)$/i.test(f.name)).map((f,id)=>{
  const [title,source,...body]=readFileSync(dir+'/'+f.name,'utf8').split(/\r?\n/)
  return {id,title,source,body:body.join('\n').trim().split(/\n\n+/)}
 })
 const db=new DatabaseSync(':memory:')
 db.exec("CREATE VIRTUAL TABLE passages USING fts5(doc UNINDEXED, para UNINDEXED, body, tokenize='porter unicode61')")
 const add=db.prepare('insert into passages values (?,?,?)')
 docs.forEach(d=>d.body.forEach((p,n)=>add.run(d.id,n,p)))
 function search(q){
  const terms=(q.toLowerCase().match(/[a-z0-9]+/g)||[]).filter(t=>t.length>1&&!('the an how can could what would is of do before does my should about for to from we are it if when me in where which with and or at you tell'.split(' ').includes(t)))
  if(!terms.length)return []
  return db.prepare('select doc,para,body from passages where passages match ? order by rank limit 4').all(terms.join(' OR '))
 }
 return {docs,search}
}
let busy=false
export function currentEvidence(hits){
 // Preserve historical results for reading but never pass them into the generator.
 return hits.filter(h=>!/^Historical · |^Shop Work \(1942\)|^Keep Food and Water Safe After a Natural Disaster - CDC \(2008\)/i.test(h.title||''))
}
export async function answer(q,hits){
 hits=currentEvidence(hits)
 if(!hits.length)return {note:'No matching passage. Try a different term.'}
 if(busy)return {note:'Model busy. Matching passages are available below.'}
 busy=true
 try{
  const labels=hits.filter(h=>h.official)
  const plan=analyze(q)
  const mixed=labels.length&&(plan.needs.length||hits.some(h=>h.overview)||!hits[0].official||!hits[0].priority)&&hits.some(h=>!h.official)
  const evidence=mixed?hits.filter(h=>!h.official||h===labels[0]):labels.length?[labels[0]]:hits
  const prompt='<|im_start|>system\nAnswer each part of the question separately using only the excerpts. Explicitly name any part the evidence does not cover. If instructions depend on an unspecified product model or version, ask which one and do not combine procedures for different models. Never infer a treatment or select a medication from a product label alone. Do not give individual medication or dosing instructions. If the answer is missing, say "Insufficient evidence". Do not invent facts or citations.'+(labels.length?' Attribute product claims only to the named product label. Keep general guidance separate. Do not recommend personal dosing, infer safety or interpret missing warnings. Refer to the complete label for dosing and interactions.':'')+'<|im_end|>\n<|im_start|>user\n'+evidence.slice(0,3).map(h=>(h.title.slice(0,100)+' — '+excerpt(h,plan,780)).replaceAll('<','')).join('\n')+'\nQuestion: '+q.replaceAll('<','')+'<|im_end|>\n<|im_start|>assistant\n'
  for(const [model,file] of models()){
   for(const flags of [[],['--device','none','-ngl','0']]){
    try{
     const {stdout}=await run(engine,[...flags,'-no-cnv','-m',file,'-n','140','-c','2048','-t','4','--no-display-prompt','--temp','0','-p',prompt],{timeout:45000,killSignal:'SIGKILL'})
     const text=stdout.split(/\[end of text\]|<\|im_end\|>/)[0].trim()
     if(text)return {text,model,backend:flags.length?'CPU':'Auto'}
    }catch(e){if(e.killed)break}
   }
  }
  return {note:'Generation unavailable. Read the original passages below.'}
 }finally{busy=false}
}

export async function inferNavigation(q,outdoor=false){
 if(busy)return null
 busy=true
 try{
  const prompt=outdoor?'<|im_start|>system\nClassify the intent of this question. Return only one JSON object. Looking for somewhere to hunt or scout game: {"kind":"hunting"}. Seeking a place to observe animals or explore public land: {"kind":"wildlife"}. Facts, rules, techniques, products, street names, or any other request: {"kind":"other"}. Never give locations or advice. /no_think<|im_end|>\n<|im_start|>user\n'+q.replaceAll('<','')+'<|im_end|>\n<|im_start|>assistant\n<think>\n\n</think>\n\n':'<|im_start|>system\nClassify a request for offline maps. Return only JSON. Copy location names verbatim. Use empty from when starting here. Do not invent places. For informational questions output {"kind":"library"}. For a local place lookup output {"kind":"nearby","to":"search term"}. For directions output {"kind":"route","from":"","to":"destination","via":[]}. Example: I am heading to Denver from home and want to stop at Flagstaff first => {"kind":"route","from":"home","to":"Denver","via":["Flagstaff"]}. /no_think<|im_end|>\n<|im_start|>user\n'+q.replaceAll('<','')+'<|im_end|>\n<|im_start|>assistant\n<think>\n\n</think>\n\n'
  for(const [,file] of models()){
   try{
    const {stdout}=await run(engine,['-no-cnv','-m',file,'-n','110','-c','1024','-t','4','--no-display-prompt','--temp','0','-p',prompt],{timeout:25000,killSignal:'SIGKILL'})
    return JSON.parse(stdout.match(/\{[^{}]*\}/)?.[0])
   }catch(e){if(e.killed)break}
  }
  return null
 }finally{busy=false}
}
