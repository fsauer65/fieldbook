import {SearchRiseSet,MoonPhase,Illumination,Observer,Equator,Horizon,Rotation_EQJ_HOR,RotateVector,HorizonFromVector,MakeTime} from './astronomy.js'
import {parsePoint} from './atlas.js'

const rad=Math.PI/180
const bodies=['Sun','Moon','Mercury','Venus','Mars','Jupiter','Saturn']
const $=id=>document.getElementById('sky'+id)
const bearing=a=>Math.round(a)%360+'° '+['N','NE','E','SE','S','SW','W','NW'][Math.round(a/45)%8]
export function livePoint(gps,now=Date.now()){
 const fix=gps?.fix,age=now-fix?.time
 if(gps?.live&&age>=0&&age<10000&&Number.isFinite(fix.lat)&&Math.abs(fix.lat)<=90&&Number.isFinite(fix.lon)&&Math.abs(fix.lon)<=180)return [fix.lat,fix.lon]
}
export function project(az,alt){
 const r=300*(1-alt/90)
 return [350-r*Math.sin(az*rad),350-r*Math.cos(az*rad)]
}
export function skyAt(catalog,point,date){
 const observer=new Observer(...point,0),time=MakeTime(date),rotation=Rotation_EQJ_HOR(time,observer)
 function star([ra,dec,mag,name,id]){
  const c=Math.cos(dec*rad)
  const {lon:az,lat:alt}=HorizonFromVector(RotateVector(rotation,{x:c*Math.cos(ra*rad),y:c*Math.sin(ra*rad),z:Math.sin(dec*rad),t:time}),'normal')
  return {az,alt,name,mag,id,...position(az,alt)}
 }
 function position(az,alt){
  const [x,y]=project(az,alt)
  return {x,y}
 }
 const planets=bodies.map(name=>{
  const eq=Equator(name,time,observer,true,true)
  const {azimuth:az,altitude:alt}=Horizon(time,observer,eq.ra,eq.dec,'normal')
  return {name,id:name,az,alt,planet:true,...position(az,alt)}
 })
 return {objects:[...planets,...catalog.stars.map(star)],lines:catalog.lines.map(line=>line.map(star))}
}

