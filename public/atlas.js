import {parseCoordinates} from './coordinates.js'
import {outdoorMap,landCrossings,outdoorIntent} from './outdoor-map.js'
import {layers} from './layers.js'
import {drawProfile} from './profile.js'
import {lengthText,leg,outline,checkAreas,simplifyStroke} from './route.js'
const $=id=>document.getElementById(id)
const button=(el,text,action)=>{const b=document.createElement('button');b.textContent=text;b.onclick=action;el.append(b)}
const degrees=b=>((Math.round(b)%360+360)%360)+'°'
const coords=p=>p.map(n=>n.toFixed(5)).join(', ')
// Describe mapped points relative to others at the same address, never infer an entrance.
export function addressChoices(rows){
 const groups=new Map(),choices=[]
 for(const row of rows){
  const point=[row.lat,row.lon],choice={row,point}
  if(row.kind==='address'){
   const key=[row.label,row.city,row.state||row.region].join('|').toLowerCase()
   if(!groups.has(key))groups.set(key,[])
   const group=groups.get(key)
   if(group.some(other=>leg(other.point,point).meters<2))continue
   group.push(choice)
  }
  choices.push(choice)
 }
 let index=0
 for(const group of groups.values()){
  if(group.length<2)continue
  const mid=[0,1].map(i=>{
   const values=group.map(c=>c.point[i])
   return (Math.min(...values)+Math.max(...values))/2
  })
  const vectors=group.map(c=>leg(mid,c.point))
  const radius=Math.max(...vectors.map(v=>v.meters))
  if(radius>1500)continue
  group.forEach((c,i)=>{
   const {meters,bearing}=vectors[i]
   c.direction=meters<radius*.32?'Central':['North','Northeast','East','Southeast','South','Southwest','West','Northwest'][Math.round(bearing/45)%8]
   c.letter=String.fromCharCode(65+index++)
  })
 }
 return choices
}
export function nearbyRoad([lat,lon],address,roads){
 const scale=111320*Math.cos(lat*Math.PI/180)
 let nearest='',best=150
 for(const [,name,path] of roads){
  if(!name||address.toLowerCase().endsWith(' '+name.toLowerCase()))continue
  for(let i=1;i<path.length;i++){
   const [a,b]=path[i-1],[c,d]=path[i]
   const x=(a-lon)*scale,y=(b-lat)*111320,u=(c-a)*scale,v=(d-b)*111320
   const t=Math.min(1,Math.max(0,-(x*u+y*v)/(u*u+v*v||1)))
   const distance=Math.hypot(x+t*u,y+t*v)
   if(distance<best){nearest=name;best=distance}
  }
 }
 return nearest
}
export function gapWarning(meters,index,count,units){
 if(meters<150*0.3048)return null
 const distance=lengthText(meters,units)
 const text=index===0?'Route starts '+distance+' from your starting point.':
  index===count-1?'Route ends '+distance+' from your destination.':
  'Route passes '+distance+' from stop '+(index+1)+'.'
 return {text,large:meters>500*0.3048}
}
export function parsePoint(s){
 try{return parseCoordinates(s).p}catch{return undefined}
}
export function printView(path,points,w,h,focus){
 let south=90,north=-90,west=180,east=-180
 for(const group of [path,points])for(const [lat,lon] of group){
  south=Math.min(south,lat);north=Math.max(north,lat)
  west=Math.min(west,lon);east=Math.max(east,lon)
 }
 const [lat,lon]=focus||[(south+north)/2,(west+east)/2]
 const cos=Math.max(.1,Math.cos(lat*Math.PI/180))
 const span=focus ? .014 : Math.max(.003,1.2*(east-west),1.2*(north-south)*w/h/cos)
 const height=span*h/w*cos
 return {span,box:[lon-span/2,lat-height/2,lon+span/2,lat+height/2],
  xy:([a,b])=>[w/2+(b-lon)*w/span,h/2-(a-lat)*h/height]}
}
// Settlement anchors describe areas. Hide them at street scale regardless of canvas width.
export function areaLabels(labels,span,width){
 return span*1200/width >= .03 ? labels : []
}

