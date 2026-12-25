// Run from the app core or repository root with FIELD_ARCHIVES set.
// Measures source-title retrieval, excluding answer generation.
import {pathToFileURL} from 'node:url'
import {resolve} from 'node:path'
const load=name=>import(pathToFileURL(resolve(name+'.js')))
const {collections}=await load('collections')
const {retrieve,clearResults}=await load('archives')
const {closeReranker}=await load('rerank')
const cases=[
 ['replace battery in iphone',/^iphone .*battery replacement$/i],
 ['how do i replace the battery in my iphone 13',/^iphone 13 battery replacement$/i],
 ['replace screen on galaxy s10',/galaxy s10 screen replacement/i],
 ['replace battery in macbook air',/macbook air.*battery replacement/i],
 ['replace nintendo switch fan',/nintendo switch.*fan replacement/i],
 ['iphone 12 lightning connector replacement',/iphone 12 lightning connector.*replacement/i],
 ['Nelson Mandela',/^Nelson Mandela$/i],
 ['Euler equations fluid dynamics',/^Euler equations \(fluid dynamics\)$/i],
 ['GPS satellite position and time',/^How GPS works$/i],
 ['flash floods',/^Before a flood$/i],
 ['Giardia drinking water',/^Giardia: Drinking Water Factsheet$/i],
 ['standard bowline',/^Knots for Mountaineering$/i]
]
const lib=collections()
const modes=process.argv.slice(2)
if(!modes.length)modes.push('baseline','library')
const stats={}
for(const mode of modes)stats[mode]=[]
for(const [i,[q,pattern]] of cases.entries()){
 for(const mode of (i%2?[...modes].reverse():modes)){
  clearResults()
  process.env.FIELD_LIBRARY_SEARCH=mode==='baseline'?'0':'1'
  const start=performance.now()
  const {hits,mode:engine}=await retrieve(q,lib)
  const ms=Math.round(performance.now()-start)
  const rank=hits.findIndex(h=>pattern.test(h.title))+1
  stats[mode].push({rank,ms})
  console.log(JSON.stringify({mode,q,rank,ms,engine,titles:hits.map(h=>h.title)}))
 }
}
closeReranker()
for(const [mode,rows] of Object.entries(stats)){
 const times=rows.map(r=>r.ms).sort((a,b)=>a-b)
 console.log(JSON.stringify({mode,n:rows.length,top1:rows.filter(r=>r.rank===1).length,
 top3:rows.filter(r=>r.rank&&r.rank<=3).length,median:(times[5]+times[6])/2,
 mean:Math.round(times.reduce((a,b)=>a+b)/rows.length),max:times.at(-1)}))
}
