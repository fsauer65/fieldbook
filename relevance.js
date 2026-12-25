// The same concept groups drive indexed lookup and evidence selection.
// Keep the original question intact for the encoder and the cross-encoder.
const stop=new Set(('have has had show please tell would should could how what where why who does with for the and can about are was from an it be is do to of on in my or as me use using want need which we you there give like way best really very some much any its this that').split(' '))
const tokens=text=>text.toLowerCase().match(/[a-z0-9]+/g)||[]
const actions=[
 'treat treatment treating treated management therapy',
 'medications medication medicine medicines drugs drug antibiotics antibiotic analgesics',
 'repair repairs repairing fix fixing mend',
 'prevent prevention preventing avoid avoiding',
 'clean cleaning cleanse wash washing',
 'purify purification purified disinfect disinfection disinfecting',
 'store stored storing storage preserve preservation',
 'cause causes caused causing','symptom symptoms signs','risks risk hazards dangers','tools equipment supplies',
]
const groups=[...actions,
 'cut cuts wound wounds laceration lacerations gash','burn burns scald scalds',
 'fracture fractures broken','bleed bleeding hemorrhage','infection infections infected',
 'food foods','battery batteries','rope ropes cord cordage','knot knots',
 'flood floods flooding','fire fires wildfire wildfires','leak leaks leaking'
].map(s=>s.split(' '))
const facets=new Set(groups.slice(0,actions.length))
function group(t){return groups.find(g=>g.includes(t))||[t]}
export function analyze(q){
 const terms=[...new Set(tokens(q).filter(t=>t.length>1&&!stop.has(t)))].slice(0,14)
 const concepts=[...new Set(terms.map(group))]
 const topic=concepts.filter(g=>!facets.has(g))
 const clauses=q.split(/\b(?:and|also|plus)\b|[?;]/i)
  .map(s=>tokens(s).filter(t=>t.length>1&&!stop.has(t)).join(' '))
  .filter(s=>s.includes(' '))
 return {terms,clauses,topic:topic.length?topic:concepts,needs:topic.length?concepts.filter(g=>facets.has(g)):[]}
}
export function expressions({topic,needs,terms}){
 if(!topic.length||!needs.length)return []
 const clause=g=>'('+g.map(t=>'"'+t+'"').join(' OR ')+')'
 // Try joint matches first, then relax qualifiers for sparse collections.
 const focus=topic.slice(0,4).map(clause)
 const variants=[focus.join(' AND ')]
 if(focus.length>1)variants.push('('+focus.join(' OR ')+')')
 const phrase=topic.map(g=>g.find(t=>terms.includes(t)))
 const exact=topic.length>1?['"'+phrase.join(' ')+'"']:[]
 return exact.concat(variants.flatMap(base=>needs.slice(0,3).map(g=>base+' AND '+clause(g))))
}
export function evidence(hit,plan){
 const sequence=tokens(hit.body||''),body=new Set(sequence),title=new Set(tokens(hit.title||''))
 const heading=new Set(tokens(hit.heading||''))
 const has=g=>g.some(t=>body.has(t)||title.has(t))
 const anchors=plan.topic.filter(has).length
 const positions=plan.topic.map(g=>sequence.flatMap((w,i)=>g.includes(w)?[i]:[]))
 // Nearby concepts convey more than separate mentions across an entire page.
 const centers=positions.flat().filter(i=>positions.every((ps,k)=>title.size&&plan.topic[k].some(t=>title.has(t))||ps.some(j=>Math.abs(i-j)<=7)))
 const phrase=plan.topic.map(g=>g.find(t=>plan.terms.includes(t))).join(' ')
 const direct=plan.topic.length>1&&(' '+sequence.join(' ')+' ').includes(' '+phrase+' ')
 const incidental=direct&&!plan.topic.every(g=>g.some(t=>title.has(t)))&&
  /\b(?:resemble|mistaken for|confused with|similar to|unlike|instead of)\b/i.test(hit.body.slice(0,hit.body.toLowerCase().indexOf(phrase)))
 const adjacent=plan.topic.length>1&&positions[0].some(i=>positions.every((ps,k)=>ps.includes(i+k)))
 const close=centers.length>0||plan.topic.every(g=>g.some(t=>title.has(t)))
 const focus=centers.length?centers:positions.flat()
 const needs=plan.needs.filter(g=>sequence.some((w,i)=>g.includes(w)&&(focus.some(j=>Math.abs(i-j)<65)||!focus.length)))
 const exact=plan.terms.filter(t=>body.has(t)||title.has(t)).length
 const named=plan.topic.filter(g=>g.some(t=>title.has(t))).length
 const topical=plan.topic.filter(g=>g.some(t=>heading.has(t))).length
 const competing=groups.slice(actions.length).some(g=>!plan.topic.includes(g)&&g.some(t=>heading.has(t)))
 const support=plan.topic.filter(g=>sequence.filter(t=>g.includes(t)).length>=2).length
 return {anchors,needs,close,direct,adjacent,topical,competing,incidental,score:topical*4+(direct?5:adjacent?3:0)+anchors*2+needs.length*2+named+exact*.4+support+(close?4:0)}
}
export function select(rows,plan,limit=8){
 if(!plan.needs.length)return rows.slice(0,limit)
 const scored=rows.map((hit,i)=>({hit,i,...evidence(hit,plan)}))
 const best=Math.max(0,...scored.map(s=>s.anchors))
 const focused=scored.some(s=>s.close&&s.needs.length)
 const precise=scored.some(s=>s.adjacent&&s.needs.length)
 const remaining=scored.filter(s=>{
  if(s.hit.official||!plan.topic.length)return true
  if(s.topical&&s.needs.length)return true
  if(/\b(bibliography|references|personal communication|acknowledgments|table of contents)\b/i.test(s.hit.heading||''))return false
  if(precise&&s.incidental)return false
  if(precise&&plan.topic.length===2&&!s.topical&&!s.close&&s.hit.queries?.length===1)return false
  if(s.hit.queries?.length>=2||s.hit.queries?.includes(0)&&(!focused||s.anchors&&s.needs.length))return true
  if(s.direct&&(!focused||s.needs.length))return true
  if(focused)return s.close&&s.needs.length&&(s.adjacent||plan.topic.length!==2||!precise)
  if(!best)return false
  return s.anchors>=Math.min(2,plan.topic.length)&&(s.close||s.needs.length)
 })
 const missing=new Set(plan.needs),out=[]
 while(remaining.length&&out.length<limit){
  const weight=s=>{
   // Prefer a nearby section in a matched manual for follow-up questions
   // when its heading shares the subject and it addresses a missing intent.
   const first=out[0]
   const related=first&&s.topical&&s.needs.some(n=>missing.has(n))&&s.hit.doc===first.doc?
    .20/(1+Math.abs(first.para-s.hit.para)/24):0
   const gain=s.needs.some(n=>missing.has(n)) ? .11 : 0
   return 1/(4+s.i)+.012*s.score+.085*s.topical+gain+related+
    .02*(s.hit.queries?.length||0)-(s.competing ? .16 : 0)
  }
  remaining.sort((a,b)=>weight(b)-weight(a))
  const [s]=remaining.splice(0,1)
  out.push(s.hit)
  for(const n of s.needs)missing.delete(n)
 }
 return out
}