const wrap=a=>((a%360)+360)%360
export function panSky(view,dx,dy){
 return {az:wrap(view.az+dx),alt:Math.max(30,Math.min(60,view.alt+dy))}
}
function azimuthScale(width,height){
 return Math.max((width-80)/360,Math.min((width-80)/65,(height-100)/70))
}
export function horizonPoint(az,alt,view,width=800,height=520){
 const scale=azimuthScale(width,height)
 return [width/2+20+(wrap(az-view.az+180)-180)*scale, height/2-20+(view.alt-alt)*(height-100)/60]
}
function render(chart,target,view){
 const canvas=$('Canvas'),box=$('Viewport')
 const side=Math.min(box.clientWidth,box.clientHeight)
 if(!side)return
 const width=view?box.clientWidth:700,height=view?box.clientHeight:700
 const ratio=Math.min(2,window.devicePixelRatio)*(view?1:side/700)
 canvas.classList.toggle('horizon',!!view)
 canvas.style.width=view?'100%':side+'px'
 canvas.style.height=view?'100%':side+'px'
 const w=Math.round(width*ratio),h=Math.round(height*ratio)
 if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h}
 const at=view?(az,alt)=>horizonPoint(az,alt,view,width,height):project
 const right=width-20,bottom=height-70,center=width/2+20
 function locate(p){[p.x,p.y]=at(p.az,p.alt)}
 for(const p of chart.objects)locate(p)
 for(const line of chart.lines)for(const p of line)locate(p)
 $('Center').disabled=!view||target.alt<0
 $('Facing').textContent=view?'Facing '+bearing(view.az)+' true · Drag or use arrow keys':'Overhead · North up, east left'

 const ctx=$('Canvas').getContext('2d'),red=$('Red').checked
 const ink=red?'#ff7760':'#e0efff',gold=red?'#ff4f44':'#ffca71'
 ctx.setTransform(ratio,0,0,ratio,0,0)
 ctx.fillStyle=red?'#130505':'#071326';ctx.fillRect(0,0,width,height);ctx.save()
 function circle(x,y,r,color,outline=false){
  ctx.beginPath();ctx.arc(x,y,r,0,2*Math.PI)
  if(outline){ctx.strokeStyle=color;ctx.stroke()}else{ctx.fillStyle=color;ctx.fill()}
 }
 ctx.lineWidth=1
 const grid=red?'#75261c':'#35516f'
 if(view){
  ctx.font='600 16px system-ui';ctx.textBaseline='middle';ctx.textAlign='center'
  ctx.strokeStyle=grid
  const interval=azimuthScale(width,height)<3?45:15
  for(let az=0;az<360;az+=interval){
   const [x]=at(az,0)
   if(x<60||x>right)continue
   ctx.beginPath();ctx.moveTo(x,30);ctx.lineTo(x,bottom+6);ctx.stroke()
   ctx.fillStyle=ink;ctx.fillText(az+'°',x,bottom+23)
   if(az%45===0){
    ctx.fillStyle=gold;ctx.fillText(['N','NE','E','SE','S','SW','W','NW'][az/45],x,bottom+46)
   }
  }
  for(let alt=0;alt<=90;alt+=10){
   const [,y]=at(0,alt)
   if(y<30||y>bottom)continue
   ctx.fillStyle=ink;ctx.fillText(alt+'°',34,y)
   ctx.beginPath();ctx.moveTo(60,y);ctx.lineTo(right,y);ctx.stroke()
  }
  ctx.fillStyle=gold;ctx.fillText('Elevation',52,12)
  ctx.beginPath();ctx.moveTo(center-6,bottom+5);ctx.lineTo(center+6,bottom+5);ctx.lineTo(center,bottom+14);ctx.fill()
  ctx.beginPath();ctx.rect(60,30,right-60,bottom-30);ctx.clip()
 }else{
  for(const r of [100,200,300])circle(350,350,r,grid,true)
  ctx.font='600 16px system-ui';ctx.textAlign='center';ctx.textBaseline='middle'
  for(let a=0;a<360;a+=5){
   const [x,y]=project(a,0),[u,v]=project(a,a%15?1:3)
   ctx.strokeStyle=grid;ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(u,v);ctx.stroke()
   if(a%45===0){
    ctx.fillStyle=a===0?gold:ink
    ctx.fillText(['N','NE','E','SE','S','SW','W','NW'][a/45],...project(a,-7))
   }
  }
 }
 if($('Lines').checked){
  ctx.strokeStyle=red?'#903127':'#476a94';ctx.beginPath()
  for(const line of chart.lines)for(let i=1;i<line.length;i++){
   const p=line[i-1],q=line[i]
   if(p.alt>=0&&q.alt>=0&&(!view||Math.abs(wrap(p.az-view.az+180)-wrap(q.az-view.az+180))<180)){ctx.moveTo(p.x,p.y);ctx.lineTo(q.x,q.y)}
  }
  ctx.stroke()
 }
 const labels=[]
 for(const p of chart.objects){
  if(p.alt<0||(view&&(p.x<60||p.x>right||p.y<30||p.y>bottom)))continue
  const r=p.planet?(['Sun','Moon'].includes(p.name)?6:4):Math.max(.65,3.3-p.mag*.47)
  ctx.globalAlpha=p.mag>4.5 ? .58 : 1
  circle(p.x,p.y,r,p.planet?gold:ink)
  if(p===target||($('Names').checked&&p.name&&(p.planet||p.mag<1.55||p.name==='Polaris')))labels.push(p)
 }
 ctx.globalAlpha=1
 if(target.alt>=0){
  ctx.lineWidth=2;circle(target.x,target.y,10,gold,true)
  ctx.setLineDash([4,6]);ctx.strokeStyle=gold;ctx.beginPath();ctx.moveTo(target.x,target.y);ctx.lineTo(...at(target.az,0));ctx.stroke();ctx.setLineDash([])
 }
 const occupied=[]
 ctx.font='600 14px system-ui';ctx.lineWidth=4;ctx.textAlign='left'
 for(const p of labels.sort((a,b)=>Number(b===target)-Number(a===target))){
  const w=ctx.measureText(p.name).width,x=p.x>width-190?p.x-w-12:p.x+12,y=view?Math.min(bottom-10,Math.max(40,p.y)):p.y
  if(occupied.some(([l,t,r])=>Math.abs(t-y)<18&&x<r+4&&x+w+4>l))continue
  occupied.push([x,y,x+w])
  ctx.strokeStyle=red?'#130505':'#071326';ctx.strokeText(p.name,x,y)
  ctx.fillStyle=p===target||p.planet?gold:ink;ctx.fillText(p.name,x,y)
 }
 ctx.restore()
}

