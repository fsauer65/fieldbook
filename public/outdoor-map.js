import {leg} from './route.js'
export function nearestStation(list,origin){
 let nearest=null
 for(const station of list){
  const meters=leg(origin,station.pos).meters
  if(Number.isFinite(meters)&&(!nearest||meters<nearest.meters))nearest={station,meters}
 }
 return nearest
}
// Use the same even-odd rule as the canvas, including holes in parcels.
export function containsPoint(rings,[lat,lon]){
 let inside=false
 for(const ring of rings){
  const b=ring.bounds
  if(b&&(lon<b[0]||lat<b[1]||lon>b[2]||lat>b[3]))continue
  for(let i=0,j=ring.length-1;i<ring.length;j=i++){
   const [x,y]=ring[i],[u,v]=ring[j]
   if((y>lat)!==(v>lat)&&lon<(u-x)*(lat-y)/(v-y)+x)inside=!inside
  }
 }
 return inside
}
const owners={FED:'Federal',STAT:'State',LOC:'Local',TERR:'Territorial'}
const rangeColor='#d34583',sampleColor='#e89000',siteColor='#7345c6',selectedColor='#d0491e'

const colors={FED:'#1b9960',STAT:'#327bd2',LOC:'#b06ad4',TERR:'#b06ad4'}
const access={OA:'Reported open',RA:'Restricted',XA:'Closed',UK:'Access unknown'}
export function inView([lat,lon],[w,s,e,n]){return lon>=w&&lon<=e&&lat>=s&&lat<=n}
export function outdoorMap(api,bar,paint,zoom,location,routeTo){
 const panel=document.createElement('details')
 panel.id='outdoorMap'
 panel.hidden=true
 panel.innerHTML=`<summary>Wildlife options <small></small></summary>
 <div class="line"><select aria-label="Outdoor layer"><option>Off</option><option>Wildlife</option><option>Hunting</option><option>Fishing</option><option>Foraging</option><option>Weather radio</option></select>
 <select aria-label="Species or activity" hidden></select>
 <select aria-label="Wildlife dataset" hidden><option>USGS range</option><option>Observations</option></select>
 <button type="button" hidden>US overview</button>
 </div>
 <small role="status"></small><div class="outPlaces"></div>
 <small class="outLand" hidden></small>`
 bar.after(panel)
 const [mode,choice,source]=panel.querySelectorAll('select')
 const [caption,info,landNote]=panel.querySelectorAll('small')
 const overview=panel.querySelector('button')
 overview.onclick=()=>zoom([38,-97],74)
 const land=document.getElementById('publicLand'),wildlife=document.getElementById('wildlife'),places=panel.querySelector('.outPlaces')
 let data,loading,box,rows=[],points=[],cells=[],areas=[],seq=0,selected
 let term=""
 const get=()=>loading??=api('outdoors').then(result=>data=result).catch(e=>{loading=null;throw e})
 const stationBox=document.createElement('div')
 stationBox.id='weatherNearest'
 bar.append(stationBox)
 function updateStation(){
  if(!data)return
  const {gps,center,measure}=location()
  const result=nearestStation(data.stations,gps||center)
  if(!result){stationBox.textContent='NOAA station unavailable';return}
  const {station,meters}=result
  const [name,call,freq]=station.name.split(' · ')
  const title='NOAA · '+freq+' · '+call
  const detail=name+' · '+measure(meters)+' from '+(gps?'GPS':'map center')
  if(stationBox.title===detail)return
  stationBox.title=detail
  const strong=document.createElement('strong'),sub=document.createElement('span')
  strong.textContent=title;sub.textContent=detail
  stationBox.replaceChildren(strong,sub)
 }
 const key=document.createElement('div')
 key.id='outdoorKey'
 const legendBox=document.createElement('details')
 legendBox.id='mapLegend'
 legendBox.open=true
 legendBox.hidden=true
 legendBox.innerHTML='<summary>Map legend</summary>'
 legendBox.append(key)
 panel.after(legendBox)
 const canvas=document.getElementById('regional')
 const tip=document.createElement('div')
 tip.id='outdoorTip';canvas.after(tip)
 function legend(){
  key.replaceChildren()
  function entry(color,text,dot=false){
   const label=document.createElement('span'),swatch=document.createElement('i')
   swatch.style.backgroundColor=color
   if(land.checked&&(color===rangeColor||color===sampleColor))
    swatch.style.background='repeating-linear-gradient(135deg,transparent 0 3px,'+color+' 3px 5px)'
   if(dot)swatch.style.borderRadius='50%'
   label.append(swatch,text);key.append(label)
  }
  if(areas.length)entry(rangeColor,choice.value+' · historical range (2001)')
  if(cells.length)entry(sampleColor,choice.value+' · recorded somewhere in each square')
  if(points.length)entry(siteColor,mode.value==='Weather radio'?'NOAA transmitter':mode.value+' refuge center',true)
  if(points.includes(selected))entry(selectedColor,selected.name,true)
  if(land.checked){
   for(const type of new Set(rows.map(r=>r.owner)))entry(colors[type],owners[type]+' land')
   const note=document.createElement('span')
   note.textContent=rows.length?'Hover for names and reported access · Verify boundaries':landNote.textContent
   key.append(note)
  }
  legendBox.hidden=!key.childElementCount
 }
 const marker=document.createElement('span')
 marker.id='outdoorTarget';marker.hidden=true;canvas.after(marker)
 let anchor=null,hoverTimer,highlight=null
 function emphasize(row){
  if(highlight===row)return
  highlight=row
  paint()
 }
 function closeTip(){
  resetTip()
  emphasize(null)
 }
 function resetTip(){
  clearTimeout(hoverTimer)
  anchor=null;marker.hidden=true;tip.replaceChildren()
 }
 function inspect(e){
  if(e.buttons||!box){closeTip();return}
  const r=canvas.getBoundingClientRect(),x=e.clientX-r.left,y=e.clientY-r.top
  const [w,s,east,n]=box,p=[n-(n-s)*y/r.height,w+(east-w)*x/r.width]
  // Keep the selected pin still as the pointer travels to the action.
  if(anchor){
   const t=tip.getBoundingClientRect()
   if(e.clientX>=Math.min(anchor.x,t.left)-5&&e.clientX<=Math.max(anchor.x,t.right)+5&&
      e.clientY>=Math.min(anchor.y,t.top)-5&&e.clientY<=Math.max(anchor.y,t.bottom)+5)return
  }
  resetTip()
  const lines=new Set()
  for(const site of points){
   if(Math.hypot((site.pos[1]-p[1])*r.width/(east-w),(site.pos[0]-p[0])*r.height/(n-s))<13)
    lines.add(site.name+(site.game?' · '+(mode.value==='Fishing'?site.fish:site.game).join(', '):''))
  }
  if(areas.some(rings=>containsPoint(rings,p)))lines.add(choice.value+' · USGS historical range (2001)')
  if(cells.some(([a,b])=>p[0]>=a&&p[0]<a+.5&&p[1]>=b&&p[1]<b+.5))lines.add(choice.value+' · observation in this cell')
  // PAD-US can report overlapping versions of the same unit. Keep the
  // topmost geometry for each distinct name, owner and access status.
  const units=new Map()
  for(const row of rows)if(containsPoint(row.rings,p)){
   const key=JSON.stringify([row.name,row.owner,row.access])
   units.delete(key)
   units.set(key,row)
  }
  const parcels=[...units.values()]
  emphasize(parcels.at(-1)??null)
  for(const row of parcels)lines.add(row.name+' · '+owners[row.owner]+' · '+(access[row.access]||'Access unknown'))
  tip.textContent=[...lines].join('\n')
  if(parcels.length){
   const note=document.createElement('small')
   note.textContent='Get directions · Closest uses your start. Road crossings are estimates. Verify access.'
   tip.append(note)
   for(const row of parcels){
    const button=document.createElement('button')
    button.type='button'
    button.textContent='Closest entry'+(parcels.length>1?' · '+row.name+' · '+owners[row.owner]+' · '+(access[row.access]||'Access unknown'):'')
    button.onpointerenter=button.onfocus=()=>emphasize(row)
    button.onclick=()=>{closeTip();routeTo(null,row.name,access[row.access]||'Access unknown',row.rings)}
    tip.append(button)
   }
   const action=document.createElement('button')
   action.type='button';action.textContent='At hover point'
   tip.append(action)
   action.onclick=()=>{
    closeTip()
    const names=[...new Set(parcels.map(row=>row.name))]
    routeTo(p,names.join(' / '),[...new Set(parcels.map(row=>access[row.access]||'Access unknown'))].join(', '))
   }
   hoverTimer=setTimeout(()=>{
    anchor={x:e.clientX,y:e.clientY}
    marker.style.left=x+'px';marker.style.top=y+'px';marker.hidden=false
   },180)
  }
  if(lines.size){
   tip.style.left=Math.max(6,Math.min(x+15,r.width-tip.offsetWidth-6))+'px'
   tip.style.top=(y+tip.offsetHeight+20<r.height?y+14:Math.max(6,y-tip.offsetHeight-14))+'px'
  }
 }
 canvas.addEventListener('pointermove',inspect)
 canvas.addEventListener('pointerleave',e=>{
  if(!tip.contains(e.relatedTarget))closeTip()
 })
 tip.addEventListener('pointerleave',closeTip)
 tip.addEventListener('keydown',e=>{if(e.key==='Escape'){closeTip();canvas.focus()}})
 canvas.addEventListener('pointerdown',closeTip)
 get().then(updateStation).catch(()=>{stationBox.textContent='NOAA station unavailable'})

 function options(){
  const kind=mode.value
  const values=kind==='Hunting'?['All refuges','Big game','Small game','Waterfowl','Upland birds','Turkey','Migratory birds']:
    [...(kind==='Fishing'?['Fishing sites','Freshwater','Tidal','Shellfish']:[]),...data.species.filter(d=>d.kind===kind).map(d=>d.name)]
  choice.dataset.kind=kind
  choice.replaceChildren(...values.map(v=>new Option(v,v)))
  choice.hidden=!values.length
  source.hidden=kind!=='Wildlife'
 }
 async function show(reset=false){
  const ticket=++seq
  overview.hidden=true
  const kind=mode.value
  caption.textContent=kind==='Wildlife'||kind==='Off'?'':kind
  points=[];cells=[];areas=[];rows=[]
  closeTip()
  if(kind==='Off'&&!land.checked){key.replaceChildren();legendBox.hidden=true}
  places.replaceChildren()
  info.textContent='';landNote.textContent=''
  paint()
  if(kind==='Off'&&!land.checked)return
  if(!box)return
  try{
   if(!data){info.textContent='Opening outdoor maps…';await get()}
   if(ticket!==seq)return
   if(reset||choice.dataset.kind!==kind)options()
   const target=choice.value
   const sp=data.species.find(v=>v.kind===kind&&v.name===target)
   if(sp){
    overview.hidden=false
    const range=kind==='Wildlife'&&source.selectedIndex===0&&sp.range
    if(range){
     info.textContent="Loading range…"
     if(!sp.polygons)sp.polygons=await api('outdoors',{range:sp.range})
     if(ticket!==seq)return
     areas=sp.polygons
     info.textContent='USGS GAP historical range, lower 48 · 2001 · all seasons combined. Regional context only.'
    }else{
     cells=sp.cells
     info.textContent='Sampled GBIF records, 1990–'+data.date.slice(0,4)+' · half-degree cells. Empty areas may also contain this species.'
    }
    info.textContent+=' '+sp.latin+'. '+(kind==='Foraging'?'Do not use for identification or edibility. Verify collecting rules.':'No guarantee of presence or access.')
   }else if(kind!=='Off'){
    const radio=kind==='Weather radio',hunt=kind==='Hunting'
    const list=radio?data.stations:data.sites.filter(p=>{
     const flags=hunt?p.game:p.fish
     return flags.length&&(choice.selectedIndex===0||flags.includes(target))
    })
    const search=document.createElement('input')
    search.value=term
    search.type='search';search.placeholder=radio?'Find station or county':'Find refuge or state code'
    search.setAttribute('aria-label',search.placeholder)
    const results=document.createElement('div')
    places.append(search,results)
    function filter(){
     const q=search.value.toLowerCase().trim()
     function describe(p){return p.name+' · '+p.state+(radio?'':' · '+(hunt?p.game:p.fish).join(', '))}
     const matches=list.filter(p=>q?(describe(p)+' '+(p.areas||[]).join(' ')).toLowerCase().includes(q):inView(p.pos,box))
     points=list.filter(p=>inView(p.pos,box)&&(!q||matches.includes(p)))
     results.replaceChildren()
     for(const item of matches.slice(0,30)){
      const b=document.createElement('button')
      b.type='button';b.textContent=describe(item)
      b.onclick=()=>{selected=item;zoom(item.pos)}
      results.append(b)
     }
     info.textContent=(radio?'NOAA · reception and outages unknown.':'USFWS · approximate site centers, not entrances. Verify permits, seasons and closures.')+' '+data.date+' · '+matches.length+(q?' matches':' in view')+(matches.length>30?' · first 30 shown':'')
     legend();paint()
    }
    search.oninput=()=>{term=search.value;filter()}
    filter()
   }
  }catch{if(ticket===seq)info.textContent='Outdoor data unavailable. Check Settings → Data updates.'}
  if(ticket!==seq)return
  paint()
  legend()
  if(!land.checked)return
  landNote.textContent='Loading public land…'
  try{
   const items=await api('outdoors',{box})
   if(ticket!==seq)return
   rows=items
   landNote.textContent='USGS PAD-US 4.1 · 1,000+ acre records. Ownership alone does not establish permission to enter.'
   if(!rows.length)landNote.textContent='No qualifying public land parcels in view.'
   legend()
   paint()
  }catch(e){if(ticket===seq)landNote.textContent=e.message.startsWith('Zoom in')?e.message:'Public land unavailable. Check the drive.';if(ticket===seq)legend()}
 }
 wildlife.onchange=()=>{
  mode.value=wildlife.checked?'Wildlife':'Off'
  if(wildlife.checked)panel.open=true
  mode.onchange()
 }
 mode.onchange=()=>{
  wildlife.checked=mode.value!=='Off'
  panel.hidden=!wildlife.checked
  term="";selected=null;choice.hidden=source.hidden=true;show(true)}
 choice.onchange=source.onchange=land.onchange=()=>show()
 function draw(c,xy){
  c.save()
  let stripes
  if(land.checked&&(areas.length||cells.length)){
   const tile=document.createElement('canvas')
   tile.width=tile.height=18
   const ink=tile.getContext('2d')
   ink.strokeStyle=(areas.length?rangeColor:sampleColor)+'aa'
   ink.lineWidth=3
   for(const d of [-18,0,18]){
    ink.moveTo(d,18);ink.lineTo(d+18,0)
   }
   ink.stroke()
   stripes=c.createPattern(tile,'repeat')
  }
  function polygon(rings,color,active=false){
   c.beginPath()
   for(const ring of rings){
    if(ring.length>10){
     if(!ring.bounds){
      let w=180,s=90,e=-180,n=-90
      for(const [x,y] of ring){w=Math.min(w,x);s=Math.min(s,y);e=Math.max(e,x);n=Math.max(n,y)}
      ring.bounds=[w,s,e,n]
     }
     const [w,s,e,n]=ring.bounds
     const corners=[[n,w],[n,e],[s,w],[s,e]].map(xy)
     if(corners.every(([x])=>x<0)||corners.every(([x])=>x>c.canvas.width)||
        corners.every(([,y])=>y<0)||corners.every(([,y])=>y>c.canvas.height))continue
    }
    for(let i=0;i<ring.length;i++){
     const [lon,lat]=ring[i], [x,y]=xy([lat,lon])
     if(i)c.lineTo(x,y);else c.moveTo(x,y)
    }
    c.closePath()
   }
   if(active){
    c.save()
    c.fillStyle='rgba(0,224,240,.19)'
    c.fill('evenodd')
    c.lineJoin='round'
    c.setLineDash([8,5])
    c.lineWidth=3.5;c.strokeStyle='#063747';c.stroke()
    c.lineWidth=2;c.strokeStyle='#68faff';c.stroke()
    c.restore()
    return
   }
   c.fillStyle=stripes&&(color===rangeColor||color===sampleColor)?stripes:color+'45';c.fill('evenodd')
   c.lineWidth=1.6;c.strokeStyle=color+'bf';c.stroke()
  }
  for(const row of rows)polygon(row.rings,colors[row.owner]||'#777777')
  for(const rings of areas)polygon(rings,rangeColor)
  for(const [y,x] of cells)polygon([[[x,y],[x+.5,y],[x+.5,y+.5],[x,y+.5]]],sampleColor)
  if(highlight)polygon(highlight.rings,null,true)
  for(const p of points){
   const [x,y]=xy(p.pos)
   c.beginPath();c.arc(x,y,p===selected?13:8,0,Math.PI*2)
   c.fillStyle=p===selected?selectedColor:siteColor;c.fill();c.lineWidth=2;c.strokeStyle='white';c.stroke()
  }
  c.restore()
 }
 async function searchLand(q,origin,current){
  const index=await get()
  const sp=landSpecies(q,index.species)
  const radius=80000
  const [lat,lon]=origin,dy=radius/110000,dx=dy/Math.cos((Math.abs(lat)+dy)*Math.PI/180)
  if(dx>2.5)throw Error('Choose a search center farther south for this map.')
  const [parcels,range]=await Promise.all([
   api('outdoors',{box:[lon-dx,lat-dy,lon+dx,lat+dy]}),
   sp?(sp.polygons||api('outdoors',{range:sp.range})):null
  ])
  if(!current())return
  land.checked=true
  if(sp){
   sp.polygons=range
   wildlife.checked=true
   panel.hidden=false
   panel.open=true
   mode.value='Wildlife'
   options()
   choice.value=sp.name
   source.selectedIndex=0
  }else if(wildlife.checked)wildlife.click()
  legendBox.open=true
  show()
  return {species:sp?.name,radius,results:closestLand(origin,parcels,range,radius)}
 }
 return {panel,draw,searchLand,updateStation,load(next){updateStation();if(String(next)!==String(box)){box=next;show()}}}
}