// Send the matching context to the model, even when it occurs late in a page.
export function excerpt(hit,plan,size=800){
 const text=hit.body
 const warning=/\b(?:do not|never|avoid|must not|should not)\s*[:–—-]/i
 if(warning.test(text)&&/[•♦▪]/u.test(text))return text.length<=size?text:'List with safety restrictions. Read the complete section before interpreting these instructions.'
 if(text.length<=size)return text
 const positions=[...text.toLowerCase().matchAll(/[a-z0-9]+/g)]
 const focus=positions.filter(m=>plan.topic.some(g=>g.includes(m[0])))
 const relevant=positions.find(m=>plan.needs.some(g=>g.includes(m[0]))&&focus.some(t=>Math.abs(t.index-m.index)<350))
 const center=(relevant||focus[0])?.index||0
 const start=Math.min(text.length-size,Math.max(0,center-Math.floor(size/2)))
 return (start?'…':'')+text.slice(start,start+size)+(start+size<text.length?'…':'')
}

export function subqueries(plan){
 if(plan.needs.length<2)return plan.clauses.length>1?plan.clauses.slice(0,2):[]
 const subject=plan.terms.filter(t=>plan.topic.some(g=>g.includes(t))).join(' ')
 return plan.needs.slice(0,2).map(g=>subject+' '+g[0])
}

// A page starting mid-list may invert a prohibition on the previous page.
export function orphanWarning(previous,body){
 return /^.{0,45}[•♦▪]/u.test(body)&&/\b(?:do not|never|avoid|must not|should not)\s*[:–—-]/i.test(previous.slice(-650))
}

// A model window can begin inside a list even though the reader has its
// whole section. Keep an introductory prohibition visible in every excerpt.
export function withContext(hit,section){
 const prefix=hit.heading?hit.heading+' — ':''
 const fragment=prefix&&hit.body.startsWith(prefix)?hit.body.slice(prefix.length):hit.body
 const offset=section.indexOf(fragment)
 if(offset<=0)return hit
 const prior=section.slice(Math.max(0,offset-1200),offset)
 const intro=[...prior.matchAll(/\b(?:do not|never|avoid|must not|should not)\s*[:–—-]/ig)].at(-1)
 if(!intro||!/[•♦▪]/u.test(prior.slice(intro.index)+fragment.slice(0,180)))return hit
 const context=prior.slice(intro.index)
 return {...hit,body:prefix+context+fragment,warning:intro[0]}
}
