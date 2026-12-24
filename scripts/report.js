import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
const runs=process.argv.slice(2).map(p=>JSON.parse(readFileSync(p)))
const first=runs[0],policies=['hybrid','neural','blend']
const labels=['Hybrid','Hybrid + MiniLM','Blended ranks']
const esc=x=>String(x).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
for(const run of runs){
 assert.deepEqual(run.states,first.states)
 assert.deepEqual(run.rows.map(r=>r.q),first.rows.map(r=>r.q))
}
const all=runs.flatMap(r=>r.rows),warm=all.filter(r=>!r.load)
const pct=(xs,p=.5)=>Math.round(xs.slice().sort((a,b)=>a-b)[Math.ceil(p*xs.length)-1])
const table=(headers,rows)=>'<table><thead><tr>'+headers.map(x=>'<th>'+esc(x)+'</th>').join('')+'</tr></thead><tbody>'+rows.map(r=>'<tr>'+r.map(c=>'<td>'+esc(c)+'</td>').join('')+'</tr>').join('')+'</tbody></table>'
function accuracy(group){
 return table(['Search','Top 1','Top 3','Top 8','MRR @ 8'],policies.map((k,i)=>{
  const a=first.summary[group][k]
  return [labels[i],...[a.top1,a.top3,a.top8].map(n=>n+' / '+a.n),a.mrr8.toFixed(3)]
 }))
}
const timing=table(['Retrieval','Median','95th percentile'],['Hybrid','Added ranking time','Hybrid + MiniLM'].map((label,i)=>{
 const times=warm.map(r=>[r.base,r.extra,r.base+r.extra][i])
 return [label,pct(times)+' ms',pct(times,.95)+' ms']
}))
const cases=JSON.parse(readFileSync('scripts/ranking-cases.json'))
const stable=runs.every(r=>r.rows.every((row,i)=>policies.every(p=>row[p]===first.rows[i][p])))
console.log(`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Fieldbook · Retrieval benchmark</title><style>
body{max-width:900px;margin:auto;padding:6vw 5vw;background:#faf9f3;color:#173e35;font:16px/1.55 system-ui}h1,h2{font:normal 44px/1.15 Georgia;margin:12px 0}h2{font-size:28px;margin-top:34px}small{font-weight:700;letter-spacing:2px}table{width:100%;border-collapse:collapse;background:white;font-size:14px;margin:15px 0}td,th{padding:10px;border-bottom:1px solid #d9dfd8;text-align:right}th{background:#16473d;color:white}td:first-child,th:first-child{text-align:left}tbody tr:nth-child(even){background:#edf4ed}section{overflow:auto}p{max-width:78ch}@media print{body{padding:0}tr{break-inside:avoid}}</style>
<small>FIELDBOOK &nbsp; / &nbsp; OFFLINE SEARCH</small><h1>Does reranking find the right passage?</h1>
<p>${esc(first.machine[0])} · ${runs.length} runs · ${first.rows.length} distinct questions · ${first.states.reduce((n,s)=>n+s.count,0).toLocaleString('en-US')} precomputed vectors</p>
<h2>New questions</h2>${accuracy('new')}
<p>Each question has a designated source title or title pattern, sometimes with a page or text requirement. Top 3 measures whether that reference reached the three excerpts used for generation. MRR averages reciprocal rank, counting misses beyond position eight as zero. Other passages can also be relevant. This test does not grade generated answers.</p>
<h2>Earlier tuning questions</h2>${accuracy('prior')}
<h2>Response time</h2>${timing}
<p>${warm.length} warm comparisons. Median model startup was ${pct(runs.map(r=>r.summary.timing.load))} ms. The first reranking step including startup took a median of ${pct(runs.map(r=>r.summary.timing.first))} ms. Timings exclude answer generation, UI and network access. Index construction was active during testing.</p>
<h2>How the comparison works</h2><p>Each question runs an uncached hybrid search. MiniLM scores the same pool of up to 16 deduplicated candidates. The neural method sorts by its scores. The blended method combines reciprocal ranks with an offset of six. Reranked time adds scoring and sorting to the paired hybrid time. The first run supplies accuracy figures. ${stable?'All reference ranks repeated across runs.':'Some reference ranks varied across runs.'} The index was partially built and frozen at the committed row counts below.</p>
<section>${table(['Source','Vectors'],first.states.map(s=>[s.source,s.count]))}</section>
<h2>Reference ranks by question</h2><p>Lower is better. A dash means no designated match in the candidate pool. Times show median warm milliseconds per question, or the first-call median when every run was cold.</p>
${['new','prior'].map(g=>'<h3>'+(g==='new'?'New questions':'Earlier questions')+'</h3><section>'+table(['Question','Hybrid','MiniLM','Blend','Hybrid ms','Added ms'],cases[g].map(([q])=>{
 const a=all.filter(r=>r.q===q),r=a[0]
 return [q,...policies.map(k=>r[k]||'—'),pct(a.map(x=>x.base)),pct(a.map(x=>x.extra))]
}))+'</section>').join('')}</html>`)
