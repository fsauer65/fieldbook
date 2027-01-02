import {highwaySigns,paintShield,roadShields,signedRoads,signInstruction} from './highway.js'
import {mountMapVoice} from './map-voice.js'
import {Observer,Equator,Horizon,KM_PER_AU} from './astronomy.js'
import {parseCoordinates} from './coordinates.js'
import {outdoorMap,landCrossings,outdoorIntent} from './outdoor-map.js'
import {layers,peakTitle} from './layers.js'
import {drawProfile,navigationProfile} from './profile.js'
import {hitsArea,lengthText,leg,outline,checkAreas,simplifyStroke} from './route.js'
// A temporary GPS gap doesn't end navigation. Release on final arrival or
// when the window is hidden, and reacquire when the driver returns.
export function navigationDisplay(doc,nativeDisplay,wakeLock){
 let guiding=false,awake=false,lock,request
 function sync(){
  const wanted=guiding&&!doc.hidden
  if(wanted===awake)return
  awake=wanted
  if(nativeDisplay)return nativeDisplay(awake)
  if(!awake){
   request=null
   lock?.release().catch(()=>{})
   lock=null
  }else if(wakeLock){
   const pending=request=wakeLock.request('screen')
   pending.then(handle=>{
    if(request!==pending)return handle.release()
    lock=handle
   }).catch(()=>{}) // Browser policy and battery saver can deny the request.
  }
 }
 doc.addEventListener('visibilitychange',sync)
 return active=>{guiding=active;sync()}
}

export function atmStatus(row){
 if(row.atmConfirmed==null)return ''
 if(!row.atmConfirmed)return 'ATM unconfirmed'
 if(row.atmInferred)return 'ATM confirmed · Based on branch drive-through'
 if(row.driveThrough==='atm')return 'ATM confirmed · Drive-through ATM'
 return row.driveThrough?'ATM confirmed · Drive-through branch':'ATM confirmed'
}

// Overlay the branches on one stem so a shared lane occupies one cell.
const lanePaths=new Map([
 ['straight','M16 29V3m-5 5 5-5 5 5'],
 ['right','M16 29V20Q16 14 22 14H29m-5-5 5 5-5 5'],
 ['slight right','M16 29V18L28 6M21 6H28V13'],
 ['sharp right','M16 29V14Q16 7 21 12L29 20M22 20H29V13'],
 ['uturn','M24 29V11a8 8 0 0 0-16 0v10m-5-5 5 5 5-5'],
 ['uturn right','M8 29V11a8 8 0 0 1 16 0v10m-5-5 5 5 5-5']
])
// Widths in canvas pixels. Older map packs only know the road class.
// Crossings follow the same projection as roads, including heading-up rotation.
// A narrow white dash across the route leaves the blue edges visible.
export function drawCrosswalks(cx,paths,xy,density,route=[]){
 const routed=new Set()
 for(let i=1;i<route.length;i++)routed.add(route[i-1]+';'+route[i])
 const width=Math.max(5,Math.min(15,9*Math.sqrt(density/90000)))
 cx.save()
 cx.lineCap='butt'
 cx.lineJoin='round'
 for(const path of paths){
  const onRoute=path.some((p,i)=>i&&(routed.has(path[i-1]+';'+p)||routed.has(p+';'+path[i-1])))
  let previous,length=0
  cx.beginPath()
  for(const point of path){
   const [x,y]=xy(point)
   if(previous)length+=Math.hypot(x-previous[0],y-previous[1])
   previous=[x,y]
   cx.lineTo(x,y)
  }
  if(!length)continue
  if(!onRoute){
   cx.setLineDash([])
   cx.lineWidth=width
   cx.strokeStyle='#334453'
   cx.stroke()
  }
  const pitch=length/Math.max(2,Math.round(length/(width*.56)))
  cx.setLineDash([pitch*.5,pitch*.5])
  cx.lineDashOffset=-pitch*.25
  cx.strokeStyle='#fff'
  cx.lineWidth=onRoute?5:width-1.5
  cx.stroke()
 }
 cx.restore()
}

export function roadWidth(level,lanes,kind,density){
 const zoom=Math.min(1.8,Math.sqrt(density/90000))
 const base=kind==='path'?1.8:kind==='ramp'?7:[16,13,11,9,6,3.5][level]
 const reference=kind==='ramp'||level===5?1:level<=1?3:2
 const adjustment=lanes?Math.max(-3,Math.min(5,lanes-reference))*1.6:0
 return Math.max(level===0?1.8:1, (base+adjustment)*zoom)
}

function mapPath(path,points,xy){
 for(let i=0;i<points.length;i++){
  const [lon,lat]=points[i],[x,y]=xy([lat,lon])
  if(i)path.lineTo(x,y)
  else path.moveTo(x,y)
 }
}

function oneWayArrows(path,points,xy,sign){
 let next=60,prev
 for(const [lon,lat] of points){
  const p=xy([lat,lon])
  if(prev){
   const dx=p[0]-prev[0],dy=p[1]-prev[1],length=Math.hypot(dx,dy)
   if(length>0){
    const u=sign*dx/length,v=sign*dy/length
    for(;next<length;next+=165){
     const x=prev[0]+next*dx/length,y=prev[1]+next*dy/length
     path.moveTo(x-7*u,y-7*v);path.lineTo(x+7*u,y+7*v)
     path.moveTo(x+u-4*v,y+v+4*u);path.lineTo(x+7*u,y+7*v);path.lineTo(x+u+4*v,y+v-4*u)
    }
    next-=length
   }
  }
  prev=p
 }
}

export function roadPaint(style={},kind,highlight=false){
 const layer=style.layer||(style.bridge?1:style.tunnel?-1:0)
 const surface=style.restricted?'private':style.dirt?'dirt':highlight&&style.trail?'trail':style.aisle?'aisle':kind==='path'?'path':'road'
 return {layer,surface}
}

function baseRoads(ctx,roads,xy,density,dark,types){
 const fills=dark?['#e1ac61','#bba77f','#8799aa','#738697','#52677b','#415466']:
  ['#ffc865','#ffe3a1','#fff7da','#ffffff','#ffffff','#fafaf8']
 const colors={private:dark?'#e18a8a':'#ba6565',dirt:dark?'#d4ac83':'#ac7949',aisle:dark?'#8191a2':'#ffffff',
  trail:dark?'#60edab':'#088057',path:dark?'#97b4ac':'#879d96'}
 const groups=new Map()
 for(const [level,name,points,,lanes,kind,style={}] of roads){
  if(!points.length)continue
  const ramp=kind==='ramp'||(level===0&&!name&&kind===undefined&&!lanes)
  const {layer,surface}=roadPaint(style,kind,types.includes('backcountry'))
  let width=roadWidth(level,lanes,ramp?'ramp':kind,density)
  if(surface==='aisle')width*=.75
  if(surface==='trail'||surface==='private'&&types.includes('obstacles'))width=Math.max(width,5)
  const key=[layer,level,width,surface,style.bridge,style.tunnel].join('/')
  if(!groups.has(key))groups.set(key,{layer,level,width,surface,style,path:new Path2D(),arrows:new Path2D()})
  const {path,arrows}=groups.get(key)
  mapPath(path,points,xy)
  if(style.one&&density>48000&&width>=5)oneWayArrows(arrows,points,xy,style.one)
 }
 const ordered=[...groups.values()].sort((a,b)=>a.layer-b.layer||b.level-a.level||a.width-b.width)
 ctx.save()
 ctx.lineJoin='round'
 // Finish each vertical layer before drawing bridges and upper decks.
 for(const layer of new Set(ordered.map(g=>g.layer))){
  const deck=ordered.filter(g=>g.layer===layer)
  for(const group of [deck.filter(g=>g.level>0),deck.filter(g=>g.level===0)]){
   for(const casing of [true,false])for(const {level,width,path,style,surface} of group){
    if(casing&&(width<3||style.tunnel))continue
    ctx.setLineDash([])
    if(casing&&style.bridge){
     ctx.save();ctx.translate(1,3);ctx.lineWidth=width+6;ctx.strokeStyle='#13223555';ctx.stroke(path);ctx.restore()
    }
    if(!casing){
     if(style.tunnel)ctx.setLineDash([12,8])
     else if(['dirt','private','path','trail'].includes(surface))ctx.setLineDash([width*2.5,width*1.6])
    }
    ctx.strokeStyle=casing?(style.bridge?'#687276':dark?'#111e2b':level<2?'#d2ac64':'#c6cdd0'):colors[surface]||fills[level]
    ctx.lineWidth=width+(casing?2.4:0)
    ctx.stroke(path)
   }
  }
  ctx.setLineDash([]);ctx.lineWidth=2;ctx.strokeStyle=dark?'#14212c':'#64727d'
  for(const g of deck)ctx.stroke(g.arrows)
 }
 ctx.restore()
}

function mapLines(ctx,features,xy,density,dark){
 const groups=new Map()
 for(const [kind,,points] of features){
  if(points.length<2||kind==='pedestrianCrossing')continue
  if(!groups.has(kind))groups.set(kind,new Path2D())
  mapPath(groups.get(kind),points,xy)
 }
 ctx.save()
 for(const [kind,path] of groups){
  ctx.setLineDash([])
  if(kind==='rail'){
   ctx.strokeStyle=dark?'#b7bfc6':'#717883';ctx.lineWidth=2;ctx.stroke(path)
   ctx.lineCap='butt';ctx.setLineDash([2,9]);ctx.lineWidth=8;ctx.stroke(path)
   ctx.lineCap='round'
  }else{
   ctx.strokeStyle=dark?'#539dc2':'#63b7de'
   ctx.lineWidth=Math.max(1,Math.min(2,Math.sqrt(density/90000))*(kind==='river'?6:kind==='canal'?4:2))
   ctx.stroke(path)
  }
 }
 ctx.restore()
}

export function drawMapLayers(ctx,opacity,angle,background,outdoor,xy){
 if(!opacity)return
 ctx.save()
 ctx.globalAlpha=opacity
 const x=ctx.canvas.width/2,y=ctx.canvas.height/2
 ctx.save();ctx.translate(x,y);ctx.rotate(angle);ctx.translate(-x,-y)
 background.draw()
 ctx.restore()
 background.drawLabels(xy)
 outdoor.draw(ctx,xy)
 ctx.restore()
}

export function speedReading(speedMps,speedTime,units,now=Date.now()){
 const age=now-speedTime
 if(!(age>=0&&age<5000)||!Number.isFinite(speedMps)||speedMps<0)return '—'
 return String(Math.round(speedMps*3.6/(units==='imperial'?1.609344:1)))
}

export function speedDial(reading,limit,imperial){
 const known=Number.isFinite(limit)&&limit>0
 const interval=imperial?10:20
 const max=Math.max(imperial?100:160,known?Math.ceil(limit/interval+1)*interval:0)
 const amberEnd=known?limit+(imperial?5:8):null
 const angle=v=>250*Math.min(v/max,1)-125
 const valid=Number.isFinite(reading)&&reading>=0
 const zone=!known||!valid?'neutral':reading<=limit?'green':reading<=amberEnd?'amber':'red'
 return {max,interval,limit:known?limit:null,amberEnd,angle:valid?angle(reading):null,zone}
}

function drawDial(meter,reading,limit,imperial){
 const dial=speedDial(Number(reading),limit,imperial)
 const {max,interval,amberEnd,angle,zone}=dial
 const scale=meter.querySelector('.dialScale')
 const key=max+'/'+interval+'/'+dial.limit
 if(scale.dataset.key!==key){
  scale.dataset.key=key
  const point=(v,r)=>{
   const rad=(250*v/max-125)*Math.PI/180
   return [100+r*Math.sin(rad),100-r*Math.cos(rad)]
  }
  const arc=(a,b,color)=>'<path d="M'+point(a,87)+' A87 87 0 '+((b-a)*250/max>180?1:0)+' 1 '+point(b,87)+'" fill="none" stroke="var(--'+color+')" stroke-width="11"/>'
  let face=amberEnd==null?arc(0,max,'neutral'):
   arc(0,limit,'green')+arc(limit,amberEnd,'amber')+arc(amberEnd,max,'red')
  for(let i=0;i<=max;i+=interval/2){
   const major=i%interval===0
   face+='<path d="M'+point(i,80)+' L'+point(i,major?72:76)+'" stroke="white" stroke-width="'+(major?2.4:1.4)+'"/>'
   if(major){
    const [x,y]=point(i,59)
    face+='<text x="'+x+'" y="'+(y+5)+'" text-anchor="middle" fill="white">'+i+'</text>'
   }
  }
  scale.innerHTML=face
 }
 const needle=meter.querySelector('.dialNeedle')
 needle.style.visibility=angle==null?'hidden':'visible'
 if(angle!=null)needle.style.transform='rotate('+angle+'deg)'
 meter.style.setProperty('--reading','var(--'+zone+')')
 $('speedValue').textContent=reading
 const unit=imperial?'MPH':'km/h'
 $('speedUnits').textContent=unit
 meter.setAttribute('aria-label',(angle==null?'Speed unavailable':'Current speed '+reading+' '+unit)+'. Hide speedometer')
}

function baseAreas(ctx,areas,xy,dark){
 const colors=dark?{water:'#204f70',park:'#244b42',wood:'#1c4037',wetland:'#285453',farm:'#414432',building:'#384550',parking:'#2a3743'}:
  {water:'#9bd3f4',park:'#c5e6be',wood:'#a7d4ad',wetland:'#a5d6ce',farm:'#e7e5c0',building:'#d2d6d8',parking:'#dce0e5'}
 ctx.save()
 for(const [kind,rings] of areas){
  ctx.fillStyle=colors[kind]||colors.park
  ctx.beginPath()
  for(const ring of rings){
   for(let i=0;i<ring.length;i++){
    const [lon,lat]=ring[i],[x,y]=xy([lat,lon])
    if(i)ctx.lineTo(x,y)
    else ctx.moveTo(x,y)
   }
   ctx.closePath()
  }
  ctx.fill('evenodd')
  if(kind==='wetland'||kind==='farm'){
   ctx.save();ctx.clip('evenodd')
   const [x,y]=xy([rings[0][0][1],rings[0][0][0]])
   ctx.beginPath()
   const step=kind==='farm'?17:12
   for(let j=y%step-step;j<ctx.canvas.height+step;j+=step){
    ctx.moveTo(0,j);ctx.lineTo(ctx.canvas.width,j)
   }
   ctx.strokeStyle=kind==='farm'?'#9b894037':'#247d9f66';ctx.lineWidth=1.4
   if(kind==='wetland'){ctx.setLineDash([7,8]);ctx.lineDashOffset=x%15}
   ctx.stroke();ctx.restore()
  }
  if(kind==='building'||kind==='parking'){
   ctx.lineWidth=1;ctx.strokeStyle=dark?'#4d5c69':'#bfc5c9';ctx.stroke()
  }
 }
 ctx.restore()
}

// Map rings store longitude first. Use the same even-odd rule as the canvas.
export function buildingFootprints(areas){
 const result=[]
 for(const [kind,rings] of areas){
  if(kind!=='building')continue
  let w=180,s=90,e=-180,n=-90
  for(const ring of rings)for(const [x,y] of ring){
   w=Math.min(w,x);s=Math.min(s,y);e=Math.max(e,x);n=Math.max(n,y)
  }
  if(e>w&&n>s)result.push({rings,box:[w,s,e,n]})
 }
 return result
}
export function inBuilding({rings,box:[w,s,e,n]},[lat,lon]){
 if(lon<w||lon>e||lat<s||lat>n)return false
 const point=[lon,lat]
 let inside=false
 for(const ring of rings)if(hitsArea(point,point,ring))inside=!inside
 return inside
}
export function buildingMatches(building,rows){
 const unique=new Map()
 for(const row of rows){
  if(!inBuilding(building,[row.lat,row.lon]))continue
  const name=[row.label,row.city,row.state].filter(Boolean).join(', ')
  unique.set(name.toLowerCase(),{...row,name})
 }
 return [...unique.values()].sort((a,b)=>a.name.localeCompare(b.name,undefined,{numeric:true}))
}

// Draw the key with the same road, land and rail styles as the map.
function drawMapLegend(list,dark){
 const samples=[
  ['Private or restricted',4,{restricted:1}],['Unpaved',4,{dirt:1}],['Path',5,{},'path'],
  ['One-way',3,{one:1}],['Highway',0],['Major road',1],['Local street',4],
  ['Bridge',3,{bridge:1}],['Tunnel',3,{tunnel:1}],['Railway','rail'],
  ['Building','building'],['Parking','parking'],['Park','park'],['Woodland','wood'],
  ['Farmland','farm'],['Wetland','wetland'],['Water','water']
 ]
 const items=samples.map(([label,kind,style,roadKind])=>{
  const item=document.createElement('li'),swatch=document.createElement('canvas')
  swatch.width=80;swatch.height=36;swatch.setAttribute('aria-hidden','true')
  const ctx=swatch.getContext('2d'),xy=([y,x])=>[x,y]
  ctx.lineCap='round'
  ctx.fillStyle=dark?'#19232e':'#e9edee'
  ctx.fillRect(0,0,80,36)
  const line=[[-20,18],[100,18]]
  if(typeof kind==='number')baseRoads(ctx,[[kind,'Sample',line,null,null,roadKind,style]],xy,90000,dark,[])
  else if(kind==='rail')mapLines(ctx,[[kind,'',line]],xy,90000,dark)
  else baseAreas(ctx,[[kind,[[[0,0],[80,0],[80,36],[0,36]]]]],xy,dark)
  item.append(swatch,label)
  return item
 })
 list.replaceChildren(...items)
}

export function laneArrows(indications){
 const paths=[]
 const arrows=Array.isArray(indications)?indications:[indications]
 for(const direction of arrows){
  if(typeof direction!=='string')continue
  const key=direction.replace('left','right')
  const path=key==='right'&&arrows.length===1?'M5 29V16Q5 9 12 9H28m-6-6 6 6-6 6':lanePaths.get(key)
  if(path)paths.push('<path '+(direction.endsWith('left')?'transform="translate(32 0) scale(-1 1)" ':'')+'d="'+path+'"/>')
 }
 return paths.length?'<svg aria-hidden="true" viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="3" stroke-linejoin="round" stroke-linecap="round">'+paths.join('')+'</svg>':''
}
const $=id=>document.getElementById(id)
const button=(el,text,action)=>{const b=document.createElement('button');b.textContent=text;b.onclick=action;el.append(b);return b}
const degrees=b=>((Math.round(b)%360+360)%360)+'°'
const coords=p=>p.map(n=>n.toFixed(5)).join(', ')
// Keep the full address for search, bookmarks and storefront matching.
// Only shorten numbered addresses, never a coordinate pair or a venue name.
export function routeLabel(label,business,address,nickname){
 if(nickname||business)return nickname||business
 const title=label?.split(' · ')[0]
 const street=(address||title)?.split(' · ')[0].split(',')[0].trim()
 return street&&/^\d+[a-z]?(?:[-/]\d+)?\s+\S/i.test(street)&&!/^[-+\d. ]+$/.test(street)?street:title
}
export function spokenPlace(label,business,address,nickname){
 const name=routeLabel(label,business,address,nickname)
 if(nickname)return {name,address:business?address:undefined,storeName:business}
 if(!name||/^(?:My location|GPS pin|Return to start|Map center|Map pin|Dropped pin|Waypoint(?: \d+)?)$/i.test(name)||parsePoint(name))return
 return {name,address:business?address:undefined}
}
// A selected endpoint is reconstructed from its saved pin. Only unfinished
// searches need to override the field text generated by sync().
export function routeDrafts(selected,values){
 return values.map((value,i)=>value===selected[i]?null:value)
}
export function resumeFields(saved,selected){
 const fields=saved.fields.map((value,i)=>value??selected[i])
 // Older sessions saved a live label alongside a fixed GPS pin. A failed
 // restore also cleared the planned flag before the next session save.
 const legacyGPS=fields[0]==='My Location'&&saved.stops.length>0&&
  selected[0]==='GPS pin · '+coords(saved.stops[0])
 if(legacyGPS)fields[0]=selected[0]
 const ready=fields.every((value,i)=>value===selected[i])
 return {fields,plan:ready&&saved.stops.length>=2&&(saved.planned||legacyGPS)}
}
export function splitProgress(path,covered){
 if(!(covered>0))return [[],path]
 if(covered>=path.length-1)return [path,[]]
 const i=Math.floor(covered),fraction=covered-i
 const point=path[i].map((n,j)=>n+fraction*(path[i+1][j]-n))
 return [[...path.slice(0,i+1),point],[point,...path.slice(i+1)]]
}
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

