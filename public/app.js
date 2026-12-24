import {atlas} from './atlas.js'
const $=id=>document.getElementById(id)
function add(parent,tag,text,cls=''){
 const el=document.createElement(tag)
 el.textContent=text;el.className=cls;parent.append(el);return el
}
async function api(url,data={}){
 const r=await fetch('/'+url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)})
 const v=await r.json();if(!r.ok)throw Error(v.error);return v
}
function tab(id){
 document.querySelectorAll('section').forEach(e=>e.hidden=e.id!==id)
 document.querySelectorAll('[data-tab]').forEach(e=>e.classList.toggle('on',e.dataset.tab===id))
 window.scrollTo(0,0)
}
document.querySelectorAll('[data-tab]').forEach(e=>e.onclick=()=>tab(e.dataset.tab))
const initial=await api('library'),{model}=initial
$('model').textContent=model
async function read(id,n){
 const d=await api('doc',{id})
 tab('library')
 const el=$('reader');el.hidden=false;$('sourceNote').hidden=false;el.replaceChildren()
 add(el,'h2',d.title);add(el,'small',d.source)
 if(d.original){
  const link=add(el,'a','Open original PDF ↗')
  link.href='/original/'+id+'.pdf#page='+(Number(d.labels[n]?.match(/\d+/)?.[0])||1)
  link.target='_blank';link.rel='noopener'
 }
 if(n===-1&&d.summary)add(el,'p',d.summary,'active')
 const paragraphs=d.body.map((p,i)=>{
  const e=add(el,'div','',i===n?'active':'')
  if(d.labels?.[i])add(e,'small',d.labels[i])
  add(e,'p',p);return e
 })
 el.scrollIntoView()
 if(n!==undefined)paragraphs[n]?.scrollIntoView({block:'center'})
}
const topics=[
 ['Health & first aid','Medical guides and emergency care',/medicine/],
 ['Food & water','Growing, preserving and treating water',/food-preparation|gardening|water/],
 ['Shelter & repairs','Home projects, tools and vehicles',/diy\.|mechanics\.|ifixit/],
 ['Outdoor skills','Navigation, knots and fieldcraft',/outdoors\.|knots|How GPS works/],
 ['Emergency planning','Disasters, communications and field guides',/post-disaster|ham\.|Before a flood|Field station/],
 ['General reference','Wikipedia and other reference works',/wikipedia/]
]
const group=name=>topics.find(t=>t[2].test(name))||topics.at(-1)
let current=null,seq=0,timer
function selectTopic(topic){
 current=topic
 $('filter').value=''
 renderShelf()
}
function titleButton(el,d){
 add(el,'button',d.title+'  ↗').onclick=()=>read(d.id)
}
async function renderShelf(){
 const request=++seq,q=$('filter').value.trim(),home=!current&&!q
 const shelf=$('shelf'),results=$('onlineResults')
 results.replaceChildren();shelf.replaceChildren()
 $('reader').hidden=true;$('sourceNote').hidden=true
 $('categories').hidden=home
 $('topic').hidden=!current
 $('topic').textContent=current?.[0]||''
 $('filter').placeholder=current?'Search this category':'Search the library'
 shelf.classList.toggle('topics',home)
 $('inventory').textContent=home?'Browse by category':'Searching…'
 if(home){
  for(const t of topics){
   const b=add(shelf,'button','')
   add(b,'strong',t[0]);add(b,'span',t[1]);b.onclick=()=>selectTopic(t)
  }
  return
 }
 try{
  const data=await api('library',{q,browse:true})
  if(request!==seq)return
  const docs=data.docs.filter(d=>!current||group(d.collection||d.title)===current)
  const names=data.archives.map(a=>a.name).filter(n=>n.endsWith('.zim')&&!n.startsWith('zimgit-')&&(!current||group(n)===current))
  $('inventory').textContent=q?'Matching titles':names.length?'Type above to search the full archives in this category.':'Browse titles'
  if(!q&&names.length){
   const source=add(shelf,'div','','sources')
   for(const n of names)add(source,'span',n.startsWith('wikipedia')?n.includes('medicine')?'Medical Wikipedia':'English Wikipedia':n.startsWith('ifixit')?'iFixit':n.split('.')[0].toUpperCase()+' · Stack Exchange')
  }
  for(const d of docs)titleButton(shelf,d)
  if(q&&names.length){
   results.textContent='Searching offline archives…'
   const rows=await api('browse',{q,names})
   if(request!==seq)return
   results.replaceChildren()
   if(rows.length)add(results,'h2','Archive matches')
   for(const d of rows)titleButton(results,d)
   if(!docs.length&&!rows.length)$('inventory').textContent='No matches. Try fewer words.'
  }else if(q&&!docs.length)$('inventory').textContent='No matching titles.'
 }catch{if(request===seq)results.textContent='Could not search the library. Check the archive drive.'}
}
$('categories').onclick=()=>selectTopic(null)
$('filter').oninput=()=>{seq++;clearTimeout(timer);timer=setTimeout(renderShelf,300)}
document.querySelector('[data-tab="library"]').onclick=()=>{selectTopic(null);tab('library')}
renderShelf()

