import {listen} from './read-aloud.js'
import {countryBounds,mapPoint,indicators,values,number,ranking,matching} from './world-data.js'

function svg(parent,tag,attrs){
 const element=document.createElementNS('http://www.w3.org/2000/svg',tag)
 for(const [name,value] of Object.entries(attrs))element.setAttribute(name,value)
 parent.append(element)
 return element
}
function map(panel,shapes,add,choose){
 const box=add(panel,'div','','worldMap')
 const globe=svg(box,'svg',{viewBox:'0 0 1080 540','aria-label':'World map. Pinch to zoom, swipe or drag to pan, or choose a country from the list.'})
 const g=svg(globe,'g',{})
 for(let x=0;x<=1080;x+=90)svg(g,'line',{x1:x,x2:x,y1:0,y2:540})
 for(let y=0;y<=540;y+=90)svg(g,'line',{x1:0,x2:1080,y1:y,y2:y})
 const label=add(box,'span','Select a country','mapHint')
 const controls=add(box,'div','','mapButtons')
 const marker=svg(globe,'circle',{r:13,fill:'none',stroke:'#ffad35','stroke-width':5,'pointer-events':'none',display:'none'})
 let focusPoint,selected='Select a country'
 globe.onpointerleave=()=>{label.textContent=selected}
 let zoom=1,x=0,y=0,drag,moved=false
 function view(z,px=540,py=270){
  const old=zoom
  zoom=Math.max(1,Math.min(32,z))
  x=Math.max(1080-1080*zoom,Math.min(0,px-(px-x)*zoom/old))
  y=Math.max(540-540*zoom,Math.min(0,py-(py-y)*zoom/old))
  if(focusPoint){
   marker.setAttribute('cx',x+focusPoint[0]*zoom)
   marker.setAttribute('cy',y+focusPoint[1]*zoom)
  }
  g.setAttribute('transform','translate('+x+' '+y+') scale('+zoom+')')
 }
 for(const [title,caption,factor] of [['Zoom in','+',1.7],['Zoom out','−',1/1.7],['Reset map','Fit',0]]){
  const b=add(controls,'button',caption)
  b.title=title
  b.setAttribute('aria-label',title)
  b.onclick=()=>view(zoom*factor)
 }
 function point(e){
  const r=globe.getBoundingClientRect()
  return [(e.clientX-r.left)*1080/r.width,(e.clientY-r.top)*540/r.height]
 }
 // Chromium delivers Mac trackpad pinches as Ctrl-wheel events.
 globe.addEventListener('wheel',e=>{
  if(e.ctrlKey){
   e.preventDefault()
   view(zoom*Math.exp(-e.deltaY*.01),...point(e))
  }else if(zoom>1){
   e.preventDefault()
   const unit=e.deltaMode===1?16:e.deltaMode===2?globe.clientHeight:1
   const scale=1080/globe.getBoundingClientRect().width*unit
   x-=e.deltaX*scale
   y-=e.deltaY*scale
   view(zoom)
  }
 },{passive:false})
 const pointers=new Map()
 function gesture(){
  const [a,b]=pointers.values()
  if(!a)return null
  if(!b)return {cx:a[0],cy:a[1],span:0}
  return {cx:(a[0]+b[0])/2,cy:(a[1]+b[1])/2,span:Math.hypot(a[0]-b[0],a[1]-b[1])}
 }
 globe.onpointerdown=e=>{
  if(e.button!==0)return
  pointers.set(e.pointerId,point(e))
  moved=pointers.size>1
  drag=gesture()
  if(moved)for(const id of pointers.keys())globe.setPointerCapture(id)
 }
 globe.onpointermove=e=>{
  if(!pointers.has(e.pointerId))return
  pointers.set(e.pointerId,point(e))
  const next=gesture()
  const dx=next.cx-drag.cx,dy=next.cy-drag.cy
  if(!moved&&Math.hypot(dx,dy)*globe.clientWidth/1080<4)return
  moved=true
  globe.setPointerCapture(e.pointerId)
  x+=dx
  y+=dy
  view(drag.span&&next.span?zoom*next.span/drag.span:zoom,next.cx,next.cy)
  drag=next
 }
 globe.onpointerup=globe.onpointercancel=globe.onlostpointercapture=e=>{
  pointers.delete(e.pointerId)
  drag=gesture()
 }
 globe.ondblclick=e=>view(zoom*2,...point(e))
 for(const [code,name,path] of shapes){
  const p=svg(g,'path',{d:path,'fill-rule':'evenodd','data-country':code})
  svg(p,'title',{}).textContent=name
  p.onpointerenter=()=>{if(!drag)label.textContent=name+(code?'':' · No separate profile')}
  if(code)p.onclick=()=>{if(!moved)choose(code)}
 }
 function center(cx,cy,z,pin){
  zoom=Math.min(32,Math.max(1,z))
  x=540-cx*zoom
  y=270-cy*zoom
  focusPoint=pin?[cx,cy]:null
  marker.setAttribute('display',pin?'inline':'none')
  view(zoom)
 }
 return (code,name,fit)=>{
  let outline
  for(const p of g.querySelectorAll('path')){
   const active=!!code&&p.dataset.country===code
   p.classList.toggle('marked',active)
   if(active)outline=p
  }
  selected=name||'Select a country'
  label.textContent=selected
  marker.setAttribute('display','none')
  focusPoint=null
  if(!fit)return
  if(outline){
   const [left,top,right,bottom]=countryBounds(outline.getAttribute('d'))
   const w=right-left,h=bottom-top
   center((left+right)/2,(top+bottom)/2,Math.min(800/(w||1),360/(h||1)),Math.max(w,h)<2)
  }else{
   view(1)
   return coords=>{
    const point=mapPoint(coords)
    if(!point)return
    label.textContent=selected=name+' · Approximate location'
    center(...point,20,true)
   }
  }
 }
}
export async function atlasView(root,api,add,q,ids){
 const {rows,shapes,meta,missing}=await api('factbook')
 if(missing){add(root,'p','Install World Factbook in Settings → Data updates.');return}
 const lookup=id=>rows.find(d=>d.id===id)
 const filtered=matching(rows,q)
 let first=lookup(ids[0])||(q&&filtered[0])||lookup('us')
 let second=lookup(ids[1])||lookup(first.id==='ca'?'us':'ca')
 let key='population',mode=ids.length>1?'Compare':'Explore',region='',ascending=false
 function menu(parent,label,options,value,change){
  const el=add(parent,'select','')
  el.setAttribute('aria-label',label)
  for(const [id,name] of options)el.add(new Option(name,id))
  el.value=value
  el.onchange=()=>change(el.value)
  return el
 }
 const countries=rows.map(d=>[d.id,d.name])
 const metrics=Object.entries(indicators).map(([k,[label]])=>[k,label])
 const nav=add(root,'div','','worldNav')
 for(const label of ['Explore','Compare','Rankings']){
  const b=add(nav,'button',label)
  b.onclick=()=>{mode=label;render()}
 }
 const main=add(root,'div','','worldMain')
 const foot=add(root,'details','','worldSources')
 add(foot,'summary','Sources and coverage · Snapshot saved '+meta.installed)
 add(foot,'p','Factbook country profiles • factbook.json (CC0), revision '+meta.revision.slice(0,10)+'. Includes territories, oceans and world entries. Profile dates vary. Natural Earth 1:50m outlines are illustrative. Some small or disputed areas have no separate outline or profile.')
 add(foot,'p','World Bank, World Development Indicators (CC BY 4.0). Figures rounded for display. A dash means no reported value. Negative net energy imports indicate net exports. Food share measures the value of food imports relative to all merchandise imports, not food dependency.')
 for(const [k,code] of Object.entries(meta.series))add(foot,'div',indicators[k][0]+' · '+code+' · '+meta.dates[k])
 function chart(parent,places){
  const block=add(parent,'div','','worldChart')
  menu(block,'Trend indicator',metrics,key,v=>{key=v;block.remove();chart(parent,places)})
  const series=places.map(d=>Object.entries(d.series[key]||{}).map(([y,v])=>[+y,v]))
  const points=series.flat()
  if(!points.length){add(block,'p','No history available for this indicator.');return}
  const years=points.map(p=>p[0]),all=points.map(p=>p[1])
  const start=Math.min(...years),end=Math.max(...years),low=Math.min(...all),high=Math.max(...all)
  const graph=svg(block,'svg',{viewBox:'0 0 600 198',role:'img','aria-label':indicators[key][0]+' from '+start+' to '+end})
  function caption(x,y,text){svg(graph,'text',{x,y}).textContent=text}
  const fmt=n=>n.toLocaleString('en-US',{notation:'compact',maximumFractionDigits:2})
  for(const [y,v] of [[26,high],[160,low]]){
   svg(graph,'line',{x1:84,x2:580,y1:y,y2:y})
   caption(3,y+4,fmt(v))
  }
  caption(76,187,start);caption(548,187,end)
  series.forEach((pairs,i)=>{
   const color=i?'#d87619':'#2589eb'
   let prev
   for(const [year,v] of pairs){
    const x=86+490*(year-start)/Math.max(1,end-start),y=160-134*(v-low)/(high-low||1)
    if(prev&&prev.year===year-1)svg(graph,'path',{d:'M'+prev.x+' '+prev.y+' L'+x+' '+y,stroke:color,'stroke-width':2.5})
    const dot=svg(graph,'circle',{cx:x,cy:y,r:3,fill:color})
    svg(dot,'title',{}).textContent=places[i].name+' · '+year+' · '+number(key,v)
    prev={x,y,year}
   }
   add(block,'span',places[i].name+' · '+values([places[i]],key)[0].label,i?'legendB':'legendA')
  })
 }
 function table(parent,places){
  const el=add(parent,'table','')
  const tr=add(el,'tr','')
  for(const label of ['Indicator',...places.map(d=>d.name)])add(tr,'th',label)
  function row(label,entries){
   const line=add(el,'tr','')
   add(line,'th',label)
   for(const v of entries)add(line,'td',v||'—')
  }
  row('Capital',places.map(d=>d.capital))
  row('Total area',places.map(d=>d.area))
  for(const [k,label] of metrics)row(label,values(places,k).map(v=>v.label))
  add(parent,'small','World Bank · Latest common year when available. Otherwise, check the dates shown. Area and capital from the Factbook.')
 }
 function render(){
  if(main.childElementCount)root.parentElement.scrollTop=0
  main.replaceChildren()
  for(const b of nav.children)b.setAttribute('aria-pressed',String(b.textContent===mode))
  if(mode==='Compare'){
   const bar=add(main,'div','','worldNav')
   if(first===second)second=lookup(first.id==='ca'?'us':'ca')
   menu(bar,'First country',countries.filter(([id])=>id!==second.id),first.id,v=>{first=lookup(v);render()})
   add(bar,'span','and')
   menu(bar,'Second country',countries.filter(([id])=>id!==first.id),second.id,v=>{second=lookup(v);render()})
   table(main,[first,second])
   const compare=add(main,'details','','compareSections')
   add(compare,'summary','Compare profile sections')
   compare.ontoggle=async()=>{
    if(!compare.open||compare.children.length>1)return
    const pair=[first,second]
    const content=add(compare,'div','Loading…')
    try{
     const profiles=await Promise.all(pair.map(d=>api('factbook',{action:'profile',id:d.id})))
     const sections=[...new Set(profiles.flatMap(p=>Object.keys(p)))]
     content.replaceChildren()
     const pick=menu(content,'Profile section',sections.map(k=>[k,k]),sections[0],show)
     const body=add(content,'table','')
     function show(section){
      body.replaceChildren()
      const tr=add(body,'tr','')
      for(const country of pair)add(tr,'th',country.name)
      const data=profiles.map(p=>p[section]||{})
      for(const field of new Set(data.flatMap(p=>Object.keys(p)))){
       const heading=add(add(body,'tr',''),'th',field)
       heading.colSpan=2
       const line=add(body,'tr','')
       for(const fields of data)add(line,'td',fields[field]||'—')
      }
     }
     show(pick.value)
    }catch{content.textContent='Could not load the profiles.'}
   }
   chart(main,[first,second])
   return
  }
  if(mode==='Rankings'){
   const bar=add(main,'div','','worldNav')
   menu(bar,'Rank by',metrics,key,v=>{key=v;render()})
   menu(bar,'Order',[['high','Highest first'],['low','Lowest first']],ascending?'low':'high',v=>{ascending=v==='low';render()})
   const rank=ranking(rows,key,null,ascending)
   add(main,'p',rank.year+' · '+rank.rows.length+' reporting countries and territories · World Bank')
   rank.rows.forEach((d,i)=>{
    const b=add(main,'button','','worldRank')
    add(b,'span',i+1+'. '+d.name)
    add(b,'strong',number(key,d.series[key][rank.year]))
    b.onclick=()=>{first=d;mode='Explore';render()}
   })
   return
  }
  const grid=add(main,'div','','worldGrid')
  const left=add(grid,'div','','worldList')
  const right=add(grid,'div','')
  const mark=map(right,shapes,add,id=>choose(lookup(id)))
  const profile=add(right,'div','','worldProfile')
  menu(left,'Region',[['','All regions'],...[...new Set(rows.map(d=>d.region))].sort().map(s=>[s,s])],region,v=>{region=v;list()})
  const entries=add(left,'div','','worldEntries')
  function list(){
   entries.replaceChildren()
   const matches=filtered.filter(d=>!region||d.region===region)
   add(entries,'small',matches.length?matches.length+' profiles':'No matches. Clear the search or change region.')
   for(const d of matches){
    const b=add(entries,'button',d.name)
    b.dataset.place=d.id
    b.onclick=()=>{
     choose(d,true)
     const mapBox=right.querySelector('.worldMap')
     const rect=mapBox.getBoundingClientRect()
     if(rect.top<0||rect.bottom>innerHeight)mapBox.scrollIntoView({block:'nearest'})
    }
   }
   if(matches.length)choose(matches.includes(first)?first:matches[0],!!q||!!ids.length)
   else{profile.replaceChildren();mark('')}
  }
  async function choose(d,fit=false){
   first=d
   const locate=mark(d.id,d.name,fit)
   for(const b of entries.querySelectorAll('button')){
    b.setAttribute('aria-pressed',String(b.dataset.place===d.id))
    if(b.dataset.place===d.id){
     const top=b.offsetTop-entries.offsetTop
     if(top<entries.scrollTop||top+b.offsetHeight>entries.scrollTop+entries.clientHeight)entries.scrollTop=top-entries.clientHeight/2
    }
   }
   profile.replaceChildren()
   const top=add(profile,'div','','worldNav')
   add(top,'h2',d.name)
   add(top,'button','Compare').onclick=()=>{mode='Compare';render()}
   add(profile,'small',d.region+' · World Factbook')
   table(profile,[d])
   const sections=add(profile,'div','')
   chart(profile,[d])
   try{
    const content=await api('factbook',{action:'profile',id:d.id})
    if(!sections.isConnected)return
    if(d.region!=='Oceans')locate?.(content.Geography?.['Geographic coordinates'])
    for(const [name,fields] of Object.entries(content)){
     const panel=add(sections,'details','')
     add(panel,'summary',name)
     panel.ontoggle=()=>{
      if(!panel.open||panel.children.length>1)return
      listen(panel,()=>Object.entries(fields).map(([field,value])=>field+'. '+value).join('\n'))
      for(const [field,value] of Object.entries(fields)){
       add(panel,'strong',field)
       add(panel,'p',value)
      }
     }
    }
   }catch{sections.textContent='Profile unavailable. Check the drive.'}
  }
  list()
 }
 render()
}