function phaseName(angle,percent){
 if(percent<=1)return 'New moon'
 if(percent>=99)return 'Full moon'
 const waxing=angle<180
 if(Math.abs(percent-50)<=5)return waxing?'First quarter':'Last quarter'
 return (waxing?'Waxing':'Waning')+(percent<50?' crescent':' gibbous')
}

export function almanac(point,date,utc=false){
 const start=new Date(date)
 if(utc)start.setUTCHours(0,0,0,0)
 else start.setHours(0,0,0,0)
 function nextMidnight(day){
  const next=new Date(day)
  if(utc)next.setUTCDate(next.getUTCDate()+1)
  else next.setDate(next.getDate()+1)
  return next
 }
 const end=nextMidnight(start)
 const observer=new Observer(...point,0)
 function event(body,sign,from=start,until=end){
  const t=SearchRiseSet(body,observer,sign,from,1.1)?.date
  return t&&t<until?t:null
 }
 const sunrise=event('Sun',1),sunset=event('Sun',-1)
 const moonrise=event('Moon',1),moonset=event('Moon',-1)
 const tomorrow={}
 if(!moonrise)tomorrow.moonrise=event('Moon',1,end,nextMidnight(end))
 if(!moonset)tomorrow.moonset=event('Moon',-1,end,nextMidnight(end))
 // A UTC day can start in daylight, with sunset preceding sunrise.
 let lit=sunset&&(!sunrise||sunset<sunrise)
 if(!sunrise&&!sunset){
  const eq=Equator('Sun',start,observer,true,true)
  lit=Horizon(start,observer,eq.ra,eq.dec).altitude>-.833
 }
 let previous=start,remaining=0,total=0
 for(const t of [sunrise,sunset,end].filter(Boolean).sort((a,b)=>a-b)){
  if(lit){
   total+=t-previous
   remaining+=Math.max(0,t-Math.max(previous,date))
  }
  lit=!lit
  previous=t
 }
 const percent=Math.round(100*Illumination('Moon',date).phase_fraction)
 const phase=phaseName(MoonPhase(date),percent)
 return {sunrise,sunset,moonrise,moonset,tomorrow,total,remaining,phase,percent}
}

export function eventLabel(info,key,clock){
 if(info[key])return clock.format(info[key])
 const next=info.tomorrow[key]
 return next?'Tomorrow, '+clock.format(next):'No event'
}

function showAlmanac(point,date,utc){
 const info=almanac(point,date,utc)
 const clock=new Intl.DateTimeFormat([],{hour:'2-digit',minute:'2-digit',timeZone:utc?'UTC':undefined})
 for(const key of ['sunrise','sunset','moonrise','moonset']){
  $(key[0].toUpperCase()+key.slice(1)).textContent=eventLabel(info,key,clock)
 }
 const minutes=Math.round(info.remaining/60000)
 $('Daylight').textContent=!info.total?'No daylight this day':
  !info.sunrise&&!info.sunset?'Daylight all day':
  minutes?Math.floor(minutes/60)+'h '+minutes%60+'m of daylight left':'No daylight left'
 $('Phase').textContent=info.phase+' · '+info.percent+'% illuminated'
 $('Basis').textContent=(utc?'UTC':'Device time')+' · Level horizon'
}