for(const b of $('prompts').children)b.onclick=()=>{$('q').value=b.textContent;$('query').requestSubmit()}
let turn=0
async function ask(generate){
 const q=$('q').value.trim(),r=$('results')
 if(!q)return
 const id=++turn;r.textContent='Searching…'
 try{
  const {hits,mode}=await api('search',{q})
  if(id!==turn)return
  r.replaceChildren()
  if(!hits.length){add(r,'p','No matches in the pilot library. Try another question.');return}
  const box=add(r,'div','')
  add(r,'div','MATCHING PASSAGES · '+mode.toUpperCase(),'eyebrow')
  for(const [idx,h] of hits.entries()){
   const a=add(r,'article','')
   add(a,'button',h.title+' · '+(h.page?'p. '+h.page+' · '+h.kind:h.para===-1?'Summary':'§'+(h.para+1))+' ↗').onclick=()=>read(h.doc,h.para)
   if(generate&&idx>=3)add(a,'small',' · Additional search result')
   if(h.page){const pdf=add(a,'a',' Original PDF');pdf.href='/original/'+h.doc+'.pdf#page='+h.page;pdf.target='_blank';pdf.rel='noopener'}
   add(a,'small',h.match);add(a,'p',h.body)
  }
  if(!generate)return
  box.textContent='Generating locally… You can read the passages now.'
  const result=await api('ask',{q})
  box.replaceChildren()
  if(!result.text){add(box,'p',result.note);return}
  const a=add(box,'article','')
  add(a,'small',result.model+' · '+result.backend)
  add(a,'p',result.text)
  add(a,'div','AI draft · Check the original passages before relying on this answer.','warning')
 }catch(e){add(r,'p',e.message)}
}
$('query').onsubmit=e=>{e.preventDefault();ask(true)}
$('search').onclick=()=>ask(false)
let gps
async function poll(data={}){
 try{
  const next=await api('gps',data),select=$('devices')
  if(next.devices.join()!==[...select.options].map(o=>o.value).join()){
   select.replaceChildren();for(const d of next.devices)add(select,'option',d)
  }
  $('connect').disabled=!select.value
  $('stop').disabled=!next.port
  $('status').textContent=next.error||(next.live?'Live position':next.port?'Waiting for a valid fix':select.value?'Ready to connect':'No USB serial receiver detected')
  $('fix').textContent=next.fix?(next.live?'':'Stale · ')+next.fix.lat.toFixed(6)+', '+next.fix.lon.toFixed(6)+' · '+new Date(next.fix.time).toLocaleTimeString():''
  gps=next
 }catch(e){$('status').textContent=e.message;gps=null}
}
$('connect').onclick=()=>poll({device:$('devices').value,baud:$('baud').value})
$('stop').onclick=()=>poll({device:''})
$('verify').onclick=async()=>{
 const r=await api('sample')
 $('sim').textContent='Simulation only · '+r.lat.toFixed(5)+', '+r.lon.toFixed(5)+' · live fix unchanged'
}
atlas(api,initial.regional,async()=>{await poll();return gps?.live?[gps.fix.lat,gps.fix.lon]:null},initial.area)
poll();setInterval(()=>poll(),2000)