// Both ordinary routes and public land crossings share one Valhalla worker.
// Hit-test in canvas pixels, picking the topmost marker on an exact tie.
export function routePinAt(stops,xy,[x,y],radius=26){
 let hit=null
 stops.forEach((point,index)=>{
  const [u,v]=xy(point),distance=Math.hypot(u-x,v-y)
  if(distance<=radius){
   radius=distance
   hit={index,point,dx:u-x,dy:v-y}
  }
 })
 return hit
}
// Project once per view. Each routed leg has its own start vertex, even
// when two legs meet at the same coordinate. Compass legs share vertices.
export function routeLinePicker(trip,xy,width,height,radius=14){
 const segments=[]
 const starts=trip.direct?[]:trip.steps.filter(s=>s.departure).map(s=>s.shape)
 let index=1,prev=xy(trip.path[0])
 for(let i=1;i<trip.path.length;i++){
  const [x,y]=prev
  prev=xy(trip.path[i])
  if(trip.direct)index=i
  else if(i===starts[index]){index++;continue}
  const [u,v]=prev
  if(Math.max(x,u)<-radius||Math.max(y,v)<-radius||Math.min(x,u)>width+radius||Math.min(y,v)>height+radius)continue
  const dx=u-x,dy=v-y,length2=dx*dx+dy*dy
  if(length2)segments.push({x,y,dx,dy,length2,index})
 }
 return ([px,py])=>{
  let nearest=radius*radius,hit=null
  for(const {x,y,dx,dy,length2,index} of segments){
   const t=Math.max(0,Math.min(1,((px-x)*dx+(py-y)*dy)/length2))
   const distance=(x+t*dx-px)**2+(y+t*dy-py)**2
   if(distance<=nearest){nearest=distance;hit=index}
  }
  return hit
 }
}
export function mapHintText(target,count,dragging=false){
 if(target==='map')return count>=10?'Drag to pan':'Click to drop a pin · Drag to pan'
 if(target==='line'&&count>=10)return 'Remove a stop before adding another'
 const action=target==='line'?'add a stop':'move this pin'
 return dragging?'Release to '+action+' · Esc to cancel':'Drag to '+action+' · Space + drag to pan'
}
export function routeRequests(send,current,update){
 let active,latest
 return {
  busy:()=>latest?.id===current(),
  async request(id,body){
   const task=latest={id}
   update()
   try{
    if(active)await active.catch(()=>{}) // The original caller handles its error.
    if(task!==latest||id!==current())return
    active=send(body)
    try{return await active}finally{active=null}
   }finally{
    if(task===latest){latest=null;update()}
   }
  }
 }
}
export function atlas(api,installed,area,units='imperial',record=()=>{},openMorse){
 const appearance=window.matchMedia('(prefers-color-scheme: dark)')
 appearance.addEventListener('change',()=>{
  paint()
  if(trip)drawProfile(trip.terrain,units)
 })
 const measure=m=>lengthText(m,units)
 const picker=$('units')
 picker.value=units
 picker.onchange=async()=>{
  picker.disabled=true
  try{
   units=(await api('units',{units:picker.value})).units
   $('unitStatus').textContent='Saved on this drive.'
   if(trip){directions();drawProfile(trip.terrain,units)}
   $('picknote').textContent=''
   paint()
  }catch{
   picker.value=units
   $('unitStatus').textContent='Could not save units. Please try again.'
  }finally{picker.disabled=false}
 }
 area??={center:[39,-98],span:62,states:[],example:[]}
 const icons={
  panel:'M3 4h18v16H3z M9 4v16',
  auto:'M4 11l2-6h12l2 6 M3 11h18v7H3z M6 14h2m8 0h2M5 18v2m14-2v2',
  pedestrian:'M15 4a1.6 1.6 0 1 1-3.2 0A1.6 1.6 0 0 1 15 4M6 13l2-4 4-2 4 5 3 1M12 8l-2 6 5 3 1 5M10 14l-2 5-4 2',
  bicycle:'M9 16a4 4 0 1 1-8 0 4 4 0 1 1 8 0M23 16a4 4 0 1 1-8 0 4 4 0 1 1 8 0M5 16l4-8h7l-5 8-3-10H5m14 10L15 4h3',
  direct:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M16 8l-2.5 5.5L8 16l2.5-5.5z',
  location:'M3 11L21 3l-8 18-2-8z',
  layers:'M2 8l10-5 10 5-10 5zM2 12l10 5 10-5M2 16l10 5 10-5',
  grip:'M3 6h18M3 12h18M3 18h18',
  bookmark:'M6 4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v17l-6-4-6 4z',
  plus:'M12 5v14M5 12h14'
 }
 const icon=id=>'<svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"><path d="'+icons[id]+'"/></svg>'
 const field=(v,i)=>'<div class="endpoint"><label for="place'+i+'">'+v+'</label><div class="stopField"><input autocomplete="off" id="place'+i+'" placeholder="'+(i===2?'Add a stop':'Address or place')+'" aria-describedby="street'+i+'"><small id="street'+i+'" hidden></small></div>'+(i<2?'<button class="savePin" id="savePin'+i+'" title="Save '+v+' location" aria-label="Save '+v+' location" hidden>'+icon('bookmark')+'</button>':'')+'</div><div class="suggest" id="options'+i+'"></div>'
 const modes={auto:'Drive',pedestrian:'Walk',bicycle:'Bike',direct:'Compass'}
 const preferences={
  drive:{mode:'auto',label:'Driving',choices:{balanced:'Balanced',least:'Least highways',most:'Most highways'}},
  walk:{mode:'pedestrian',label:'Walking',choices:{standard:'Standard',gain:'Least elevation gain'}},
  bike:{mode:'bicycle',label:'Bicycle',choices:{direct:'Direct',quiet:'Quiet',shortest:'Shortest'}}
 }
 const selectedPrefs={drivePreference:'balanced',walkPreference:'standard',bikePreference:'direct'}
 const preferenceStrip=key=>{
  const {label,choices}=preferences[key]
  return '<div class="modeStrip" role="group" aria-label="'+label+' route preference">'+
   Object.entries(choices).map(([value,text])=>'<button data-'+key+'="'+value+'">'+text+'</button>').join('')+'</div>'
 }
 $('atlas').innerHTML=`
  <div class="routeHead">
   <button id="controlsToggle" aria-controls="routePanel" aria-expanded="true" aria-label="Hide controls" title="Hide controls">${icon('panel')}</button>
   <h1>Plan a route</h1>
   <span class="offlineNote">Offline maps · Check road and trail closures before traveling</span>
  </div>
  <div class="atlasgrid"><aside id="routePanel">
   <details id="nearPanel"><summary>Find nearby</summary>
    <form id="nearForm"><input id="nearQuery" type="search" aria-label="Place or service" required minlength="2" maxlength="350" placeholder="Camping supplies, hospital…"><button>Find</button></form>
    <select id="nearOrigin" aria-label="Search around"><option value="auto">GPS or route start</option><option value="start">Route start</option><option value="center">Map center</option></select>
    <small id="nearStatus" role="status">Choose a start or zoom in to search the map center.</small>
    <div class="suggest" id="nearResults"></div>
   </details>
   <div class="modeStrip" role="group" aria-label="Travel mode">${Object.entries(modes).map(([k,v])=>'<button data-mode="'+k+'" aria-pressed="'+(k==='auto')+'">'+icon(k)+v+'</button>').join('')}</div>
   <div id="driveOptions">${preferenceStrip('drive')}<label><input type="checkbox" id="avoid4wd"> Avoid 4WD roads</label><small hidden id="driveNote">Also avoids unpaved roads where possible. Road data may be incomplete.</small></div>
   <div id="walkOptions" hidden>${preferenceStrip('walk')}<small class="routeHint" id="walkHint" hidden>Compares estimated uphill gain on available routes. May add distance.</small></div>
   <div id="bikeOptions" hidden>${preferenceStrip('bike')}<small class="routeHint" id="bikeHint"></small></div>
   <select id="travel" hidden aria-label="Travel mode">${Object.entries(modes).map(([k,v])=>'<option value="'+k+'">'+v+'</option>').join('')}</select>
   <div class="endpoints" id="stopList">${field('From',0)}<div id="viaRows"></div>${field('To',1)}</div>
   <div class="routeExtras"><button id="addStop" aria-expanded="false" aria-controls="waypoint">${icon('plus')}Add stop</button><button id="clearTrip">Clear</button></div>
   <div id="waypoint" hidden>${field('Via',2)}<button id="viaMap">Choose on map</button></div>
   <button class="primary" id="go">Plan route</button>
   <div id="distance" role="status"></div><div id="routeGaps" role="status"></div>
   <div id="voiceBox" class="voicebox" hidden><strong>Voice guidance</strong><div id="voiceText" role="status"></div>
    <div class="line"><button id="voiceStart" class="primary" disabled>Start guidance</button>
    <button id="voiceMute" hidden>Mute</button><button id="voiceRepeat" hidden>Repeat</button><button id="voiceStop" hidden>Stop</button></div>
   </div>
   <details id="saved"><summary>Saved places</summary><small>Click the bookmark beside a stop to save it.</small><small id="savedNote" role="status"></small><div id="favorites"></div></details>
   <dialog id="savePlace" aria-labelledby="saveHeading" aria-describedby="saveTarget saveCoords">
    <form id="savePlaceForm">
     <h2 id="saveHeading"></h2>
     <strong id="saveTarget"></strong><small id="saveCoords"></small>
     <label for="nickname">Place name</label>
     <input id="nickname" maxlength="60" required autocomplete="off" placeholder="Home, work, trailhead…" autofocus>
     <small>Anyone with this drive can see saved places.</small>
     <div id="saveInfo" role="status"></div>
     <div id="saveError" role="alert"></div>
     <div class="line"><button type="button" id="cancelSave">Cancel</button><button class="primary" id="confirmSave">Save place</button></div>
    </form>
   </dialog>
   <dialog id="tripDialog" aria-labelledby="tripHeading">
    <h2 id="tripHeading">Save trip</h2>
    <form id="saveTripForm"><label for="tripName">Trip name</label>
     <input required id="tripName" maxlength="80" placeholder="Weekend trip" autocomplete="off">
     <small>Anyone with this drive can see saved trips.</small>
     <button class="primary">Save trip</button>
    </form>
    <div id="tripList"></div>
    <p id="tripStatus" role="status"></p>
    <div class="line"><button id="importTrip">Import JSON</button><button id="exportTrip">Export JSON</button><button id="closeTrip">Close</button></div>
   </dialog>
   <details id="zoneLibrary"><summary>Danger zones <span id="zoneCount"></span></summary>
    <div class="line"><button id="avoid">Block road</button><select id="shape" aria-label="Blocked area shape"><option value="box">Rectangle</option><option value="pen">Freehand</option><option value="polygon">Polygon</option></select><button id="blockArea">Block area</button><button id="finishArea" hidden>Finish</button></div>
    <small>Checked zones apply to every route and stay on this drive.</small><div id="zones"></div></details>
   <div id="zoneMessage" role="status"></div><p id="picknote"></p><div id="stops"></div>
   <div id="directions"></div>
   <details id="routeHelp"><summary>Route help</summary><small>Search by address, town, landmark, intersection or coordinates. Paste decimal degrees, DDM, DMS, UTM (N/S hemisphere), MGRS or USNG into From, To or a stop. Choose a result or press Return. Grid references use the square center. Check estimated pins. A blank From uses a fresh GPS fix when you plan. Connect a receiver in Settings.</small></details>
  </aside>`+
 '<div class="maparea"><div class="line layerbar"><strong>'+icon('layers')+' Layers</strong><label><input type="checkbox" id="satellite"> Satellite</label><label><input type="checkbox" id="aerial" checked> NAIP</label><label title="Experimental grayscale near-infrared reflectance, not thermal imagery"><input type="checkbox" id="nir"> Near infrared</label><label><input type="checkbox" id="relief"> Elevation</label><label><input type="checkbox" id="publicLand"> Public land</label><label><input type="checkbox" id="wildlife"> Wildlife</label><label>Opacity <input type="range" min="10" max="100" value="65" id="opacity"></label></div><small id="layerInfo"></small><div class="frame"><canvas tabindex="0" id="regional" width="1200" height="1050" aria-label="Regional road map" aria-describedby="scale"></canvas><div id="mapHint" role="tooltip" hidden></div><span id="loadingLayers">Loading local layers…</span>'+
 '<div id="speedSign" hidden role="img"><span>SPEED<br>LIMIT</span><b id="limitNumber"></b><span id="limitUnits"></span></div>'+
 '<div id="routeEta" hidden><strong id="etaClock"></strong><span id="etaLeft"></span></div><div id="gpsDot" role="img" aria-label="Current location" hidden></div><div class="zoom"><button id="recenter" aria-label="Center on current location" title="Center on current location" hidden>'+icon('location')+'</button><button id="plus" aria-label="Zoom in">+</button><button id="minus" aria-label="Zoom out">−</button><button id="fit">Fit</button></div></div>'+
 '<small id="scale"></small><small>© OpenStreetMap contributors · ODbL · Geofabrik</small>'+
 '<div class="line"><button id="export">Save trip</button><button id="import">Open trip</button><input hidden id="tripFile" type="file" accept=".json"><button id="printTrip">Print</button><small id="tripSaved" role="status"></small></div>'+
 '<div id="terrain"></div><label>Override declination ° <input id="decl" type="number" min="-180" max="180" step="0.1" placeholder="East +"></label>'+
 '<small>Compass legs show true and WMM2025 magnetic bearings where available. Apply correction only once. West is negative. Terrain from Mapzen / AWS Terrain Tiles.</small></div></div>'
 const c=$('regional'),cx=c.getContext('2d')
 const hint=$('mapHint')
 let hintDelay,hintExpiry
 const shownHints=new Set()
 function hideHint(){
  clearTimeout(hintDelay);clearTimeout(hintExpiry)
  hint.hidden=true
 }
 function showHint(text,x,y){
  if($('atlas').hidden||$('outdoorTip')?.hasChildNodes())return
  hint.replaceChildren()
  for(const part of text.split(/(Space|Esc)/)){
   if(part==='Space'||part==='Esc'){
    const key=document.createElement('kbd')
    key.textContent=part
    hint.append(key)
   }else hint.append(part)
  }
  hint.hidden=false
  const left=x*c.clientWidth/W,top=y*c.clientHeight/H
  hint.style.left=Math.max(8,Math.min(left-hint.offsetWidth/2,c.clientWidth-hint.offsetWidth-8))+'px'
  hint.style.top=(top>hint.offsetHeight+32?top-hint.offsetHeight-26:top+26)+'px'
  hintExpiry=setTimeout(hideHint,2000)
 }
 function hoverHint(hit,[x,y]){
  hideHint()
  const target=hit?.route?'line':hit?'pin':'map'
  if(shownHints.has(target)||addressPins.length||space)return
  hintDelay=setTimeout(()=>{
   if(drag||blocking||!c.matches(':hover'))return
   showHint(mapHintText(target,stops.length),x,y)
   if(!hint.hidden)shownHints.add(target)
  },hit?350:700)
 }
 let W=c.width,H=c.height
 const layout=$('routePanel').parentElement,controls=$('controlsToggle')
 controls.onclick=()=>{
  const collapsed=layout.classList.toggle('collapsed')
  controls.setAttribute('aria-expanded',String(!collapsed))
  controls.title=collapsed?'Show controls':'Hide controls'
  controls.setAttribute('aria-label',controls.title)
  resizeMap()
 }
 $('sampleTrip').disabled=!area.example.length
 let nearPins=[],addressPins=[],lookupVersion=0
 function dismissChoices(){
  lookupVersion++
  for(let i=0;i<3;i++)$('options'+i).replaceChildren()
  if(addressPins.length){addressPins=[];paint()}
 }
 let center=area.center,span=area.span,stops=[],avoid=[],boxes=[],preview=null,strokePoints=[],blocking=false,trip=null,stamp=0,rev=0
 let savedZones=[],zoneBusy=false,zonesReady=false,pinDrag=null,lineView
 const routes=routeRequests(body=>api('trip',body),()=>rev,updatePlan)
 function updatePlan(){$('go').disabled=zoneBusy||!zonesReady||routes.busy()}
 const activeZones=()=>savedZones.filter(z=>z.enabled)
 const allAreas=()=>[...boxes,...activeZones().map(z=>z.area)]
 let position=null,muted=false,expiry,firstFix=true
 function centerGPS(){
  if(!position)return
  center=[...position];span=.025;refresh()
 }
 $('recenter').onclick=centerGPS
 function drawGPS(){
  const dot=$('gpsDot')
  $('recenter').hidden=!position
  if(!position){dot.hidden=true;return}
  const [x,y]=xy(position)
  dot.hidden=x<0||y<0||x>W||y>H
  dot.style.left=(100*x/W)+'%'
  dot.style.top=(100*y/H)+'%'
 }
 function updateGPS(fix){
  clearTimeout(expiry)
  const ms=fix?10000-(Date.now()-fix.time):0
  position=ms>0&&ms<=10000&&Number.isFinite(fix.lat)&&Number.isFinite(fix.lon)?[fix.lat,fix.lon]:null
  outdoor.updateStation()
  $('place0').placeholder=position?'My Location':'Address or place'
  if(position){
   expiry=setTimeout(()=>updateGPS(null),ms)
   if(firstFix&&!stops.length&&!blocking&&!drag&&!photoBox&&!photoBusy&&!trip)centerGPS()
   firstFix=false
  }
  drawGPS()
 }
 let etaExpiry
 function displayEta(eta,limitKph){
  clearTimeout(etaExpiry)
  const box=$('routeEta'),sign=$('speedSign')
  sign.hidden=box.hidden=true
  if(!eta)return
  const now=Date.now(),age=now-eta.time
  if(!(age>=0&&age<5000))return
  const arrival=new Date(now+eta.seconds*1000)
  const options={hour:'numeric',minute:'2-digit'}
  if(arrival.toDateString()!==new Date(now).toDateString())Object.assign(options,{month:'short',day:'numeric'})
  const minutes=Math.ceil(eta.seconds/60)
  const duration=eta.seconds<60?'<1 min':minutes<60?minutes+' min':Math.floor(minutes/60)+' h '+minutes%60+' min'
  $('etaClock').textContent='ETA '+arrival.toLocaleString(undefined,options)
  $('etaLeft').textContent=duration+' · '+measure(eta.meters)+' left'
  box.hidden=false
  if(Number.isFinite(limitKph)&&limitKph>0&&limitKph<255){
   const imperial=units==='imperial'
   const value=imperial?Math.round(limitKph/1.609344):limitKph
   const unit=imperial?'MPH':'km/h'
   $('limitNumber').textContent=value
   $('limitUnits').textContent=unit
   sign.setAttribute('aria-label','Mapped speed limit '+value+' '+unit)
   sign.hidden=false
  }
  etaExpiry=setTimeout(()=>{sign.hidden=box.hidden=true},5000-age)
 }
 function showVoice(state={},fix){
  const matches=trip?.voiceId!=null&&state.id===trip.voiceId
  const active=matches&&state.active
  displayEta(active&&state.eta,state.limitKph)
  muted=!!state.muted
  $('voiceStart').disabled=!trip||!!trip.direct||active
  $('voiceStart').hidden=$('voiceTest').disabled=active
  $('voiceMute').hidden=$('voiceStop').hidden=!active
  $('voiceRepeat').hidden=!active||muted
  $('voiceMute').textContent=muted?'Unmute':'Mute'
  const ready=trip&&!trip.direct?'Ready for live GPS.':'Plan a driving, cycling or walking route.'
  $('voiceText').textContent=(state.error?state.error+' ':'')+(matches&&state.text?
   (muted?'Muted · ':'')+state.text:ready)
  const previous=$('directions').querySelector('[aria-current]')
  const selected=matches?$('directions').querySelectorAll('button')[state.index]:null
  if(previous!==selected){
   previous?.removeAttribute('aria-current')
   selected?.setAttribute('aria-current','step')
  }
  $('voiceBox').hidden=!trip||!!trip.direct
  if(fix!==undefined)updateGPS(fix)
 }
 async function control(action){
  const id=trip?.voiceId
  try{
   const state=await api('voice',{action,id})
   if(id===trip?.voiceId)showVoice(state)
  }catch(e){$('voiceText').textContent=e.message}
 }
 function cancelVoice(){
  if(trip?.voiceId!=null)api('voice',{action:'stop',id:trip.voiceId}).catch(()=>{})
 }
 $('voiceStart').onclick=()=>control('start')
 $('voiceStop').onclick=()=>control('stop')
 $('voiceMute').onclick=()=>control(muted?'unmute':'mute')
 $('voiceRepeat').onclick=()=>control('repeat')
 $('voiceTest').onclick=async()=>{
  try{
   const state=await api('voice',{action:'test'})
   $('testAudio').textContent=state.error||'Test requested. Check your Mac’s audio output if you hear nothing.'
  }catch(e){$('testAudio').textContent=e.message}
 }
 const notice=t=>{
  $('distance').textContent=t
  if(!trip)$('routeGaps').replaceChildren()
 }
 function gaps(){
  const result=[]
  trip?.matchedStops?.forEach((road,i)=>{
   const pin=stops[i]
   const warning=gapWarning(leg(pin,road).meters,i,stops.length,units)
   if(warning&&i===stops.length-1&&landPins.has(pin)){
    const track=trip.steps.slice(-4).some(step=>/4WD|4x4/i.test(step.instruction))
    warning.text='Route ends '+measure(leg(pin,road).meters)+' from the pin in a straight line.'+(track?' Final approach marked 4WD.':'')+' No onward path verified.'
    warning.large=true
   }
   if(warning)result.push({...warning,pin,road})
  })
  return result
 }
 const latSpan=()=>span*Math.cos(center[0]*Math.PI/180)*H/W
 const xy=([lat,lon])=>[W*(.5+(lon-center[1])/span),H*(.5-(lat-center[0])/latSpan())]
 const unproject=(x,y)=>[center[0]+(.5-y/H)*latSpan(),center[1]+(x/W-.5)*span]
 const details=document.createElement('details')
 details.id='aerialOptions'
 details.innerHTML='<summary>Save high-resolution aerial imagery</summary><small>USDA NAIP via Microsoft Planetary Computer and USGS · contiguous US where available · historical aerial photography. Drawing stays local. Downloads send area coordinates to these services and resume on launch. Stop keeps the download paused.</small><div class="line"><button id="drawPhoto">Select area</button><input id="photoName" maxlength="80" placeholder="Area name" aria-label="Area name"><button class="primary" id="savePhoto" disabled>Download</button><button id="stopPhoto" hidden>Stop</button><label><input type="checkbox" id="freshPhoto"> Start over</label></div><div id="photoEstimate" role="status"></div><p id="photoProgress" role="status"></p><small id="photoHealth"></small><details id="bulkStats" hidden><summary>Bulk download performance</summary><p></p></details><details id="photoLog" hidden><summary>Recent download errors</summary><div></div></details><div id="photoCoverage" hidden><b>Imagery · saved</b> &nbsp; <b>Blue · pending</b> &nbsp; <span id="photoCount"></span></div><div id="photoResume"></div><div id="photoAreas"></div>'
 document.querySelector('.layerbar').after(details)
 let photoBox=null,photoBusy=false,photoReady=false,photoTimer,photoCount=0
 let photoCoverage,photoExtent,edgeRevision
 function coverage(view){
  if(view&&photoCoverage?.bits===view.bits&&view.x===photoCoverage.x&&view.y===photoCoverage.y&&view.width===photoCoverage.width)return
  const changed=photoCoverage?.bits!==view?.bits
  photoCoverage=view
  if(view&&changed&&$('aerial').checked){
   if(background.wide())background.updateOverview()
   else loadLayers()
  }
  $('photoCoverage').hidden=!view
  if(view){
   const saved=view.bits.replaceAll('0','').length,total=view.bits.length
   $('photoCount').textContent=saved.toLocaleString()+' of '+total.toLocaleString()+' tiles · '+(100*saved/total).toFixed(1)+'%'
  }
  paint()
 }
 function showDownload(draft){
  const [w,s,e,n]=draft.extent||draft.box
  photoBox=draft.box;photoExtent=draft.extent
  $('photoName').value=draft.name
  center=[(s+n)/2,(w+e)/2]
  span=Math.max(.012,1.15*(e-w),1.15*(n-s)*W/H/Math.cos(center[0]*Math.PI/180))
  refresh()
 }
 function photoButtons(){
  $('drawPhoto').textContent=blocking==='photo'?'Cancel selection':'Select area'
  const named=!!$('photoName').value.trim()
  const reason=photoBusy?'Download in progress':!photoReady?$('photoEstimate').textContent:!named?'Enter an area name.':''
  $('savePhoto').disabled=photoBusy||!photoReady||!named
  $('savePhoto').title=reason
  $('savePhoto').textContent=photoBusy?'Downloading…':photoReady&&!named?'Enter a name':photoReady&&!photoCount?'Save area':'Download'
  $('photoName').disabled=photoBusy
  $('photoEstimate').classList.toggle('ready',photoReady)
  $('stopPhoto').hidden=!photoBusy
  $('drawPhoto').disabled=photoBusy
 }
 function forgetPhoto(){
  photoBox=null;photoExtent=null;coverage(null);photoReady=false;$('photoEstimate').textContent='Choose Select area, then drag a rectangle on the map.';photoButtons()
 }
 async function selectPhoto(a,b){
  const box=[Math.min(a[1],b[1]),Math.min(a[0],b[0]),Math.max(a[1],b[1]),Math.max(a[0],b[0])]
  photoExtent=null;photoBox=box;$('photoEstimate').textContent='Checking local tiles…';photoButtons();paint()
  try{
   const {total,count,coverage:view}=await api('naip',{action:'estimate',box})
   if(photoBox!==box)return
   coverage(view)
   photoCount=count
   $('photoEstimate').textContent=count?total+' tiles selected · '+count+' new · about '+Math.ceil(count*1.5)+' MB for selected tiles · '+(count>=16?'Bulk photos extend beyond your selection. Extra imagery is saved too and may use more space.':'USGS direct'):'All '+total+' tiles are already offline. Save this area to bookmark it.'
   if(!$('photoName').value.trim())$('photoName').value='Area '+coords(a)
   photoReady=true;photoButtons()
  }catch(e){if(photoBox===box){$('photoEstimate').textContent=e.message;photoButtons()}}
 }
 async function photos(action='status'){
  if(action==='save'&&photoCount>100&&!confirm('Save about '+Math.ceil(photoCount*1.5)+' MB of imagery for '+$('photoName').value+'? Bulk source transfers can be tens of gigabytes. Large areas can take hours. Keep the drive connected. This replaces any unfinished selection but keeps completed tiles.'))return
  const fresh=action==='save'&&$('freshPhoto').checked
  if(fresh&&!confirm('Restart this area from zero? Existing photos inside the selection will be moved to a backup folder on the drive.'))return
  clearTimeout(photoTimer)
  try{
   const data=await api('naip',{action,box:photoBox,name:$('photoName').value,fresh})
   if(action==='save')$('freshPhoto').checked=false
   $('freshPhoto').disabled=data.busy
   const finished=photoBusy&&!data.busy
   photoBusy=data.busy
   if(photoBusy&&!photoBox&&data.draft){
    document.querySelector('[data-tab="atlas"]').click()
    details.open=false
    showDownload(data.draft)
    $('photoEstimate').textContent='Resumed from files on this drive.'
   }
   if((photoBusy||finished||action==='save')&&data.coverage){
    if(data.edgeRevision!==edgeRevision&&data.edgeRevision){
     background.invalidateEdges()
     if($('aerial').checked)loadLayers()
    }
    edgeRevision=data.edgeRevision
    photoExtent=data.extent
    coverage(data.coverage)
   }
   $('photoProgress').textContent=data.progress
   const errors=data.failures||[],clock=t=>new Date(t).toLocaleTimeString()
   const current=errors[0]&&errors[0].time>=data.lastSaved?errors[0].cause:''
   $('photoHealth').textContent=[current,data.busy?(data.usingBulk?'Bulk imagery · up to '+data.lanes+' simultaneous downloads':data.limited?'One request at a time · '+data.streak+' of '+data.recoveryTarget+' successes before retrying parallel downloads':'Up to 2 parallel requests'):'',data.lastSaved?'Last image saved on drive at '+clock(data.lastSaved):''].filter(Boolean).join(' · ')
   const stats=$('bulkStats'),m=data.metrics
   stats.hidden=!m||!(data.usingBulk||m.photos||m.conversions)
   if(!stats.hidden){
    const sec=t=>Math.round(t)+' s'
    stats.querySelector('p').textContent=[
     'Session '+sec(m.elapsed), 'Memory waits '+sec(m.paused),
     m.photos+' source files ('+(m.bytes/1e9).toFixed(2)+' GB)',
     m.photos?'Average transfer '+sec(m.transfer/m.photos):'',
     'Reprojection and read '+sec(m.warp), 'Image assembly and writes '+sec(m.encode),
     m.tileMiB?'Sampled conversion peak '+m.tileMiB+' MiB':'',
     m.peakMiB?'Worker peak '+m.peakMiB+' MiB':'',
     'Stages may overlap.'
    ].filter(Boolean).join(' · ')
   }
   const log=$('photoLog')
   log.hidden=!errors.length
   log.querySelector('div').replaceChildren(...errors.map(e=>{
    const row=document.createElement('p')
    row.textContent=[clock(e.time),e.cause,e.bulk?'':'Attempt '+e.attempt,e.bulk?'':e.side+'×'+e.side+' tile '+e.cell.join(', '),e.code?'curl '+e.code:'',Number.isFinite(e.seconds)?e.seconds.toFixed(1)+' s · '+e.bytes+' bytes':'',e.detail].filter(Boolean).join(' · ')
    return row
   }))
   details.querySelector('summary').textContent=photoBusy?'Offline imagery · '+$('photoCount').textContent+(current?' · '+current:''):'Save high-resolution aerial imagery'
   const resume=$('photoResume')
   resume.replaceChildren()
   if(!data.busy&&data.draft){
    const draft=data.draft
    button(resume,'Restore unfinished area · '+draft.name,()=>{
     if(blocking==='blockArea')return notice('Finish or cancel the danger zone first.')
     toggle(false)
     const [w,s,e,n]=draft.box
     $('photoName').value=draft.name
     center=[(s+n)/2,(w+e)/2]
     span=Math.max(.012,1.15*(e-w),1.15*(n-s)*W/H/Math.cos(center[0]*Math.PI/180))
     refresh();selectPhoto([s,w],[n,e])
    })
   }
   const list=$('photoAreas')
   if(photoBusy)list.replaceChildren()
   if(!photoBusy){
    list.replaceChildren()
    for(const {name,box,time,extent} of data.areas){
     button(list,name+' · '+new Date(time).toLocaleDateString(),()=>{
      toggle(false);forgetPhoto();$('aerial').checked=true
      const [w,s,e,n]=extent||box
      center=[(s+n)/2,(w+e)/2]
      span=extent?Math.max(.012,1.12*(e-w),1.12*(n-s)*W/H/Math.cos(center[0]*Math.PI/180)):
       Math.min(.035,Math.max(.012,1.3*(e-w),2*(n-s)))
      refresh()
     })
    }
    if(finished||action==='save'){
     if(data.progress.startsWith('Saved')){
      photoReady=false;$('photoName').value=''
      $('photoEstimate').textContent='All tiles saved. Close this panel to hide the selection outline.'
     }
     $('aerial').checked=true;loadLayers();paint()
    }
   }else photoTimer=setTimeout(()=>photos(),1200)
  }catch(e){$('photoProgress').textContent=e.message;if(photoBusy)photoTimer=setTimeout(()=>photos(),3000)}
  photoButtons()
 }
 $('photoName').oninput=photoButtons
 $('drawPhoto').onclick=()=>{
  if(blocking==='blockArea')return notice('Finish or cancel the danger zone first.')
  $('photoProgress').textContent='';$('photoHealth').textContent='';$('photoLog').hidden=true;forgetPhoto();toggle(blocking==='photo'?false:'photo')
  if(blocking==='photo')$('photoEstimate').textContent='Drag a rectangle on the map. Right-drag to pan.'
 }
 $('savePhoto').onclick=()=>{if(!$('aerial').checked){$('aerial').checked=true;loadLayers()}photos('save')}
 $('stopPhoto').onclick=()=>photos('cancel')
 details.ontoggle=()=>{
  if(!details.open&&blocking==='photo')toggle(false)
  if(!details.open&&!photoBusy&&!photoReady&&photoCoverage)forgetPhoto()
  paint()
 }
 photos()
 const background=layers(cx,xy,paint)
 const outdoor=outdoorMap(api,document.querySelector('.layerbar'),paint,(pos,width=.7)=>{center=[...pos];span=width;refresh()},()=>({center,gps:position,measure}),routeToLand)
 const pendingEntries=new WeakMap()
 async function routeToLand(pin,name,access,rings){
  if(layout.classList.contains('collapsed'))controls.click()
  if(blocking)return notice('Finish or cancel the map edit before routing.')
  if(selected.some((value,i)=>$('place'+i).value!==value))
   return notice('Select a match or clear the edited location first.')
  nearPins=[];$('nearPanel').open=false
  if(rings){
   const mode=$('travel').value
   if(mode==='direct')return notice('Choose Drive, Walk or Bike to find a reachable entry.')
   if(!zonesReady||zoneBusy)return notice('Wait for danger zones to load.')
   const gps=toOnly||!stops.length||gpsStarts.has(stops[0])
   if(gps&&!position){
    notice('Choose a starting point or wait for GPS, then select Closest entry again.')
    $('place0').focus()
    return
   }
   const start=gps?[...position]:stops[0]
   const via=stops.slice(1,-1)
   change()
   const id=rev
   $('routePanel').scrollTop=0
   notice('Looking for the closest mapped crossing…')
   let attempts=0
   try{
    for await(const {point,name:road} of landCrossings(rings,start,box=>{
     if(id!==rev)throw Error()
     return api('roads',{box})
    })){
     if(id!==rev)return
     if(++attempts>8)break
     notice('Checking access by route · '+(road||'Unnamed road'))
     let result
     try{
      result=await routes.request(id,{points:[start,...via,point],mode,...selectedPrefs,avoid4wd:$('avoid4wd').checked,avoid,boxes,zoneIds:activeZones().map(z=>z.id)})
     }catch(e){
      if(/No connected route|avoiding 4WD/.test(e.message))continue
      throw e
     }
     if(id!==rev)return
     if(result.snaps.at(-1)>40)continue
     if(gps){gpsStarts.add(start);choose(0,start,'My Location')}
     choose(1,point,[name,'Estimated crossing',road,access].filter(Boolean).join(' · '))
     trip=result;directions();showVoice();drawProfile(trip.terrain,units);fit()
     return
    }
    if(id===rev)notice('No nearby reachable crossing found. Try At hover point or choose a known trailhead.')
   }catch(e){if(id===rev)notice(e.message)}
   return
  }
  landPins.add(pin)
  choose(1,pin,name+' · Map pin · '+access)
  $('routePanel').scrollTop=0
  if((toOnly||gpsStarts.has(stops[0]))&&!position){
   notice('Enter a starting point or wait for GPS. Verify access to the selected pin.')
   $('place0').focus()
   return
  }
  go()
 }
 function loadLayers(){
  const [s,w]=unproject(0,H),[n,e]=unproject(W,0)
  outdoor.load([w,s,e,n])
  background.load([w,s,e,n])
 }
 $('nir').onchange=()=>{
  if($('nir').checked)$('aerial').checked=true
  loadLayers()
 }
 $('aerial').onchange=()=>{
  if(!$('aerial').checked)$('nir').checked=false
  loadLayers()
 }
 $('satellite').onchange=$('relief').onchange=loadLayers
 $('opacity').oninput=paint
 let cached
 async function refresh(){
  const seq=++stamp
  loadLayers()
  const [s,w]=unproject(0,H),[n,e]=unproject(W,0)
  try{
   const latest=await api('roads',{box:[w,s,e,n],labels:true})
   if(seq!==stamp)return
   cached=latest;paint()
   if(latest.lookup){
    const aliases=await api('road-names',{box:[w,s,e,n]}).catch(()=>null)
    if(seq===stamp&&aliases&&Object.keys(aliases).length){latest.aliases=aliases;paint()}
   }
  }catch{if(seq===stamp)notice('Map data unavailable. Check the drive.')}
 }
 function drawRoads(cx,W,H,xy,span,cached,printing=false){
  const {roads,labels:mapLabels}=cached
  const dark=!printing&&appearance.matches
  cx.fillStyle=printing?'#fafafa':dark?'#19232e':'#edece1';cx.fillRect(0,0,W,H);cx.lineCap='round'
  if(!printing){background.draw();outdoor.draw(cx,xy)}
  function stroke(points,color,width){
   cx.strokeStyle=color;cx.lineWidth=width;cx.beginPath()
   for(const p of points)cx.lineTo(...xy(p))
   cx.stroke()
  }
  for(let i=roads.length-1;i>=0;i--){
   const [level,,path]=roads[i]
   stroke(path.map(([x,y])=>[y,x]),printing?['#796344','#927d60','#999','#aaa','#bbb','#ccc'][level]:dark?['#d3a465','#b18e62','#87929c','#717e8b','#57697a','#455665'][level]:['#c29755','#ccad77','#beb59f','#b6b6a4','#fff','#cecdbc'][level],Math.max(1,4-level*.65))
  }
  const occupied=[]
  function label(text,x,y,size){
   cx.font='600 '+size+'px system-ui'
   const width=cx.measureText(text).width
   if(x<1||x+width>=W||y<size||y>H||occupied.some(([u,v,w])=>Math.abs(v-y)<size+7&&x<u+w+8&&x+width+8>u))return
   occupied.push([x,y,width]);cx.lineWidth=5;cx.strokeStyle=dark?'#14202b':'#f7f6ef';cx.strokeText(text,x,y);cx.fillStyle=dark?'#edf6ff':'#17382d';cx.fillText(text,x,y)
   return true
  }
  if(trip){
   stroke(trip.path,dark?'#08264c':'#fff',13);stroke(trip.path,'#007aff',8)
   for(const {large,pin,road} of gaps()){
    if(!large)continue
    cx.save()
    stroke([pin,road],'white',9)
    cx.setLineDash([10,7])
    stroke([pin,road],'#bd4300',5)
    cx.setLineDash([])
    for(const [p,r] of [[pin,27],[road,8]]){
     cx.beginPath();cx.arc(...xy(p),r,0,Math.PI*2)
     cx.strokeStyle='#bd4300';cx.lineWidth=5;cx.stroke()
    }
    cx.restore()
   }
   if(span>1){
    for(const p of stops){
     const name=labels.get(p)?.split(' · ')[0]
     if(name){const [x,y]=xy(p);label(name,x+26,y-20,22)}
    }
    for(const s of trip.steps||[]){
     if(!s.road||s.km<span*.8)continue
     const [x,y]=xy(s.point);label(s.road,x+10,y+24,18)
    }
   }
  }
  for(const p of areaLabels(mapLabels,span,W)){const [x,y]=xy([p.lat,p.lon]);label(p.name,x+8,y-10,22)}
  const named=new Set()
  for(const [,raw,path,id] of roads){
   const name=cached.aliases?.[id]||raw
   if(span>5||!name||named.has(name)||named.size>200)continue
   const size=printing?22:17
   const mid=Math.floor(path.length/2)
   for(let j=0;j<path.length;j++){
    const [lon,lat]=path[mid+(j%2?-(j+1)/2:j/2)], [x,y]=xy([lat,lon])
    if(x<0||y<0||x>W||y>H)continue
    if(label(name,x,y,size)||label(name,x-cx.measureText(name).width,y,size)){
     named.add(name);break
    }
   }
  }
  if(trip?.access){
   const [x,y]=xy(trip.access.point)
   cx.save()
   cx.translate(x,y)
   cx.beginPath();cx.moveTo(0,-27);cx.lineTo(27,0);cx.lineTo(0,27);cx.lineTo(-27,0);cx.closePath()
   cx.fillStyle='#b94705';cx.fill();cx.strokeStyle='white';cx.lineWidth=4;cx.stroke()
   cx.beginPath();cx.moveTo(-9,8);cx.lineTo(-9,-7);cx.lineTo(9,-7);cx.lineTo(9,8);cx.stroke()
   cx.restore()
  }
  function dot(p,color,t){
   const [x,y]=xy(p)
   cx.fillStyle=color;cx.beginPath();cx.arc(x,y,22,0,Math.PI*2);cx.fill()
   cx.fillStyle='white';cx.font='bold 23px system-ui';cx.fillText(t,x-8,y+8)
  }
  return {label,dot,limited:cached.limited}
 }
 function paint(){
  if(!cached)return
  const {label,dot,limited}=drawRoads(cx,W,H,xy,span,cached)
  if(photoBox&&(details.open||photoBusy)){
   const [w,s,e,n]=photoExtent||photoBox,[x,y]=xy([n,w]),[u,v]=xy([s,e])
   cx.save();cx.fillStyle='#216bba25';cx.strokeStyle='#145aa0';cx.lineWidth=4
   cx.beginPath();cx.rect(x,y,u-x,v-y);cx.clip()
   if(!photoCoverage)cx.fillRect(x,y,u-x,v-y)
   if(photoCoverage){
    const {bits,width,x:west,y:south}=photoCoverage
    cx.fillStyle='rgba(33,107,186,.20)'
    for(let i=0;i<bits.length;){
     if(bits[i]!=='0'){i++;continue}
     const col=i%width,row=Math.floor(i/width),end=(row+1)*width
     let j=i+1
     while(j<end&&bits[j]==='0')j++
     const [a,b]=xy([(south+row+1)/100,(west+col)/100])
     const [d,f]=xy([(south+row)/100,(west+col+j-i)/100])
     cx.fillRect(Math.floor(a),Math.floor(b),Math.ceil(d)-Math.floor(a),Math.ceil(f)-Math.floor(b))
     i=j
    }
   }
   cx.restore()
   cx.save();cx.strokeStyle='#145aa0';cx.lineWidth=4;cx.strokeRect(x,y,u-x,v-y);cx.restore()
  }
  for(const box of preview?[...allAreas(),preview]:allAreas()){
   const ring=box===preview&&$('shape').value!=='box'?box:outline(box)
   cx.fillStyle='rgba(220,20,35,.15)';cx.strokeStyle='#b42332';cx.lineWidth=4
   cx.beginPath()
   for(const p of ring)cx.lineTo(...xy(p))
   cx.closePath();cx.fill();cx.stroke()
   const zone=savedZones.find(z=>z.area===box)
   if(zone){const [x,y]=xy(ring[0]);label(zone.name,x+5,y-6,20)}
   if(box===preview&&ring.length)dot(ring[0],'#b42332','•')
  }
  if(!addressPins.length&&$('nearPanel').open)nearPins.forEach((p,i)=>dot(p,'#7943bf',String.fromCharCode(65+i)))
  const inserting=pinDrag?.route&&pinDrag.preview
  if(inserting){
   cx.save()
   cx.beginPath()
   for(const point of [stops[pinDrag.index-1],pinDrag.preview,stops[pinDrag.index]])cx.lineTo(...xy(point))
   cx.setLineDash([10,8]);cx.strokeStyle='#0065ce';cx.lineWidth=4;cx.stroke()
   cx.restore()
  }
  stops.forEach((p,i)=>{
   if(inserting||!pinDrag?.preview||i!==pinDrag.index){
    const number=inserting&&i>=pinDrag.index?i+2:i+1
    dot(p,appearance.matches?'#166455':'#103e36',String(number))
   }
  })
  if(pinDrag?.preview)dot(pinDrag.preview,'#0065ce',String(pinDrag.index+1))
  drawGPS()
  avoid.forEach(p=>dot(p,'#ac431f','×'))
  for(const pin of addressPins)dot(pin.point,'#7943bf',pin.letter)
  const m=leg(unproject(0,H/2),unproject(200,H/2)).meters
  cx.fillStyle=appearance.matches?'#deedff':'#153f34';cx.fillRect(35,H-42,200,6)
  label(measure(m),35,H-53,22)
  label('↑ N',30,50,28)
  $('scale').textContent=(!installed?'No map files loaded. ':limited?'Some detail hidden. Zoom in. ':'')+'Center '+coords(center)+' · Scroll or pinch to zoom · Space + drag to pan · Esc to cancel a pin or route drag.'
 }
 function fit(){
  const p=[...(trip?.path||[]),...stops,...boxes.flat()]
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
  hideHint()
  blocking=value;preview=null;strokePoints=[]
  if(!photoBusy)forgetPhoto();photoButtons()
  $('blockArea').textContent=value==='blockArea'?'Cancel':'Block area'
  $('finishArea').hidden=value!=='blockArea'||$('shape').value!=='polygon'
  for(const id of ['avoid','viaMap','blockArea'])$(id).classList.toggle('on',value===id)
  c.style.cursor=value?'crosshair':''
  $('picknote').textContent=({photo:'Drag a blue rectangle for offline imagery.',avoid:'Click a road to request an exclusion.',viaMap:'Click a stop to insert before the destination.',blockArea:({box:'Drag a rectangle.',pen:'Trace around an area and release to close it. Check the simplified outline.',polygon:'Click each corner, then choose Finish.'})[$('shape').value]+' Total perimeter limit 10 km.'})[value]||''
  paint()
 }
 function focusArea(box){const bounds=[0,1].map(i=>box.map(p=>p[i]));center=bounds.map(a=>(Math.min(...a)+Math.max(...a))/2);span=Math.max(.01,...bounds.map(a=>3*(Math.max(...a)-Math.min(...a))));refresh()}
 function editName(row,zone,area){
  $('zoneEditor')?.remove()
  const editor=document.createElement('div'),input=document.createElement('input')
  editor.className='line';editor.id='zoneEditor'
  input.placeholder='Danger zone name';input.maxLength=60;input.value=zone?.name||''
  input.setAttribute('aria-label','Danger zone name')
  editor.append(input)
  const submit=()=>updateZones(zone?{action:'rename',id:zone.id,name:input.value}:{action:'save',area,name:input.value})
  button(editor,'Save',submit);button(editor,'Cancel',()=>editor.remove())
  input.onkeydown=e=>{if(e.key==='Enter')submit();if(e.key==='Escape')editor.remove()}
  row.append(editor);input.focus()
 }
 function renderZones(){
  const list=$('zones');list.replaceChildren()
  $('zoneCount').textContent=activeZones().length+' of '+savedZones.length+' on'
  if(!savedZones.length)list.textContent='Draw a blocked area, then choose Save zone.'
  for(const zone of savedZones){
   const row=document.createElement('div'),label=document.createElement('label'),check=document.createElement('input')
   row.className='zoneRow';check.type='checkbox';check.checked=zone.enabled
   check.onchange=()=>{const enabled=check.checked;check.checked=zone.enabled;updateZones({action:'toggle',id:zone.id,enabled})}
   label.append(check,document.createTextNode(zone.name));row.append(label)
   button(row,'Locate',()=>focusArea(zone.area))
   button(row,'Rename',()=>editName(row,zone))
   button(row,'Delete',()=>{if(confirm('Delete “'+zone.name+'” from this drive?'))updateZones({action:'delete',id:zone.id})})
   list.append(row)
  }
 }
 async function updateZones(request={}){
  if(zoneBusy)return
  zoneBusy=true;$('go').disabled=true
  const msg=$('zoneMessage')
  msg.textContent=''
  try{
   if(request.action==='toggle'&&request.enabled)checkAreas([...allAreas(),savedZones.find(z=>z.id===request.id).area])
   const next=await api('zones',request)
   savedZones=next;zonesReady=true
   if(request.action==='save'){
    boxes=boxes.filter(box=>box!==request.area)
    $('zoneLibrary').open=true
   }
   renderZones()
   if(request.action){
    const planned=!!trip
    const changed=request.action==='toggle'||request.action==='delete'
    if(changed)change()
    else{
     if(request.action==='save')renderStops()
     paint()
    }
    msg.textContent=changed&&planned?'Zones changed. Plan the route again.':'Saved on this drive.'
   }else paint()
  }catch(e){
   msg.textContent=zonesReady?'Could not save. '+e.message:'Cannot load danger zones. Check the drive and reopen Fieldbook.'
  }finally{zoneBusy=false;updatePlan()}
 }
 function change(){
  $('tripSaved').textContent=''
  lineView=null
  cancelVoice();rev++;updatePlan();trip=null;showVoice();$('terrain').replaceChildren();$('directions').replaceChildren();notice('');renderStops();paint()
 }
 function businessDetails(parent,item){
  if(!item?.info)return
  const info=item.info
  const readable=s=>s.replaceAll('_',' ').replaceAll('=',' · ')
  const pairs=obj=>Object.entries(obj||{}).map(([k,v])=>readable(k)+' — '+readable(v)).join(', ')
  const details=document.createElement('details')
  details.className='businessDetails'
  const heading=document.createElement('summary')
  heading.textContent='Place details'
  details.append(heading)
  for(const [key,value] of [['Category',readable(item.category)],['Hours',info.hours],['Phone',info.phone],['Website',info.website],['Services',pairs(info.services)],['Accessibility',pairs(info.accessibility)]]){
   if(!value)continue
   const line=document.createElement('div'),label=document.createElement('strong')
   label.textContent=key
   line.append(label,document.createTextNode(value))
   details.append(line)
  }
  const note=document.createElement('small')
  note.textContent='OpenStreetMap · Offline listing. Hours and services may have changed.'
  details.append(note)
  parent.append(details)
 }
 function renderStops(){
  $('stops').replaceChildren()
  for(const group of [stops,avoid])group.forEach((p,i)=>{
   const row=document.createElement('div')
   const stopName=i===0?(toOnly?'To':'From'):i===stops.length-1?'To':'Via '+i
   button(row,(group===avoid?'Avoid':(i+1)+' '+stopName)+' · '+(labels.get(p)||coords(p)),()=>{center=p;span=.035;refresh()})
   if(group===stops)businessDetails(row,businesses.get(p))
   if(openMorse){
    button(row,'Morse',()=>openMorse(p))
    row.lastChild.title='Open Morse with '+coords(p)
    row.lastChild.setAttribute('aria-label',row.lastChild.title)
   }
   button(row,'×',()=>{group.splice(i,1);if(!stops.length)toOnly=false;change();sync()})
   $('stops').append(row)
  })
  boxes.forEach((box,i)=>{
   const row=document.createElement('div')
   button(row,'Blocked area '+(i+1),()=>focusArea(box))
   button(row,'Save zone',()=>editName(row,null,box))
   button(row,'Remove',()=>{boxes.splice(i,1);change()})
   $('stops').append(row)
  })
  $('place2').placeholder=stops.length>2?'Add via '+(stops.length-1):'Add a stop'
 }
 function add(p){
  if(!parsePoint(coords(p)))return
  if(blocking==='blockArea')return notice('Drag on the map to block an area.')
  if(blocking==='viaMap'){toggle(false);return choose(2,p,coords(p))}
  const g=blocking==='avoid'?avoid:stops
  if(g.length>=10)return notice('Limit of ten points reached.')
  if(g===stops&&toOnly){stops.unshift(p);toOnly=false}else g.push(p)
  toggle(false);change();sync()
 }
 function accessText(access){
  return access.kind+' entrance'+(access.road?' from '+access.road:'')
 }
 function directions(){
  const el=$('directions');el.replaceChildren()
  $('routeGaps').replaceChildren()
  if(!trip)return
  if(trip.direct){
   notice('Straight lines only. Terrain, obstacles and access are unchecked.')
   const dec=$('decl').value
   if(!$('decl').checkValidity())return notice('Use declination from −180° to +180°.')
   stops.slice(1).forEach((p,i)=>{
    const {meters,bearing}=leg(stops[i],p)
    const correction=dec!==''?Number(dec):trip.decl?.[i]
    const info=document.createElement('p')
    info.textContent=(i+1)+' → '+(i+2)+' · '+measure(meters)+' · '+(meters===0?'same point':degrees(bearing)+' true'+(Number.isFinite(correction)?' · '+degrees(bearing-correction)+' magnetic ('+(dec!==''?'manual':'WMM2025')+', '+correction.toFixed(1)+'°)':' · check date or supply local declination'))
    el.append(info)
   })
  }else{
   const minutes=Math.ceil(trip.seconds/60)
   const duration=minutes<60?minutes+' min':Math.floor(minutes/60)+' h '+minutes%60+' min'
   const climb=Number.isFinite(trip.gainMeters)?' · ~'+(units==='imperial'?Math.round(trip.gainMeters/.3048)+' ft':trip.gainMeters+' m')+' gain':''
   const comparison=trip.gainStatus==='missing'?' · Terrain incomplete. Using standard walk.':
    trip.gainStatus==='incomplete'?' · Could not compare all walks.':
    trip.gainStatus==='single'?' · No alternate walk found.':''
   notice(measure(trip.km*1000)+' · '+duration+' estimated'+climb+comparison+(avoid.length?' · Verify excluded roads manually.':''))
   for(const {text,large,pin,road} of gaps()){
    const warning=document.createElement('button')
    warning.textContent=large?'Check access. '+text+' Show gap':text
    warning.className=large?'largeGap':''
    warning.title='Zoom to this gap'
    warning.onclick=()=>{
     center=[(pin[0]+road[0])/2,(pin[1]+road[1])/2]
     span=Math.max(.005,2*Math.abs(pin[1]-road[1]),2*Math.abs(pin[0]-road[0])*W/H/Math.cos(center[0]*Math.PI/180))
     refresh()
    }
    $('routeGaps').append(warning)
   }
   if(trip.access){
    const access=trip.access
    const link=document.createElement('button')
    link.className='arrivalAccess'
    link.textContent='◆ '+accessText(access)
    link.title='Show the turn into the property and the destination'
    link.onclick=()=>{
     const p=access.point,q=stops.at(-1)
     center=p.map((v,i)=>(v+q[i])/2)
     span=Math.max(.004,1.7*Math.abs(p[1]-q[1]),1.7*Math.abs(p[0]-q[0])*W/H/Math.max(.1,Math.cos(center[0]*Math.PI/180)))
     refresh()
    }
    $('routeGaps').append(link)
   }
   for(const step of trip.steps)button(el,step.instruction+' · '+measure(step.km*1000),()=>{center=step.point;span=.014;refresh()})
  }
 }
 async function go({keepView=false}={}){
  if(routes.busy())return
  if(!zonesReady||zoneBusy)return notice('Wait for danger zones to load.')
  if(blocking==='blockArea')return notice('Finish or cancel the blocked area before routing.')
  toggle(false)
  if(selected.some((s,i)=>$('place'+i).value!==s))return notice('Select a search result for each edited field before routing.')
  const entry=pendingEntries.get(endpoint(1))
  if(entry)return routeToLand(null,entry.name,'Reported open',entry.rings)
  if(labels.get(endpoint(1))?.endsWith(' · Closest entry requested'))return notice('Select the public land result again to check its closest entry.')
  if((toOnly&&!$('place0').value.trim())||gpsStarts.has(stops[0])){
   if(!position)return notice('Enter a start or wait for GPS.')
   const origin=[...position]
   gpsStarts.add(origin);choose(0,origin,'My Location')
  }
  if(stops.length<2)return notice(toOnly?'Enter a start or wait for GPS.':'Choose a destination.')
  const id=++rev,mode=$('travel').value
  cancelVoice();trip=null;showVoice();$('terrain').replaceChildren();paint();$('directions').replaceChildren();notice('Calculating offline…')
  try{
   if(mode==='direct'&&(avoid.length||allAreas().length))throw Error('Turn off saved zones and clear trip exclusions before using compass legs.')
   const result=await routes.request(id,{points:stops,landPin:landPins.has(stops.at(-1)),mode,...selectedPrefs,avoid4wd:$('avoid4wd').checked,avoid,boxes,zoneIds:activeZones().map(z=>z.id)})
   if(id!==rev)return
   trip=result;directions();showVoice();drawProfile(trip.terrain,units)
   if(keepView||pinDrag)paint()
   else fit()
  }catch(e){if(id===rev)notice(e.message)}
 }
 const bikeHints={
  direct:'Favors a direct ride, including busier roads.',
  quiet:'Favors quieter streets and bike paths, even with detours.',
  shortest:'Minimizes distance. May include busy roads.'
 }
 function replanIfNeeded(){
  const replan=!!trip
  syncMode()
  change()
  if(replan)go()
 }
 for(const key of Object.keys(preferences)){
  for(const b of $(key+'Options').querySelectorAll('button'))b.onclick=()=>{
   if(selectedPrefs[key+'Preference']===b.dataset[key])return
   selectedPrefs[key+'Preference']=b.dataset[key]
   replanIfNeeded()
  }
 }
 $('avoid4wd').onchange=replanIfNeeded
 function syncMode(){
  for(const [key,{mode}] of Object.entries(preferences)){
   const group=$(key+'Options')
   group.hidden=$('travel').value!==mode
   for(const b of group.querySelectorAll('button'))b.setAttribute('aria-pressed',String(b.dataset[key]===selectedPrefs[key+'Preference']))
  }
  $('driveNote').hidden=!$('avoid4wd').checked
  $('walkHint').hidden=selectedPrefs.walkPreference!=='gain'
  $('bikeHint').textContent=bikeHints[selectedPrefs.bikePreference]
  for(const b of document.querySelectorAll('[data-mode]'))b.setAttribute('aria-pressed',String(b.dataset.mode===$('travel').value))
 }
 for(const b of document.querySelectorAll('[data-mode]'))b.onclick=()=>{$('travel').value=b.dataset.mode;syncMode();change()}
 $('addStop').onclick=()=>{
  const field=$('waypoint')
  field.hidden=!field.hidden;$('addStop').setAttribute('aria-expanded',String(!field.hidden))
  if(!field.hidden)$('place2').focus()
  else if(blocking==='viaMap')toggle(false)
 }
 $('go').onclick=go;$('travel').onchange=change;$('decl').oninput=directions
 $('clearTrip').onclick=()=>{stops=[];avoid=[];boxes=[];toOnly=false;change();toggle(false);sync();fit()}
 for(const id of ['avoid','blockArea','viaMap'])$(id).onclick=()=>{
  if(id==='viaMap'&&stops.length<2)return notice('Choose From and To first.')
  toggle(blocking===id?false:id)
 }
 toggle(false)
 $('sampleTrip').onclick=()=>{
  if((stops.length||avoid.length||boxes.length||[0,1,2].some(i=>$('place'+i).value.trim()))&&!confirm('Replace the current route and stops with the example trip?'))return
  document.querySelector('[data-tab="atlas"]').click()
  stops=area.example.map(p=>[...p]);avoid=[];boxes=[];$('travel').value='auto';toOnly=false;change();toggle(false);sync();fit();go()
 }
 const landPins=new WeakSet(),gpsStarts=new WeakSet(),labels=new WeakMap(),businesses=new WeakMap(),addresses=new WeakMap(),selected=['','','']
 let toOnly=false
 function endpoint(i){
  if(i===0)return toOnly?null:stops[0]
  return toOnly||stops.length>1?stops.at(-1):null
 }
 const stopList=$('stopList')
 const routeRows=()=>[...stopList.querySelectorAll('.endpoint')]
 let draggingStop=null
 function updateActions(){
  const editing=selected.some((s,i)=>$('place'+i).value!==s)
  for(const grip of stopList.querySelectorAll('.grip'))grip.disabled=editing||!stops.length
  for(let i=0;i<2;i++)$('savePin'+i).hidden=$('place'+i).value!==selected[i]||!endpoint(i)
 }
 function reorder(from,to){
  if(from===to||!stops.length)return
  if(blocking)return notice('Finish or cancel the map selection first.')
  const planned=!!trip
  if(stops.length===1)toOnly=to===1
  else stops.splice(to,0,stops.splice(from,1)[0])
  // A GPS fix moved out of the start position is a fixed pin.
  for(const point of stops)if(gpsStarts.has(point))
   labels.set(point,point===endpoint(0)?'My Location':'GPS pin · '+coords(point))
  change();sync();resetNearby()
  routeRows()[to].querySelector('.grip').focus()
  if(planned&&stops.length>=2)go()
 }
 function clearDrop(){
  for(const row of routeRows())row.classList.remove('dropBefore','dropAfter','pickedUp')
  draggingStop=null
 }
 function targetIndex(y){
  const rows=routeRows()
  const i=rows.filter(row=>{
   const r=row.getBoundingClientRect()
   return y>r.top+r.height/2
  }).length
  return i>draggingStop?i-1:i
 }
 stopList.ondragover=e=>{
  if(draggingStop===null)return
  e.preventDefault();e.dataTransfer.dropEffect='move'
  const to=targetIndex(e.clientY)
  routeRows().forEach((row,i)=>{
   row.classList.toggle('dropBefore',i===to&&to<draggingStop)
   row.classList.toggle('dropAfter',i===to&&to>draggingStop)
  })
 }
 stopList.ondragleave=e=>{
  if(draggingStop!==null&&!stopList.contains(e.relatedTarget))
   for(const row of routeRows())row.classList.remove('dropBefore','dropAfter')
 }
 stopList.ondrop=e=>{
  if(draggingStop===null)return
  e.preventDefault()
  const from=draggingStop,to=targetIndex(e.clientY)
  clearDrop();reorder(from,to)
 }
 function addGrip(row,role){
  const grip=document.createElement('button')
  grip.className='grip'
  grip.innerHTML=icon('grip')
  grip.title='Drag to reorder or use the up and down arrow keys'
  grip.setAttribute('aria-label','Move '+role)
  grip.draggable=true
  grip.ondragstart=e=>{
   if(grip.disabled||blocking){e.preventDefault();return}
   draggingStop=routeRows().indexOf(row)
   e.dataTransfer.effectAllowed='move'
   e.dataTransfer.setData('application/x-fieldbook-stop',String(draggingStop))
   const rect=row.getBoundingClientRect()
   e.dataTransfer.setDragImage(row,e.clientX-rect.left,e.clientY-rect.top)
   row.classList.add('pickedUp')
  }
  grip.ondragend=clearDrop
  grip.onkeydown=e=>{
   if(!['ArrowUp','ArrowDown'].includes(e.key))return
   e.preventDefault()
   const rows=routeRows(),from=rows.indexOf(row),to=from+(e.key==='ArrowUp'?-1:1)
   if(rows[to])reorder(from,to)
  }
  row.append(grip)
 }
 for(const i of [0,1])addGrip($('place'+i).closest('.endpoint'),i?'destination':'starting point')
 function viaRows(){
  const list=$('viaRows')
  list.replaceChildren()
  stops.slice(1,-1).forEach((point,index)=>{
   const role='Via '+(index+1),business=businesses.get(point)
   const row=document.createElement('div')
   row.className='endpoint'
   row.innerHTML='<label></label><div class="stopField"><div class="viaTitle"></div><small></small></div><button class="savePin">'+icon('bookmark')+'</button>'
   row.querySelector('label').textContent=role
   const title=row.querySelector('.viaTitle')
   title.textContent=business?.business||labels.get(point)||coords(point)
   title.title=title.textContent
   const street=row.querySelector('small')
   street.textContent=business?.streetLine||''
   street.hidden=!street.textContent
   const save=row.querySelector('button')
   save.title='Save '+role+' location'
   save.setAttribute('aria-label',save.title)
   save.onclick=()=>savePlace(point,role)
   const remove=document.createElement('button')
   remove.className='savePin'
   remove.textContent='×'
   remove.title='Remove '+role
   remove.setAttribute('aria-label',remove.title)
   remove.onclick=()=>{
    if(selected.some((s,i)=>$('place'+i).value!==s))return notice('Finish editing the route first.')
    const planned=!!trip||routes.busy()
    stops.splice(index+1,1)
    change();sync();resetNearby()
    if(planned)go({keepView:true})
   }
   row.append(remove)
   addGrip(row,role)
   list.append(row)
  })
 }
 function sync(){
  dismissChoices()
  syncMode()
  const points=[endpoint(0),endpoint(1),null]
  points.forEach((p,i)=>{
   const business=businesses.get(p)
   const street=$('street'+i)
   street.textContent=business?.streetLine||''
   street.hidden=!street.textContent
   selected[i]=p?business?.business||labels.get(p)||coords(p):''
   $('place'+i).value=selected[i];$('options'+i).replaceChildren()
  })
  viaRows();updateActions()
 }
 function choose(i,p,label,item){
  if(blocking==='avoid'){add(p);fit();return}
  toggle(false)
  labels.set(p,label)
  if(item?.business)businesses.set(p,item)
  if(item?.streetLine)addresses.set(p,item.streetLine)
  else if(item?.kind==='address'||item?.kind==='intersection'){
   const region=[item.state||item.region,item.zip].filter(Boolean).join(' ')
   const address=[item.label,item.city,region].filter(Boolean).join(', ')
   addresses.set(p,item.accuracy==='Estimated street location'?address+' · Estimated':address)
  }
  if(i===0){if(toOnly)stops.unshift(p);else stops[0]=p;toOnly=false}
  if(i===1){if(!stops.length)toOnly=true;stops[toOnly?0:Math.max(1,stops.length-1)]=p}
  if(i===2){
   if(stops.length<2||stops.length>=10)return notice('Set endpoints first. Maximum ten stops.')
   stops.splice(-1,0,p)
  }
  change();sync();fit()
 }
 function savePlace(point,role){
  const dialog=$('savePlace'),input=$('nickname'),confirm=$('confirmSave')
  const item=businesses.get(point)
  const target=item?[item.business,item.streetLine].filter(Boolean).join(' · '):labels.get(point)
  $('saveHeading').textContent=role==='Coordinate'?'Save location':role==='From'?'Save starting point':role==='To'?'Save destination':'Save stop '+role.slice(4)
  $('saveTarget').textContent=target&&target!==coords(point)?target:'Map pin'
  $('saveCoords').textContent=coords(point)
  let replace
  input.value=''
  input.oninput=()=>{
   replace=undefined
   confirm.textContent='Save place'
   $('cancelSave').textContent='Cancel'
   confirm.disabled=!input.value.trim()
   $('saveInfo').textContent=''
   $('saveError').textContent=''
  }
  input.oninput()
  dialog.oncancel=e=>{if(input.disabled)e.preventDefault()}
  $('cancelSave').onclick=()=>{if(!input.disabled)dialog.close()}
  $('savePlaceForm').onsubmit=async e=>{
   e.preventDefault()
   const name=input.value.trim()
   if(!name||confirm.disabled)return
   confirm.disabled=true;input.disabled=true
   try{
    $('saveError').textContent=''
    const {status,place}=await api('favorites',{name,point,address:addresses.get(point)||'',replace})
    if(status==='already'){
     $('saveInfo').textContent='Already saved as “'+name+'”.'
     confirm.textContent='Already saved'
     $('cancelSave').textContent='Done'
     return
    }
    if(status==='conflict'){
     replace=place
     const previous=[place.address,coords([place.lat,place.lon])].filter(Boolean).join(' · ')
     $('saveInfo').textContent='“'+name+'” is saved at '+previous+'. Replace it with the location above or enter another name.'
     confirm.textContent='Replace saved place'
     confirm.disabled=false
     return
    }
    dialog.close()
    const open=$('saved').open
    $('saved').open=true
    if(open)await favorites()
    $('savedNote').textContent=(status==='replaced'?'Updated':'Saved')+' “'+name+'”.'
    $('saved').scrollIntoView({block:'nearest'})
   }catch(err){
    $('saveError').textContent='Could not save this place. '+err.message
    confirm.disabled=false
   }finally{input.disabled=false}
  }
  dialog.showModal()
 }
 for(let i=0;i<2;i++)$('savePin'+i).onclick=()=>savePlace(endpoint(i),i?'To':'From')
 async function favorites(data={}){
  try{
   if(data.remove)$('savedNote').textContent=''
   const items=await api('favorites',data),el=$('favorites');el.replaceChildren()
   if(!items.length)el.textContent='No saved places yet.'
   for(const item of items){
    const row=document.createElement('p');row.textContent=item.name
    const pin=document.createElement('small')
    pin.textContent=item.address||coords([item.lat,item.lon])
    pin.title=coords([item.lat,item.lon])
    row.append(pin)
    ;['From','To','Via'].forEach((v,i)=>button(row,v,()=>choose(i,[item.lat,item.lon],[item.name,item.address].filter(Boolean).join(' · '),{business:item.name,streetLine:item.address})))
    button(row,'Remove',()=>favorites({remove:item.name}))
    el.append(row)
   }
  }catch(e){notice('Unable to access saved places. '+e.message)}
 }
 updateActions()
 $('saved').ontoggle=()=>{if($('saved').open)favorites()}
 for(let i=0;i<3;i++){
  const input=$('place'+i),el=$('options'+i)
  let timer
  async function search(explicit,version){
   if(version!==lookupVersion)return
   clearTimeout(timer);el.replaceChildren()
   const q=input.value.trim()
   if(!q||input.value===selected[i])return
   let parsed
   try{parsed=parseCoordinates(q)}catch(error){
    if(/^(UTM|MGRS|USNG)\b/i.test(q)||/[°′″]/.test(q)||/^[-+]?\d+(?:\.\d+)?\s*,\s*[-+]?\d+(?:\.\d+)?$/.test(q)){
     el.textContent=error.message
     return
    }
   }
   if(parsed){
    const {p,size,hemisphere}=parsed
    const detail=size?' · center of '+size+' m square':hemisphere?' · UTM '+(hemisphere==='S'?'south':'north'):''
    const select=()=>choose(i,p,coords(p)+detail)
    if(explicit)return select()
    return button(el,coords(p)+detail,select)
   }
   if(q.length<2)return
   let options
   try{options=await api('places',{q,origin:position||(!toOnly&&stops[0])||center})}
   catch{if(version===lookupVersion&&input.value.trim()===q)el.textContent='Address lookup unavailable. Check that the drive is connected.';return}
   if(version!==lookupVersion||input.value.trim()!==q||selected[i]===input.value)return
   el.replaceChildren()
   if(!options.length)el.textContent='No offline match. Try a ZIP code, nearby intersection or map pin.'
   const choices=addressChoices(options)
   addressPins=choices.filter(c=>c.letter)
   for(const pin of choices){
    const {row:item,point,letter,direction}=pin
    const name=item.name+(item.accuracy||item.business?'':', '+item.region)
    const source=item.source?' · '+item.source:''
    const label=name+(direction?' · '+direction:'')+source
    const result=document.createElement('button')
    el.append(result)
    if(letter){
     const title=document.createElement('strong'),detail=document.createElement('small')
     title.textContent=letter+' · '+direction+' · '+name
     detail.textContent=coords(point)+source
     result.append(title,detail)
     pin.describe=road=>{if(road)detail.textContent='Near '+road+' · '+coords(point)+source}
    }else result.textContent=label+' · '+coords(point)
    pin.select=result.onclick=()=>{
     dismissChoices()
     record({kind:'Location',title:q,point,label,item})
     choose(i,point,label,item)
     if(/^[A-Z]{2}$/.test(item.region)&&!area.states.includes(item.region)){
      notice('Outside current routing coverage. You can still view available maps or use compass legs.')
     }
    }
   }
   if(addressPins.length){
    const points=addressPins.map(pin=>pin.point)
    const bounds=[0,1].map(i=>points.map(p=>p[i]))
    center=bounds.map(v=>(Math.max(...v)+Math.min(...v))/2)
    const [height,width]=bounds.map(v=>Math.max(...v)-Math.min(...v))
    span=Math.min(150,Math.max(.004,width*1.65,height*1.65*W/H/Math.max(.1,Math.cos(center[0]*Math.PI/180))))
    refresh()
    const [lat,lon]=center
    if(width<.017&&height<.03){
     const x=width/2+.0025,y=height/2+.0015
     try{
      const {roads}=await api('roads',{box:[lon-x,lat-y,lon+x,lat+y]})
      if(version===lookupVersion)for(const pin of addressPins)pin.describe(nearbyRoad(pin.point,pin.row.label,roads))
     }catch{/* Direction and coordinates remain available without road data. */}
    }
   }
  }
  input.oninput=()=>{
   dismissChoices()
   const version=lookupVersion
   updateActions()
   const street=$('street'+i)
   street.hidden=!street.textContent||input.value!==selected[i]
   if(trip||routes.busy()||pendingEntries.has(endpoint(1)))change();clearTimeout(timer);el.replaceChildren();timer=setTimeout(()=>search(false,version),260)}
  input.onkeydown=e=>{if(e.key==='Enter'){dismissChoices();search(true,lookupVersion)}}

 }
 let drag,panStart,moved=false,forced=false,space=false,pointer,frame,timerId
 const screen=e=>{const r=c.getBoundingClientRect();return [(e.clientX-r.left)*W/r.width,(e.clientY-r.top)*H/r.height]}
 function queuePaint(){
  if(!frame)frame=requestAnimationFrame(()=>{frame=null;paint()})
 }
 function queue(){
  stamp++
  queuePaint()
  clearTimeout(timerId);timerId=setTimeout(refresh,130)
 }
 function anchor(p,x,y){
  const lon=p[1]-(x/W-.5)*span
  let lat=center[0]
  for(let i=0;i<8;i++)lat=p[0]-(.5-y/H)*span*Math.cos(lat*Math.PI/180)*H/W
  center=[Math.max(-84,Math.min(84,lat)),Math.max(-180,Math.min(180,lon))]
  queue()
 }
 function zoom(factor,x=W/2,y=H/2){
  if(drag)return
  hideHint()
  const p=unproject(x,y)
  span=Math.min(150,Math.max(.004,span*factor))
  anchor(p,x,y)
 }
 $('plus').onclick=()=>zoom(.6);$('minus').onclick=()=>zoom(1/.6);$('fit').onclick=fit
 c.addEventListener('wheel',e=>{
  e.preventDefault()
  if(drag)return
  const delta=e.deltaY*(e.deltaMode===1?18:e.deltaMode===2?300:1)
  zoom(Math.exp(Math.max(-.65,Math.min(.65,delta*(e.ctrlKey?.012:.003)))),...screen(e))
 },{passive:false})
 c.oncontextmenu=e=>e.preventDefault()
 const arrows={ArrowLeft:[.25,0],ArrowRight:[-.25,0],ArrowUp:[0,.25],ArrowDown:[0,-.25]}
 window.addEventListener('keydown',e=>{
  if($('atlas').hidden||e.target.closest('input,textarea,select')||e.target.closest('button')&&!c.matches(':hover')||e.metaKey||e.ctrlKey)return
  if(e.key==='Escape'){hideHint();cancelPin();return}
  if(e.code==='Space'){e.preventDefault();if(!drag){hideHint();space=true;c.style.cursor='grab'}return}
  if(e.target!==c||drag)return
  if(arrows[e.key]){
   const [dx,dy]=arrows[e.key];anchor(center,W*(.5+dx),H*(.5+dy))
  }else if(['+','=','-'].includes(e.key))zoom(e.key==='-'?1/.6:.6)
  else return
  e.preventDefault()
 })
 function cursor(){hideHint();c.style.cursor=space?'grab':blocking?'crosshair':'grab'}
 window.addEventListener('keyup',e=>{if(e.code==='Space'){space=false;cursor()}})
 window.addEventListener('blur',()=>{space=false;cancelPin();cursor()})
 const shape=()=>$('shape').value
 $('shape').onchange=()=>{if(blocking==='blockArea')toggle('blockArea')}
 function commitArea(points){
  try{
   if(shape()!=='box'&&points.length<3)throw Error('An outline needs at least three corners.')
   checkAreas([...allAreas(),points])
  }catch(e){toggle('blockArea');notice(e.message);return}
  boxes.push(points);toggle(false);change()
 }
 $('finishArea').onclick=()=>commitArea(preview||[])
 function cancelPin(){
  if(!pinDrag)return
  drag=pinDrag=null
  cursor();paint()
 }
 function pinAt(point){
  if(blocking||space||addressPins.length||selected.some((s,i)=>$('place'+i).value!==s))return null
  const pin=routePinAt(stops,xy,point)
  if(pin||!trip)return pin
  if(lineView?.route!==trip||lineView.center!==center||lineView.span!==span||lineView.W!==W||lineView.H!==H){
   lineView={route:trip,center,span,W,H,pick:routeLinePicker(trip,xy,W,H)}
  }
  const index=lineView.pick(point)
  return index===null?null:{index,route:trip,dx:0,dy:0}
 }
 function dropPin(x,y,dx,dy){
  const pin=pinDrag
  pinDrag=null
  const point=unproject(x+pin.dx,y+pin.dy)
  const stale=pin.route?pin.route!==trip:stops[pin.index]!==pin.point
  if(Math.hypot(dx,dy)<6||stale||blocking||
     x<0||x>W||y<0||y>H||!parsePoint(coords(point))){
   paint();return
  }
  // A moved GPS fix, business or land entry becomes an independent coordinate.
  const planned=!!trip||routes.busy()
  if(pin.route){
   if(stops.length>=10){paint();return notice('Maximum eight intermediate stops. Remove a stop to add another.')}
   stops.splice(pin.index,0,point)
  }else stops[pin.index]=point
  $('picknote').textContent=''
  change();sync();resetNearby()
  if(planned&&stops.length>=2)go({keepView:true})
 }
 c.onpointerleave=()=>{hideHint();shownHints.clear()}
 c.onpointerdown=e=>{
  if(drag)return
  hideHint()
  c.focus({preventScroll:true})
  pointer=e.pointerId
  drag=screen(e);moved=false
  forced=space||e.button===2||e.button===1||e.ctrlKey||e.shiftKey
  panStart=unproject(...drag)
  pinDrag=forced?null:pinAt(drag)
  if(pinDrag&&e.pointerType!=='touch'){
   // Keep the brief cancellation reminder away from the drop point.
   showHint(mapHintText(pinDrag.route?'line':'pin',stops.length,true),W/2,drag[1]>H*.75?0:H)
  }
  if(forced||pinDrag)c.style.cursor='grabbing'
  if(!forced&&blocking==='blockArea'&&shape()==='pen')strokePoints=[drag]
  if(c.isConnected&&e.isTrusted)c.setPointerCapture(e.pointerId)
 }
 c.onpointermove=e=>{
  if(!drag){
   if(!blocking){
    const point=screen(e),hit=pinAt(point)
    if(e.pointerType!=='touch'&&!e.buttons)hoverHint(hit,point)
    c.style.cursor=hit?.route?(stops.length>=10?'not-allowed':'copy'):hit?'move':'grab'
   }
   return
  }
  if(pointer!==e.pointerId)return
  const point=screen(e)
  if(pinDrag){
   if(pinDrag.route&&stops.length>=10)return
   if(!hint.hidden){
    const r=hint.getBoundingClientRect()
    if(e.clientX>=r.left-18&&e.clientX<=r.right+18&&e.clientY>=r.top-18&&e.clientY<=r.bottom+18)hideHint()
   }
   if(!pinDrag.preview&&Math.hypot(point[0]-drag[0],point[1]-drag[1])<6)return
   pinDrag.preview=unproject(point[0]+pinDrag.dx,point[1]+pinDrag.dy)
   queuePaint();return
  }
  if(!forced&&blocking==='photo'){
   const a=panStart,b=unproject(...point)
   const cells=(p,q)=>Math.ceil(Math.max(p,q)*100-1e-8)-Math.floor(Math.min(p,q)*100+1e-8)
   const count=cells(a[0],b[0])*cells(a[1],b[1])
   $('photoEstimate').textContent=count.toLocaleString()+' tiles · '+(count>10000?'Too large. Reduce to 10,000 tiles or fewer.':'Release to check download size.')
   photoBox=[a[1],a[0],b[1],b[0]];paint();return
  }
  if(forced||blocking!=='blockArea'||shape()==='polygon'){
   if(!moved&&Math.hypot(point[0]-drag[0],point[1]-drag[1])<6)return
   moved=true;c.style.cursor='grabbing';anchor(panStart,...point);return
  }
  if(shape()==='pen'){
   const last=strokePoints.at(-1)
   if(Math.hypot(last[0]-point[0],last[1]-point[1])<5)return
   if(strokePoints.length>=600)strokePoints=simplifyStroke(strokePoints,200)
   strokePoints.push(point)
   preview=strokePoints.map(p=>unproject(...p))
  }else preview=[unproject(...drag),unproject(...point)]
  paint()
 }
 c.onlostpointercapture=e=>{if(pointer===e.pointerId)cancelPin()}
 c.onpointercancel=e=>{
  if(e.pointerId!==pointer)return
  if(pinDrag)return cancelPin()
  if(blocking==="photo")forgetPhoto()
  if(!forced&&shape()!=='polygon')preview=null
  drag=null;cursor();paint()
 }
 c.onpointerup=e=>{
  if(!drag||pointer!==e.pointerId)return
  const [x,y]=screen(e),dx=drag[0]-x,dy=drag[1]-y;drag=null;cursor()
  if(pinDrag)return dropPin(x,y,dx,dy)
  if(!forced&&blocking==='photo'){
   toggle(false)
   if(Math.abs(dx)<6||Math.abs(dy)<6){$('photoEstimate').textContent='Select area again and drag a larger rectangle.';return}
   selectPhoto(panStart,unproject(x,y));return
  }
  if(forced||moved||((blocking!=='blockArea'||shape()==='polygon')&&Math.hypot(dx,dy)>=6)){
   if(moved||Math.hypot(dx,dy)>=6)anchor(panStart,x,y)
   return
  }
  if(blocking==='blockArea'){
   if(shape()==='polygon'){
    if(!preview)preview=[]
    if(preview.length>=99)return notice('Choose Finish or Cancel.')
    preview.push(unproject(x,y));paint();return
   }
   if(shape()==='pen'){
    const last=strokePoints.at(-1)
    if(Math.hypot(last[0]-x,last[1]-y)>4)strokePoints.push([x,y])
    return commitArea(simplifyStroke(strokePoints).map(p=>unproject(...p)))
   }
   preview=null;paint()
   if(Math.abs(dx)<6||Math.abs(dy)<6)return notice('Drag a rectangle to block roads.')
   return commitArea([unproject(x+dx,y+dy),unproject(x,y)])
  }
  if(Math.hypot(dx,dy)<6){
   if(!blocking&&addressPins.length){
    let hit,limit=26
    for(const pin of addressPins){
     const [u,v]=xy(pin.point),d=Math.hypot(x-u,y-v)
     if(d<limit){hit=pin;limit=d}
    }
    if(hit)return hit.select()
   }
   const p=unproject(x,y);add(p)
   api('near',{point:p}).then(r=>{if(stops.includes(p)||avoid.includes(p))$('picknote').textContent=r?'Nearest mapped feature · '+r.label+' (~'+measure(r.distance)+'). Pin unchanged.':'No mapped feature within '+measure(200)+'.'})
  }

 }
 const tripDialog=$('tripDialog')
 function snapshot(){
  return {version:3,stops,avoid,boxes,...selectedPrefs,avoid4wd:$('avoid4wd').checked,mode:$('travel').value,
   places:stops.map(p=>({landPin:landPins.has(p)||undefined,label:gpsStarts.has(p)?'GPS pin · '+coords(p):labels.get(p),
    business:businesses.get(p)?.business,streetLine:addresses.get(p)}))}
 }
 function tripDialogMode(save){
  $('tripHeading').textContent=save?'Save trip':'Open trip'
  $('saveTripForm').hidden=!save
  $('tripList').hidden=save
  $('importTrip').hidden=save
  $('exportTrip').hidden=!save
  $('tripStatus').textContent=''
  tripDialog.showModal()
 }
 $('closeTrip').onclick=()=>tripDialog.close()
 $('export').onclick=()=>{
  if(stops.length<2||selected.some((s,i)=>$('place'+i).value!==s))return notice('Select your start, destination and any stops first.')
  $('tripName').value=''
  tripDialogMode(true)
  $('tripName').focus()
 }
 $('saveTripForm').onsubmit=async e=>{
  e.preventDefault()
  const name=$('tripName').value.trim()
  if(!name)return
  try{
   await api('trips',{action:'save',name,trip:snapshot()})
   tripDialog.close()
   $('tripSaved').textContent='Saved “'+name+'”.'
  }catch{$('tripStatus').textContent='Could not save. Choose a unique trip name and check the drive.'}
 }
 $('exportTrip').onclick=()=>{
  const url=URL.createObjectURL(new Blob([JSON.stringify(snapshot())],{type:'application/json'}))
  const a=document.createElement('a');a.href=url;a.download='fieldbook-trip.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),2000)
 }
 function listTrips(items){
  const list=$('tripList')
  list.textContent=items.length?'':'No saved trips yet.'
  for(const {name} of items){
   const row=document.createElement('div')
   row.className='line'
   button(row,name,async()=>{
    try{
     restoreTrip(await api('trips',{action:'open',name}))
     tripDialog.close()
    }catch{$('tripStatus').textContent='Could not open trip. Check the drive and active danger zones.'}
   })
   button(row,'Remove',async()=>{
    if(!confirm('Remove “'+name+'” from the drive?'))return
    try{listTrips(await api('trips',{action:'remove',name}))}
    catch{$('tripStatus').textContent='Could not remove trip.'}
   })
   list.append(row)
  }
 }
 $('import').onclick=async()=>{
  $('tripList').textContent='Loading…'
  tripDialogMode(false)
  try{listTrips(await api('trips'))}
  catch{$('tripStatus').textContent='Could not read saved trips.'}
 }
 $('importTrip').onclick=()=>$('tripFile').click()
 $('tripFile').onchange=async e=>{
  try{
   const f=e.target.files[0];if(!f||f.size>65536)throw Error()
   restoreTrip(JSON.parse(await f.text()))
   tripDialog.close()
  }catch{$('tripStatus').textContent='Invalid trip file.'}
  e.target.value=''
 }
 function restoreTrip(d){
   const areas=d.version===1?[]:d.boxes
   checkAreas([...areas,...activeZones().map(z=>z.area)])
   if(![1,2,3].includes(d.version)||![...$('travel').options].some(o=>o.value===d.mode)||![d.stops,d.avoid].every(g=>Array.isArray(g)&&g.length<=10&&g.every(p=>Array.isArray(p)&&p.length===2&&p.every(Number.isFinite)&&parsePoint(coords(p)))))throw Error()
   for(const [key,{choices}] of Object.entries(preferences)){
    const value=d[key+'Preference']
    if(value!==undefined&&!Object.keys(choices).includes(value))throw Error()
   }
   d.stops.forEach((p,i)=>{
    const item=d.places?.[i]
    if(typeof item?.label==='string'){
     labels.set(p,item.label)
     // Also recognize land pins saved by the first preview.
     if(item.landPin===true||/ · Map pin · (Reported open|Restricted|Closed|Access unknown)$/.test(item.label))landPins.add(p)
    }
    if(typeof item?.business==='string')businesses.set(p,{business:item.business,streetLine:typeof item.streetLine==='string'?item.streetLine:''})
    if(typeof item?.streetLine==='string')addresses.set(p,item.streetLine)
   })
   if(d.avoid4wd!==undefined)$('avoid4wd').checked=d.avoid4wd===true
   selectedPrefs.drivePreference=d.drivePreference??'balanced'
   selectedPrefs.walkPreference=d.walkPreference??'standard'
   selectedPrefs.bikePreference=d.bikePreference??(d.mode==='bicycle'?'quiet':'direct')
   stops=d.stops;avoid=d.avoid;boxes=areas;$('travel').value=d.mode;toOnly=false;change();toggle(false);sync();fit()
   resetNearby()
 }
 window.addEventListener('pagehide',()=>{
  if(trip?.voiceId!=null)fetch('/voice',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'stop',id:trip.voiceId}),keepalive:true}).catch(()=>{})
 })
 // Build independent maps so printing never moves the live viewport or captures download overlays.
 async function printTrip(){
  const trigger=$('printTrip')
  if(trigger.disabled)return
  if(!trip)return notice('Plan a route before printing.')
  const route=trip,points=stops.slice(),sheet=document.createElement('div')
  sheet.id='printedRoute'
  function add(parent,tag,text=''){
   const el=document.createElement(tag)
   el.textContent=text;parent.append(el);return el
  }
  const name=p=>labels.get(p)||coords(p)
  async function map(parent,focus){
   const detail=!!focus,w=detail?740:1500,h=detail?510:720
   const view=printView(route.path,points,w,h,focus)
   const data=await api('roads',{box:view.box,print:true})
   if(route!==trip)throw Error('Route changed')
   const canvas=add(parent,'canvas')
   canvas.width=w;canvas.height=h
   const ctx=canvas.getContext('2d')
   const {dot}=drawRoads(ctx,w,h,view.xy,view.span,data,true)
   points.forEach((p,i)=>{
    if(p===focus)return
    dot(p,i===points.length-1?'#a42622':'#173c59',String(i+1))
   })
   if(detail)dot(focus,focus===points[0]?'#173c59':'#a42622',String(points.indexOf(focus)+1))
   ctx.fillStyle='#fff';ctx.fillRect(6,6,68,38)
   ctx.fillStyle='#111';ctx.font='bold 24px system-ui';ctx.fillText('↑ N',14,34)
   if(!data.roads.length||data.limited)add(parent,'small',data.roads.length?'Some map detail omitted.':'No road detail available here.')
  }
  trigger.disabled=true;trigger.textContent='Preparing…'
  try{
   directions()
   const steps=Array.from($('directions').children,e=>e.textContent)
   if(!steps.length)return
   add(sheet,'h1','Route overview')
   add(sheet,'p',$('distance').textContent)
   for(const {text,large} of gaps())add(sheet,'p',(large?'Check access. ':'')+text)
   if(route.access)add(sheet,'p','◆ '+accessText(route.access))
   await map(sheet)
   const ends=add(sheet,'div');ends.className='printEnds'
   for(const [caption,p] of [['From',points[0]],['To',points.at(-1)]]){
    const panel=add(ends,'div')
    add(panel,'h2',caption+' · '+name(p))
    await map(panel,p)
    if(name(p)!==coords(p))add(panel,'small',coords(p))
   }
   add(sheet,'small','© OpenStreetMap contributors · ODbL · Geofabrik · Check road and trail closures before travel.')
   add(sheet,'h2',route.direct?'Compass legs':'Turn-by-turn directions')
   const list=add(sheet,'ol')
   for(const text of steps)add(list,'li',text)
   if($('atlas').hidden||route!==trip)return
   document.body.append(sheet)
   window.print()
  }catch{if(route===trip)notice('Could not prepare route maps. Check the drive and retry.')}
  finally{sheet.remove();trigger.disabled=false;trigger.textContent='Print'}
 }
 $('printTrip').onclick=printTrip
 window.addEventListener('keydown',e=>{
  if(!$('atlas').hidden&&(e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==='p'){
   e.preventDefault();printTrip()
  }
 })
 const viewport=c.parentElement
 let initialSize=true
 function resizeMap(){
  if($('atlas').hidden||!viewport.clientWidth||matchMedia('print').matches)return
  const top=viewport.getBoundingClientRect().top+window.scrollY
  const height=Math.max(340,Math.floor(window.innerHeight-top-55))
  const cssHeight=height+'px'
  if(viewport.style.getPropertyValue('--mapHeight')!==cssHeight)viewport.style.setProperty('--mapHeight',cssHeight)
  // Use a uniform drawing scale on both axes, with a bounded backing store.
  const scale=Math.min(1.55,3200/viewport.clientWidth,2400/height)
  const width=Math.round(viewport.clientWidth*scale),rows=Math.round(height*scale)
  if(width===W&&rows===H)return
  if(drag){
   if(!forced&&blocking==='blockArea'&&shape()!=='polygon')preview=null
   drag=pinDrag=null;cursor()
  }
  const prior=W
  W=c.width=width;H=c.height=rows
  if(initialSize){
   initialSize=false
   if(photoBusy&&photoBox)showDownload({box:photoBox,name:$('photoName').value})
   else if(trip||stops.length)fit()
   else span=Math.min(150,Math.max(span,area.span*.5*W/H))
  }else span=Math.max(.004,Math.min(150,span*W/prior))
  paint();queue()
 }
 const observer=new ResizeObserver(resizeMap)
 for(const element of [viewport,document.querySelector('header'),$('atlas'),details,outdoor.panel,$('layerInfo'),document.querySelector('.layerbar')])observer.observe(element)
 window.addEventListener('resize',resizeMap)
 const zonesLoaded=updateZones();showVoice();refresh()
 const nearForm=$('nearForm'),nearQuery=$('nearQuery'),nearStatus=$('nearStatus'),nearResults=$('nearResults')
 let nearRev=0
 $('nearPanel').ontoggle=()=>paint()
 function resetNearby(){
  nearRev++;nearPins=[];paint()
  nearResults.replaceChildren()
  nearStatus.textContent='Choose a start or zoom in to search the map center.'
 }
 nearQuery.oninput=resetNearby
 $('nearOrigin').onchange=resetNearby
 function selectNearby(point,label,item){
  nearPins=[]
  toggle(false)
  choose(1,point,label,item)
  $('nearPanel').open=false
  $('routePanel').scrollTop=0
 }
 nearForm.onsubmit=async e=>{
  e.preventDefault()
  dismissChoices()
  resetNearby()
  const id=nearRev,q=nearQuery.value.trim()
  const auto=$('nearOrigin').value==='auto'
  const start=$('nearOrigin').value!=='center'&&!toOnly&&selected[0]===$('place0').value&&stops[0]
  const gps=auto&&position
  if(!gps&&!start&&($('nearOrigin').value==='start'||span>3)){
   nearStatus.textContent=$('nearOrigin').value==='start'?'Select a From address below, then press Find.':'Zoom to a town or select a From address below, then press Find.'
   return
  }
  const origin=gps||start||center
  const where=gps?'GPS position':start?'route start':'map center'
  nearStatus.textContent='Searching near '+where+'…'
  nearForm.querySelector('button').disabled=true
  try{
   const outdoors=await outdoorIntent(q,api)
   if(id!==nearRev)return
   if(outdoors){
    const found=await outdoor.searchLand(outdoors.target,origin,()=>id===nearRev)
    if(!found||id!==nearRev)return
    const {species,radius,results}=found
    nearQuery.value=species?'Public land · '+species:'Public land'
    const area=species?' in the 2001 '+species.toLowerCase()+' range':''
    nearStatus.textContent=(results.length?'Land reported open':'No land reported open')+area+' within '+measure(radius)+' of '+where+'. Distances are straight-line estimates. '+(species?'The map cannot confirm sightings or hunting permission. ':'Check access before visiting. ')+(results.length?'Select a result to route to the closest estimated entry.':'')
    nearPins=results.map(r=>r.point)
    for(const [i,r] of results.entries()){
     button(nearResults,String.fromCharCode(65+i)+' · '+r.name+' · '+measure(r.meters),()=>{
      const pin=[...r.point]
      pendingEntries.set(pin,r)
      selectNearby(pin,r.name+' · Closest entry requested')
      routeToLand(null,r.name,'Reported open',r.rings)
     })
    }
    if(results.length){
     center=[...results[0].point];span=.18;refresh()
    }
    return
   }
   const {results,partial}=await api('nearby',{q,origin})
   if(id!==nearRev)return
   nearStatus.textContent=(partial?'Partial coverage. ':'')+(results.length?'Possible matches':'No close matches')+' within '+measure(40000)+' of '+where+'. Straight-line distances. Services and stock unverified.'
   if(/emergency|hospital|medical|urgent/i.test(q))nearStatus.textContent+=' Emergency care is not confirmed.'
   nearPins=results.map(r=>[r.lat,r.lon])
   if(nearPins.length){
    focusArea([origin,...nearPins])
    nearStatus.textContent+=' Choose a result to set To.'
   }
   for(const [i,r] of results.entries()){
    const result=document.createElement('button')
    const title=document.createElement('strong'),line=document.createElement('small')
    title.textContent=String.fromCharCode(65+i)+' · '+(r.business||r.name)
    line.textContent=[r.streetLine,measure(r.meters)+' · '+r.source].filter(Boolean).join('\n')
    result.append(title,line)
    nearResults.append(result)
    result.onclick=()=>selectNearby([r.lat,r.lon],r.name,r)
   }
  }catch(err){if(id===nearRev)nearStatus.textContent=err.message}
  finally{nearForm.querySelector('button').disabled=false}
 }
 showVoice.livePoint=()=>position?.slice()
 showVoice.mapCenter=()=>center.slice()
 showVoice.distance=m=>measure(m)
 showVoice.planRequest=async(mode,rows,open)=>{
  await zonesLoaded
  if(blocking||zoneBusy||!zonesReady)throw Error('Finish any map edits and wait for danger zones to load before planning.')
  if((stops.length||[0,1,2].some(i=>$('place'+i).value.trim()))&&!confirm('Replace the current route and stops? Road exclusions and danger zones will stay active.'))return
  const points=rows.map(r=>[r.lat,r.lon])
  if(rows[0].live){
   if(!position)throw Error('GPS fix lost. Try again or enter a starting point.')
   points[0]=position.slice()
   gpsStarts.add(points[0])
  }
  open()
  if(layout.classList.contains('collapsed'))controls.click()
  $('nearPanel').open=false
  restoreTrip({version:3,mode,stops:points,avoid,boxes,places:rows.map(r=>({
   label:r.name,business:r.business,streetLine:r.streetLine||r.address||(r.kind==='address'?r.name:'')
  }))})
  $('routePanel').scrollTop=0
  await go()
 }
 showVoice.findNearby=q=>{
  if(layout.classList.contains('collapsed'))controls.click()
  $('nearPanel').open=true
  $('routePanel').scrollTop=0
  resetNearby();nearQuery.value=q;nearQuery.focus()
  if(q.length>=2)nearForm.requestSubmit()
 }
 showVoice.visit=entry=>{focusArea([entry.point]);center=entry.point;span=.025;refresh();notice(entry.label)}
 const layerIds=['satellite','aerial','nir','relief','publicLand','wildlife']
 showVoice.snapshot=()=>({...snapshot(),toOnly,center,span,planned:!!trip,
  fields:selected.map((s,i)=>$('place'+i).value),via:!$('waypoint').hidden,
  nearby:nearQuery.value,origin:$('nearOrigin').value,nearOpen:$('nearPanel').open,
  collapsed:layout.classList.contains('collapsed'),opacity:$('opacity').value,decl:$('decl').value,
  layers:layerIds.filter(id=>$(id).checked)})
 showVoice.restore=async d=>{
  await zonesLoaded
  restoreTrip(d)
  toOnly=!!d.toOnly&&stops.length===1
  firstFix=false
  renderStops();sync()
  if(d.via&&$('waypoint').hidden)$('addStop').click()
  if(d.collapsed!==layout.classList.contains('collapsed'))controls.click()
  for(const id of layerIds)$(id).checked=d.layers.includes(id)
  if($('wildlife').checked)$('wildlife').onchange()
  else $('publicLand').onchange()
  $('opacity').value=d.opacity;$('decl').value=d.decl
  nearQuery.value=d.nearby||'';$('nearOrigin').value=d.origin;$('nearPanel').open=d.nearOpen
  d.fields.forEach((v,i)=>{
   $('place'+i).value=v
   if(v!==selected[i])$('street'+i).hidden=true
  })
  updateActions()
  if(d.planned&&stops.length>=2)await go()
  if(Array.isArray(d.center)&&d.center.length===2&&d.center.every(Number.isFinite)&&d.span>0){
   center=d.center;span=d.span;refresh()
  }
 }
 return showVoice
}
