import {drawProfile} from './profile.js'
import {leg} from './route.js'
const $=id=>document.getElementById(id)
const button=(el,text,action)=>{const b=document.createElement('button');b.textContent=text;b.onclick=action;el.append(b)}
const degrees=b=>((Math.round(b)%360+360)%360)+'°'
const coords=p=>p.map(n=>n.toFixed(5)).join(', ')
export function parsePoint(s){
 const parts=s.trim().split(/\s*,\s*/)
 if(parts.length!==2||!parts.every(n=>/^[+-]?\d+(\.\d+)?$/.test(n)))return
 const [lat,lon]=parts.map(Number)
 if(Math.abs(lat)<=90&&Math.abs(lon)<=180)return [lat,lon]
}
export function atlas(api,installed,live,area){
 area??={center:[39,-98],span:62,states:[],example:[]}
 $('atlas').innerHTML='<div class="eyebrow">DETAILED MAPS <span id="states"></span></div>'+
 '<h1>Plan a route</h1><div class="warning">Development map · No live road or trail conditions. Check access and closures independently.</div>'+
 '<div class="atlasgrid"><aside><small>Address, city, state · Landmark · A &amp; B · Coordinates. Choose a match and check the pin.</small>'+
 ['From','To','Via'].map((v,i)=>'<div class="line"><label for="place'+i+'">'+v+'</label><input autocomplete="off" id="place'+i+'" placeholder="'+(i===2?'Optional stop':'Address or town')+'"><button id="find'+i+'">Find</button></div><div class="suggest" id="options'+i+'"></div>').join('')+
 '<details id="saved"><summary>Saved places on this Mac</summary><input id="nickname" placeholder="Home, camp…"><small>Enter a name and click Save beside a stop. Stored unencrypted on this Mac.</small><div id="favorites"></div></details>'+
 '<div class="line"><button id="locate">GPS fix</button><button id="sampleTrip">Example trip</button></div>'+
 '<div class="line"><select id="travel" aria-label="Travel mode"><option value="auto">Drive</option><option value="bicycle">Bicycle</option><option value="pedestrian">Walk</option><option value="direct">Compass legs</option></select><button id="avoid">Avoid point</button></div>'+
 '<p id="picknote">Click on the map or search to add stops.</p><div id="stops"></div>'+
 '<div class="line"><button class="primary" id="go">Plan route</button><button id="clearTrip">Clear</button></div>'+
 '<div id="distance" role="status"></div><div id="directions"></div></aside>'+
 '<div class="maparea"><div class="frame"><canvas id="regional" width="1200" height="1050" aria-label="Regional road map"></canvas>'+
 '<div class="zoom"><button id="plus" aria-label="Zoom in">+</button><button id="minus" aria-label="Zoom out">−</button><button id="fit">Fit</button></div></div>'+
 '<small id="scale"></small><small>© OpenStreetMap contributors · ODbL · Geofabrik</small>'+
 '<div class="line"><button id="export">Save trip</button><button id="import">Open trip</button><input hidden id="tripFile" type="file" accept=".json"><button id="printTrip">Print</button></div>'+
 '<div id="terrain"></div><label>Override declination ° <input id="decl" type="number" min="-180" max="180" step="0.1" placeholder="East +"></label>'+
 '<small>Compass legs show true and WMM2025 magnetic bearings where available. Apply correction only once. West is negative. Terrain from Mapzen / AWS Terrain Tiles.</small></div></div>'
 const c=$('regional'),cx=c.getContext('2d'),W=c.width,H=c.height
 $('states').textContent=area.states.join(' · ')
 $('sampleTrip').hidden=!area.example.length
 let center=area.center,span=area.span,stops=[],avoid=[],blocking=false,trip=null,stamp=0,rev=0
 const notice=t=>$('distance').textContent=t
 const latSpan=()=>span*Math.cos(center[0]*Math.PI/180)*H/W
 const xy=([lat,lon])=>[W*(.5+(lon-center[1])/span),H*(.5-(lat-center[0])/latSpan())]
 const unproject=(x,y)=>[center[0]+(.5-y/H)*latSpan(),center[1]+(x/W-.5)*span]
 let cached
 async function refresh(){
  const seq=++stamp
  const [s,w]=unproject(0,H),[n,e]=unproject(W,0)
  try{
   const latest=await api('roads',{box:[w,s,e,n]})
   if(seq!==stamp)return
   cached=latest;paint()
  }catch{if(seq===stamp)notice('Map data unavailable. Check the drive.')}
 }
 function paint(){
  if(!cached)return
  const {roads,labels,limited}=cached
  cx.fillStyle='#edece1';cx.fillRect(0,0,W,H);cx.lineCap='round'
  function stroke(points,color,width){
   cx.strokeStyle=color;cx.lineWidth=width;cx.beginPath()
   for(const p of points)cx.lineTo(...xy(p))
   cx.stroke()
  }
  for(let i=roads.length-1;i>=0;i--){
   const [level,,path]=roads[i]
   stroke(path.map(([x,y])=>[y,x]),['#c29755','#ccad77','#beb59f','#b6b6a4','#fff','#cecdbc'][level],Math.max(1,4-level*.65))
  }
  const occupied=[]
  function label(text,x,y,size){
   cx.font='600 '+size+'px system-ui'
   const width=cx.measureText(text).width
   if(x<1||x+width>=W||y<size||y>H||occupied.some(([u,v,w])=>Math.abs(v-y)<size+7&&x<u+w+8&&x+width+8>u))return
   occupied.push([x,y,width]);cx.lineWidth=5;cx.strokeStyle='#f7f6ef';cx.strokeText(text,x,y);cx.fillStyle='#17382d';cx.fillText(text,x,y)
  }
  if(trip){
   stroke(trip.path,'#fff',13);stroke(trip.path,'#13685d',8)
  }
  for(const p of labels){const [x,y]=xy([p.lat,p.lon]);label(p.name,x+8,y-10,22)}
  const named=new Set()
  for(const [,name,path] of roads){
   if(span>5||!name||named.has(name)||named.size>200)continue
   const [lon,lat]=path[Math.floor(path.length/2)], [x,y]=xy([lat,lon])
   if(x<0||y<0||x>W||y>H)continue
   label(name,x,y,17);named.add(name)
  }
  function dot(p,color,t){
   const [x,y]=xy(p)
   cx.fillStyle=color;cx.beginPath();cx.arc(x,y,22,0,Math.PI*2);cx.fill()
   cx.fillStyle='white';cx.font='bold 23px system-ui';cx.fillText(t,x-8,y+8)
  }
  stops.forEach((p,i)=>dot(p,'#103e36',String(i+1)))
  avoid.forEach(p=>dot(p,'#ac431f','×'))
  const m=leg(unproject(0,H/2),unproject(200,H/2)).meters
  cx.fillStyle='#153f34';cx.fillRect(35,H-42,200,6)
  label(m>1500?(m/1000).toFixed(1)+' km':Math.round(m)+' m',35,H-53,22)
  label('↑ N',30,50,28)
  $('scale').textContent=(!installed?'No map files loaded. ':limited?'Some detail hidden. Zoom in. ':'')+'Center '+coords(center)+' · Scroll to zoom, drag to pan.'
 }
 function fit(){
  const p=trip?.path||stops
  if(!p.length){center=area.center;span=area.span}
  else{
   let a=90,b=-90,d=180,e=-180
   for(const [x,y] of p){a=Math.min(a,x);b=Math.max(b,x);d=Math.min(d,y);e=Math.max(e,y)}
   center=[(a+b)/2,(d+e)/2]
   span=Math.min(150,Math.max(.018,1.32*(e-d),1.32*(b-a)*W/H/Math.max(.1,Math.cos(center[0]*Math.PI/180))))
  }
  refresh()
 }
 function toggle(value){
  blocking=value;$('avoid').classList.toggle('on',value)
  $('picknote').textContent=value?'Select a road to request an exclusion. Check the result.':'Click the map or search to add stops in order.'
 }
 function change(){
  rev++;trip=null;$('terrain').replaceChildren();$('directions').replaceChildren();notice('');$('stops').replaceChildren()
  for(const group of [stops,avoid])group.forEach((p,i)=>{
   const row=document.createElement('div')
   button(row,(group===avoid?'Avoid':i+1)+' · '+(labels.get(p)||coords(p)),()=>{center=p;span=.035;refresh()})
   if(group===stops)button(row,'Save',()=>{
    if(!$('nickname').value.trim()){ $('saved').open=true;$('nickname').focus();return notice('Enter a name in Saved places first.') }
    favorites({name:$('nickname').value,point:p});$('nickname').value=''
   })
   button(row,'×',()=>{group.splice(i,1);if(!stops.length)toOnly=false;change();sync()})
   $('stops').append(row)
  })
  paint()
 }
 function add(p){
  if(!parsePoint(coords(p)))return
  const g=blocking?avoid:stops
  if(g.length>=10)return notice('Limit of ten points reached.')
  if(g===stops&&toOnly){stops.unshift(p);toOnly=false}else g.push(p)
  toggle(false);change();sync()
 }
 function directions(){
  const el=$('directions');el.replaceChildren()
  if(!trip)return
  if(trip.direct){
   notice('Straight lines only. Terrain, obstacles and access are unchecked.')
   const dec=$('decl').value
   if(!$('decl').checkValidity())return notice('Use declination from −180° to +180°.')
   stops.slice(1).forEach((p,i)=>{
    const {meters,bearing}=leg(stops[i],p)
    const correction=dec!==''?Number(dec):trip.decl?.[i]
    const info=document.createElement('p')
    info.textContent=(i+1)+' → '+(i+2)+' · '+Math.round(meters)+' m · '+(meters===0?'same point':degrees(bearing)+' true'+(Number.isFinite(correction)?' · '+degrees(bearing-correction)+' magnetic ('+(dec!==''?'manual':'WMM2025')+', '+correction.toFixed(1)+'°)':' · check date or supply local declination'))
    el.append(info)
   })
  }else{
   const max=Math.max(...trip.snaps)
   notice(trip.km.toFixed(2)+' km · '+Math.ceil(trip.seconds/60)+' min estimated · max snap '+max+' m'+(avoid.length?' · Verify excluded roads manually.':''))
   for(const step of trip.steps)button(el,step.instruction+' · '+Math.round(step.km*1000)+' m',()=>{center=step.point;span=.014;refresh()})
  }
 }
 async function go(){
  if(selected.some((s,i)=>$('place'+i).value!==s))return notice('Select a search result for each edited field before routing.')
  if(stops.length<2)return notice('Add at least two stops.')
  const id=++rev,mode=$('travel').value
  trip=null;$('terrain').replaceChildren();paint();$('directions').replaceChildren();notice('Calculating offline…')
  try{
   if(mode==='direct'&&avoid.length)throw Error('Clear exclusions first. Compass legs cannot route around obstacles.')
   const result=await api('trip',{points:stops,mode,avoid})
   if(id!==rev)return
   trip=result;directions();drawProfile(trip.terrain);fit()
  }catch(e){if(id===rev)notice(e.message)}
 }
 $('go').onclick=go;$('travel').onchange=change;$('decl').oninput=directions
 $('clearTrip').onclick=()=>{stops=[];avoid=[];toOnly=false;toggle(false);change();sync();fit()}
 $('avoid').onclick=()=>toggle(!blocking)
 $('sampleTrip').onclick=()=>{
  stops=area.example.map(p=>[...p]);avoid=[];$('travel').value='auto';toOnly=false;toggle(false);change();sync();fit();go()
 }
 $('locate').onclick=async()=>{const p=await live();if(p){add(p);fit()}else notice('No fresh GPS fix. Enter a location manually.')}
 const labels=new WeakMap(),selected=['','','']
 let toOnly=false
 function sync(){
  const points=[toOnly?null:stops[0],toOnly||stops.length>1?stops.at(-1):null,null]
  points.forEach((p,i)=>{
   selected[i]=p?labels.get(p)||coords(p):''
   $('place'+i).value=selected[i];$('options'+i).replaceChildren()
  })
 }
 function choose(i,p,label){
  if(blocking){add(p);fit();return}
  labels.set(p,label)
  if(i===0){if(toOnly)stops.unshift(p);else stops[0]=p;toOnly=false}
  if(i===1){if(!stops.length)toOnly=true;stops[toOnly?0:Math.max(1,stops.length-1)]=p}
  if(i===2){
   if(stops.length<2||stops.length>=10)return notice('Set endpoints first. Maximum ten stops.')
   stops.splice(-1,0,p)
  }
  change();sync();fit()
 }
 async function favorites(data={}){
  try{
   const items=await api('favorites',data),el=$('favorites');el.replaceChildren()
   for(const item of items){
    const row=document.createElement('p');row.textContent=item.name+' '
    ;['From','To','Via'].forEach((v,i)=>button(row,v,()=>choose(i,[item.lat,item.lon],item.name)))
    button(row,'Remove',()=>favorites({remove:item.name}))
    el.append(row)
   }
  }catch{notice('Cannot save. Check the name is unique.')}
 }
 $('saved').ontoggle=()=>{if($('saved').open)favorites()}
 for(let i=0;i<3;i++){
  const input=$('place'+i),el=$('options'+i)
  let timer
  async function search(explicit){
   clearTimeout(timer);el.replaceChildren()
   const q=input.value.trim(),p=parsePoint(q)
   if(!q||input.value===selected[i])return
   if(p&&explicit)return choose(i,p,coords(p))
   if(p)return button(el,coords(p),()=>choose(i,p,coords(p)))
   if(q.length<2)return
   const options=await api('places',{q})
   if(input.value.trim()!==q||selected[i]===input.value)return
   el.replaceChildren()
   if(!options.length)el.textContent='No local match. Try a shorter street name, map pin or coordinates.'
   for(const item of options){
    const point=[item.lat,item.lon],label=item.name+', '+item.region
    button(el,label+' · '+coords(point),()=>choose(i,point,label))
   }
  }
  input.oninput=()=>{clearTimeout(timer);el.replaceChildren();timer=setTimeout(()=>search(false),260)}
  input.onkeydown=e=>{if(e.key==='Enter')search(true)}
  $('find'+i).onclick=()=>search(true)
 }
 function zoom(factor){span=Math.min(150,Math.max(.004,span*factor));refresh()}
 $('plus').onclick=()=>zoom(.5);$('minus').onclick=()=>zoom(2);$('fit').onclick=fit
 c.onwheel=e=>{e.preventDefault();zoom(e.deltaY>0?1.3:.77)}
 const screen=e=>{const r=c.getBoundingClientRect();return [(e.clientX-r.left)*W/r.width,(e.clientY-r.top)*H/r.height]}
 let drag
 c.onpointerdown=e=>{drag=screen(e);c.setPointerCapture(e.pointerId)}
 c.onpointercancel=()=>drag=null
 c.onpointerup=e=>{
  if(!drag)return
  const [x,y]=screen(e),dx=drag[0]-x,dy=drag[1]-y;drag=null
  if(Math.hypot(dx,dy)<6){
   const p=unproject(x,y);add(p)
   api('near',{point:p}).then(r=>{if(stops.includes(p)||avoid.includes(p))$('picknote').textContent=r?'Nearest mapped feature · '+r.label+' (~'+r.distance+' m). Pin unchanged.':'No mapped feature within 200 m.'})
  }
  else{const p=unproject(W/2+dx,H/2+dy);if(Math.abs(p[0])<85&&Math.abs(p[1])<180){center=p;refresh()}}
 }
 $('export').onclick=()=>{
  const url=URL.createObjectURL(new Blob([JSON.stringify({version:1,stops,avoid,mode:$('travel').value})],{type:'application/json'}))
  const a=document.createElement('a');a.href=url;a.download='fieldbook-trip.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),2000)
 }
 $('import').onclick=()=>$('tripFile').click()
 $('tripFile').onchange=async e=>{
  try{
   const f=e.target.files[0];if(!f||f.size>8192)throw Error()
   const d=JSON.parse(await f.text())
   if(d.version!==1||![...$('travel').options].some(o=>o.value===d.mode)||![d.stops,d.avoid].every(g=>Array.isArray(g)&&g.length<=10&&g.every(p=>Array.isArray(p)&&p.length===2&&p.every(Number.isFinite)&&parsePoint(coords(p)))))throw Error()
   stops=d.stops;avoid=d.avoid;$('travel').value=d.mode;toOnly=false;toggle(false);change();sync();fit()
  }catch{notice('Invalid trip file.')}
  e.target.value=''
 }
 $('printTrip').onclick=()=>window.print()
 refresh()
}