// Search the whole selected polygon, including holes, independently of the viewport.
// Split long edges so road queries stay at full map detail. Only yield crossings
// once all boundary pieces that could be closer have been examined.
export async function* landCrossings(rings,start,read){
 const pieces=[],found=[],seen=[]
 for(const ring of rings)for(let i=0,j=ring.length-1;i<ring.length;j=i++){
  const [x,y]=ring[j],dx=ring[i][0]-x,dy=ring[i][1]-y
  const count=Math.ceil(Math.max(Math.abs(dx),Math.abs(dy))/.016)
  for(let k=0;k<count;k++){
   const a=x+dx*k/count,b=y+dy*k/count,u=dx/count,v=dy/count
   const mid=[b+v/2,a+u/2]
   const lower=leg(start,mid).meters-55700*Math.hypot(u,v)
   pieces.push({a,b,u,v,mid,lower})
  }
 }
 pieces.sort((a,b)=>a.lower-b.lower)
 let queries=0
 for(let i=0;i<=pieces.length;i++){
  const part=pieces[i]
  const limit=queries>=64&&!part?.done
  while(found.length&&(!part||limit||found[0].distance<=part.lower)){
   const hit=found.shift()
   if(seen.some(p=>leg(p,hit.point).meters<10))continue
   seen.push(hit.point)
   yield hit
  }
  if(!part||limit)break
  if(part.done)continue
  queries++
  const [y,x]=part.mid,r=.0108
  const {roads}=await read([x-r,y-r,x+r,y+r])
  const nearby=pieces.slice(i).filter(t=>!t.done&&Math.abs(t.mid[1]-x)+Math.abs(t.u)/2<r&&Math.abs(t.mid[0]-y)+Math.abs(t.v)/2<r)
  for(const t of nearby)t.done=true
  for(const [level,name,path] of roads){
   if(level===0)continue // A highway crossing alone is not a place to stop.
   for(let j=1;j<path.length;j++){
    const [c,d]=path[j-1],m=path[j][0]-c,n=path[j][1]-d
    for(const {a,b,u,v} of nearby){
     const det=u*n-v*m
     if(!det)continue
     const t=((c-a)*n-(d-b)*m)/det,h=((c-a)*v-(d-b)*u)/det
     if(t<0||t>1||h<0||h>1)continue
     const point=[b+t*v,a+t*u]
     found.push({point,name,distance:leg(start,point).meters})
    }
   }
  }
  found.sort((a,b)=>a.distance-b.distance)
 }
}

