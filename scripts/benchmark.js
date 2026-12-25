// Run from repo root. Compare against the very same uncached hybrid pool.
import {readFileSync,writeFileSync,existsSync,readdirSync,symlinkSync,mkdirSync,mkdtempSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {cpus,arch,release} from 'node:os'
import {order,score,closeReranker} from '../rerank.js'
import {collections} from '../collections.js'
const source=resolve(process.env.FIELD_ARCHIVES||'runtime/archives')
const output=process.argv[2]||'runtime/benchmark.json'
const cases=JSON.parse(readFileSync('scripts/ranking-cases.json'))
const snapshot=mkdtempSync('runtime/benchmark-')
const states=[]
for(const name of readdirSync(source)){
 if(name.endsWith('.zim')||name==='Indexed')symlinkSync(join(source,name),join(snapshot,name))
}
for(const name of readdirSync(join(source,'Vectors'))){
 const src=join(source,'Vectors',name),dest=join(snapshot,'Vectors',name)
 if(!existsSync(join(src,'state.json')))continue
 const meta=JSON.parse(readFileSync(join(src,'state.json')))
 states.push(meta)
 mkdirSync(dest,{recursive:true})
 // Only the committed prefixes are mapped. The builder appends beyond them.
 writeFileSync(join(dest,'state.json'),JSON.stringify(meta))
 if(existsSync(join(src,'clusters')))symlinkSync(join(src,'clusters'),join(dest,'clusters'))
 for(const part of ['vectors','ids','signs'])symlinkSync(join(src,part),join(dest,part))
}
process.env.FIELD_ARCHIVES=resolve(snapshot)
const {shortlist}=await import('../archives.js')
const lib=collections(),rows=[]
const pct=(xs,p)=>xs.slice().sort((a,b)=>a-b)[Math.ceil(xs.length*p)-1]
const stats=xs=>({median:pct(xs,.5),p95:pct(xs,.95),mean:xs.reduce((a,b)=>a+b,0)/xs.length})
const policies=['hybrid','neural','blend']
function summarize(data){
 const out={}
 for(const key of policies){
  const ranks=data.map(row=>row[key])
  const matched=k=>ranks.filter(r=>r>0&&r<=k).length
  out[key]={n:data.length,top1:matched(1),top3:matched(3),top8:matched(8),mrr8:ranks.reduce((s,r)=>s+(r&&r<=8?1/r:0),0)/ranks.length}
 }
 return out
}
const tasks=Object.entries(cases).flatMap(([group,list])=>list.map(test=>({group,test})))
// Deterministic interleaving separates the fixed references from earlier tuning cases.
let load=0
try{
 for(let i=0;i<tasks.length;i++){
  const {group,test:[q,title,page,body]}=tasks[(i*11)%tasks.length]
  const start=performance.now()
  const {mode,pool}=await shortlist(q,lib)
  if(mode.includes('unavailable')||!pool.length)throw Error(q+' '+mode+' ('+pool.length+')')
  const middle=performance.now()
  const result=await score(q,pool)
  const neural=order(pool,result.scores,'neural')
  const blend=order(pool,result.scores)
  const end=performance.now()
  load+=result.load
  const row={group,q,mode,size:pool.length,base:middle-start,extra:end-middle,load:result.load}
  const match=h=>new RegExp(title,'i').test(h.title)&&(!page||page===Number(h.page))&&(!body||new RegExp(body,'i').test(h.body))
  for(const [key,list] of Object.entries({hybrid:pool,neural,blend}))row[key]=list.findIndex(match)+1
  row.candidates=pool.map((h,j)=>({title:h.title,page:h.page,para:h.para,match:match(h),logit:result.scores[j]}))
  rows.push(row)
  console.log(i+1,group,Math.round(row.base),Math.round(row.extra),row.hybrid,row.neural,row.blend,q)
 }
}finally{closeReranker()}
const warm=rows.filter(r=>!r.load)
const summary={new:summarize(rows.filter(r=>r.group==='new')),prior:summarize(rows.filter(r=>r.group==='prior')),
 timing:{load,first:rows[0].extra,warmCount:warm.length,hybrid:stats(warm.map(r=>r.base)),extra:stats(warm.map(r=>r.extra)),reranked:stats(warm.map(r=>r.base+r.extra))}}
writeFileSync(output,JSON.stringify({machine:[cpus()[0].model,arch(),release()],states,summary,rows},null,2))
console.log(JSON.stringify(summary))