export async function setupSky(api,receiver,saved){
 const response=await fetch('/sky/catalog.json')
 if(!response.ok)throw Error('Catalog unavailable')
 const catalog=await response.json()
 let manual,chart,instant,queryVersion=0,lastKey,almanacKey,problem=''
 const place=$('Place'),time=$('Time'),zone=$('Zone'),target=$('Target')
 zone.options[0].textContent='Mac · '+Intl.DateTimeFormat().resolvedOptions().timeZone
 const named=catalog.stars.filter(p=>p[3]).sort((a,b)=>a[3].localeCompare(b[3]))
 for(const name of bodies)target.add(new Option(name,name))
 for(const p of named)target.add(new Option(p[3],String(p[4])))
 target.value='11767'
 let horizon=true,view={az:0,alt:30}
 function select(p){
  target.value=String(p.id)
  if(horizon&&p.alt>=0)view=panSky(p,0,0)
  show()
 }
 function show(){
  if(!chart)return
  const p=chart.objects.find(o=>String(o.id)===target.value)
  if(!p)return
  $('Angles').textContent=(p.alt>89.5?'Near zenith':bearing(p.az)+' true')+' · '+Math.abs(p.alt).toFixed(1)+'° '+(p.alt<0?'below':'above')+' horizon'
  render(chart,p,horizon?view:null)
 }
 function refresh(force=false){
  if(document.hidden||document.getElementById('sky').hidden)return
  const text=place.value.trim(),point=text?manual:livePoint(receiver())
  const date=instant||new Date()
  const key=[!!instant,point?.map(v=>v.toFixed(4)),Math.floor(+date/1000),zone.value,problem,text].join('|')
  if(!force&&lastKey===key)return
  lastKey=key
  if(document.activeElement!==time||force){
   const offset=zone.value==='utc'?0:date.getTimezoneOffset()
   time.value=new Date(+date-offset*60000).toISOString().slice(0,16)
  }
  $('Now').classList.toggle('on',!instant)
  const clock=$('Clock')
  clock.dateTime=date.toISOString()
  const stamp=zone.value==='utc'?clock.dateTime.slice(11,19)+' UTC':date.toTimeString().slice(0,8)+' local'
  clock.textContent=instant?'Fixed preview · '+stamp+' · Select Now for live time':'Live · '+stamp
  const status=point?((text?'Selected':'Live GPS')+' · '+point.map(v=>v.toFixed(4)).join(', ')):
   problem||(text?'Choose a match or press Find.':'Waiting for live GPS. Enter a town, address or latitude, longitude to explore manually.')
  if($('Status').textContent!==status)$('Status').textContent=status
  $('Almanac').hidden=$('Chart').hidden=$('Reading').hidden=!point
  if(!point){chart=null;return}
  const minute=[point.map(v=>v.toFixed(4)),Math.floor(+date/60000),zone.value].join('|')
  if(minute!==almanacKey){
   showAlmanac(point,date,zone.value==='utc')
   almanacKey=minute
  }
  chart=skyAt(catalog,point,date)
  const sun=chart.objects[0]
  $('Light').textContent=sun.alt>=0?'Daylight · stars shown for reference':sun.alt>-18?'Twilight · some stars may be hidden':'Night sky'
  const list=$('List'),visible=chart.objects.filter(o=>o.name&&o.alt>=0).slice(0,10)
  visible.forEach((p,i)=>{
   let button=list.children[i]
   if(!button||button.dataset.id!==String(p.id)){
    const next=document.createElement('button')
    next.dataset.id=String(p.id)
    next.append(p.name,document.createElement('span'))
    next.onclick=()=>select(chart.objects.find(o=>o.id===p.id))
    if(button)button.replaceWith(next)
    else list.append(next)
    button=next
   }
   const label=bearing(p.az)+' · '+Math.round(p.alt)+'° up'
   if(button.lastChild.textContent!==label)button.lastChild.textContent=label
  })
  while(list.children.length>visible.length)list.lastElementChild.remove()
  show()
 }
 const canvas=$('Canvas')
 new ResizeObserver(()=>{if(chart&&canvas.clientWidth)show()}).observe($('Viewport'))
 const pixelsPerDegree=()=>azimuthScale(canvas.clientWidth,canvas.clientHeight)
 target.onchange=$('Center').onclick=()=>select(chart.objects.find(o=>String(o.id)===target.value))
 for(const id of ['Lines','Names','Red'])$(id).onchange=show
 for(const mode of ['Horizon','Overhead'])$(mode).onclick=()=>{
  horizon=mode==='Horizon'
  $('Horizon').setAttribute('aria-pressed',String(horizon))
  $('Overhead').setAttribute('aria-pressed',String(!horizon))
  show()
 }
 let drag,frame
 function move(next){
  view=next
  if(!frame)frame=requestAnimationFrame(()=>{frame=null;show()})
 }
 canvas.onkeydown=e=>{
  const step=e.shiftKey?15:5
  const delta={ArrowUp:[0,step],ArrowDown:[0,-step],ArrowLeft:[-step,0],ArrowRight:[step,0]}[e.key]
  if(!horizon||!delta)return
  e.preventDefault();move(panSky(view,...delta))
 }
 canvas.onwheel=e=>{
  if(!horizon||e.ctrlKey||!chart)return
  const factor=e.deltaMode===1?16:e.deltaMode===2?canvas.clientHeight:1
  const next=panSky(view,factor*e.deltaX/pixelsPerDegree(),-60*factor*e.deltaY/(canvas.clientHeight-100))
  if(next.az===view.az&&next.alt===view.alt)return
  e.preventDefault();move(next)
 }
 canvas.onpointerdown=e=>{
  if(!e.isPrimary||e.button!==0)return
  canvas.setPointerCapture(e.pointerId)
  drag={id:e.pointerId,x:e.clientX,y:e.clientY,view}
 }
 canvas.onpointermove=e=>{
  if(drag?.id!==e.pointerId)return
  const dx=e.clientX-drag.x,dy=e.clientY-drag.y
  if(Math.hypot(dx,dy)>4)drag.moved=true
  if(horizon&&drag.moved)move(panSky(drag.view,-dx/pixelsPerDegree(),dy*60/(canvas.clientHeight-100)))
 }
 canvas.onlostpointercapture=()=>{drag=null}
 canvas.onpointerup=e=>{
  if(!chart||drag?.id!==e.pointerId||drag.moved)return
  const b=canvas.getBoundingClientRect()
  const x=(e.clientX-b.left)*(horizon?1:700/b.width),y=(e.clientY-b.top)*(horizon?1:700/b.height)
  const right=b.width-20,bottom=b.height-70
  let best=16,selected
  for(const p of chart.objects)if(p.name&&p.alt>=0){
   if(horizon&&(p.x<60||p.x>right||p.y<30||p.y>bottom))continue
   const d=Math.hypot(p.x-x,p.y-y)
   if(d<best){selected=p;best=d}
  }
  if(selected)select(selected)
 }
 zone.onchange=()=>refresh(true)
 time.onchange=()=>{
  const d=new Date(time.value+(zone.value==='utc'?'Z':''))
  if(time.value&&Number.isFinite(+d))instant=d
  refresh(true)
 }
 $('Now').onclick=()=>{instant=null;refresh(true)}
 for(const [id,h] of [['Earlier',-1],['Later',1]])$(id).onclick=()=>{
  instant=new Date(+(instant||new Date())+h*3600000);refresh(true)
 }
 let timer
 async function find(){
  clearTimeout(timer)
  const id=++queryVersion,q=place.value.trim(),matches=$('Matches')
  matches.replaceChildren();problem='';manual=parsePoint(q)
  refresh(true)
  if(!q||manual||q.length<2)return
  try{
   const options=await api('places',{q})
   if(id!==queryVersion)return
   if(!options.length)problem='No offline match. Try a ZIP code or coordinates.'
   for(const item of options.slice(0,5)){
    const b=document.createElement('button')
    b.textContent=item.name+' · '+item.region
    b.onclick=()=>{
     manual=[item.lat,item.lon];place.value=b.textContent
     matches.replaceChildren();refresh(true)
    }
    matches.append(b)
   }
  }catch{if(id===queryVersion)problem='Offline search unavailable. Try coordinates.'}
  refresh(true)
 }
 place.oninput=()=>{
  queryVersion++;manual=null;problem='';$('Matches').replaceChildren()
  clearTimeout(timer);refresh(true);if(place.value.trim())timer=setTimeout(find,300)
 }
 $('Form').onsubmit=e=>{e.preventDefault();find()}
 $('GPS').onclick=()=>{place.value='';find()}
 document.addEventListener('visibilitychange',()=>refresh())
 setInterval(()=>refresh(),1000)
 if(saved){
  manual=saved.manual;place.value=saved.place||''
  if(saved.instant&&Number.isFinite(+new Date(saved.instant)))instant=new Date(saved.instant)
  zone.value=saved.zone||'local';target.value=saved.target||'11767'
  if(Number.isFinite(saved.view?.az)&&Number.isFinite(saved.view.alt))view=saved.view
  for(const id of ['Lines','Names','Red'])$(id).checked=!!saved[id]
  $(saved.horizon?'Horizon':'Overhead').click()
 }
 const draw=()=>refresh(true)
 draw.snapshot=()=>({manual,place:place.value,instant,zone:zone.value,target:target.value,view,horizon,
  Red:$('Red').checked,Lines:$('Lines').checked,Names:$('Names').checked})
 return draw
}