function normalized(text){
 return ' '+text.toLowerCase().replace(/[^a-z]+/g,' ')
  .replace(/\bwhite\s*tail(?:ed|s)?(?: deer)?\b/g,'white tailed deer')
  .replace(/\bmuleys?\b/g,'mule deer').replace(/\bjavelinas?\b/g,'collared peccary')
  .replace(/\b(?:cougars?|pumas?)\b/g,'mountain lion')
  .replace(/\b(?:wild|feral) (?:hogs?|pigs?)\b/g,'wild boar')
  .replace(/\b(turkey|mallard|bear|lion|pheasant|squirrel|cottontail|boar)s\b/g,'$1')
  .replace(/\bgambel s\b/g,'gambels').trim()+' '
}
function outdoorSignals(q){
 const text=normalized(q)
 const land=/\bpublic lands?\b/.test(text)
 const hunt=/\bhunt(?:s|ing)?\b/.test(text)
 const local=/\b(?:near(?:by|est)?|closest|local|around|close to|in my area|here|where|places?|spots?|locations?|grounds?|map|anywhere|somewhere)\b/.test(text)
 const activity=/\b(?:see|spot|watch|observe|photograph|track|look for|view|hunt|hunting|scout)\b/.test(text)
 const other=/\b(?:supplies|gear|equipment|shop|stores?|outfitters?|shoes|clothes|buy|license|permit|season|laws?|regulations?|rules|books?|recipes?|roads?|rd|street|avenue|drive|valley|directions|route|hotel|restaurant|school)\b/.test(text)
 return {text,land,hunt,local,activity,other}
}
export function landQuestion(q){
 const {text,land,hunt,local,other}=outdoorSignals(q)
 if(other)return false
 return land&&(local||/\b(find|show|locate|search)\b/.test(text)||text.startsWith(' public land'))||
  hunt&&(local||/\b(find|show|locate|search|looking for)\b/.test(text))
}
// Keep the map target separate from the topic used for library retrieval.
export async function outdoorIntent(q,api,infer=true){
 const {text,land,hunt,local,activity,other}=outdoorSignals(q)
 if(other||(!local&&!activity&&!land&&!hunt&&!/\b(wildlife|animals?|game|deer|find|show)\b/.test(text)))return null
 const direct=landQuestion(q)
 if(!direct&&!local&&!land&&!hunt&&!activity)return null
 const data=await api('outdoors').catch(()=>null)
 const choices=(data?.species||[]).filter(s=>s.kind==='Wildlife'&&s.range)
 const species=choices.find(s=>text.includes(normalized(s.name)))
 const wildlife=species||/\b(deer|wildlife|animals?|birds?|game|elk|turkey|bears?)\b/.test(text)
 let hunting=hunt
 if(!direct&&!(wildlife&&activity&&local)){
  if(!wildlife&&!hunt&&!land)return null
  const hint=infer?await api('navigation',{q,outdoor:true}).catch(()=>null):null
  const fallback=species&&/\b(nearby|nearest|closest|spots?|places?|around here|near me)\b/.test(text)
  if(!['hunting','wildlife'].includes(hint?.kind)&&!fallback)return null
  hunting=hunt||hint?.kind==='hunting'&&/\b(game|scout|harvest|bowhunting|archery)\b/.test(text)
 }
 const name=species?.name||(/\bdeer\b/.test(text)?'deer':'')
 const target=name?'Public land · '+name:land?q:'Public land for wildlife'
 return {target,topic:hunting&&name?'Hunting '+name.toLowerCase():q,hunting}
}
export function landSpecies(q,list){
 const text=normalized(q)
 const species=list.filter(s=>s.kind==='Wildlife'&&s.range)
 const match=species.find(s=>text.includes(normalized(s.name)))
 if(match)return match
 if(/\bdeer\b/.test(text))throw Error('Choose white-tailed deer or mule deer for a public land search.')
 if(/\b(?:wildlife|hunt\w*|animals?|game|birds?|fish\w*)\b/.test(text)||/\bpublic lands?\s+(?:with|for|to find)\s+\w/.test(text))
  throw Error('No matching wildlife range. Check Wildlife options for available species.')
 return null
}