export function currentStreet(trip,covered=trip?.covered??0){
 const step=trip?.steps?.findLast(s=>s.shape<=covered)
 return step?.arrival?undefined:step?.names?.[0]
}

// Work in the same rotated canvas coordinates as the route stroke. A
// side-street label must clear the line even between sparse road vertices.
export function routeStreetLayout(trip,xy,W,H,attached=false){
 const segments=[],anchors=[]
 const covered=trip.covered??0
 const step=trip.steps?.findLastIndex(s=>s.shape<=covered)??-1
 const name=currentStreet(trip,covered)
 const end=trip.steps?.[step+1]?.shape??trip.path.length-1
 let a=xy(trip.path[0])
 for(let i=1;i<trip.path.length;i++){
  const b=xy(trip.path[i]),[x,y]=a,[u,v]=b
  if(Math.max(x,u)>=0&&Math.min(x,u)<=W&&Math.max(y,v)>=0&&Math.min(y,v)<=H){
   segments.push([a,b])
   if(!attached&&name&&i>trip.steps[step].shape&&i<=end){
    const length=Math.hypot(u-x,v-y)
    // Prefer a spot just ahead of the driver, with alternatives on
    // both sides of the fix for a turn, a pin or a viewport edge.
    const fraction=Math.max(0,Math.min(1,covered-i+1))
    if(length>0)for(const d of [72,-72,0]){
     const t=Math.max(0,Math.min(1,fraction+d/length))
     anchors.push({x:x+(u-x)*t,y:y+(v-y)*t,rank:Math.abs(i-1+t-covered)+(d<0?1:d===0?2:0)})
    }
   }
  }
  a=b
 }
 anchors.sort((a,b)=>a.rank-b.rank)
 function overlaps(left,top,right,bottom){
  for(const [a,b] of segments){
   if(Math.max(a[0],b[0])<left||Math.min(a[0],b[0])>right||
      Math.max(a[1],b[1])<top||Math.min(a[1],b[1])>bottom)continue
   if(hitsArea(a,b,[[left,top],[right,bottom]]))return true
  }
  return false
 }
 return {name,anchors,overlaps}
}

// The grid limits the number of comparisons, but only the actual distance
// between two circular icons determines overlap as the map turns.
export function placeMarkers(rows,xy,W,H,radius){
 const cells=new Map(),size=radius*2.1,result=[]
 for(const row of rows){
  const [x,y]=xy([row.lat,row.lon])
  if(x<0||y<0||x>W||y>H)continue
  const a=Math.floor(x/size),b=Math.floor(y/size)
  if(cells.get(a+','+b)?.some(m=>Math.hypot(m.x-x,m.y-y)<size))continue
  const marker={x,y,radius,row}
  result.push(marker)
  for(let i=a-1;i<=a+1;i++)for(let j=b-1;j<=b+1;j++){
   const key=i+','+j
   if(!cells.has(key))cells.set(key,[])
   cells.get(key).push(marker)
  }
 }
 return result
}

// Keep the last successful placement when possible. Slide the name along
// the icon before giving up in a busy intersection or near a screen edge.
export function placeNameBox(marker,width,height,W,H,reserved){
 const {x,y,radius}=marker,gap=height*.15,d=radius+gap+1
 const positions=[]
 for(const offset of [0,-.36,.36]){
  const top=y-height/2+height*offset,left=x-width/2+width*offset
  positions.push([x+d,top],[x-d-width,top],[left,y-d-height],[left,y+d])
 }
 const preferred=marker.placement
 for(let i=preferred==null?0:-1;i<positions.length;i++){
  if(i===preferred)continue
  const index=i===-1?preferred:i
  const [left,top]=positions[index],right=left+width,bottom=top+height
  if(left<gap||top<gap||right>W-gap||bottom>H-gap)continue
  if(reserved.some(([a,b,c,d])=>left<c+gap&&right>a-gap&&top<d+gap&&bottom>b-gap))continue
  marker.placement=index
  return [left,top,right,bottom]
 }
}
// Hit-test in canvas pixels, picking the topmost marker on an exact tie.
export function routePinAt(stops,xy,[x,y],radius=26){
 let hit=null
 stops.forEach((point,index)=>{
  const projected=xy(point,index)
  if(!projected)return
  const [u,v]=projected,distance=Math.hypot(u-x,v-y)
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
export function mapHintText(target,count,dragging=false,planned=false){
 if(target==='map')return planned||count>=10?'Drag to pan':'Click to drop a pin · Drag to pan'
 if(target==='line'&&count>=10)return 'Remove a stop before adding another'
 if(target==='line'&&!dragging)return 'Hold, then drag to add a stop · Drag to pan · Space + drag always pans'
 const action=target==='line'?'add a stop':'move this pin'
 return dragging?'Release to '+action+' · Esc to cancel':'Drag to '+action+' · Space + drag to pan'
}
// Both ordinary routes and public land crossings share one Valhalla worker.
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
// Canvas pixels have a downward Y axis. Rotate around the viewport center
// and use the inverse transform for all pointer and drag operations.
export function rotateMap(x,y,w,h,radians){
 if(!radians)return [x,y]
 const dx=x-w/2,dy=y-h/2,c=Math.cos(radians),s=Math.sin(radians)
 return [w/2+c*dx-s*dy,h/2+s*dx+c*dy]
}
export function viewExtent(w,h,angle){
 const c=Math.abs(Math.cos(angle)),s=Math.abs(Math.sin(angle))
 return [(w*c+h*s)/2,(h*c+w*s)/2]
}
export function turnDelta(from,to){
 return Math.atan2(Math.sin(to-from),Math.cos(to-from))
}

// Filter successive bearings across north, but respond immediately to a
// decisive turn. Compare against the displayed course so small bends add up.
export function courseFilter(){
 const degree=Math.PI/180
 let filtered,course,side=0,distance=0
 return (bearing,meters=5)=>{
  const sample=bearing*degree
  const delta=course==null?0:turnDelta(course,sample)
  if(course==null||Math.abs(delta)>=35*degree){
   course=filtered=sample
   distance=side=0
  }else{
   // A short turn channel can briefly point across the road. Require
   // sustained travel on the same side before following a shallow bend.
   const direction=Math.abs(delta)>=6*degree?Math.sign(delta):0
   if(direction!==side||!direction){
    distance=0
    filtered=course
    side=direction
   }
   if(direction){
    distance+=meters
    filtered+=(1-.55**(meters/5))*turnDelta(filtered,sample)
    if(distance>=20&&Math.abs(turnDelta(course,filtered))>=8*degree){
     course=filtered
     distance=side=0
    }
   }
  }
  return course
 }
}

// Merge nearby signal heads before projecting onto the screen. Use a
// stable route index even when the return leg loads before the outbound leg.
export function signalMarkers(path,indices){
 const markers=[]
 for(const i of [...indices].sort((a,b)=>a-b)){
  if(path[i]&&!markers.some(j=>leg(path[j],path[i]).meters<=30))markers.push(i)
 }
 return markers
}

// Keep the true route and progress intact. Only the camera uses straight
// lines between maneuvers. Split a winding leg where it leaves that line.
export function cameraCourses(path,steps){
 const courses=new Float64Array(path.length).fill(NaN)
 const ends=[0,...steps.map(s=>s.shape).filter(i=>i>0&&i<path.length-1),path.length-1]
 let last
 for(let k=1;k<ends.length;k++){
  const stack=[[ends[k-1],ends[k]]]
  while(stack.length){
   const [a,b]=stack.pop()
   if(b<=a)continue
   const start=path[a],end=path[b],scale=111195*Math.cos(start[0]*Math.PI/180)
   const dx=(end[1]-start[1])*scale,dy=(end[0]-start[0])*111195
   const length2=dx*dx+dy*dy
   let max=22*22,split
   for(let j=a+1;j<b;j++){
    const x=(path[j][1]-start[1])*scale,y=(path[j][0]-start[0])*111195
    const t=Math.min(1,Math.max(0,(x*dx+y*dy)/(length2||1)))
    const d=(x-t*dx)**2+(y-t*dy)**2
    if(d>max){max=d;split=j}
   }
   if(split){stack.push([split,b],[a,split]);continue}
   if(length2>1){
    const direction=leg(start,end).bearing*Math.PI/180
    if(last==null||Math.abs(turnDelta(last,direction))>=Math.PI/12)last=direction
   }
   if(last!=null)courses.fill(last,a,b)
  }
 }
 if(last!=null)courses[path.length-1]=last
 return courses
}

// Offset the fix opposite travel along an ellipse with quarter-screen radii.
// Fractions of width and height keep diagonals aligned on non-square displays.
export function northUpOffset(direction,aspect){
 if(!Number.isFinite(direction))return [0,0]
 const x=-Math.sin(direction),y=Math.cos(direction)/aspect
 const scale=.25/Math.hypot(x,y)
 return [x*scale,y*scale]
}

// Invert the screen offset before solving for the geographic center.
// Start with about 85 meters per 100 screen pixels, keeping a closer zoom.
export function guidanceSpan(span,latitude,width){
 const metersPerDegree=111320*Math.cos(latitude*Math.PI/180)
 return Math.min(span,Math.max(.004,.85*width/Math.max(1,metersPerDegree)))
}

// Widen the view between roughly 35 and 65 mph. Fade that extra
// distance out over the last 25 to 10 seconds before a maneuver.
export function drivingZoom(speed,meters){
 if(!Number.isFinite(speed)||speed<=15||!Number.isFinite(meters))return 1
 const ramp=x=>Math.max(0,Math.min(1,x))
 return 1+.75*ramp((speed-15)/14)*ramp((meters/speed-10)/15)
}

// Direction Up always pivots around the lower center of the map.
export function followCenter(point,span,aspect,angle,[x,y]=[0,.25]){
 const c=Math.cos(angle),s=Math.sin(angle)
 const offset=span*(y*aspect*c-x*s)
 let lat=point[0]
 for(let i=0;i<4;i++)lat=point[0]+offset*Math.cos(lat*Math.PI/180)
 return [lat,point[1]-span*(x*c+y*aspect*s)]
}

// Match Sky's sea-level SearchRiseSet threshold using the Sun's upper limb.
// Evaluate only on navigation updates, independent of local time zone and map pan.
export function navigationNight(point,date=new Date()){
 if(!point)return
 const [lat,lon]=point
 if(!Number.isFinite(lat)||!Number.isFinite(lon)||Math.abs(lat)>90||Math.abs(lon)>180)return
 const observer=new Observer(lat,lon,0)
 const sun=Equator('Sun',date,observer,true,true)
 const altitude=Horizon(date,observer,sun.ra,sun.dec).altitude
 const radius=Math.asin(695700/KM_PER_AU/sun.dist)*180/Math.PI
 return altitude+radius < -34/60
}

export function atlas(api,installed,area,units='imperial',record=()=>{},openMorse,{routeLanguage='en',routeLanguages={en:'English'},speechSettings,mapWake='Hey Map',autoZoom=true}={}){
 const appearance=window.matchMedia('(prefers-color-scheme: dark)')
 let night,themeExpiry
 const mapDark=()=>night??appearance.matches
 function updateMapTheme(point){
  clearTimeout(themeExpiry)
  const previous=mapDark()
  night=navigationNight(point)
  if(night!=null)themeExpiry=setTimeout(()=>updateMapTheme(null),10000)
  if(previous!==mapDark())queuePaint()
 }
 appearance.addEventListener('change',()=>{
  paint()
  drawMapLegend($('mapKey'),appearance.matches)
  if(trip)drawProfile(trip.terrain,units)
 })
 const measure=m=>lengthText(m,units)
 area??={center:[39,-98],span:62,states:[],example:[]}
 const layerIds=['satellite','aerial','nir','relief','publicLand','wildlife']
 const icons={
  route:'M3 12 12 3l9 9-9 9zM9 15v-3a1 1 0 0 1 1-1h5m-2.5-2.5L15 11l-2.5 2.5',
  keyboard:'M4 5h16a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2ZM6 9h.1m3.9 0h.1m3.9 0h.1m3.9 0h.1M6 12h.1m3.9 0h.1m3.9 0h.1m3.9 0h.1M8 15.5h8',
  close:'M6 6l12 12M6 18 18 6',
  gear:'M10 2h4l.5 2.4 1.1.5 2.1-1.3 2.7 2.7-1.3 2.1.5 1.1 2.4.5v4l-2.4.5-.5 1.1 1.3 2.1-2.7 2.7-2.1-1.3-1.1.5L14 22h-4l-.5-2.4-1.1-.5-2.1 1.3-2.7-2.7 1.3-2.1-.5-1.1L2 14v-4l2.4-.5.5-1.1-1.3-2.1 2.7-2.7 2.1 1.3 1.1-.5Z M15.5 12a3.5 3.5 0 1 1-7 0 3.5 3.5 0 1 1 7 0Z',
  places:'M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 1 1 16 0ZM15 10a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
  satellite:'M8 11l5-5 5 5-5 5zM10 9 5 4 2 7l5 5M15 14l5 5-3 3-5-5M16 8l4-4M3 15a6 6 0 0 0 6 6M7 15a2 2 0 0 0 2 2',
  aerial:'M3 7h4l2-3h6l2 3h4v13H3zM16 13a4 4 0 1 1-8 0 4 4 0 1 1 8 0',
  nir:'M2 12Q12-3 22 12 12 27 2 12zM12 8a4 4 0 1 0 0 8zM16 10l-2 4',
  relief:'M2 20 11 4l5 9 2-3 5 10zM7 11l3 2 2-2 3 1',
  publicLand:'M12 2 5 11h3l-5 7h18l-5-7h3zM12 18v4',
  wildlife:'M7 14Q12 6 17 14C24 24 14 19 12 19S0 24 7 14ZM5 9a1.6 2.2 0 1 1-3.2 0 1.6 2.2 0 1 1 3.2 0M10 5a1.6 2.2 0 1 1-3.2 0 1.6 2.2 0 1 1 3.2 0M17 5a1.6 2.2 0 1 1-3.2 0 1.6 2.2 0 1 1 3.2 0M22 9a1.6 2.2 0 1 1-3.2 0 1.6 2.2 0 1 1 3.2 0',
  straight:'M12 21V3m-7 7 7-7 7 7',
  right:'M5 21V13Q5 7 11 7H21m-5-5 5 5-5 5',
  bear:'M6 21v-6L19 3M10 3h9v9',
  reverse:'M5 21V10a7 7 0 0 1 14 0v7m-4-4 4 4 4-4',
  finish:'M5 22V3h15l-4 5 4 5H5',
  expand:'M9 4H4v5m11-5h5v5M4 15v5h5m11-5v5h-5',
  shrink:'M4 9h5V4m6 0v5h5M4 15h5v5m6 0v-5h5',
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
 const field=(v,i)=>'<div class="endpoint"><label for="place'+i+'">'+v+'</label><div class="stopField"><input autocomplete="off" id="place'+i+'" placeholder="'+(i===2?'Add a stop':'Address or place')+'" aria-describedby="street'+i+'"><small id="street'+i+'" hidden></small></div>'+(i<2?'<button class="savePin" id="savePin'+i+'" title="Name or save '+v+' location" aria-label="Name or save '+v+' location" hidden>'+icon('bookmark')+'</button>':'')+'</div><div class="suggest" id="options'+i+'"></div>'
 const modes={auto:'Drive',pedestrian:'Walk',bicycle:'Bike',direct:'Compass'}
 const preferences={
  drive:{mode:'auto',label:'Driving',choices:{balanced:'Balanced',least:'Least highways',most:'Most highways'}},
  walk:{mode:'pedestrian',label:'Walking',choices:{standard:'Standard',gain:'Least elevation gain'}},
  bike:{mode:'bicycle',label:'Bicycle',choices:{direct:'Direct',quiet:'Quiet',shortest:'Shortest'}}
 }
 let lastNearbyMode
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
   <button id="mapChanges" hidden></button>
   <dialog id="changeReview" aria-labelledby="changesTitle">
    <div><h2 id="changesTitle">Map changes</h2><button id="closeChanges">Close</button></div>
    <button id="addCrosswalk">Add crosswalk</button>
    <p>Review a correction to submit an anonymous public note to OpenStreetMap. The coordinates and note text will be public. Leave out personal details. A mapper can check the report and update the map.</p>
    <small id="changeLock"></small>
    <p id="changeMessage" role="status"></p>
    <div id="changeList"></div>
   </dialog>
   <span class="offlineNote">Offline maps · Check road and trail closures before traveling</span>
  </div>
  <div class="atlasgrid"><aside id="routePanel">
   <div class="routePaneTop">
   <button type="button" id="routeSettings" title="Navigation settings" aria-label="Navigation settings">${icon('gear')}</button>
   <details id="nearPanel"><summary>Find nearby</summary>
    <form id="nearForm"><input id="nearQuery" type="search" aria-label="Place or service" required minlength="2" maxlength="350" placeholder="Camping supplies, hospital…"><button>Find</button></form>
    <select id="nearOrigin" aria-label="Search around"><option value="auto">GPS or route start</option><option value="start">Route start</option><option value="center">Map center</option></select>
    <small id="nearStatus" role="status">Choose a start or zoom in to search the map center.</small>
    <div class="suggest" id="nearResults"></div>
   </details>
   </div>
   <div class="modeStrip" role="group" aria-label="Travel mode">${Object.entries(modes).map(([k,v])=>'<button data-mode="'+k+'" aria-pressed="'+(k==='auto')+'">'+icon(k)+v+'</button>').join('')}</div>
   <div id="driveOptions">${preferenceStrip('drive')}</div>
   <div id="walkOptions" hidden>${preferenceStrip('walk')}<small class="routeHint" id="walkHint" hidden>Compares estimated uphill gain on available routes. May add distance.</small></div>
   <div id="bikeOptions" hidden>${preferenceStrip('bike')}<small class="routeHint" id="bikeHint"></small></div>
   <select id="travel" hidden aria-label="Travel mode">${Object.entries(modes).map(([k,v])=>'<option value="'+k+'">'+v+'</option>').join('')}</select>
   <div id="routeEditor"><div class="endpoints" id="stopList">${field('From',0)}<div id="viaRows"></div>${field('To',1)}</div>
   <div class="routeExtras"><button id="addStop" aria-expanded="false" aria-controls="waypoint">${icon('plus')}Add stop</button><button id="clearTrip">Clear</button></div>
   <div id="waypoint" hidden>${field('Via',2)}<button id="viaMap">Choose on map</button></div>
   <button class="primary" id="go">Plan route</button></div>
   <div id="distance" role="status"></div><div id="routeGaps" role="status"></div>
   <div id="voiceBox" class="voicebox" hidden><strong id="navHeading">Guidance</strong><div id="laneGuide" hidden aria-hidden="true"></div><div id="voiceText" role="status"></div>
   </div>
   <details id="saved"><summary>Saved places</summary><small>Click the bookmark beside a stop to save it. Check up to two places for one-tap routing in full screen.</small><small id="savedNote" role="status"></small><div id="favorites"></div></details>
   <dialog id="savePlace" aria-labelledby="saveHeading" aria-describedby="saveTarget saveCoords">
    <form id="savePlaceForm">
     <h2 id="saveHeading"></h2>
     <strong id="saveTarget"></strong><small id="saveCoords"></small>
     <label for="nickname">Place name</label>
     <input id="nickname" maxlength="60" required autocomplete="off" placeholder="Home, work, trailhead…" autofocus>
     <small id="nameHelp">This name appears on the map and in spoken directions.</small>
     <button type="button" id="useTripName">Use for this trip</button>
     <small>Save place also adds a bookmark visible to anyone with this drive.</small>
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
   <small id="parkingStatus" role="status" hidden>Checking easier parking entrances and exits…</small><div id="directions"></div>
   <details id="routeHelp"><summary>Route help</summary><small>Search by address, town, landmark, intersection or coordinates. Paste decimal degrees, DDM, DMS, UTM (N/S hemisphere), MGRS or USNG into From, To or a stop. Choose a result or press Return. Grid references use the square center. Check estimated pins. A blank From uses a fresh GPS fix when you plan. Connect a receiver in Settings.</small></details>
  </aside>`+
 '<div class="maparea"><div class="line layerbar"><strong>'+icon('layers')+' Layers</strong><label><input type="checkbox" id="satellite"> Satellite</label><label title="USDA NAIP imagery saved on this drive"><input type="checkbox" id="aerial" checked> Aerial photos</label><label title="Experimental grayscale near-infrared reflectance, not thermal imagery"><input type="checkbox" id="nir"> Near infrared</label><label><input type="checkbox" id="relief"> Elevation</label><label><input type="checkbox" id="publicLand"> Public land</label><label><input type="checkbox" id="wildlife"> Wildlife</label><label>Opacity <input type="range" min="0" max="100" value="65" id="opacity"></label><button id="placeToggle" aria-expanded="false" aria-controls="placeFilters">Places</button><small id="placeStatus" role="status"></small></div><div id="placeFilters" class="line layerbar" hidden><button id="placeClear" hidden>Clear all</button></div><small id="layerInfo"></small><div class="frame"><canvas tabindex="0" id="regional" width="1200" height="1050" aria-label="Regional road map" aria-describedby="scale"></canvas><div id="placeCard" hidden><button id="placeClose" aria-label="Close place">×</button><strong id="placeName"></strong><small id="placeAddress"></small><button id="placeUse"></button> <button id="renamePlace">Rename</button></div><div id="buildingCard" hidden><button id="buildingClose" aria-label="Close building">×</button><strong id="buildingTitle"></strong><select id="buildingChoices" aria-label="Building address"></select><div class="line"><button id="buildingStart">Set start</button><button id="buildingEnd" class="primary">Set destination</button><button id="buildingStop">Add stop</button></div></div><div id="mapHint" role="tooltip" hidden></div><span id="loadingLayers">Loading local layers…</span>'+
 '<button id="mapCompass" type="button"><svg viewBox="0 0 32 32" aria-hidden="true"><path fill="#e9644d" d="M16 1 23 17 16 14 9 17Z"/><path fill="currentColor" d="M16 31 9 17 16 14 23 17Z"/></svg><span>N</span></button>'+
 '<button type="button" id="speedSign" hidden disabled aria-controls="speedometer" aria-expanded="false"><span>SPEED<br>LIMIT</span><b id="limitNumber"></b><span id="limitUnits"></span></button>'+
 '<button type="button" id="speedometer" title="Hide speedometer" hidden>'+
 '<svg viewBox="0 0 200 200" aria-hidden="true"><g class="dialScale"></g>'+
 '<g class="dialNeedle"><path d="M95 104 L98.5 11 L101.5 11 L105 104 Z" fill="white" stroke="#0b1a21" stroke-width="1.5"/>'+
 '<circle cx="100" cy="100" r="8" fill="var(--reading)" stroke="white" stroke-width="2"/></g>'+
 '<text id="speedValue" x="100" y="151" fill="var(--reading)" text-anchor="middle"></text>'+
 '<text id="speedUnits" x="100" y="173" fill="white" text-anchor="middle"></text></svg></button>'+
 '<div id="nextTurn" hidden><div class="turnMain">'+
 '<div class="turnLead"><span id="turnIcon"></span><div id="turnLanes" hidden></div><strong id="turnDistance"></strong></div>'+
 '<div class="turnWords"><span id="turnInstruction"></span><span id="turnHint" hidden></span></div></div>'+
 '<div id="thenTurn" hidden><strong id="thenLabel"></strong><span id="thenIcon"></span><strong id="thenDistance"></strong><span id="thenInstruction"></span></div><div id="turnSpeechError" role="status" hidden></div></div>'+
 `<dialog id="routeSheet" aria-labelledby="routeSheetTitle">
  <div class="routeSheetBar">
   <h2 id="routeSheetTitle">Where to?</h2>
   <button id="routeKeyboard" aria-label="Enter a route" title="Enter a route">${icon('keyboard')}</button>
   <button id="closeRouteSheet" aria-label="Close route planner" title="Close">${icon('close')}</button>
  </div>
  <div id="sheetModes" class="modeStrip" role="group" aria-label="Travel mode">${Object.entries(modes).map(([k,v])=>'<button data-sheet-mode="'+k+'">'+icon(k)+v+'</button>').join('')}</div>
  <div id="routeShortcuts"></div>
  <div id="sheetFields" hidden></div>
  <div id="sheetNotice" role="status"></div>
 </dialog>`+
 '<dialog id="placePicker" aria-labelledby="placeHeading"><div class="placeHeadingRow"><strong id="placeHeading">Show on map</strong><button id="placeCancel" autofocus>Cancel</button></div></dialog>'+
 '<div id="mapVoicePulse" hidden aria-hidden="true"><svg viewBox="-52 -52 104 104" fill="none" stroke="currentColor" stroke-width="1.1" stroke-linecap="round">'+
 '<g transform="translate(-24 -24)" stroke-width="2.1"><rect x="17" y="4" width="14" height="25" rx="7"/><path d="M10 21a14 14 0 0 0 28 0M24 35v8M17 43h14"/></g>'+
 '<circle r="27"/><circle r="34"/><circle r="41"/><circle r="48"/></svg></div>'+
 '<div id="navProfile" hidden title="Estimated elevation along the route from sampled terrain"><div><strong></strong><span></span></div><svg viewBox="0 0 1000 100" preserveAspectRatio="none" aria-hidden="true"><path vector-effect="non-scaling-stroke"/></svg><i></i></div><div id="mapDock"><button id="endRoute" type="button" hidden aria-label="End route" title="End route and clear stops">'+icon('route')+'</button><button id="openRouteSheet" aria-label="Plan a route" title="Plan a route" aria-haspopup="dialog" aria-controls="routeSheet">'+icon('route')+'</button><button id="fuelStop" type="button" disabled title="Add a nearby gas station as the next stop" aria-label="Add a nearby gas station as the next stop"></button><button id="atmStop" type="button" disabled title="Add a nearby ATM as the next stop" aria-label="Add a nearby ATM as the next stop"></button><button id="heyMapMic" type="button" hidden aria-pressed="false"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><rect x="9" y="2" width="6" height="13" rx="3"/><path d="M5 10a7 7 0 0 0 14 0M12 17v5M8 22h8"/><path class="micSlash" d="M3 3l18 18"/></svg></button><div id="routeEta" hidden><strong id="etaClock"></strong><span id="etaLeft"></span></div><small id="heyMapStatus" role="status"></small><span id="fuelStatus" role="status" hidden></span><div id="quickLayers" role="group" aria-label="Map layers and places"></div></div><div id="gpsDot" role="img" aria-label="Current location" hidden><svg viewBox="0 0 36 36" aria-hidden="true"><path d="M18 2 L32 32 L18 26 L4 32 Z" fill="currentColor" stroke="white" stroke-width="2.6" stroke-linejoin="round"/></svg><span id="gpsStreet" hidden></span></div><div class="zoom"><button id="mapFullscreen" aria-label="Enter full screen" title="Enter full screen">'+icon('expand')+'</button><button id="recenter" aria-label="Center on current location" title="Center on current location" hidden>'+icon('location')+'</button><button id="plus" aria-label="Zoom in">+</button><button id="minus" aria-label="Zoom out">−</button><button id="fit">Fit</button></div></div>'+
 '<details open id="baseMapLegend"><summary>Base map legend</summary><ul id="mapKey"></ul></details>'+
 '<small id="scale"></small><small>© OpenStreetMap contributors · ODbL · Geofabrik</small>'+
 '<div class="line"><button id="export">Save trip</button><button id="import">Open trip</button><input hidden id="tripFile" type="file" accept=".json"><button id="printTrip">Print</button><small id="tripSaved" role="status"></small></div>'+
 '<div id="terrain"></div><label>Override declination ° <input id="decl" type="number" min="-180" max="180" step="0.1" placeholder="East +"></label>'+
 '<small>Compass legs show true and WMM2025 magnetic bearings where available. Apply correction only once. West is negative. Terrain from USGS 3DEP or Mapzen / AWS on older drives.</small></div></div>'
 drawMapLegend($('mapKey'),appearance.matches)
 $('routeSettings').onclick=()=>{
  document.querySelector('[data-tab="settings"]').click()
  const heading=$('navigationSettings')
  heading.focus({preventScroll:true})
  heading.scrollIntoView({block:'start'})
 }
 const settingsUnits=$('navigationUnits')
 function syncUnits(message=''){
  settingsUnits.value=units
  $('navigationUnitsStatus').textContent=message
  syncProfile()
 }
 settingsUnits.value=units
 settingsUnits.onchange=async event=>{
  savingNavigation=true
  updatePlan()
  try{
   units=(await api('units',{units:event.target.value})).units
   syncUnits()
   if($('relief').checked)loadLayers()
   if(trip){directions();drawProfile(trip.terrain,units)}
   $('picknote').textContent=''
   paint()
  }catch{
   syncUnits('Could not save units. Please try again.')
  }finally{savingNavigation=false;updatePlan()}
 }
 let savingNavigation=false,previewRequest=0
 $('editSpeech').onclick=()=>{
  $('speechHeading').focus({preventScroll:true})
  $('speechHeading').scrollIntoView({block:'start'})
 }
 speechSettings.onLanguageChange(async language=>{
  savingNavigation=true
  updatePlan()
  try{
   const saved=await api('directions-language',{language})
   routeLanguage=saved.routeLanguage
   previewRequest++
   $('picknote').textContent=''
   paint()
   $('directionsStatus').textContent=''
   showTranslations()
   $('testAudio').textContent='Test voice in '+routeLanguages[routeLanguage]+'.'
   if(trip&&!trip.direct)replanIfNeeded()
   return routeLanguage
  }finally{savingNavigation=false;updatePlan()}
 })
 const c=$('regional'),cx=c.getContext('2d')
 const hint=$('mapHint')
 let hintDelay,hintExpiry,hovered,buildingSelection,footprints=[],inGuidance=false
 const buildingCard=$('buildingCard'),choices=$('buildingChoices')
 function buildingAt(x,y){
  if(inGuidance||blocking||space||addressPins.length)return
  const point=unproject(x,y)
  return footprints.find(b=>inBuilding(b,point))
 }
 function lookupBuilding(b){
  return b.lookup??=api('building-addresses',{box:b.box}).then(rows=>buildingMatches(b,rows)).catch(()=>{
   b.lookup=null
   return []
  })
 }
 function closeBuilding(){
  if(!buildingSelection)return
  buildingSelection=null;buildingCard.hidden=true;queuePaint()
 }
 $('buildingClose').onclick=closeBuilding
 async function inspectBuilding(b,point){
  closeBuilding()
  const selection=buildingSelection={building:b}
  queuePaint()
  const rows=await lookupBuilding(b)
  if(selection!==buildingSelection||inGuidance)return
  choices.replaceChildren(...rows.map(({name})=>new Option(name)))
  choices.hidden=rows.length<2
  $('buildingTitle').textContent=rows.length>1?rows.length+' mapped addresses':rows[0]?.name||'No mapped address · '+coords(point)
  $('buildingStop').hidden=stops.length<2||stops.length>=10
  function use(role){
   if(inGuidance||selection!==buildingSelection)return
   const row=rows[choices.selectedIndex]
   closeBuilding()
   if(row)choose(role,[row.lat,row.lon],row.name,{...row,kind:'address'})
   else choose(role,point,coords(point))
  }
  $('buildingStart').onclick=()=>use(0)
  $('buildingEnd').onclick=()=>use(1)
  $('buildingStop').onclick=()=>use(2)
  buildingCard.hidden=false
 }
 const shownHints=new Set()
 function hideHint(){
  if(hovered){hovered=null;queuePaint()}
  clearTimeout(hintDelay);clearTimeout(hintExpiry)
  hint.hidden=true
 }
 function showHint(text,x,y,building=false){
  if($('atlas').hidden||$('outdoorTip')?.hasChildNodes())return
  hint.replaceChildren()
  if(building)hint.textContent=text
  else for(const part of text.split(/(Space|Esc)/)){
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
  if(!building)hintExpiry=setTimeout(hideHint,2000)
 }
 function hoverHint(hit,[x,y]){
  const place=!hit&&!addressPins.length&&!space&&markerAt(x,y)
  const building=!place&&!hit&&!buildingSelection&&buildingAt(x,y)
  if(building&&hovered===building)return
  hideHint()
  if(building){
   hovered=building;queuePaint()
   hintDelay=setTimeout(async()=>{
    const rows=await lookupBuilding(building)
    if(hovered!==building||inGuidance||drag||!c.matches(':hover'))return
    const lines=rows.slice(0,4).map(row=>row.name)
    if(rows.length>4)lines.push('Click for all '+rows.length+' addresses')
    showHint(lines.join('\n')||'No mapped address',x,y,true)
   },220)
   return
  }
  if(place){hintDelay=setTimeout(()=>showHint([place.name||categories[place.type][1],atmStatus(place)].filter(Boolean).join(' · '),x,y),220);return}
  const target=hit?.route?'line':hit?'pin':'map'
  if(shownHints.has(target)||addressPins.length||space)return
  hintDelay=setTimeout(()=>{
   if(drag||blocking||!c.matches(':hover'))return
   showHint(mapHintText(target,stops.length,false,!!trip),x,y)
   if(!hint.hidden)shownHints.add(target)
  },hit?350:700)
 }
 let W=c.width,H=c.height
 const compass=$('mapCompass'),needle=compass.querySelector('svg')
 const updateProfile=navigationProfile($('navProfile'))
 function syncProfile(covered=trip?.covered){
  updateProfile(onRoute&&$('relief').checked&&!$('routeEta').hidden&&fullMap()?trip:null,units,covered,mapDark())
 }
 const overlayHeight={mapDock:0,nextTurn:0,navProfile:0}
 const buttonSize=62
 $('quickLayers').style.setProperty('--button-size',buttonSize+'px')
 let layerWidth=0,dockRight=0
 function layoutLayers(){
  // Keep Places anchored over the ETA when the compass moves down.
  const room=c.parentElement.clientHeight-overlayHeight.nextTurn-overlayHeight.mapDock-overlayHeight.navProfile-108
  const count=layerIds.length+1
  const rows=room>=count*buttonSize+(count-1)*4?count:Math.max(2,Math.min(4,Math.floor((room+10)/(buttonSize+10))))
  const gap=rows===count?Math.min(10,Math.floor((room-count*buttonSize)/(count-1))):10
  $('quickLayers').style.setProperty('--rows',rows)
  $('quickLayers').style.rowGap=gap+'px'
  layerWidth=Math.ceil(count/rows)*(buttonSize+10)-10
 }
 const panels=new ResizeObserver(entries=>{
  for(const {target} of entries){
   overlayHeight[target.id]=target.offsetHeight?target.offsetHeight+14:0
   if(target.id==='mapDock')dockRight=target.offsetLeft+target.offsetWidth
  }
  compass.style.top=(overlayHeight.nextTurn+14)+'px'
  layoutLayers()
  queuePaint()
 })
 for(const id of Object.keys(overlayHeight))panels.observe($(id))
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
 function updatePlan(){
  settingsUnits.disabled=savingNavigation
  $('go').disabled=zoneBusy||!zonesReady||routes.busy()||savingNavigation
  speechSettings.setNavigationBusy(savingNavigation||routes.busy())
  if(pendingShortcut&&!$('go').disabled)queueMicrotask(resumeShortcut)
 }
 const activeZones=()=>savedZones.filter(z=>z.enabled)
 const allAreas=()=>[...boxes,...activeZones().map(z=>z.area)]
 let position=null,expiry,firstFix=true,pendingShortcut
 let orientation='north'
 let following=false,angle=0,targetAngle=0,rotation,previousPoint,heading,tracking=false
 function markerPoint(){return position}
 let courses,coursePath,onRoute=false,cameraPoint,panFrame,loadedCenter
 let offset=[0,.25],targetOffset=offset,travelDirection
 // Free driving uses the same smooth pan as guidance, centered on the fix.
 function cameraActive(){return following&&(tracking||!trip||trip.arrived)}
 function placeCamera(){
  if(!cameraActive()||!cameraPoint||drag||blocking)return
  center=tracking?followCenter(cameraPoint,span,H/W,angle,offset):cameraPoint.slice()
 }
 function moveMap(point,animate){
  cancelAnimationFrame(panFrame)
  const start=cameraPoint,since=performance.now()
  const smooth=animate&&start&&leg(start,point).meters<100
  function tick(now){
   if(!cameraActive()||drag||blocking)return
   const f=smooth?Math.min(1,(now-since)/300):1
   cameraPoint=f===1?point:start.map((v,i)=>v+f*(point[i]-v))
   placeCamera()
   queuePaint()
   // Pan over the existing roads and tiles instead of reloading every frame.
   if(!loadedCenter||Math.abs(center[1]-loadedCenter[1])>span*.09||
      Math.abs(center[0]-loadedCenter[0])>latSpan()*.09)refresh()
   if(f<1)panFrame=requestAnimationFrame(tick)
  }
  tick(since)
 }
 let cosAngle=1,sinAngle=0,filterCourse=courseFilter()
 function setAngle(value){
  angle=value
  needle.style.transform='rotate('+value+'rad)'
  cosAngle=Math.cos(value);sinAngle=Math.sin(value)
  placeCamera()
 }
 function orientCamera(value,next=[0,.25]){
  if(Math.abs(turnDelta(targetAngle,value))<1e-6&&Math.hypot(next[0]-targetOffset[0],next[1]-targetOffset[1])<1e-5)return
  const from=offset
  targetOffset=next
  targetAngle=value
  cancelAnimationFrame(rotation)
  const start=angle,delta=turnDelta(start,value),since=performance.now()
  function tick(now){
   const fraction=Math.min(1,(now-since)/320)
   const t=fraction*fraction*(3-2*fraction)
   offset=from.map((v,i)=>v+(next[i]-v)*t)
   setAngle(fraction===1?value:start+delta*fraction)
   paint()
   if(fraction<1)rotation=requestAnimationFrame(tick)
   else refresh()
  }
  rotation=requestAnimationFrame(tick)
 }
 function pauseFollow(){
  firstFix=false
  following=false;cameraPoint=null
  cancelAnimationFrame(panFrame)
  cancelAnimationFrame(rotation)
  offset=targetOffset=[0,.25]
  setAngle(0);targetAngle=0
 }
 let initialSize=true,startGuidanceView=false
 let zoomFrame,zoomFactor=1,zoomTarget=1,manualZoom=false
 const zoomSetting=$('autoZoom')
 zoomSetting.checked=autoZoom
 zoomSetting.onchange=async()=>{
  zoomSetting.disabled=true
  $('autoZoomStatus').textContent=''
  stopAutoZoom()
  try{
   autoZoom=(await api('auto-zoom',{autoZoom:zoomSetting.checked})).autoZoom
   if(autoZoom)manualZoom=false
  }catch{
   $('autoZoomStatus').textContent='Could not save automatic zoom. Please try again.'
  }finally{
   zoomSetting.checked=autoZoom
   zoomSetting.disabled=false
  }
 }
 function stopAutoZoom(){
  cancelAnimationFrame(zoomFrame)
  zoomTarget=zoomFactor
 }
 function adjustDrivingZoom(state){
  const age=Date.now()-state.speedTime
  if(!autoZoom||zoomSetting.disabled||!tracking||!following||!cameraPoint||manualZoom||drag||blocking||!c.clientWidth||
     $('travel').value!=='auto'||!state.live||!onRoute||state.rerouting||
     !(age>=0&&age<5000)||!Number.isFinite(state.speedMps))return stopAutoZoom()
  const target=drivingZoom(state.speedMps,state.turn?.meters??state.eta.meters)
  // Ignore small fluctuations, but always finish returning to street scale.
  if(target===zoomTarget||target!==1&&Math.abs(target-zoomTarget)<.06)return
  stopAutoZoom()
  zoomTarget=target
  const from=zoomFactor,start=performance.now()
  function tick(now){
   if(!following||!tracking||drag||blocking||!c.clientWidth)return stopAutoZoom()
   const t=Math.min(1,(now-start)/1100)
   const next=from+(target-from)*t*t*(3-2*t)
   span=Math.max(.004,span*next/zoomFactor)
   zoomFactor=next
   placeCamera()
   queuePaint()
   if(t<1)zoomFrame=requestAnimationFrame(tick)
   else refresh()
  }
  zoomFrame=requestAnimationFrame(tick)
 }
 function startFollowing(){
  stopAutoZoom()
  manualZoom=false
  zoomFactor=zoomTarget=1
  following=true
  cameraPoint=null
  startGuidanceView=true
 }
 let arrowBearing,arrowRotation=0
 function updateCamera(point,moving=true,covered=trip?.covered,animate=false,course){
  if(!$('navProfile').hidden)syncProfile(covered)
  if(!point||drag||blocking||!W||!H)return
  if(Number.isFinite(course))arrowBearing=course*Math.PI/180
  if(!previousPoint){previousPoint=point;filterCourse=courseFilter()}
  const motion=leg(previousPoint,point)
  if(motion.meters>=5){
   if(moving&&motion.meters<200){
    heading=filterCourse(motion.bearing,motion.meters)
    if(!Number.isFinite(course))arrowBearing=motion.bearing*Math.PI/180
   }
   previousPoint=point
  }
  if(!tracking||!trip){
   if(cameraActive()){
    if(orientation==='north')orientCamera(0)
    else if(heading!=null)orientCamera(-heading)
    if(!cameraPoint||point[0]!==cameraPoint[0]||point[1]!==cameraPoint[1])moveMap(point,animate)
   }
   return
  }
  if(coursePath!==trip.path){
   courses=cameraCourses(trip.path,trip.steps)
   coursePath=trip.path
  }
  const planned=onRoute?courses[Math.floor(covered)]:NaN
  if(arrowBearing==null&&Number.isFinite(planned))arrowBearing=planned
  if(!following)return
  // Guidance may start on another tab. Wait for a usable map size and fix.
  if(startGuidanceView&&!initialSize&&c.clientWidth){
   startGuidanceView=false
   span=guidanceSpan(span,point[0],c.clientWidth)
   loadedCenter=null
   cameraPoint=null
  }
  travelDirection=Number.isFinite(planned)?planned:heading??arrowBearing
  if(orientation==='north')orientCamera(0,northUpOffset(travelDirection,H/W))
  else if(travelDirection!=null)orientCamera(-travelDirection)
  if(!cameraPoint||point[0]!==cameraPoint[0]||point[1]!==cameraPoint[1])moveMap(point,animate)
 }
 function centerGPS(){
  const point=markerPoint()
  if(!point)return
  if(tracking)startFollowing()
  else{following=true;cameraPoint=null}
  center=[...point];span=Math.min(span,.025)
  updateCamera(point,false)
  paint();refresh()
 }
 function syncCompass(){
  const course=orientation==='course'
  compass.title=course?'Direction up · Switch to North up':'North up · Switch to Direction up'
  compass.setAttribute('aria-label',compass.title)
 }
 syncCompass()
 function setOrientation(value){
  orientation=value
  syncCompass()
  if(orientation==='north')orientCamera(0,northUpOffset(travelDirection,H/W))
  else if(tracking){
   following=true
   cameraPoint=null
   updateCamera(markerPoint(),false)
  }
 }
 compass.onclick=()=>setOrientation(orientation==='north'?'course':'north')
 $('recenter').onclick=centerGPS
 const gpsStreet=$('gpsStreet')
 function pointerStreet(){
  return tracking&&onRoute&&markerPoint()?currentStreet(trip):undefined
 }
 function drawGPS(){
  const dot=$('gpsDot')
  const point=markerPoint()
  const resumeZoom=tracking&&autoZoom&&manualZoom
  const recenter=$('recenter')
  recenter.hidden=!point||($('fit').hidden&&following&&!resumeZoom)
  const label=resumeZoom?'Center on current location and resume automatic zoom':'Center on current location'
  if(recenter.title!==label){
   recenter.title=label
   recenter.setAttribute('aria-label',label)
  }
  if(!point){dot.hidden=true;arrowBearing=previousPoint=undefined;return}
  const street=pointerStreet()
  signInstruction(gpsStreet,street||'')
  gpsStreet.hidden=!street
  const location=street?'Current location on '+street:'Current location'
  dot.classList.toggle('directed',arrowBearing!=null)
  if(arrowBearing!=null){
   arrowRotation+=turnDelta(arrowRotation,arrowBearing+angle)
   dot.firstElementChild.style.transform='rotate('+arrowRotation+'rad)'
   dot.setAttribute('aria-label',location+', heading '+degrees(arrowBearing*180/Math.PI))
  }else dot.setAttribute('aria-label',location)
  const [x,y]=xy(cameraActive()&&cameraPoint?cameraPoint:point)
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
  if(pendingShortcut&&markerPoint())queueMicrotask(resumeShortcut)
  if(position){
   expiry=setTimeout(()=>{updateGPS(null);if(!markerPoint())updateMapTheme(null)},ms)
   if(firstFix&&!stops.length&&!blocking&&!drag&&!photoBox&&!photoBusy&&!trip)centerGPS()
   if(position===markerPoint())updateCamera(position,fix.speedMps==null||fix.speedMps>1,trip?.covered,true,fix.course)
   firstFix=false
  }
  drawGPS()
 }
 let etaExpiry
 function laneCells(lanes,directions){
  return lanes.map((active,i)=>{
   const cell=document.createElement('span')
   cell.setAttribute('aria-hidden','true')
   if(active)cell.className='recommended'
   const arrows=laneArrows(directions?.[i])
   if(arrows)cell.innerHTML=arrows
   else cell.textContent=active?'✓':'?'
   return cell
  })
 }
 function turnArrow(mark,{type,arrival}){
  mark.classList.toggle('mirror',[13,14,15,16,19,21,24].includes(type))
  const symbol=arrival?'finish':[10,11,14,15].includes(type)?'right':
   [9,16,18,19,20,21,23,24].includes(type)?'bear':[12,13].includes(type)?'reverse':
   [8,17,22].includes(type)?'straight':null
  mark.hidden=!symbol
  mark.innerHTML=symbol?icon(symbol):''
 }
 function displayTurn(turn){
  const banner=$('nextTurn')
  banner.hidden=!turn
  if(!turn)return
  $('turnDistance').textContent=measure(turn.meters)
  signInstruction($('turnInstruction'),turn.instruction)
  const {type,lanes,directions,hint,then}=turn
  if(then)$('thenDistance').textContent=measure(then.meters)
  const pattern=JSON.stringify([type,turn.arrival,lanes,directions,hint,then])
  if(banner.dataset.pattern===pattern)return
  banner.dataset.pattern=pattern
  const row=$('turnLanes')
  const mapped=lanes?.some((active,i)=>active&&laneArrows(directions?.[i]))
  row.hidden=!mapped
  if(mapped){
   $('turnIcon').hidden=true
   row.replaceChildren(...laneCells(lanes,directions))
  }else turnArrow($('turnIcon'),turn)
  $('turnHint').hidden=!hint
  signInstruction($('turnHint'),hint||'')
  $('thenTurn').hidden=!then
  if(then){
   $('thenLabel').textContent=then.label
   turnArrow($('thenIcon'),then)
   signInstruction($('thenInstruction'),then.instruction)
  }
 }
 const speedSign=$('speedSign'),meter=$('speedometer')
 let showSpeed=false,speedExpiry
 function toggleSpeed(enabled){
  showSpeed=enabled
  speedSign.setAttribute('aria-expanded',String(enabled))
  speedSign.title=speedSign.disabled?'':enabled?'Hide speedometer':'Show speedometer'
  meter.hidden=!enabled||$('routeEta').hidden
 }
 speedSign.onclick=()=>toggleSpeed(!showSpeed)
 meter.onclick=()=>toggleSpeed(false)
 function displayEta(eta,limitKph,turn,speedMps,speedTime){
  clearTimeout(speedExpiry)
  meter.hidden=true
  clearTimeout(etaExpiry)
  const box=$('routeEta'),sign=$('speedSign')
  const clear=()=>{meter.hidden=sign.hidden=box.hidden=true;setStopAvailability(false);displayTurn(null);syncProfile()}
  const now=Date.now(),age=now-(turn?.time??eta?.time)
  if(!(age>=0&&age<5000))return clear()
  displayTurn(turn)
  sign.hidden=true
  etaExpiry=setTimeout(clear,5000-age)
  if(!eta){box.hidden=true;return}
  const arrival=new Date(now+eta.seconds*1000)
  const options={hour:'numeric',minute:'2-digit'}
  if(arrival.toDateString()!==new Date(now).toDateString())Object.assign(options,{month:'short',day:'numeric'})
  const minutes=Math.ceil(eta.seconds/60)
  const duration=eta.seconds<60?'<1 min':minutes<60?minutes+' min':Math.floor(minutes/60)+' h '+minutes%60+' min'
  $('etaClock').textContent='ETA '+arrival.toLocaleString(undefined,options)
  $('etaLeft').textContent=duration+' · '+measure(eta.meters)+' left'
  box.hidden=false
  const imperial=units==='imperial',unit=imperial?'MPH':'km/h'
  const value=Number.isFinite(limitKph)&&limitKph>0&&limitKph<255?
   (imperial?Math.round(limitKph/1.609344):limitKph):null
  const reading=speedReading(speedMps,speedTime,units,now)
  drawDial(meter,reading,value,imperial)
  if(reading!=='—')speedExpiry=setTimeout(()=>drawDial(meter,'—',value,imperial),5000-(now-speedTime))
  meter.hidden=!showSpeed
  if(value!=null){
   $('limitNumber').textContent=value
   $('limitUnits').textContent=unit
   sign.setAttribute('aria-label','Mapped speed limit '+value+' '+unit)
   sign.hidden=false
  }
 }
 function stepText(step){
  return (step.translation?step.translation+' · ':'')+step.instruction+(step.lane?' '+step.lane.text:'')+' · '+measure(step.km*1000)
 }
 function showTranslations(progress){
  const info=$('directionsStatus')
  if(!routeLanguages[routeLanguage]?.endsWith(' · AI')||$('travel').value==='direct'){
   info.textContent=''
   return
  }
  if(!trip||trip.direct){
   info.textContent='AI translates offline after planning. Check turns against the map. Unavailable instructions stay in English.'
   return
  }
  if(progress&&progress.count>=(trip.translated||0)){
   const buttons=progress.rows.length?$('directions').querySelectorAll('button'):[]
   for(const [index,text] of progress.rows){
    const step=trip.steps[index]
    step.translation=text
    if(buttons[index])signInstruction(buttons[index],stepText(step))
   }
   trip.translated=progress.count
   trip.pending=progress.pending
  }
  const count=trip.translated||0
  const summary=(trip.pending===false?'AI translated ':'Translating offline · ')+count+' of '+trip.steps.length+' turns.'
  const message=summary+' Check the map. Untranslated cues use English.'
  if(info.textContent!==message)info.textContent=message
 }
 const keepDisplayAwake=navigationDisplay(document,window.navigationDisplay,navigator.wakeLock)
 function showVoice(state={},fix){
  if(state.changeCount!==undefined){
   reportCount=state.changeCount
   navigating=state.navigating
  }
  if(state.editLock!==undefined){
   editLock=state.editLock
   updateReports()
   $('renamePlace').hidden=!!editLock||!!card.dataset.field
   if(editLock&&blocking==='crosswalk'){toggle(false);showHint(editLock,W/2,H/2)}
   if(editLock&&(editor.open||placeEditor.open)){
    if(editor.open)editor.close()
    if(placeEditor.open)placeEditor.close()
    showHint(editLock,W/2,H/2)
   }
  }
  const matches=trip?.voiceId!=null&&state.id===trip.voiceId
  if(matches&&state.revision<(trip.revision||0))return
  if(matches)trip.optimizing=state.optimizing
  $('parkingStatus').hidden=!trip?.optimizing
  if(matches&&state.replacement&&state.revision>(trip.revision||0)){
   const {route,origin,parkingOnly}=state.replacement
   const history=trip.history||[]
   if(!parkingOnly){
    const [done]=splitProgress(trip.path,trip.covered)
    if(done.length>1)history.push(done)
    stops=[origin,...stops.slice(1-route.snaps.length)]
    markRerouteOrigin(origin)
   }
   trip={...route,history,voiceId:state.id,revision:state.revision,optimizing:state.optimizing}
   renderStops();sync();directions();drawProfile(trip.terrain,units);paint()
  }
  if(matches)trip.arrived=state.arrived
  if(matches&&state.signals&&(!trip.signals||trip.signals.length!==state.signals.length||
     state.signals.some((v,i)=>v!==trip.signals[i]))){
   trip.signals=state.signals
   trip.signalMarkers=signalMarkers(trip.path,state.signals)
   queuePaint()
  }
  if(matches&&state.stopSigns&&(!trip.stopSigns||trip.stopSigns.length!==state.stopSigns.length||
     state.stopSigns.some((v,i)=>v!==trip.stopSigns[i]))){
   trip.stopSigns=state.stopSigns
   queuePaint()
  }
  showTranslations(matches?state.translation:null)
  if(matches&&state.covered!=null&&state.covered!==trip.covered){
   trip.covered=state.covered
   paint()
  }
  const canEnd=!!trip&&!trip.arrived
  $('endRoute').hidden=!canEnd
  $('openRouteSheet').hidden=canEnd
  const active=matches&&state.active
  keepDisplayAwake(!!(active&&(state.live||state.navigating)))
  inGuidance=!!(state.navigating||active&&state.live)
  if(inGuidance){if(hovered)hideHint();closeBuilding()}
  for(const id of ['plus','minus','fit'])$(id).hidden=!!(active&&state.live)
  onRoute=!!(active&&state.eta)
  if((!trip||trip.arrived)&&tracking){
   cancelAnimationFrame(panFrame)
   cancelAnimationFrame(rotation)
   offset=targetOffset=[0,.25];travelDirection=undefined
   cameraPoint=coursePath=courses=null
   tracking=startGuidanceView=false;previousPoint=heading=undefined
   if(angle||targetAngle){pauseFollow();queuePaint()}
   following=!!trip?.arrived||!stops.length
   if(following&&markerPoint())updateCamera(markerPoint(),false)
  }else if(matches&&state.atStop){
   // Leave the camera at the arrival point. The dot still reflects live
   // GPS while the driver parks, and following resumes on the next leg.
   if(tracking){
    cancelAnimationFrame(panFrame)
    cancelAnimationFrame(rotation)
    targetAngle=angle;targetOffset=offset
    tracking=false
    cameraPoint=null
    drawGPS()
   }
  }else if(active&&state.eta&&!tracking&&!trip.arrived){
   tracking=true
   startFollowing()
  }
  displayEta(active&&state.eta,state.limitKph,state.rerouting?null:state.turn,state.speedMps,state.speedTime)
  syncProfile()
  setStopAvailability(onRoute&&state.live&&!state.atStop&&!state.rerouting&&$('travel').value==='auto'&&!$('routeEta').hidden)
  if(!trip)fuelMessage('')
  $('voiceTest').disabled=active&&state.live
  $('navHeading').textContent=matches&&state.rerouting?'Recalculating…':'Guidance'
  const guide=$('laneGuide'),lanes=active&&!state.rerouting&&state.turn?.lanes
  guide.hidden=!lanes
  if(lanes){
   const pattern=JSON.stringify([lanes,state.turn.directions])
   if(guide.dataset.pattern!==pattern){
    guide.dataset.pattern=pattern
    guide.replaceChildren(...laneCells(lanes,state.turn.directions))
   }
  }
  const speechError=matches&&state.error||''
  const warning=$('turnSpeechError')
  if(warning.textContent!==speechError)warning.textContent=speechError
  warning.hidden=!speechError
  signInstruction($('voiceText'),(speechError?speechError+' ':'')+
   (matches&&state.text||'Guidance starts automatically with GPS.'))
  const previous=$('directions').querySelector('[aria-current]')
  const selected=matches?$('directions').querySelectorAll('button')[state.index]:null
  if(previous!==selected){
   previous?.removeAttribute('aria-current')
   selected?.setAttribute('aria-current','step')
  }
  $('voiceBox').hidden=!trip||!!trip.direct
  if(fix!==undefined)updateGPS(fix)
  else drawGPS()
  if(startGuidanceView&&markerPoint())updateCamera(markerPoint(),false)
  adjustDrivingZoom(state)
  updateMapTheme(active&&state.live?markerPoint():null)
 }
 function cancelVoice(){
  if(trip?.voiceId!=null)api('voice',{action:'discard',id:trip.voiceId}).catch(()=>{})
 }
 $('voiceTest').onclick=async()=>{
  const request=++previewRequest
  $('testAudio').textContent='Testing voice…'
  try{
   const state=await api('voice',{action:'test'})
   if(request===previewRequest)$('testAudio').textContent=state.error||'Voice test complete.'
  }catch(e){if(request===previewRequest)$('testAudio').textContent=e.message}
 }
 const notice=t=>{
  $('distance').textContent=t
  if($('routeSheet').open)$('sheetNotice').textContent=t
  if(!trip)$('routeGaps').replaceChildren()
 }
 // A recalculation starts at a GPS sample, not a user-placed pin.
 const rerouteOrigins=new WeakSet()
 function markRerouteOrigin(origin){
  rerouteOrigins.add(origin)
  gpsStarts.add(origin)
  labels.set(origin,'My Location')
 }
 function pinPosition(p,i){
  if(i===0&&rerouteOrigins.has(p))return null
  return xy(displayStop(p,i))
 }
 function displayStop(p,i){return trip?.parkingPins?.[i]||p}
 function gaps(){
  const result=[]
  trip?.matchedStops?.forEach((road,i)=>{
   const pin=displayStop(stops[i],i)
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
 const flat=([lat,lon])=>[W*(.5+(lon-center[1])/span),H*(.5-(lat-center[0])/latSpan())]
 const fromFlat=(x,y)=>[center[0]+(.5-y/H)*latSpan(),center[1]+(x/W-.5)*span]
 // Reuse the same rotation for every road vertex in this frame.
 const xy=p=>{
  if(!angle)return flat(p)
  const dx=W*(p[1]-center[1])/span,dy=H*(center[0]-p[0])/latSpan()
  return [W/2+cosAngle*dx-sinAngle*dy,H/2+sinAngle*dx+cosAngle*dy]
 }
 const unproject=(x,y)=>fromFlat(...rotateMap(x,y,W,H,-angle))
 function viewportBounds(){
  const [x,y]=viewExtent(W,H,angle)
  return [fromFlat(W/2-x,H/2+y),fromFlat(W/2+x,H/2-y)]
 }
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
  pauseFollow();center=[(s+n)/2,(w+e)/2]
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
     pauseFollow();center=[(s+n)/2,(w+e)/2]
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
      pauseFollow();center=[(s+n)/2,(w+e)/2]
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
 const background=layers(cx,flat,paint)
 const outdoor=outdoorMap(api,document.querySelector('.layerbar'),paint,(pos,width=.7)=>{pauseFollow();center=[...pos];span=width;refresh()},()=>({center,gps:position,measure}),routeToLand)
 const pendingEntries=new WeakMap()
 function travelLabel(row){
  return Math.ceil(row.travelSeconds/60)+' min · '+measure(row.travelMeters)
 }
 async function crossingOptions(rings,origin,current){
  const options=[]
  for await(const hit of landCrossings(rings,origin,box=>{
   if(!current())throw Error('Search changed.')
   return api('roads',{box})
  })){
   options.push(hit)
   if(options.length===8)break
  }
  return options
 }
 async function rankCrossings(origin,options){
  if(!options.length)return []
  const order=await api('travel-order',{origin,points:options.map(r=>r.point),...showVoice.searchOptions()})
  return order.map(row=>({...options[row.index],...row}))
 }
 async function routeToLand(pin,name,access,rings){
  if(layout.classList.contains('collapsed'))controls.click()
  if(blocking)return notice('Finish or cancel the map edit before routing.')
  if(selected.some((value,i)=>$('place'+i).value!==value))
   return notice('Select a match or clear the edited location first.')
  nearPins=[];$('nearPanel').open=false
  if(rings){
   const mode=planningMode()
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
   try{
    const origin=via.at(-1)||start
    const options=await crossingOptions(rings,origin,()=>id===rev)
    const ordered=await rankCrossings(origin,options)
    for(const {point,name:road} of ordered){
     if(id!==rev)return
     notice('Checking access by route · '+(road||'Unnamed road'))
     let result
     try{
      result=await routes.request(id,{points:[start,...via,point],mode,...selectedPrefs,preferEasyParking:$('easyParking').checked,avoid4wd:$('avoid4wd').checked,avoid,boxes,zoneIds:activeZones().map(z=>z.id)})
     }catch(e){
      if(/No connected route|avoiding 4WD/.test(e.message))continue
      throw e
     }
     if(id!==rev)return
     if(result.snaps.at(-1)>40)continue
     if(gps){gpsStarts.add(start);choose(0,start,'My Location')}
     choose(1,point,[name,'Estimated crossing',road,access].filter(Boolean).join(' · '))
     trip=result;directions();showVoice();drawProfile(trip.terrain,units);fit();closeRouteSheet()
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
  const [[s,w],[n,e]]=viewportBounds()
  outdoor.load([w,s,e,n])
  const courseView=cameraActive()
  background.load([w,s,e,n],courseView?{span,latSpan:latSpan(),fullscreen:fullMap()}:null,units)
 }
 $('nir').onchange=()=>{
  if($('nir').checked)$('aerial').checked=true
  loadLayers()
 }
 $('aerial').onchange=()=>{
  if(!$('aerial').checked)$('nir').checked=false
  loadLayers()
 }
 $('satellite').onchange=loadLayers
 $('relief').onchange=()=>{syncProfile();loadLayers()}
 $('opacity').oninput=paint
 const shieldAnchors=[]
 let cached,crossingDraft=[]
 async function refresh(){
  const seq=++stamp
  loadedCenter=center
  loadLayers()
  let [[s,w],[n,e]]=viewportBounds()
  if(cameraActive()){
   const padX=.12*span,padY=.12*latSpan()
   w-=padX;e+=padX;s-=padY;n+=padY
  }
  try{
   const latest=await api('roads',{box:[w,s,e,n],labels:true})
   if(seq!==stamp)return
   if(hovered)hideHint()
   footprints=buildingFootprints(latest.areas||[])
   latest.controlBox=[w,s,e,n]
   cached=latest
   if(blocking==='crosswalk')updateCrossing()
   else paint()
   if(latest.lookup){
    const aliases=await api('road-names',{box:[w,s,e,n]}).catch(()=>null)
    if(seq===stamp&&aliases&&Object.keys(aliases).length){latest.aliases=aliases;paint()}
   }
  }catch{if(seq===stamp)notice('Map data unavailable. Check the drive.')}
 }
 function drawRoads(cx,W,H,xy,span,cached,printing=false){
  const {roads,labels:mapLabels}=cached
  const dark=!printing&&mapDark()
  cx.fillStyle=printing?'#fafafa':dark?'#19232e':'#e9edee';cx.fillRect(0,0,W,H);cx.lineCap='round'
  if(!printing){
   // Blend imagery over the complete base map, below labels and navigation.
   baseAreas(cx,cached.areas||[],xy,dark)
   mapLines(cx,cached.features||[],xy,W/span,dark)
   baseRoads(cx,roads,xy,W/span,dark,selectedTypes())
   drawMapLayers(cx,Number($('opacity').value)/100,angle,background,outdoor,xy)
   const selectedBuilding=buildingSelection?.building||hovered
   if(selectedBuilding&&!inGuidance){
    const outline=new Path2D()
    for(const ring of selectedBuilding.rings){mapPath(outline,ring,xy);outline.closePath()}
    cx.save();cx.fillStyle='#007aff38';cx.fill(outline,'evenodd')
    cx.lineWidth=6;cx.strokeStyle='white';cx.stroke(outline)
    cx.lineWidth=3;cx.strokeStyle='#0067d1';cx.stroke(outline);cx.restore()
   }
  }
  function stroke(points,color,width){
   cx.strokeStyle=color;cx.lineWidth=width;cx.beginPath()
   for(const p of points)cx.lineTo(...xy(p))
   cx.stroke()
  }
  if(printing)for(let i=roads.length-1;i>=0;i--){
   const [level,,path]=roads[i]
   stroke(path.map(([x,y])=>[y,x]),['#796344','#927d60','#999','#aaa','#bbb','#ccc'][level],Math.max(1,4-level*.65))
  }
  const expanded=!printing&&fullMap()
  const occupied=[],shieldBounds=[]
  let placeBounds
  let streetRoute
  function label(text,x,y,size,street=false,current=false,exit=false){
   cx.font='600 '+size+'px system-ui'
   const width=cx.measureText(text).width
   if(x<1||x+width>=W||y<size||y>H||occupied.some(([u,v,w])=>Math.abs(v-y)<size+7&&x<u+w+8&&x+width+8>u))return
   if(shieldBounds.some(([l,t,r,b])=>x<r+4&&x+width>l-4&&y+6>t&&y-size-4<b))return
   if(placeBounds?.some(([l,t,r,b])=>x<r+4&&x+width>l-4&&y+6>t&&y-size-4<b))return
   if(street&&streetRoute){
    const pad=current?10:18
    if(streetRoute.overlaps(x-pad,y-size-pad,x+width+pad,y+5+pad))return
   }
   occupied.push([x,y,width,size])
   if(exit){
    cx.save()
    cx.beginPath();cx.roundRect(x-5,y-size-3,width+10,size+9,5)
    cx.fillStyle='#116248';cx.fill();cx.lineWidth=2;cx.strokeStyle='white';cx.stroke()
    cx.fillStyle='white';cx.fillText(text,x,y);cx.restore()
    return true
   }
   cx.lineWidth=5;cx.strokeStyle=dark?'#14202b':'#f7f6ef';cx.strokeText(text,x,y);cx.fillStyle=current?(dark?'#90ccff':'#00489b'):dark?'#edf6ff':'#17382d';cx.fillText(text,x,y)
   return true
  }
  if(trip){
   const [done,ahead]=splitProgress(trip.path,printing?0:trip.covered)
   if(!printing)for(const leg of trip.history||[])stroke(leg,dark?'#88929f':'#929aa5',8)
   if(!printing&&!trip.direct&&streetScale()&&trip.path.length){
    cx.beginPath()
    streetRoute=routeStreetLayout(trip,p=>{
     const point=xy(p)
     cx.lineTo(...point)
     return point
    },W,H,!!pointerStreet())
    cx.strokeStyle=dark?'#08264c':'#fff';cx.lineWidth=13;cx.stroke()
   }else stroke(trip.path,dark?'#08264c':'#fff',13)
   // Draw remaining roads last so shared outbound/return stretches stay blue.
   if(done.length)stroke(done,dark?'#88929f':'#929aa5',8)
   if(ahead.length)stroke(ahead,'#007aff',8)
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
    for(const s of trip.steps||[]){
     if(!s.road||s.km<span*.8)continue
     const [x,y]=xy(s.point);label(s.road,x+10,y+24,expanded?27:18)
    }
   }
  }
  const crossingPoints=[]
  if(!printing&&streetScale()&&!trip?.direct&&$('travel').value==='pedestrian'){
   if(!cached.crosswalks){
    cached.crosswalks=[]
    api('crosswalks',{box:cached.controlBox}).then(paths=>{
     cached.crosswalks=paths
     queuePaint()
    }).catch(()=>{})
   }
   const paths=[...cached.crosswalks,...(cached.localCrossings||[])]
   for(const [kind,,line] of cached.features||[]){
    if(kind!=='pedestrianCrossing')continue
    if(line.length>1)paths.push(line.map(([x,y])=>[y,x]))
    else crossingPoints.push(xy([line[0][1],line[0][0]]))
   }
   if(paths.length)drawCrosswalks(cx,paths,xy,W/span,trip?.path)
  }
  for(const p of areaLabels(mapLabels,span,W)){const [x,y]=xy([p.lat,p.lon]);label(p.name,x+8,y-10,22)}
  // Roads have many possible label positions. Give selected places
  // first choice so a street name can move along its road instead.
  function streetNames(bounds){
   placeBounds=bounds
   const named=new Set()
   const attached=pointerStreet()
   if(attached)named.add(attached)
   else if(streetRoute?.name&&(!tracking||onRoute)){
    const {name,anchors}=streetRoute,size=expanded?28:19
    cx.font='600 '+size+'px system-ui'
    const width=cx.measureText(name).width
    for(const {x,y} of anchors){
     if(label(name,x+20,y+size/2,size,true,true)||label(name,x-width-20,y+size/2,size,true,true)||
        label(name,x-width/2,y-20,size,true,true)||label(name,x-width/2,y+size+20,size,true,true)){
      named.add(name)
      break
     }
    }
   }
   if(!printing)for(const [kind,title,points] of cached.features||[]){
    if(kind!=='peak'&&kind!=='crossing'&&kind!=='exit')continue
    const [lon,lat]=points[0],[x,y]=xy([lat,lon])
    if(kind==='exit'&&span<.13)label(title,x+8,y,expanded?22:16,true,false,true)
    if(kind==='peak')label('▲ '+peakTitle(title,units),x,y,expanded?20:15)
    if(kind==='crossing'&&span<.04)label('⚠ Rail',x+8,y,15)
   }
   const size=expanded||printing?44:36
   const signed=roadShields(roads,xy,W,H,size,(sign,cxPos,cyPos,l,t,r,b)=>{
    if(occupied.some(([x,y,w,h])=>x<r+5&&x+w>l-5&&y+7>t&&y-h-5<b))return false
    if(bounds?.some(([x,y,u,v])=>x<r+5&&u>l-5&&y<b+5&&v>t-5))return false
    paintShield(cx,sign,cxPos,cyPos,size)
    shieldBounds.push([l,t,r,b])
    return true
   },printing?[]:shieldAnchors)
   for(const [,raw,path,id] of roads){
    let name=cached.aliases?.[id]||raw
    if(name&&signed.size&&/\d/.test(name)){
     const refs=highwaySigns(name)
     if(refs.length&&refs.every(s=>signed.has(s.key))){
      if(name===refs[0].raw)continue
      if(name[refs[0].index-1]==='('&&name.endsWith(')'))name=name.slice(0,refs[0].index-1).trim()
     }
    }
    if(span>5||!name||named.has(name)||named.size>200)continue
    const size=printing?22:expanded?26:17
    const mid=Math.floor(path.length/2)
    for(let j=0;j<path.length;j++){
     const [lon,lat]=path[mid+(j%2?-(j+1)/2:j/2)], [x,y]=xy([lat,lon])
     if(x<0||y<0||x>W||y>H)continue
     if(label(name,x,y,size,true)||label(name,x-cx.measureText(name).width,y,size,true)){
      named.add(name);break
     }
    }
   }
   placeBounds=null
  }
  const deferNames=!printing&&(!!streetRoute||expanded&&checks.some(input=>input.checked)||signedRoads(roads).length>0)
  if(!deferNames)streetNames()
  const controls=[]
  if(!printing)drawPlaces(expanded)
  if(!printing&&streetScale()&&!trip?.direct&&$('travel').value!=='direct'){
   // Sidewalks can run alongside the mapped intersection. Show all nearby
   // controls when walking or browsing, and only the routed approach otherwise.
   const surrounding=!trip||$('travel').value==='pedestrian'
   if(surrounding&&!cached.mappedControls){
    cached.mappedControls=[]
    api('road-controls',{box:cached.controlBox}).then(rows=>{
     cached.mappedControls=rows
     queuePaint()
    }).catch(()=>{})
   }
   const local=surrounding?cached.controls||[]:[]
   const mapped=surrounding?cached.mappedControls:[]
   const positions=(indices,kind)=>[...(indices||[]).map(i=>trip.path[i]),
    ...local.filter(c=>c.arms.some(a=>a.kind===kind)).map(c=>c.point),
    ...mapped.filter(c=>c.kind===kind&&!local.some(edit=>leg(edit.point,c.point).meters<9)).map(c=>c.point)]
   const drawn=controls
   cx.save()
   for(const point of positions(trip?.signalMarkers,'light')){
    const [x,y]=xy(point)
    if(x<0||y<0||x>W||y>H||drawn.some(([a,b])=>Math.abs(a-x)<24&&Math.abs(b-y)<43))continue
    drawn.push([x,y])
    // Keep all three lenses visible. These are mapped locations, not phases.
    cx.fillStyle='#172234';cx.strokeStyle='#fff';cx.lineWidth=2
    cx.beginPath();cx.roundRect(x-10,y-20,20,40,6);cx.fill();cx.stroke()
    for(const [i,color] of ['#ff5852','#ffd043','#44dc94'].entries()){
     cx.fillStyle=color;cx.beginPath();cx.arc(x,y+(i-1)*11,4,0,2*Math.PI);cx.fill()
    }
   }
   cx.font='bold 10px system-ui';cx.textAlign='center';cx.textBaseline='middle'
   for(const point of positions(trip?.stopSigns,'stop')){
    const [x,y]=xy(point)
    if(x<0||y<0||x>W||y>H||drawn.some(([a,b])=>Math.abs(a-x)<34&&Math.abs(b-y)<36))continue
    drawn.push([x,y])
    cx.beginPath()
    for(let i=0;i<8;i++){
     const a=(i+.5)*Math.PI/4
     cx.lineTo(x+17*Math.cos(a),y+17*Math.sin(a))
    }
    cx.closePath()
    cx.fillStyle='#bd201e';cx.fill()
    cx.strokeStyle='#721817';cx.lineWidth=3;cx.stroke()
    cx.strokeStyle='#fff';cx.lineWidth=1.6;cx.stroke()
    cx.fillStyle='#fff';cx.fillText('STOP',x,y,28)
   }
   // Single signals locate a crossing but give no curb endpoints. Draw
   // a striped badge beside any traffic light sharing the same position.
   const badges=[]
   for(const [px,y] of crossingPoints){
    const light=drawn.find(([a,b])=>Math.abs(a-px)<23&&Math.abs(b-y)<31)
    const x=light?light[0]+(light[0]>W-40?-25:25):px
    if(badges.some(([a,b])=>Math.abs(a-x)<24&&Math.abs(b-y)<20))continue
    badges.push([x,y])
    cx.fillStyle='#15496a';cx.strokeStyle='white';cx.lineWidth=2
    cx.beginPath();cx.roundRect(x-12,y-10,24,20,4);cx.fill();cx.stroke()
    cx.fillStyle='white'
    for(let j=-9;j<=6;j+=5)cx.fillRect(x+j,y-6,3,12)
   }
   drawn.push(...badges)
   cx.restore()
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
  return {label,dot,limited:cached.limited,controls,streetNames:deferNames?streetNames:null}
 }
 const categories={
  fuel:['⛽','Gas stations'],food:['🍴','Restaurants'],coffee:['☕','Cafés'],
  groceries:['🛒','Groceries'],charging:['⚡','EV charging'],repair:['🔧','Auto repair'],
  hospital:['🏥','Hospitals'],pharmacy:['💊','Pharmacies'],water:['💧','Drinking water'],
  atm:['🏧','ATMs'],toilets:['🚻','Restrooms'],lodging:['🛏️','Lodging'],camp:['⛺','Campgrounds'],
  sources:['🌊','Water sources'],emergency:['🚑','Emergency services'],
  obstacles:['🚧','Road obstacles'],backcountry:['🥾','Trails and shelters']
 }
 let stopsAvailable=false,addingStop=false
 const atmStop=$('atmStop')
 atmStop.textContent=categories.atm[0]
 atmStop.onclick=()=>addNearbyStop('atm')
 const fuelStop=$('fuelStop')
 fuelStop.textContent=categories.fuel[0]
 fuelStop.onclick=()=>addNearbyStop('fuel')
 let fuelTimer
 function fuelMessage(message,temporary=false){
  clearTimeout(fuelTimer)
  const status=$('fuelStatus')
  status.textContent=message;status.hidden=!message
  if(temporary)fuelTimer=setTimeout(()=>fuelMessage(''),5000)
 }
 const fieldTypes=new Set(['sources','emergency','obstacles','backcountry'])
 const filters=$('placeFilters'),card=$('placeCard'),status=$('placeStatus')
 const checks=Object.entries(categories).map(([key,[symbol,label]])=>{
  const item=document.createElement('label'),input=document.createElement('input')
  input.type='checkbox';input.value=key
  const glyph=document.createElement('span')
  glyph.setAttribute('aria-hidden','true');glyph.textContent=symbol
  item.append(input,glyph,key==='atm'?'ATMs & banks':label);filters.append(item)
  return input
 })
 const selectedTypes=()=>checks.filter(input=>input.checked).map(input=>input.value)
 let placeRows=[],markers=[],placeBox,placeTimer,placeVersion=0
 function updatePlaceToggle(){
  const count=selectedTypes().length,button=$('placeToggle')
  const label=count?'Places · '+count:'Places'
  if(button.parentElement===$('quickLayers')){
   button.innerHTML=icon('places')+(count?'<span class="placeCount">'+count+'</span>':'')
   button.title=label
   button.setAttribute('aria-label',label)
  }else{
   button.textContent=label
   button.removeAttribute('aria-label')
   button.removeAttribute('title')
  }
 }
 function resetPlaces(){
  clearTimeout(placeTimer);placeVersion++;placeBox=null;markers=[];placeRows=[]
  card.hidden=true
  updatePlaceToggle()
  $('placeClear').hidden=!selectedTypes().length
  status.textContent=''
  paint()
 }
 const placePicker=$('placePicker')
 $('placeCancel').onclick=()=>placePicker.close()
 placePicker.onclick=e=>{
  if(e.target!==placePicker)return
  const r=placePicker.getBoundingClientRect()
  if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)placePicker.close()
 }
 placePicker.onclose=()=>{
  filters.hidden=true
  $('placeToggle').setAttribute('aria-expanded','false')
 }
 $('placeToggle').onclick=()=>{
  filters.hidden=!filters.hidden
  if(fullMap()){
   card.hidden=true
   filters.scrollTop=0
   placePicker.showModal()
  }
  $('placeToggle').setAttribute('aria-expanded',String(!filters.hidden))
 }
 filters.onchange=()=>{
  resetPlaces()
  if(placePicker.open)placePicker.close()
 }
 $('placeClear').onclick=()=>{
  for(const input of checks)input.checked=false
  resetPlaces()
  if(placePicker.open)placePicker.close()
 }
 function drawPlaces(expanded){
  markers=[]
  const selected=selectedTypes()
  if(!selected.length)return
  const types=selected.filter(t=>!fieldTypes.has(t))
  const [[s,w],[n,e]]=viewportBounds(),size=Math.max(e-w,n-s)
  if(size>.2||size<=0){
   if(placeBox){clearTimeout(placeTimer);placeVersion++;placeBox=null;placeRows=[]}
   status.textContent='Zoom in to see places'
   return
  }
  if(!types.length&&status.textContent)status.textContent=''
  if(types.length&&(!placeBox||w<placeBox[0]||s<placeBox[1]||e>placeBox[2]||n>placeBox[3])){
   const pad=size*.3
   const box=placeBox=[Math.max(-180,w-pad),Math.max(-90,s-pad),Math.min(180,e+pad),Math.min(90,n+pad)]
   const version=++placeVersion
   clearTimeout(placeTimer)
   status.textContent='Finding places…'
   placeTimer=setTimeout(async()=>{
    try{
     const data=await api('map-places',{box,types})
     if(version!==placeVersion)return
     placeRows=data.results
     status.textContent=[data.partial?'Limited offline coverage':'',types.includes('atm')?'🏧 Confirmed · 🏦 ATM unconfirmed':''].filter(Boolean).join(' · ')
    }catch{
     if(version!==placeVersion)return
     placeRows=[];status.textContent='Places unavailable'
    }
    placeTimer=null;paint()
   },180)
  }
  const scale=W/(c.clientWidth||W),radius=expanded?21*scale:Math.max(12,12*scale)
  const field=[]
  for(const [type,name,[[lon,lat]]] of cached.features||[]){
   if(fieldTypes.has(type)&&selected.includes(type))field.push({type,name,lon,lat,field:true})
  }
  markers=placeMarkers(field.concat(placeRows),xy,W,H,radius)
  cx.save();cx.font=Math.round(radius*1.23)+'px system-ui';cx.textAlign='center';cx.textBaseline='middle'
  for(const {row,x,y} of markers){
   cx.fillStyle='white';cx.strokeStyle='#174e46';cx.lineWidth=radius*.12
   cx.beginPath();cx.arc(x,y,radius,0,2*Math.PI);cx.fill();cx.stroke()
   cx.fillStyle='#173e37';cx.fillText((row.atmConfirmed===false?'🏦':categories[row.type][0]),x,y)
  }
  cx.restore()
 }
 let placements=new Map()
 function drawPlaceNames(badges,controls){
  const scale=W/(c.clientWidth||W),height=32*scale
  const reserved=badges.map(([x,y,w])=>[x,y,x+w,y+36])
  const reserve=(x,y,r)=>reserved.push([x-r,y-r,x+r,y+r])
  for(const {x,y,radius} of markers)reserve(x,y,radius)
  for(const [x,y] of controls)reserve(x,y,21)
  stops.forEach((p,i)=>{
   const pos=pinPosition(p,i)
   if(pos)reserve(...pos,23)
  })
  // The GPS overlay passes over place names. Only road labels need to avoid it.
  if(fullMap()&&markers.length)drawPlaceLabels(reserved,scale,height)
  const point=markerPoint()
  if(point){
   const [x,y]=xy(cameraActive()&&cameraPoint?cameraPoint:point)
   reserve(x,y,25*scale)
   const street=pointerStreet()
   if(street){
    cx.save()
    cx.font='bold '+(fullMap()?18:15)+'px system-ui'
    const signs=highwaySigns(street)
    const half=Math.min(160,cx.measureText(street).width/2+14+signs.length*6)*scale
    cx.restore()
    reserved.push([x-half,y+20*scale,x+half,y+(signs.length?66:57)*scale])
   }
  }
  return reserved
 }
 function drawPlaceLabels(reserved,scale,height){
  cx.save()
  cx.font='bold '+Math.round(17*scale)+'px system-ui'
  cx.textAlign='center';cx.textBaseline='middle';cx.lineWidth=1.5*scale
  const previous=placements
  placements=new Map()
  for(const marker of markers){
   const name=marker.row.name?.trim()
   if(!name)continue
   const title=name.length>27?name.slice(0,26)+'…':name
   const width=cx.measureText(title).width+18*scale
   const key=marker.row.lat+','+marker.row.lon
   marker.placement=previous.get(key)
   const box=placeNameBox(marker,width,height,W,H,reserved)
   if(!box)continue
   placements.set(key,marker.placement)
   marker.box=box
   reserved.push(box)
   const [x,y]=box
   cx.fillStyle='white';cx.strokeStyle='#174e46'
   cx.beginPath();cx.roundRect(x,y,width,height,9*scale);cx.fill();cx.stroke()
   cx.fillStyle='#103e36';cx.fillText(title,x+width/2,y+height/2)
  }
  cx.restore()
 }
 function placeLabelAt(x,y){
  return markers.find(({box})=>box&&x>=box[0]&&y>=box[1]&&x<=box[2]&&y<=box[3])?.row
 }
 function markerAt(x,y){
  return markers.find(m=>Math.hypot(x-m.x,y-m.y)<=m.radius)?.row||placeLabelAt(x,y)
 }
 function inspectPlace(row){
  const p=[row.lat,row.lon],name=row.name||categories[row.type][1]
  const streetLine=[row.address,row.city,row.state].filter(Boolean).join(', ')
  card.dataset.field=row.field||row.source==='Overture'?'yes':''
  $('renamePlace').hidden=!!editLock||!!card.dataset.field
  $('renamePlace').onclick=()=>renamePlace(row)
  $('placeName').textContent=(row.atmConfirmed===false?'🏦':categories[row.type][0])+' '+name
  $('placeAddress').textContent=[atmStatus(row),streetLine||coords(p)].filter(Boolean).join(' · ')
  const via=stops.length>=2
  $('placeUse').textContent=via?'Add stop':'Set destination'
  $('placeUse').onclick=()=>{
   card.hidden=true
   choose(via?2:1,p,name,{business:name,streetLine,source:row.source||'OpenStreetMap'})
  }
  card.hidden=false
 }
 $('placeClose').onclick=()=>{card.hidden=true}
 const placeEditor=document.createElement('dialog')
 placeEditor.id='placeEditor'
 placeEditor.setAttribute('aria-labelledby','renameHeading')
 placeEditor.innerHTML=`<form>
  <h2 id="renameHeading">Rename place</h2>
  <small id="renameAddress"></small>
  <label>Place name<input id="newPlaceName" maxlength="100" required autocomplete="off"></label>
  <small id="originalPlaceName"></small>
  <p id="renameStatus" role="status"></p>
  <footer><button type="button" id="restorePlace">Restore original</button>
   <button type="button" id="cancelRename">Cancel</button><button class="primary" id="saveRename">Save</button></footer>
 </form>`
 c.parentElement.append(placeEditor)
 $('cancelRename').onclick=()=>placeEditor.close()
 function renamePlace(row){
  if(editLock||placeEditor.open||row.source==='Overture')return
  card.hidden=true
  const input=$('newPlaceName'),save=$('saveRename'),restore=$('restorePlace'),status=$('renameStatus')
  const original=row.originalName??row.name??''
  input.value=row.name||''
  $('renameAddress').textContent=[row.address,row.city,row.state].filter(Boolean).join(', ')||coords([row.lat,row.lon])
  $('originalPlaceName').textContent='Original map name · '+(original||'Unnamed')
  status.textContent='This change applies only to Places on this device.'
  restore.hidden=row.originalName==null
  save.disabled=restore.disabled=false
  placeEditor.showModal()
  input.select()
  async function submit(name){
   if(editLock||!placeEditor.open||save.disabled)return
   save.disabled=restore.disabled=true
   try{
    await saveCorrection({action:'place',point:[row.lat,row.lon],osm:row.osm,type:row.type,original,name})
    if(placeEditor.open&&placeEditor.onsubmit===onSubmit)placeEditor.close()
    resetPlaces()
   }catch(e){
    if(placeEditor.onsubmit!==onSubmit)return
    status.textContent=e.message
    save.disabled=restore.disabled=false
   }
  }
  function onSubmit(e){
   e.preventDefault()
   const name=input.value.trim()
   if(!name){status.textContent='Enter a place name.';input.focus();return}
   submit(name===original?'':name)
  }
  placeEditor.onsubmit=onSubmit
  restore.onclick=()=>submit('')
 }
 function paint(){
  if(!cached)return
  const {label,dot,limited,controls,streetNames}=drawRoads(cx,W,H,xy,span,cached)
  if(photoBox&&(details.open||photoBusy)){
   cx.save();cx.translate(W/2,H/2);cx.rotate(angle);cx.translate(-W/2,-H/2)
   const xy=flat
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
   cx.save();cx.strokeStyle='#145aa0';cx.lineWidth=4;cx.strokeRect(x,y,u-x,v-y);cx.restore();cx.restore()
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
  const badges=[]
  stops.forEach((p,i)=>{
   const pin=pinPosition(p,i)
   if(!pin)return
   if(inserting||!pinDrag?.preview||i!==pinDrag.index){
    const number=inserting&&i>=pinDrag.index?i+2:i+1
    const color=mapDark()?'#166455':'#103e36'
    dot(displayStop(p,i),color,String(number))
    const name=stopLabel(p)
    if(!name||name===coords(p)||gpsStarts.has(p))return
    const [x,y]=pin
    if(x<0||y<0||x>W||y>H)return
    const title=name.length>32?name.slice(0,31)+'…':name
    cx.save()
    cx.font='bold 21px system-ui'
    const width=cx.measureText(title).width+24
    for(const [u,v] of [[x+25,y-18],[x-width-25,y-18],[x-width/2,y-63],[x-width/2,y+27]]){
     if(u<4||v<4||u+width>W-4||v+36>H-4)continue
     if(badges.some(([l,t,w])=>u<l+w+3&&u+width+3>l&&Math.abs(t-v)<39))continue
     if(stops.some((other,j)=>{
      if(other===p)return false
      const pos=pinPosition(other,j)
      if(!pos)return false
      const [a,b]=pos
      return a>u-23&&a<u+width+23&&b>v-23&&b<v+59
     }))continue
     badges.push([u,v,width])
     cx.fillStyle=color;cx.strokeStyle='#fff';cx.lineWidth=2
     cx.beginPath();cx.roundRect(u,v,width,36,10);cx.fill();cx.stroke()
     cx.fillStyle='#fff';cx.fillText(title,u+12,v+25)
     break
    }
    cx.restore()
   }
  })
  if(streetNames)streetNames(drawPlaceNames(badges,controls))
  if(blocking==='crosswalk'){
   if(crossingDraft.length===2)drawCrosswalks(cx,[crossingDraft],xy,W/span)
   crossingDraft.forEach((p,i)=>dot(p,'#0065ce',i?'B':'A'))
  }
  if(pinDrag?.preview)dot(pinDrag.preview,'#0065ce',String(pinDrag.index+1))
  drawGPS()
  avoid.forEach(p=>dot(p,'#ac431f','×'))
  for(const pin of addressPins)dot(pin.point,'#7943bf',pin.letter)
  const m=leg(unproject(0,H/2),unproject(200,H/2)).meters
  const ratio=H/Math.max(1,c.clientHeight)
  // Center the scale beside the ETA. Fall back above it on narrow maps.
  const beside=overlayHeight.mapDock>0&&(dockRight+90)*ratio+200<=W
  const scaleX=beside?(dockRight+14)*ratio:35+(fullMap()?layerWidth*ratio:0)
  const bottom=H-Math.max(0,overlayHeight.navProfile-14)*ratio
  const scaleY=beside?bottom-(overlayHeight.mapDock+14)*ratio/2+12:
   bottom-(overlayHeight.mapDock+(fullMap()&&status.textContent?52:0))*ratio-42
  cx.save()
  cx.fillStyle=mapDark()?'#deedff':'#153f34'
  cx.strokeStyle=mapDark()?'#14202b':'#f7f6ef'
  cx.lineWidth=5;cx.font='600 22px system-ui'
  const distance=measure(m)
  cx.strokeText(distance,scaleX,scaleY-11)
  cx.fillText(distance,scaleX,scaleY-11)
  cx.fillRect(scaleX,scaleY,200,6)
  cx.restore()
  $('scale').textContent=(!installed?'No map files loaded. ':limited?'Some detail hidden. Zoom in. ':'')+'Center '+coords(center)+' · Scroll or pinch to zoom · Drag to pan · Hold the route, then drag to add a stop · Right-click a road to edit the map · Esc to cancel.'
 }
 function fit(){
  pauseFollow()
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
  if(value&&angle){pauseFollow();paint();refresh()}else if(value)pauseFollow()
  if(blocking==='crosswalk'&&value!=='crosswalk'){
   crossingDraft=[]
   $('crosswalkBar').hidden=true
  }
  blocking=value;preview=null;strokePoints=[]
  if(!photoBusy)forgetPhoto();photoButtons()
  $('blockArea').textContent=value==='blockArea'?'Cancel':'Block area'
  $('finishArea').hidden=value!=='blockArea'||$('shape').value!=='polygon'
  for(const id of ['avoid','viaMap','blockArea'])$(id).classList.toggle('on',value===id)
  c.style.cursor=value?'crosshair':''
  $('picknote').textContent=({photo:'Drag a blue rectangle for offline imagery.',avoid:'Click a road to request an exclusion.',viaMap:'Click a stop to insert before the destination.',blockArea:({box:'Drag a rectangle.',pen:'Trace around an area and release to close it. Check the simplified outline.',polygon:'Click each corner, then choose Finish.'})[$('shape').value]+' Total perimeter limit 10 km.'})[value]||''
  paint()
 }
 function focusArea(box){pauseFollow();const bounds=[0,1].map(i=>box.map(p=>p[i]));center=bounds.map(a=>(Math.min(...a)+Math.max(...a))/2);span=Math.max(.01,...bounds.map(a=>3*(Math.max(...a)-Math.min(...a))));refresh()}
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
   button(row,(group===avoid?'Avoid':(i+1)+' '+stopName)+' · '+(stopLabel(p)||coords(p)),()=>{pauseFollow();center=group===stops?displayStop(p,i):p;span=.035;refresh()})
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
 async function describePin(p){
  const waypoint=stops.includes(p)
  if(!waypoint&&!avoid.includes(p))return
  try{
   const result=await api('near',{point:p,waypoint})
   if(waypoint?!stops.includes(p):!avoid.includes(p))return
   const nearest=waypoint?result?.nearest:result
   const place=result?.place
   if(place&&waypoint&&!businesses.has(p)&&(!labels.has(p)||labels.get(p)===coords(p))){
    labels.set(p,place.business)
    businesses.set(p,place)
    if(place.streetLine)addresses.set(p,place.streetLine)
    // A lookup can finish after the user has started typing another stop.
    for(const i of [0,1]){
     if(endpoint(i)!==p)continue
     const input=$('place'+i),street=$('street'+i)
     if(input.value===selected[i])input.value=place.business
     selected[i]=place.business
     street.textContent=place.streetLine||''
     street.hidden=!street.textContent||input.value!==selected[i]
    }
    renderStops();viaRows();updateActions();queuePaint()
   }
   const feature=place||nearest
   $('picknote').textContent=feature?'Nearest mapped feature · '+(feature.business||feature.label)+' (~'+measure(feature.distance)+'). Pin unchanged.':'No mapped feature within '+measure(200)+'.'
  }catch{} // A pin is usable even without an offline directory.
 }
 function add(p){
  if(!parsePoint(coords(p)))return
  if(blocking==='blockArea')return notice('Drag on the map to block an area.')
  if(blocking==='viaMap'){
   toggle(false)
   choose(2,p,coords(p))
   if(fullMap())openRouteSheet(true)
   return
  }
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
     pauseFollow();center=[(pin[0]+road[0])/2,(pin[1]+road[1])/2]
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
     pauseFollow();center=p.map((v,i)=>(v+q[i])/2)
     span=Math.max(.004,1.7*Math.abs(p[1]-q[1]),1.7*Math.abs(p[0]-q[0])*W/H/Math.max(.1,Math.cos(center[0]*Math.PI/180)))
     refresh()
    }
    $('routeGaps').append(link)
   }
   for(const step of trip.steps){
    const row=button(el,'',()=>{pauseFollow();center=step.point;span=.014;refresh()})
    signInstruction(row,stepText(step))
   }
  }
 }
 function tripOptions(mode){
   const places=stops.map(p=>spokenPlace(labels.get(p),businesses.get(p)?.business,addresses.get(p),nicknames.get(p)))
   return {points:stops,gpsStart:gpsStarts.has(stops[0]),places,landPin:landPins.has(stops.at(-1)),mode,...selectedPrefs,preferEasyParking:$('easyParking').checked,avoid4wd:$('avoid4wd').checked,avoid,boxes,zoneIds:activeZones().map(z=>z.id)}
 }
 function setStopAvailability(available){
  stopsAvailable=available
  atmStop.disabled=fuelStop.disabled=!available||addingStop
 }
 function canAddNearbyStop(){
  return trip&&!fuelStop.disabled&&!routes.busy()
 }
 async function addNearbyStop(type){
  if(!canAddNearbyStop())return
  const id=rev,fuel={type,id:trip.voiceId,revision:trip.revision||0}
  addingStop=true
  setStopAvailability(stopsAvailable)
  fuelMessage(type==='atm'?'Finding an ATM ahead…':'Finding gas ahead…')
  try{
   const result=await routes.request(id,{...tripOptions('auto'),fuel})
   if(id!==rev||trip?.voiceId!==fuel.id)return
   const {station,origin}=result,pin=[station.lat,station.lon],name=station.name||(type==='atm'?'ATM':'Gas station')
   const history=trip.history||[],[done]=splitProgress(trip.path,trip.covered)
   if(done.length>1)history.push(done)
   stops=[origin,pin,...stops.slice(2-result.snaps.length)]
   markRerouteOrigin(origin)
   labels.set(pin,name);businesses.set(pin,{business:name,streetLine:station.address})
   if(station.address)addresses.set(pin,station.address)
   trip={...result,history}
   $('tripSaved').textContent=''
   renderStops();sync();directions();showVoice();drawProfile(trip.terrain,units);paint()
   fuelMessage(['Next stop',name,atmStatus(station)].filter(Boolean).join(' · '),true)
  }catch(e){if(id===rev)fuelMessage(e.message,true)}
  finally{addingStop=false;setStopAvailability(stopsAvailable)}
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
   const here=markerPoint()
   if(!here)return notice('Enter a start or wait for GPS.')
   const origin=[...here]
   gpsStarts.add(origin);choose(0,origin,'My Location')
  }
  if(stops.length<2)return notice(toOnly?'Enter a start or wait for GPS.':'Choose a destination.')
  const id=++rev,mode=planningMode()
  cancelVoice();trip=null;showVoice();$('terrain').replaceChildren();paint();$('directions').replaceChildren();notice('Calculating offline…')
  try{
   if(mode==='direct'&&(avoid.length||allAreas().length))throw Error('Turn off saved zones and clear trip exclusions before using compass legs.')
   const result=await routes.request(id,tripOptions(mode))
   if(id!==rev)return
   trip=result;directions();showVoice();drawProfile(trip.terrain,units)
   closeRouteSheet()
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
 $('easyParking').onchange=$('avoid4wd').onchange=()=>{
  if($('travel').value==='auto')replanIfNeeded()
 }
 function syncMode(){
  if(lastNearbyMode&&lastNearbyMode!==$('travel').value){
   lastNearbyMode=null
   resetNearby()
  }
  for(const [key,{mode}] of Object.entries(preferences)){
   const group=$(key+'Options')
   group.hidden=$('travel').value!==mode
   for(const b of group.querySelectorAll('button'))b.setAttribute('aria-pressed',String(b.dataset[key]===selectedPrefs[key+'Preference']))
  }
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
 function clearTrip(){
  stops=[];avoid=[];boxes=[];toOnly=false
  change();toggle(false);sync()
  firstFix=!markerPoint()
  if(!firstFix)centerGPS()
 }
 $('clearTrip').onclick=()=>{clearTrip();if(!markerPoint())fit()}
 $('endRoute').onclick=()=>{
  if(!trip||trip.arrived)return
  clearTrip()
  refresh()
 }
 for(const id of ['avoid','blockArea','viaMap'])$(id).onclick=()=>{
  if(id==='viaMap')ensureViaStart()
  if(id==='viaMap'&&stops.length<2)return notice('Choose From and To first.')
  toggle(blocking===id?false:id)
  if(blocking==='viaMap'&&sheet.open){
   closeRouteSheet()
   showHint('Tap the map to add a stop.',W/2,H/2)
  }
 }
 toggle(false)
 $('sampleTrip').onclick=()=>{
  if((stops.length||avoid.length||boxes.length||[0,1,2].some(i=>$('place'+i).value.trim()))&&!confirm('Replace the current route and stops with the example trip?'))return
  document.querySelector('[data-tab="atlas"]').click()
  stops=area.example.map(p=>[...p]);avoid=[];boxes=[];$('travel').value='auto';toOnly=false;change();toggle(false);sync();fit();go()
 }
 const nicknames=new WeakMap()
 function stopLabel(p){
  return routeLabel(labels.get(p),businesses.get(p)?.business,addresses.get(p),nicknames.get(p))
 }
 function stopDetail(p){
  return businesses.get(p)?.streetLine||(nicknames.has(p)?addresses.get(p)?.split(' · ')[0].split(',')[0]:'')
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
   const role='Via '+(index+1)
   const row=document.createElement('div')
   row.className='endpoint'
   row.innerHTML='<label></label><div class="stopField"><div class="viaTitle"></div><small></small></div><button class="savePin">'+icon('bookmark')+'</button>'
   row.querySelector('label').textContent=role
   const title=row.querySelector('.viaTitle')
   title.textContent=stopLabel(point)||coords(point)
   title.title=title.textContent
   const street=row.querySelector('small')
   street.textContent=stopDetail(point)||''
   street.hidden=!street.textContent
   const save=row.querySelector('button')
   save.title='Name or save '+role+' location'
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
   const street=$('street'+i)
   street.textContent=stopDetail(p)||''
   street.hidden=!street.textContent
   selected[i]=p?stopLabel(p)||coords(p):''
   $('place'+i).value=selected[i];$('options'+i).replaceChildren()
  })
  viaRows();updateActions()
 }
 function ensureViaStart(){
  if(toOnly&&position&&!$('place0').value.trim()){
   const origin=[...position]
   gpsStarts.add(origin);labels.set(origin,'My Location')
   stops.unshift(origin);toOnly=false
  }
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
   ensureViaStart()
   if(stops.length<2||stops.length>=10)return notice('Set endpoints first. Maximum ten stops.')
   stops.splice(-1,0,p)
  }
  change();sync();fit()
 }
 function savePlace(point,role){
  const dialog=$('savePlace'),input=$('nickname'),confirm=$('confirmSave')
  const item=businesses.get(point)
  const target=item?[item.business,item.streetLine].filter(Boolean).join(' · '):addresses.get(point)||labels.get(point)
  $('saveHeading').textContent='Save location'
  $('saveTarget').textContent=target&&target!==coords(point)?target:'Map pin'
  $('saveCoords').textContent=coords(point)
  const use=$('useTripName')
  use.hidden=$('nameHelp').hidden=!stops.includes(point)||gpsStarts.has(point)
  if(!use.hidden)$('saveHeading').textContent=role==='To'?'Name destination':role==='From'?'Name starting point':'Name stop '+role.slice(4)
  function applyName(name){
   if(use.hidden||!stops.includes(point)||nicknames.get(point)===name)return
   if(name)nicknames.set(point,name)
   else nicknames.delete(point)
   const drafts=routeDrafts(selected,selected.map((_,i)=>$('place'+i).value))
   sync()
   drafts.forEach((v,i)=>{if(v!=null)$('place'+i).value=v})
   updateActions();renderStops();paint()
   $('tripSaved').textContent=''
   // Do not reset progress or send a driver back through completed stops.
   if(routes.busy())$('tripSaved').textContent='Plan the route again to hear the new name.'
   else if(trip&&!trip.direct&&point!==stops[0]){
    if(trip.covered>0||drafts.some(v=>v!=null))$('tripSaved').textContent='The new name will be spoken the next time you plan this route.'
    else go({keepView:true})
   }
  }
  use.onclick=()=>{
   if(input.disabled)return
   applyName(input.value.trim())
   dialog.close()
  }
  let replace
  input.value=nicknames.get(point)||''
  input.oninput=()=>{
   use.disabled=!input.value.trim()&&!nicknames.has(point)
   use.textContent=!input.value.trim()&&nicknames.has(point)?'Restore original name':'Use for this trip'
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
    if(status!=='conflict')applyName(name)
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
    if(!fullMap())$('saved').scrollIntoView({block:'nearest'})
   }catch(err){
    $('saveError').textContent='Could not save this place. '+err.message
    confirm.disabled=false
   }finally{input.disabled=false}
  }
  dialog.showModal()
 }
 for(let i=0;i<2;i++)$('savePin'+i).onclick=()=>savePlace(endpoint(i),i?'To':'From')
 function renderFavorites(items){
   const el=$('favorites');el.replaceChildren()
   const full=items.filter(item=>item.shortcut).length>=2
   if(!items.length)el.textContent='No saved places yet.'
   for(const item of items){
    const row=document.createElement('p');row.textContent=item.name
    const pin=document.createElement('small')
    pin.textContent=item.address||coords([item.lat,item.lon])
    pin.title=coords([item.lat,item.lon])
    const label=document.createElement('label'),check=document.createElement('input')
    label.className='routeShortcutChoice'
    check.type='checkbox'
    check.checked=!!item.shortcut
    check.disabled=full&&!check.checked
    check.setAttribute('aria-label','Show '+item.name+' in full screen')
    check.onchange=()=>favorites({name:item.name,shortcut:check.checked},check)
    label.append(check,'Show in full screen')
    row.append(pin,label)
    ;['From','To','Via'].forEach((v,i)=>button(row,v,()=>choose(i,[item.lat,item.lon],[item.name,item.address].filter(Boolean).join(' · '),{business:item.name,streetLine:item.address})))
    button(row,'Remove',()=>favorites({remove:item.name}))
    el.append(row)
   }
 }
 async function favorites(data={},check){
  const list=$('favorites')
  list.inert=true
  try{
   const items=await api('favorites',data)
   renderFavorites(items)
   if(data.remove||data.shortcut!=null)$('savedNote').textContent=items.filter(p=>p.shortcut).length+' of 2 full screen places selected.'
  }catch(e){
   if(check)check.checked=!data.shortcut
   $('savedNote').textContent='Unable to access saved places. '+e.message
  }finally{list.inert=false}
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
   try{
    const origin=position||(!toOnly&&stops[0])||center
    if(/^(?:the )?(?:nearest|closest) .{2}/i.test(q)){
     el.textContent='Comparing '+showVoice.timeLabel()+' times…'
     options=(await api('nearby',{q,origin,...showVoice.searchOptions()})).results
    }else options=await api('places',{q,origin})
   }
   catch{if(version===lookupVersion&&input.value.trim()===q)el.textContent='Address lookup unavailable. Check that the drive is connected.';return}
   if(version!==lookupVersion||input.value.trim()!==q||selected[i]===input.value)return
   el.replaceChildren()
   if(!options.length)el.textContent='No offline match. Try a ZIP code, nearby intersection or map pin.'
   const choices=addressChoices(options)
   addressPins=choices.filter(c=>c.letter)
   for(const pin of choices){
    const {row:item,point,letter,direction}=pin
    const name=item.name+(item.accuracy||item.business?'':', '+item.region)
    const caution=item.source?.includes('Similar spelling')?' · Similar spelling':''
    const label=name+(direction?' · '+direction:'')+caution
    const result=document.createElement('button')
    el.append(result)
    if(letter){
     const title=document.createElement('strong'),detail=document.createElement('small')
     title.textContent=letter+' · '+direction+' · '+name
     detail.textContent=coords(point)+caution
     result.append(title,detail)
     pin.describe=road=>{if(road)detail.textContent='Near '+road+' · '+coords(point)+caution}
    }else result.textContent=label+' · '+(item.travelSeconds==null?coords(point):travelLabel(item))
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
    pauseFollow();center=bounds.map(v=>(Math.max(...v)+Math.min(...v))/2)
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
 let routeHold,drag,panStart,moved=false,forced=false,space=false,pointer,frame,timerId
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
  const [u,v]=rotateMap(x,y,W,H,-angle)
  const lon=p[1]-(u/W-.5)*span
  let lat=center[0]
  for(let i=0;i<8;i++)lat=p[0]-(.5-v/H)*span*Math.cos(lat*Math.PI/180)*H/W
  center=[Math.max(-84,Math.min(84,lat)),Math.max(-180,Math.min(180,lon))]
  queue()
 }
 function zoom(factor,x=W/2,y=H/2){
  if(drag)return
  if(tracking){manualZoom=true;stopAutoZoom()}
  hideHint()
  const p=unproject(x,y)
  span=Math.min(150,Math.max(.004,span*factor))
  const target=cameraActive()&&markerPoint()
  if(target){cancelAnimationFrame(panFrame);cameraPoint=target;placeCamera();queue()}
  else anchor(p,x,y)
 }
 $('plus').onclick=()=>zoom(.6);$('minus').onclick=()=>zoom(1/.6);$('fit').onclick=fit
 c.addEventListener('wheel',e=>{
  e.preventDefault()
  if(drag)return
  const delta=e.deltaY*(e.deltaMode===1?18:e.deltaMode===2?300:1)
  zoom(Math.exp(Math.max(-.65,Math.min(.65,delta*(e.ctrlKey?.012:.003)))),...screen(e))
 },{passive:false})
 const editor=document.createElement('dialog')
 editor.id='mapEdit'
 editor.setAttribute('aria-labelledby','mapEditTitle')
 editor.innerHTML=`<h2 id="mapEditTitle">Edit local map</h2>
  <small id="editWhere"></small>
  <div id="editChoices"><button id="editControl">Stop signs &amp; traffic lights</button><button id="editStreet">Street name</button><button id="editCrosswalk">Add crosswalk</button><button id="removeCrosswalk" hidden>Remove crosswalk</button></div>
  <div id="controlForm" hidden>
   <p>Choose what each driver faces on the way into the intersection.</p>
   <div id="allControls"><button data-kind="stop">All stop</button><button data-kind="light">All lights</button><button data-kind="">Clear all</button></div>
   <div id="editArms"></div>
  </div>
  <div id="streetForm" hidden>
   <label>Selected block<select id="editBlock"></select></label>
   <label>Street name<input id="editRoadName" maxlength="100" placeholder="Enter a street name"></label>
   <label>Apply to<select id="editScope"><option value="block">This block only</option><option value="street">Connected street</option></select></label>
   <small id="scopeInfo"></small>
  </div>
  <p id="editStatus" role="status"></p>
  <footer><button id="resetEdit" hidden>Remove correction</button><button id="cancelEdit">Cancel</button><button class="primary" id="saveEdit" hidden>Save</button></footer>`
 c.parentElement.append(editor)
 $('cancelEdit').onclick=()=>editor.close()
 let editVersion=0,editLock=''
 async function saveCorrection(body){
  const result=await api('map-corrections',body)
  reportCount=result.changeCount??reportCount
  updateReports()
 }
 const reportButton=$('mapChanges'),review=$('changeReview'),list=$('changeList'),message=$('changeMessage')
 let reportCount=0,navigating=false,sending=false
 function updateReports(){
  reportButton.hidden=navigating&&(!!editLock||$('travel').value!=='pedestrian')
  $('addCrosswalk').disabled=!!editLock||sending
  reportButton.disabled=sending
  reportButton.textContent=navigating?'Add crosswalk':reportCount?'Map changes · '+reportCount:'Map changes'
  if(navigating&&review.open)review.close()
  $('changeLock').textContent=editLock
  if(review.open)for(const b of list.querySelectorAll('button'))b.disabled=sending||!!editLock
 }
 function reportItem(row){
  const details=document.createElement('details'),summary=document.createElement('summary')
  const title=document.createElement('strong'),description=document.createElement('span')
  title.textContent=row.kind+' · '+row.point.join(', ')
  description.textContent=row.summary
  summary.append(title,description)
  const form=document.createElement('form')
  const label=document.createElement('label'),note=document.createElement('textarea')
  label.textContent='Public note'
  note.value=row.summary+'\n\nReported with Fieldbook.'
  note.maxLength=1000;note.required=true;note.rows=4
  label.append(note)
  const confirm=document.createElement('label'),check=document.createElement('input')
  check.type='checkbox';check.required=true
  confirm.append(check,' I verified this change firsthand and want to share it publicly.')
  note.oninput=()=>{check.checked=false}
  const retry=document.createElement('label'),verify=document.createElement('input')
  verify.type='checkbox'
  retry.append(verify,' I checked OpenStreetMap and this report is missing.')
  retry.hidden=!row.uncertain;verify.required=row.uncertain
  const status=document.createElement('small'),submit=document.createElement('button')
  status.setAttribute('role','status')
  if(row.uncertain)status.textContent='Previous delivery unconfirmed. Check before submitting again.'
  submit.className='primary';submit.textContent='Submit public note'
  form.append(label,confirm,retry,status,submit)
  details.append(summary,form)
  form.onsubmit=async e=>{
   e.preventDefault()
   if(sending||navigating||editLock||!check.checked)return
   if(!note.value.trim()){status.textContent='Describe the change first.';return}
   sending=true;updateReports()
   message.textContent=''
   status.textContent='Sending to OpenStreetMap…'
   note.disabled=check.disabled=verify.disabled=true
   try{
    const result=await api('map-changes',{action:'submit',id:row.id,text:note.value,confirmed:true,retry:verify.checked})
    details.remove()
    reportCount=list.childElementCount
    message.textContent='Submitted OpenStreetMap note #'+result.note+'. Your local correction is still in place.'
   }catch(e){
    status.textContent=e.message
    check.checked=verify.checked=false
    if(e.message.includes('confirm delivery')){retry.hidden=false;verify.required=true}
   }finally{
    sending=false
    note.disabled=check.disabled=verify.disabled=false
    updateReports()
   }
  }
  return details
 }
 reportButton.onclick=async()=>{
  if(sending)return
  if(navigating)return beginCrossing()
  review.showModal()
  message.textContent='Loading changes…'
  list.replaceChildren()
  try{
   const rows=await api('map-changes',{})
   if(!review.open)return
   reportCount=rows.length
   list.replaceChildren(...rows.map(reportItem))
   message.textContent=rows.length?'':'No pending changes.'
   updateReports()
  }catch(e){message.textContent=e.message}
 }
 const crossingBar=document.createElement('div')
 crossingBar.id='crosswalkBar'
 crossingBar.hidden=true
 crossingBar.innerHTML=`<span role="status" id="crosswalkHelp"></span>
  <button id="undoCurb">Undo</button><button id="cancelCrosswalk">Cancel</button>
  <button class="primary" id="saveCrosswalk">Save crosswalk</button>`
 c.parentElement.append(crossingBar)
 let removingCrosswalk=false
 const crossingHelp=$('crosswalkHelp'),saveCrossing=$('saveCrosswalk')
 function updateCrossing(){
  const ready=crossingDraft.length===2
  const meters=ready&&leg(...crossingDraft).meters
  saveCrossing.disabled=!streetScale()||!ready||meters<2||meters>150
  saveCrossing.textContent=removingCrosswalk?'Remove crosswalk':'Save crosswalk'
  $('undoCurb').hidden=removingCrosswalk||!crossingDraft.length
  crossingHelp.textContent=removingCrosswalk?'Remove the local crossing marked A to B?':
   !streetScale()?'Zoom in to street level to mark a crossing.':
   !crossingDraft.length?'Click the first curb of the crosswalk.':
   !ready?'Click the opposite curb.':saveCrossing.disabled?'Choose curbs between 2 and 150 meters apart.':
   'A to B · '+measure(meters)+' · Shown in Walk mode'
  paint()
 }
 function beginCrossing(points=[],remove=false){
  if(editLock||sending)return
  if(editor.open)editor.close()
  if(review.open)review.close()
  removingCrosswalk=remove
  crossingDraft=points
  toggle('crosswalk')
  crossingBar.hidden=false
  updateCrossing()
  c.focus({preventScroll:true})
 }
 $('addCrosswalk').onclick=()=>beginCrossing()
 $('cancelCrosswalk').onclick=()=>toggle(false)
 $('undoCurb').onclick=()=>{crossingDraft.pop();updateCrossing()}
 saveCrossing.onclick=async()=>{
  if(editLock||saveCrossing.disabled||blocking!=='crosswalk')return
  const [point,end]=crossingDraft
  saveCrossing.disabled=true
  try{
   await saveCorrection({action:removingCrosswalk?'removeCrosswalk':'crosswalk',point,end})
   toggle(false)
   await refresh()
  }catch(e){crossingHelp.textContent=e.message;saveCrossing.disabled=false}
 }
 $('closeChanges').onclick=()=>review.close()
 editor.onclose=()=>{if(!editor.open)editVersion++}
 async function editMap(point,radius){
  if(editor.open||blocking)return
  if(editLock)return showHint(editLock,W/2,H/2)
  const version=++editVersion
  const status=$('editStatus'),save=$('saveEdit'),reset=$('resetEdit'),choices=$('editChoices')
  const controls=$('controlForm'),street=$('streetForm'),block=$('editBlock'),name=$('editRoadName'),scope=$('editScope')
  choices.hidden=controls.hidden=street.hidden=save.hidden=reset.hidden=true
  save.disabled=reset.disabled=false
  $('editWhere').textContent=coords(point)
  status.textContent='Finding nearby roads…'
  editor.showModal()
  if(!streetScale()){status.textContent='Zoom in to street level and right-click again.';return}
  const target={point,radius}
  let details
  try{details=await api('map-corrections',target)}
  catch(e){if(version===editVersion)status.textContent=e.message;return}
  if(version!==editVersion||!editor.open)return
  const {junction,blocks,crosswalk}=details
  $('editCrosswalk').onclick=()=>beginCrossing([point])
  $('removeCrosswalk').hidden=!crosswalk
  $('removeCrosswalk').onclick=()=>beginCrossing(crosswalk,true)
  const arms=junction?.arms||[]
  const local='Corrections stay on this device through map updates.'
  if(junction)$('editWhere').textContent=[...new Set(arms.map(a=>a.name||'Unnamed road'))].join(' × ')
  const fields=arms.map(a=>{
   const label=document.createElement('label'),title=document.createElement('strong'),info=document.createElement('small')
   title.textContent=a.travel+' · '+(a.name||'Unnamed road')
   info.textContent='Coming from the '+a.from
   const select=document.createElement('select')
   select.add(new Option('Map default',''));select.add(new Option('Stop sign','stop'));select.add(new Option('Traffic light','light'))
   select.value=a.kind||''
   label.append(title,info,select)
   return label
  })
  $('editArms').replaceChildren(...fields)
  const selects=fields.map(label=>label.querySelector('select'))
  for(const b of $('allControls').children)b.onclick=()=>selects.forEach(s=>s.value=b.dataset.kind)
  block.replaceChildren(...blocks.map(b=>new Option((b.saved||b.name||'Unnamed road')+' · toward '+b.toward.toLowerCase(),b.key)))
  scope.value='block'
  function chooseBlock(){
   const b=blocks[block.selectedIndex]
   name.value=b.saved??b.name
   reset.hidden=b.saved===undefined
   scope.onchange=()=>{
    $('scopeInfo').textContent=scope.value==='block'?'Only the selected block changes.':b.name?
     'Applies to connected sections with the same original name, replacing any block edits.':
     'Follows the unnamed road through clear continuations only.'
   }
   scope.onchange()
  }
  block.onchange=chooseBlock
  function form(isStreet){
   controls.hidden=isStreet;street.hidden=!isStreet
   save.hidden=false
   $('editStreet').setAttribute('aria-pressed',String(isStreet))
   $('editControl').setAttribute('aria-pressed',String(!isStreet))
   if(isStreet)chooseBlock()
   else reset.hidden=!arms.some(a=>a.kind)
   status.textContent=isStreet?'Updates map labels and newly planned directions. Address search stays unchanged.':local
  }
  choices.hidden=false
  $('editControl').disabled=!junction
  $('editStreet').disabled=!blocks.length
  $('editStreet').onclick=()=>form(true)
  $('editControl').onclick=()=>form(false)
  if(!junction&&!blocks.length){
   status.textContent='Add a crossing from this curb, or right-click closer to a road for other edits.'
   return
  }
  form(!junction)
  async function submit(remove){
   if(editLock||!editor.open||version!==editVersion)return
   const isStreet=!street.hidden
   if(isStreet&&!remove&&!name.value.trim()){status.textContent='Enter a street name.';name.focus();return}
   const body=isStreet?{action:'street',key:block.value,scope:scope.value,name:remove?'':name.value.trim()}:
    {action:'controls',kinds:selects.map(s=>remove?null:s.value||null)}
   save.disabled=reset.disabled=true
   try{
    await saveCorrection({...target,...body})
    if(version===editVersion)editor.close()
    refresh()
   }catch(e){if(version===editVersion){status.textContent=e.message;save.disabled=reset.disabled=false}}
  }
  save.onclick=()=>submit(false)
  reset.onclick=()=>submit(true)
 }

 c.oncontextmenu=e=>e.preventDefault()
 let secondary=false
 const arrows={ArrowLeft:[.25,0],ArrowRight:[-.25,0],ArrowUp:[0,.25],ArrowDown:[0,-.25]}
 window.addEventListener('keydown',e=>{
  if(editor.open||placePicker.open||placeEditor.open||review.open||$('routeSheet').open)return
  if(e.key==='Escape'&&blocking==='viaMap'&&fullMap()){e.preventDefault();openRouteSheet(true);return}
  if(e.key==='Escape'&&blocking==='crosswalk'){e.preventDefault();toggle(false);return}
  if(e.key==='Escape'&&(pinDrag||routeHold)){e.preventDefault();hideHint();cancelPin();return}
  if(e.key==='Escape'&&fullMap()){
   e.preventDefault();hideHint();cancelPin();leaveFullMap();return
  }
  if($('atlas').hidden||e.target.closest('input,textarea,select')||e.target.closest('button')&&!c.matches(':hover')||e.metaKey||e.ctrlKey)return
  if(e.key==='Escape'){closeBuilding();hideHint();cancelPin();return}
  if(e.code==='Space'){e.preventDefault();if(!drag){hideHint();space=true;c.style.cursor='grab'}return}
  if(e.target!==c||drag)return
  if(arrows[e.key]){
   firstFix=following=false;const [dx,dy]=arrows[e.key];anchor(center,W*(.5+dx),H*(.5+dy))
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
 function clearHold(){
  clearTimeout(routeHold);routeHold=null
 }
 function cancelPin(){
  if(!pinDrag&&!routeHold)return
  clearHold()
  drag=pinDrag=null
  cursor();paint()
 }
 function pinAt(point){
  if(blocking||space||addressPins.length||selected.some((s,i)=>$('place'+i).value!==s))return null
  const pin=routePinAt(stops,pinPosition,point)
  if(pin||!trip)return pin
  if(lineView?.route!==trip||lineView.center!==center||lineView.span!==span||lineView.angle!==angle||lineView.W!==W||lineView.H!==H){
   lineView={route:trip,center,span,angle,W,H,pick:routeLinePicker(trip,xy,W,H)}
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
  describePin(point)
  if(planned&&stops.length>=2)go({keepView:true})
 }
 c.onpointerleave=()=>{hideHint();shownHints.clear()}
 c.onpointerdown=e=>{
  if(drag)return
  hideHint();closeBuilding()
  c.focus({preventScroll:true})
  pointer=e.pointerId
  drag=screen(e);moved=false
  secondary=e.button===2||e.ctrlKey&&e.button===0
  forced=space||secondary||e.button===1||e.shiftKey
  panStart=unproject(...drag)
  pinDrag=forced||placeLabelAt(...drag)?null:pinAt(drag)
  // Starting a pan on the route is common. Only arm insertion after a
  // stationary hold, and never re-arm once the pointer begins panning.
  if(pinDrag?.route){
   const hit=pinDrag
   pinDrag=null
   if(stops.length<10)routeHold=setTimeout(()=>{
    routeHold=null
    if(!drag||moved||hit.route!==trip||blocking)return
    pinDrag=hit
    c.style.cursor='copy'
    showHint(mapHintText('line',stops.length,true),W/2,drag[1]>H*.75?0:H)
   },400)
  }else if(pinDrag&&e.pointerType!=='touch'){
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
    c.style.cursor=hit?.route?'grab':hit?'move':hovered||markerAt(...point)?'pointer':'grab'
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
   clearHold();firstFix=following=false;moved=true;c.style.cursor='grabbing';anchor(panStart,...point);return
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
  clearHold()
  if(pinDrag)return cancelPin()
  if(blocking==="photo")forgetPhoto()
  if(!forced&&shape()!=='polygon')preview=null
  drag=null;cursor();paint()
 }
 c.onpointerup=e=>{
  if(!drag||pointer!==e.pointerId)return
  clearHold()
  const [x,y]=screen(e),dx=drag[0]-x,dy=drag[1]-y;drag=null;cursor()
  if(secondary&&!moved&&!blocking&&Math.hypot(dx,dy)<6){
   const radius=Math.min(35,Math.max(6,leg(panStart,unproject(x+20,y)).meters))
   return editMap(panStart,radius)
  }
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
  if(blocking==='crosswalk'){
   if(!removingCrosswalk&&streetScale()&&crossingDraft.length<2)crossingDraft.push(unproject(x,y))
   updateCrossing()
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
   const place=!blocking&&!addressPins.length&&markerAt(x,y)
   if(place)return !place.field&&place.source!=='Overture'&&!editLock&&placeLabelAt(x,y)?renamePlace(place):inspectPlace(place)
   card.hidden=true
   const building=buildingAt(x,y)
   if(building)return inspectBuilding(building,unproject(x,y))
   if(!blocking&&(trip||routes.busy()))return
   const p=unproject(x,y);add(p);describePin(p)
  }

 }
 const tripDialog=$('tripDialog')
 function snapshot(){
  return {version:3,stops,avoid,boxes,...selectedPrefs,preferEasyParking:$('easyParking').checked,avoid4wd:$('avoid4wd').checked,mode:$('travel').value,
   places:stops.map((p,i)=>({rerouteOrigin:i===0&&rerouteOrigins.has(p)||undefined,landPin:landPins.has(p)||undefined,label:gpsStarts.has(p)?'GPS pin · '+coords(p):labels.get(p),
    nickname:nicknames.get(p),business:businesses.get(p)?.business,streetLine:addresses.get(p)}))}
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
    if(i===0&&item?.rerouteOrigin===true)rerouteOrigins.add(p)
    if(typeof item?.label==='string'){
     labels.set(p,item.label)
     // Also recognize land pins saved by the first preview.
     if(item.landPin===true||/ · Map pin · (Reported open|Restricted|Closed|Access unknown)$/.test(item.label))landPins.add(p)
    }
    if(typeof item?.nickname==='string'&&item.nickname.trim())nicknames.set(p,item.nickname.trim().slice(0,60))
    if(typeof item?.business==='string')businesses.set(p,{business:item.business,streetLine:typeof item.streetLine==='string'?item.streetLine:''})
    if(typeof item?.streetLine==='string')addresses.set(p,item.streetLine)
   })
   if(d.preferEasyParking!==undefined)$('easyParking').checked=d.preferEasyParking===true
   if(d.avoid4wd!==undefined)$('avoid4wd').checked=d.avoid4wd===true
   selectedPrefs.drivePreference=d.drivePreference??'balanced'
   selectedPrefs.walkPreference=d.walkPreference??'standard'
   selectedPrefs.bikePreference=d.bikePreference??(d.mode==='bicycle'?'quiet':'direct')
   stops=d.stops;avoid=d.avoid;boxes=areas;$('travel').value=d.mode;toOnly=false;change();toggle(false);sync();fit()
   resetNearby()
 }
 window.addEventListener('pagehide',()=>{
  keepDisplayAwake(false)
  if(trip?.voiceId!=null)fetch('/voice',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'discard',id:trip.voiceId}),keepalive:true}).catch(()=>{})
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
  const name=p=>stopLabel(p)||coords(p)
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
 const viewport=c.parentElement,fullscreen=$('mapFullscreen')
 const fullMap=()=>document.fullscreenElement===viewport||viewport.classList.contains('mapExpanded')
 let sheetMode='auto'
 function selectSheetMode(mode){
  sheetMode=mode
  for(const b of $('sheetModes').children)b.setAttribute('aria-pressed',String(b.dataset.sheetMode===mode))
 }
 for(const b of $('sheetModes').children)b.onclick=()=>selectSheetMode(b.dataset.sheetMode)
 function planningMode(){
  if($('routeSheet').open){
   $('travel').value=sheetMode
   syncMode()
  }
  return $('travel').value
 }
 const sheet=$('routeSheet'),shortcuts=$('routeShortcuts'),sheetFields=$('sheetFields')
 const keyboard=$('routeKeyboard'),sheetNotice=$('sheetNotice')
 function closeRouteSheet(){
  if(!sheet.open)return
  pendingShortcut=null
  sheet.close()
  dismissChoices()
  $('distance').before($('routeEditor'))
  $('saved').after($('savePlace'))
 }
 function sheetView(edit){
  pendingShortcut=null
  shortcuts.hidden=edit
  sheetFields.hidden=!edit
  $('routeSheetTitle').textContent=edit?'Plan a route':'Where to?'
  const action=edit?'Saved places':'Enter a route'
  keyboard.innerHTML=icon(edit?'bookmark':'keyboard')
  keyboard.title=action
  keyboard.setAttribute('aria-label',action)
  sheetNotice.textContent=''
  if(edit){
   // Move the actual planner so search, stop order and preferences stay in sync.
   sheetFields.append($('routeEditor'))
   viewport.append($('savePlace'))
   const input=$('place1')
   input.focus();input.select()
  }
 }
 function resumeShortcut(){
  if(!pendingShortcut||!sheet.open||shortcuts.hidden)return
  const item=pendingShortcut
  if(!markerPoint()){
   sheetNotice.textContent='Waiting for GPS. Routing to '+item.name+' will start automatically. Close to cancel.'
   return
  }
  if(zoneBusy||!zonesReady||savingNavigation){
   sheetNotice.textContent='Waiting for navigation settings to route to '+item.name+'…'
   return
  }
  pendingShortcut=null
  if(blocking==='blockArea'){sheetNotice.textContent='Finish or cancel the blocked area before routing.';return}
  routeToDestination(item)
 }
 function routeToDestination(item){
  // toggle() repaints immediately. Retire the previous route before any
  // redraw can pair its matched road points with the new itinerary.
  const destination=[item.lat,item.lon]
  labels.set(destination,item.name)
  businesses.set(destination,{business:item.name,streetLine:item.address})
  if(item.address)addresses.set(destination,item.address)
  stops=[destination];toOnly=true
  $('waypoint').hidden=true
  $('addStop').setAttribute('aria-expanded','false')
  change();sync()
  return go()
 }
 async function openRouteSheet(edit=false){
  if(blocking==='viaMap')toggle(false)
  hideHint()
  shortcuts.textContent='Loading saved places…'
  if(!edit)selectSheetMode('auto')
  sheetView(edit)
  sheet.showModal()
  try{
   const items=await api('favorites',{})
   if(!sheet.open)return
   const pinned=items.filter(item=>item.shortcut)
   shortcuts.replaceChildren()
   if(!pinned.length){
    shortcuts.textContent='Choose up to two shortcuts in Navigation → Saved places, or tap the keyboard to enter a route.'
    return
   }
   for(const item of pinned){
    const b=document.createElement('button')
    b.innerHTML=icon('bookmark')+'<span><strong></strong><small></small></span>'+icon('route')
    b.querySelector('strong').textContent=item.name
    b.querySelector('small').textContent=item.address||coords([item.lat,item.lon])
    b.setAttribute('aria-label','Route to '+item.name+' from My Location')
    b.onclick=()=>{pendingShortcut=item;resumeShortcut()}
    shortcuts.append(b)
   }
  }catch(e){shortcuts.textContent='Unable to load saved places. '+e.message}
 }
 $('openRouteSheet').onclick=()=>openRouteSheet()
 $('closeRouteSheet').onclick=closeRouteSheet
 sheet.oncancel=e=>{e.preventDefault();closeRouteSheet()}
 sheet.onclick=e=>{
  if(e.target!==sheet)return
  const rect=sheet.getBoundingClientRect()
  if(e.clientX<rect.left||e.clientX>rect.right||e.clientY<rect.top||e.clientY>rect.bottom)closeRouteSheet()
 }
 keyboard.onclick=()=>sheetView(sheetFields.hidden)
 const layerbar=$('placeToggle').parentElement
 const layerButtons=layerIds.map(id=>{
  const input=$(id),button=document.createElement('button')
  button.type='button'
  button.title=input.parentElement.textContent.trim()
  button.setAttribute('aria-label',button.title)
  button.innerHTML=icon(id)
  button.onclick=()=>input.click()
  input.addEventListener('change',syncLayerButtons)
  $('quickLayers').append(button)
  return button
 })
 const voiceLabels=Object.fromEntries(checks.map(input=>[input.value,categories[input.value][1]]))
 layerIds.forEach((id,i)=>voiceLabels[id]=layerButtons[i].title)
 $('commandPlaces').textContent=checks.map(input=>voiceLabels[input.value]).join(' · ')
 $('commandLayers').textContent=layerIds.map(id=>voiceLabels[id]).join(' · ')
 showVoice.searchOptions=(mode=sheet.open?sheetMode:$('travel').value)=>({
  ...selectedPrefs,mode:mode==='direct'?'auto':mode,avoid4wd:$('avoid4wd').checked,avoid,boxes
 })
 showVoice.timeLabel=(mode=showVoice.searchOptions().mode)=>({auto:'driving',pedestrian:'walking',bicycle:'cycling'})[mode]
 const voiceRequest=(key,body)=>api(key,key==='map-destination'?{...body,...showVoice.searchOptions(body.mode)}:body)
 mountMapVoice(window.dictation,voiceLabels,mapWake,voiceRequest,({id,show,clear,gasStop,atmStop,view,destination,mode})=>{
  if(destination){
   if(!markerPoint())return 'Waiting for GPS. Try again after a fix.'
   if(sheet.open||blocking||drag||routes.busy()||zoneBusy||!zonesReady||savingNavigation)return 'Finish the current action first'
   if(trip&&!trip.arrived)return 'End the current route first'
   if((!trip&&stops.length)||selected.some((s,i)=>$('place'+i).value!==s))return 'Clear the current route draft first'
   $('travel').value=mode||showVoice.searchOptions().mode
   return routeToDestination(destination).then(()=>trip?'Routing to '+destination.name:$('distance').textContent||'Route unavailable')
  }
  if(id==='speedometer'){
   if(show&&!fullMap())return 'Open full screen to show the speedometer'
   toggleSpeed(show)
   return show?'Speedometer on':'Speedometer off'
  }
  if(view==='zoom in'||view==='zoom out'){
   const before=span
   $(view==='zoom in'?'plus':'minus').click()
   if(before===span)return drag?'Finish moving the map':'Zoom limit reached'
   return view==='zoom in'?'Zoomed in':'Zoomed out'
  }
  if(view==='recenter'){
   if(!markerPoint())return 'Waiting for GPS'
   centerGPS()
   return 'Map recentered'
  }
  if(view==='north'||view==='course'){
   setOrientation(view)
   return view==='north'?'North up':'Direction up'
  }
  if(gasStop||atmStop){
   const label=atmStop?'ATM stop':'Gas stop'
   if(!canAddNearbyStop())return label+' unavailable'
   addNearbyStop(atmStop?'atm':'fuel')
   return label+' requested'
  }
  if(clear){
   for(const input of checks)input.checked=false
   resetPlaces()
   return 'Places cleared'
  }
  const input=checks.find(item=>item.value===id)||$(id)
  if(input.checked!==show){
   input.checked=show
   input.dispatchEvent(new Event('change',{bubbles:true}))
  }
  return voiceLabels[id]+(input.checked?' on':' off')
 },()=>({origin:markerPoint(),hasRoute:!!trip&&!trip.arrived,mode:showVoice.searchOptions().mode}))
 function syncLayerButtons(){
  // Near infrared also enables aerial imagery. Read all switches after a change.
  layerButtons.forEach((button,i)=>button.setAttribute('aria-pressed',String($(layerIds[i]).checked)))
 }
 function syncFullscreen(){
  const active=fullMap()
  if(!active)closeRouteSheet()
  syncLayerButtons()
  syncProfile()
  $('baseMapLegend').hidden=active
  speedSign.disabled=!active
  toggleSpeed(active&&showSpeed)
  // Move the existing controls so category selections survive both fullscreen modes.
  if(placePicker.open)placePicker.close()
  if(active){
   $('quickLayers').append($('placeToggle'),status)
   $('placeCancel').before($('placeClear'))
   placePicker.append(filters)
  }else{
   filters.prepend($('placeClear'))
   layerbar.append($('placeToggle'),status)
   layerbar.after(filters)
  }
  updatePlaceToggle()
  filters.hidden=true
  $('placeToggle').setAttribute('aria-expanded','false')
  fullscreen.innerHTML=icon(active?'shrink':'expand')
  fullscreen.title=active?'Exit full screen (Esc)':'Enter full screen'
  fullscreen.setAttribute('aria-label',fullscreen.title)
  resizeMap()
  c.focus({preventScroll:true})
 }
 function leaveFullMap(){
  if(document.fullscreenElement===viewport)return document.exitFullscreen()
  viewport.classList.remove('mapExpanded')
  syncFullscreen()
 }
 fullscreen.onclick=async()=>{
  if(fullMap())return leaveFullMap()
  hideHint()
  try{await viewport.requestFullscreen()}
  catch{
   viewport.classList.add('mapExpanded')
   syncFullscreen()
  }
 }
 document.addEventListener('fullscreenchange',syncFullscreen)
 function resizeMap(){
  if($('atlas').hidden||!viewport.clientWidth||matchMedia('print').matches)return
  const top=viewport.getBoundingClientRect().top+window.scrollY
  const height=fullMap()?viewport.clientHeight:Math.max(340,Math.floor(window.innerHeight-top-55))
  layoutLayers()
  const cssHeight=height+'px'
  if(viewport.style.getPropertyValue('--mapHeight')!==cssHeight)viewport.style.setProperty('--mapHeight',cssHeight)
  // Use a uniform drawing scale on both axes, with a bounded backing store.
  const scale=Math.min(1.55,3200/viewport.clientWidth,2400/height)
  const width=Math.round(viewport.clientWidth*scale),rows=Math.round(height*scale)
  if(width===W&&rows===H&&!startGuidanceView)return
  if(drag){
   if(!forced&&blocking==='blockArea'&&shape()!=='polygon')preview=null
   clearHold();drag=pinDrag=null;cursor()
  }
  const prior=W
  W=c.width=width;H=c.height=rows
  if(tracking&&following&&orientation==='north')orientCamera(0,northUpOffset(travelDirection,H/W))
  if(startGuidanceView&&tracking&&following){
   initialSize=false
   updateCamera(markerPoint(),false)
  }else if(initialSize){
   initialSize=false
   if(photoBusy&&photoBox)showDownload({box:photoBox,name:$('photoName').value})
   else if(trip||stops.length)fit()
   else if(following&&markerPoint())updateCamera(markerPoint(),false)
   else span=Math.min(150,Math.max(span,area.span*.5*W/H))
  }else span=Math.max(.004,Math.min(150,span*W/prior))
  placeCamera()
  // Start filling the exposed edges now, even if GPS hasn't moved.
  if(cameraActive())loadLayers()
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
  lastNearbyMode=$('travel').value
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
    const {species,radius}=found
    let results=found.results
    if($('travel').value!=='direct'&&results.length){
     nearStatus.textContent='Comparing '+showVoice.timeLabel()+' times to mapped crossings…'
     const candidates=[]
     for(const parcel of results){
      const entries=await crossingOptions(parcel.rings,origin,()=>id===nearRev)
      for(const entry of entries)candidates.push({...entry,parcel})
     }
     const ranked=await rankCrossings(origin,candidates)
     if(id!==nearRev)return
     const best=new Map()
     for(const row of ranked)if(!best.has(row.parcel))best.set(row.parcel,{...row.parcel,travelSeconds:row.travelSeconds,travelMeters:row.travelMeters})
     results=[...best.values(),...results.filter(r=>!best.has(r))]
    }
    nearQuery.value=species?'Public land · '+species:'Public land'
    const area=species?' in the 2001 '+species.toLowerCase()+' range':''
    nearStatus.textContent=(results.length?'Land reported open':'No land reported open')+area+' within '+measure(radius)+' of '+where+'. '+($('travel').value!=='direct'?'Estimated '+showVoice.timeLabel()+' times to mapped crossings. ':'Straight-line distances. ')+(species?'The map cannot confirm sightings or hunting permission. ':'Check access before visiting. ')+(results.length?'Select a result to route to the closest estimated entry.':'')
    nearPins=results.map(r=>r.point)
    for(const [i,r] of results.entries()){
     button(nearResults,String.fromCharCode(65+i)+' · '+r.name+' · '+(r.travelSeconds!=null?travelLabel(r):measure(r.meters)+' straight line'),()=>{
      const pin=[...r.point]
      pendingEntries.set(pin,r)
      selectNearby(pin,r.name+' · Closest entry requested')
      routeToLand(null,r.name,'Reported open',r.rings)
     })
    }
    if(results.length){
     pauseFollow();center=[...results[0].point];span=.18;refresh()
    }
    return
   }
   const {results,partial}=await api('nearby',{q,origin,...showVoice.searchOptions()})
   if(id!==nearRev)return
   nearStatus.textContent=(partial?'Partial coverage. ':'')+(results.length?'Possible matches':'No close matches')+' within '+measure(40000)+' of '+where+'. Ranked by estimated '+showVoice.timeLabel()+' time. Services and stock unverified.'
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
    line.textContent=[atmStatus(r),r.streetLine,travelLabel(r)].filter(Boolean).join('\n')
    result.append(title,line)
    nearResults.append(result)
    result.onclick=()=>selectNearby([r.lat,r.lon],r.name,r)
   }
  }catch(err){if(id===nearRev)nearStatus.textContent=err.message}
  finally{nearForm.querySelector('button').disabled=false}
 }
 function streetScale(){return span*1200/W<=.08}
 showVoice.translationCursor=()=>{
  const cursor={voiceId:trip?.voiceId,routeRevision:trip?.revision,after:trip?.translated||0}
  if(trip&&!trip.direct&&!$('atlas').hidden&&streetScale()){
   const [[s,w],[n,e]]=viewportBounds()
   cursor.signalBox=[w,s,e,n]
  }
  return cursor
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
 // The receiver can finish a route between the last UI poll and desktop quit.
 showVoice.checkArrival=async()=>{
  const id=trip?.voiceId
  if(id==null||trip.arrived)return
  const state=await api('voice',{action:'status',id})
  if(trip?.voiceId===state.id&&state.arrived)trip.arrived=true
 }
 // Keep the completed route on the map and available for explicit saves.
 // Only the automatic session drops its pins. Preserve new text drafts.
 showVoice.snapshot=()=>({...snapshot(),orientation,toOnly,center,span,planned:!!trip||routes.busy(),
  ...(trip?.arrived?{planned:false,stops:[],places:[],toOnly:false}:{}),
  fields:routeDrafts(selected,selected.map((s,i)=>$('place'+i).value)),via:!$('waypoint').hidden,
  nearby:nearQuery.value,origin:$('nearOrigin').value,nearOpen:$('nearPanel').open,
  collapsed:layout.classList.contains('collapsed'),opacity:$('opacity').value,decl:$('decl').value,
  placeTypes:selectedTypes(),layers:layerIds.filter(id=>$(id).checked)})
 showVoice.restore=async d=>{
  await zonesLoaded
  orientation=d.orientation==='course'?'course':'north'
  syncCompass()
  restoreTrip(d)
  toOnly=!!d.toOnly&&stops.length===1
  firstFix=!stops.length
  renderStops();sync()
  if(d.via&&$('waypoint').hidden)$('addStop').click()
  if(d.collapsed!==layout.classList.contains('collapsed'))controls.click()
  for(const input of checks)input.checked=Array.isArray(d.placeTypes)&&d.placeTypes.includes(input.value)
  resetPlaces()
  for(const id of layerIds)$(id).checked=d.layers.includes(id)
  syncLayerButtons()
  if($('wildlife').checked)$('wildlife').onchange()
  else $('publicLand').onchange()
  $('opacity').value=d.opacity;$('decl').value=d.decl
  nearQuery.value=d.nearby||'';$('nearOrigin').value=d.origin;$('nearPanel').open=d.nearOpen
  const {fields,plan}=resumeFields(d,selected)
  fields.forEach((v,i)=>{
   $('place'+i).value=v
   if(v!==selected[i])$('street'+i).hidden=true
  })
  updateActions()
  if(plan)await go()
  if(firstFix&&markerPoint()&&!trip){centerGPS();firstFix=false}
  else if(!tracking&&Array.isArray(d.center)&&d.center.length===2&&d.center.every(Number.isFinite)&&d.span>0){
   center=d.center;span=d.span;refresh()
  }
 }
 return showVoice
}