// Project the local boundaries into meters. The nearest overlap lies at
// the origin, a projection onto either boundary, or a boundary intersection.
export function closestLand(origin,parcels,range,radius){
 const [lat,lon]=origin,sy=111195,sx=sy*Math.cos(lat*Math.PI/180)
 function edges(rings){
  const out=[]
  for(const ring of rings)for(let i=0,j=ring.length-1;i<ring.length;j=i++){
   const x=(ring[j][0]-lon)*sx,y=(ring[j][1]-lat)*sy
   const u=(ring[i][0]-lon)*sx-x,v=(ring[i][1]-lat)*sy-y
   if(!u&&!v)continue
   const t=Math.min(1,Math.max(0,-(x*u+y*v)/(u*u+v*v)))
   const p=[lat+(y+t*v)/sy,lon+(x+t*u)/sx]
   if(leg(origin,p).meters<=radius)out.push({x,y,u,v,p})
  }
  return out
 }
 const within=p=>!range||range.some(r=>containsPoint(r,p))
 const wild=range?range.flatMap(edges):[]
 const inside=within(origin),matches=new Map()
 for(const row of parcels){
  if(row.access!=='OA')continue
  const key=row.owner+'|'+row.name
  let best=matches.get(key)
  function consider(point){
   const meters=leg(origin,point).meters
   if(meters<=radius&&(!best||meters<best.meters))best={point,meters,name:row.name,rings:row.rings}
  }
  if(inside&&containsPoint(row.rings,origin))consider(origin)
  else{
   const boundary=edges(row.rings)
   for(const a of boundary)if(within(a.p))consider(a.p)
   for(const b of wild){
    if(containsPoint(row.rings,b.p))consider(b.p)
    for(const a of boundary){
     const det=a.u*b.v-a.v*b.u
     if(!det)continue
     const dx=b.x-a.x,dy=b.y-a.y
     const t=(dx*b.v-dy*b.u)/det,h=(dx*a.v-dy*a.u)/det
     if(t>=0&&t<=1&&h>=0&&h<=1)consider([lat+(a.y+t*a.v)/sy,lon+(a.x+t*a.u)/sx])
    }
   }
  }
  if(best)matches.set(key,best)
 }
 return [...matches.values()].sort((a,b)=>a.meters-b.meters).slice(0,8)
}
