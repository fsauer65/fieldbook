import {createHash} from 'node:crypto'
import {mkdirSync,readFileSync,renameSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {leg,hitsArea} from './public/route.js'

const compass=['North','Northeast','East','Southeast','South','Southwest','West','Northwest']
const direction=b=>compass[Math.round(b/45)%8]
const angle=(a,b)=>Math.abs((a-b+540)%360-180)
const valid=p=>Array.isArray(p)&&p.length===2&&p.every(Number.isFinite)&&Math.abs(p[0])<=90&&Math.abs(p[1])<=180
function validCrosswalk(path){
 if(!Array.isArray(path)||path.length!==2||!path.every(valid))return false
 const {meters}=leg(...path)
 return meters>=2&&meters<=150
}
const reverse=([x,y])=>[y,x]
const near=(a,b,r)=>Math.abs(a[0]-b[0])<r/110000&&leg(a,b).meters<=r

// Only shared vertices are intersections. A crossing in the rendered image
// may be an overpass. Bearings describe travel INTO the intersection.
export function inspectRoads(roads,point,radius){
 const vertices=new Map()
 let nearest=radius,selected
 for(const [,name,path,id] of roads){
  for(let i=0;i<path.length;i++){
   const key=path[i].join(',')
   if(!vertices.has(key))vertices.set(key,new Map())
   const arms=vertices.get(key)
   for(const j of [i-1,i+1]){
    if(!path[j]||path[j].join(',')===key)continue
    const {bearing}=leg(reverse(path[j]),reverse(path[i]))
    arms.set(path[j].join(','),{id,name,bearing,index:Math.min(i,j)})
   }
   if(arms.size>=3){
    const distance=leg(point,reverse(path[i])).meters
    if(distance<=nearest){nearest=distance;selected={point:reverse(path[i]),arms}}
   }
  }
 }
 const junction=selected&&{point:selected.point,arms:[...selected.arms.values()].sort((a,b)=>a.bearing-b.bearing)
  .map(arm=>({...arm,travel:direction(arm.bearing)+'bound',from:direction((arm.bearing+180)%360).toLowerCase()}))}
 return {junction,vertices}
}

// Match the nearest route vertex on each pass separately, even on a loop.
// Never infer a stop from the direction of the outgoing road.
export function matchingControls(path,controls){
 const matches=new Map()
 for(const {point,arms} of controls){
  for(let i=1;i<path.length;i++){
   if(!near(path[i],point,9))continue
   const d=leg(path[i],point).meters
   if(leg(path[i-1],point).meters<=d||path[i+1]&&leg(path[i+1],point).meters<d)continue
   let j=i-1
   while(j>0&&near(path[j],path[i],3))j--
   const {bearing,meters}=leg(path[j],path[i])
   if(meters<1)continue
   const closest=arms.reduce((a,b)=>angle(a.bearing,bearing)<angle(b.bearing,bearing)?a:b)
   if(angle(closest.bearing,bearing)<35&&closest.kind)matches.set(i,closest.kind)
  }
 }
 return matches
}

function attachControls(route,getControls){
 const {path,trafficSignals,stopSigns,signalsBetween,stopsBetween}=route
 if(!trafficSignals)return
 let previous,matches
 function merge(values,kind,first,last){
  const controls=getControls()
  if(previous!==controls){matches=matchingControls(path,controls);previous=controls}
  if(!matches.size)return values
  const combined=new Set((values||[]).filter(i=>!matches.has(i)))
  for(const [i,type] of matches)if(i>first&&i<=last&&kind===type)combined.add(i)
  return [...combined].sort((a,b)=>a-b)
 }
 route.trafficSignals=box=>merge(trafficSignals(box),'light',-1,path.length)
 route.stopSigns=box=>merge(stopSigns(box),'stop',-1,path.length)
 route.signalsBetween=(a,b)=>merge(signalsBetween(a,b),'light',a,b)
 route.stopsBetween=(a,b)=>merge(stopsBetween(a,b),'stop',a,b)
}

// Map geometry is [longitude, latitude]. Measure against the segment rather
// than the nearest vertex so long, straight blocks are also selectable.
function distanceTo(point,a,b){
 const scale=Math.cos(point[0]*Math.PI/180)
 const x=(point[1]-a[0])*scale,y=point[0]-a[1],dx=(b[0]-a[0])*scale,dy=b[1]-a[1]
 const t=Math.max(0,Math.min(1,(x*dx+y*dy)/(dx*dx+dy*dy||1)))
 return 111200*Math.hypot(x-t*dx,y-t*dy)
}
function blocksAt(roads,vertices,point,radius,edits){
 const blocks=[]
 for(const [,name,path,id] of roads){
  if(!Number.isSafeInteger(id))continue
  let start=0,distance=Infinity
  for(let i=1;i<path.length;i++){
   distance=Math.min(distance,distanceTo(point,path[i-1],path[i]))
   if(i<path.length-1&&vertices.get(path[i].join(',')).size<3)continue
   if(distance<=radius){
    const key=[id,path[start],path[i]].join(':')
    const saved=edits.find(e=>e.key===key)||edits.find(e=>e.whole&&e.id===id)
    const segment=path.slice(start,i+1)
    const end=distanceTo(point,path[start],path[start])<distanceTo(point,path[i],path[i])?i:start
    const toward=direction(leg(point,reverse(path[end])).bearing)
    blocks.push({key,id,start,end:i,name:name||'',saved:saved?.name,toward,distance,path:segment})
   }
   start=i;distance=Infinity
  }
 }
 return blocks.sort((a,b)=>a.distance-b.distance)
}
// Follow shared way endpoints only. Avoid flooding unnamed networks through
// intersections and never match another street just because its name agrees.
function connected(region,seed){
 const found=new Map([[seed[3],seed]]),queue=[seed]
 for(const [,name,path,id] of queue){
  for(const [a,b] of [[path[0],path[1]],[path.at(-1),path.at(-2)]]){
   const [x,y]=a
   const neighbors=region.draw({box:[x-.0001,y-.0001,x+.0001,y+.0001]}).roads
   const next=neighbors.filter(([,other,line,key])=>{
    if(id===key||!Number.isSafeInteger(key)||(other||'')!==(name||''))return false
    const target=line[0].join(',')===a.join(',')?line[1]:line.at(-1).join(',')===a.join(',')?line.at(-2):null
    if(!target)return false
    return name||angle(leg(reverse(b),reverse(a)).bearing,leg(reverse(a),reverse(target)).bearing)<30
   })
   if(!name&&next.length!==1)continue
   for(const road of next){
    if(found.has(road[3]))continue
    if(found.size>=500)throw Error('This street is too long. Choose just this block.')
    found.set(road[3],road);queue.push(road)
   }
  }
 }
 return queue
}

function nameForStep(path,step,edits){
 const a=path[step.shape]
 let i=step.shape+1
 while(i<path.length&&near(a,path[i],2))i++
 if(!path[i])return
 const travel=leg(a,path[i]).bearing
 for(const edit of edits){
  const line=edit.path
  for(let j=1;j<line.length;j++){
   const u=line[j-1],v=line[j]
   if(distanceTo(a,u,v)>5)continue
   const delta=angle(leg(reverse(u),reverse(v)).bearing,travel)
   if(delta>25&&delta<155)continue
   // At an intersection only rename the block the maneuver enters.
   const t=Math.min(1,8/leg(a,path[i]).meters)
   const ahead=a.map((x,k)=>x+t*(path[i][k]-x))
   if(distanceTo(ahead,u,v)<2)return edit
  }
 }
}
function nameSteps(route,edits){
 if(!edits.length)return
 for(const [i,step] of route.steps.entries()){
  if(step.arrival)continue
  const edit=nameForStep(route.path,step,edits)
  if(!edit?.name)continue
  const old=[...step.names,edit.original].filter(Boolean).sort((a,b)=>b.length-a.length).find(n=>step.instruction.includes(n))
  if(old)step.instruction=step.instruction.replace(old,()=>edit.name)
  else if(!step.names.length)step.instruction=step.instruction.replace(/\.$/,'')+' · '+edit.name+'.'
  else continue
  step.names=[edit.name]
  step.paired=undefined
  if(i)route.steps[i-1].paired=undefined
 }
}

// Prefer a stable OSM feature id. Older catalogs only have a location and category.
const validOsm=id=>typeof id==='string'&&/^[nwr]\d{1,20}$/.test(id)
const validType=t=>typeof t==='string'&&/^[a-z]{1,24}$/.test(t)
const validName=s=>typeof s==='string'&&s.length<=100&&!/[\x00-\x1f]/.test(s)
const placeKey=({osm,point,type})=>osm||[...point,type].join(',')

// Reconstruct the queue from the active local overrides, including those
// created before reporting existed. A revision gets its own receipt.
function changes(data){
 const rows=[]
 function add(kind,key,point,summary){
  const id=createHash('sha256').update(JSON.stringify([kind,key,summary])).digest('hex')
  const receipt=data.reports?.[id]
  if(!receipt?.note)rows.push({id,kind,point,summary,uncertain:!!receipt?.attempt})
 }
 for(const item of data.places){
  const subject=item.original?'“'+item.original+'”':'The '+item.type+' place here'
  add('Place name',placeKey(item),item.point,subject+' is now called “'+item.name+'”.')
 }
 for(const {point,arms} of data.controls){
  const lines=arms.filter(a=>a.kind).map(a=>{
   const approach=direction(a.bearing)+'bound traffic'+(a.name?' on '+a.name:'')
   return approach+' faces '+(a.kind==='stop'?'a stop sign.':'a traffic light.')
  })
  if(lines.length)add('Intersection',point,point,lines.join(' '))
 }
 for(const [a,b] of data.crosswalks){
  const center=a.map((v,i)=>(v+b[i])/2)
  const coords=p=>p.map(v=>v.toFixed(6)).join(', ')
  add('Crosswalk',[a,b],center,'A pedestrian crossing connects '+coords(a)+' and '+coords(b)+'.')
 }
 const groups=new Set()
 for(const street of data.streets){
  const key=street.group||street.key||street.id
  if(groups.has(key))continue
  groups.add(key)
  const path=street.path,i=Math.floor((path.length-1)/2)
  const point=reverse(path[i].map((v,j)=>(v+path[i+1][j])/2))
  const subject=street.whole?'This connected street':'This block'
  add(street.whole?'Street name':'Block name',key,point,subject+' is called “'+street.name+'”'+(street.original?' (mapped as “'+street.original+'”).':'.'))
 }
 return rows
}

export async function sendMapNote([lat,lon],text,request=fetch){
 const response=await request('https://api.openstreetmap.org/api/0.6/notes.json',{
  method:'POST',redirect:'error',signal:AbortSignal.timeout(15000),
  headers:{'Content-Type':'application/json','User-Agent':'Fieldbook/1.0'},
  body:JSON.stringify({lat,lon,text})
 })
 if(!response.ok){
  const reason=response.status===403?'Anonymous reports are unavailable here.':response.status===429?'Too many reports. Try again later.':'OpenStreetMap declined the report.'
  throw Object.assign(Error(reason),{rejected:response.status>=400&&response.status<500})
 }
 const id=(await response.json())?.properties?.id
 if(!Number.isSafeInteger(id)||id<1)throw Error('Missing note number.')
 return id
}

export function mapCorrections(dir,region){
 const file=join(dir,'map-corrections.json')
 let data={controls:[],streets:[],places:[],crosswalks:[]},unreadable=false
 try{
  const value=JSON.parse(readFileSync(file,'utf8'))
  if(!value.controls.every(c=>valid(c.point)&&Array.isArray(c.arms)&&c.arms.length&&c.arms.every(a=>Number.isFinite(a.bearing)&&['stop','light',null].includes(a.kind)))||
     !value.streets.every(s=>typeof s.name==='string'&&Array.isArray(s.path)&&s.path.length>1&&s.path.every(p=>Array.isArray(p)&&valid(reverse(p)))))throw Error()
  value.crosswalks??=[]
  if(!value.crosswalks.every(validCrosswalk))throw Error()
  value.places??=[]
  if(!value.places.every(p=>valid(p.point)&&validType(p.type)&&(!p.osm||validOsm(p.osm))&&validName(p.name)))throw Error()
  data=value
 }catch(e){unreadable=e.code!=='ENOENT'}
 const placeNames=new Map(data.places.map(p=>[placeKey(p),p.name]))
 function place(row){
  if(!row||!placeNames.size)return row
  const name=placeNames.get(placeKey({osm:row.osm,point:[row.lat,row.lon],type:row.type}))
  return name?{...row,originalName:row.name||'',name}:row
 }
 function edit({point,radius=18,action='inspect',end,kinds,key,name,scope='block',osm,type,original}){
  if(unreadable)throw Error('Map corrections could not be read. Check the drive.')
  if(!valid(point)||!Number.isFinite(radius)||radius<1||radius>40)throw Error('Invalid map location.')
  if(action==='crosswalk'||action==='removeCrosswalk'){
   if(!validCrosswalk([point,end]))throw Error('Choose two curbs between 2 and 150 meters apart.')
   const remove=action==='removeCrosswalk',tolerance=remove ? .001 : 2
   const matches=([a,b])=>near(a,point,tolerance)&&near(b,end,tolerance)
   const crosswalks=data.crosswalks.filter(path=>!matches(path)&&!matches([path[1],path[0]]))
   if(remove&&crosswalks.length===data.crosswalks.length)throw Error('Crosswalk no longer found. Reopen the map editor.')
   if(!remove)crosswalks.push([point,end])
   return persist({...data,crosswalks})
  }
  if(action==='place'){
   if(!validType(type)||osm!=null&&!validOsm(osm)||!validName(name))throw Error('Check the place and its name.')
   const entry={point,type,osm,original:validName(original)?original:undefined,name:name.trim()},id=placeKey(entry)
   const places=data.places.filter(p=>placeKey(p)!==id)
   if(entry.name)places.push(entry)
   persist({...data,places})
   if(entry.name)placeNames.set(id,entry.name)
   else placeNames.delete(id)
   return {saved:true}
  }
  const [y,x]=point
  const roads=region?.draw({box:[x-.009,y-.009,x+.009,y+.009]})?.roads||[]
  const {junction,vertices}=inspectRoads(roads,point,radius)
  const blocks=blocksAt(roads,vertices,point,radius,data.streets)
  const saved=junction&&data.controls.find(c=>near(c.point,junction.point,6))
  if(junction)for(const arm of junction.arms){
   arm.kind=saved?.arms.find(a=>angle(a.bearing,arm.bearing)<15)?.kind||null
   const block=blocks.find(b=>b.id===arm.id&&arm.index>=b.start&&arm.index<b.end)
   if(block?.saved)arm.name=block.saved
  }
  if(action==='inspect'){
   const distance=path=>distanceTo(point,reverse(path[0]),reverse(path[1]))
   const crosswalk=data.crosswalks.filter(p=>distance(p)<=radius).sort((a,b)=>distance(a)-distance(b))[0]
   return {junction,crosswalk,blocks:blocks.map(({key,name,saved,toward})=>({key,name,saved,toward}))}
  }
  const next={...data}
  if(action==='controls'){
   if(!junction||!Array.isArray(kinds)||kinds.length!==junction.arms.length||!kinds.every(k=>[null,'light','stop'].includes(k)))throw Error('Check the approaches and try again.')
   next.controls=data.controls.filter(c=>c!==saved)
   if(kinds.some(Boolean))next.controls.push({point:junction.point,arms:junction.arms.map(({bearing,name},i)=>({bearing,name,kind:kinds[i]}))})
  }else if(action==='street'){
   const block=blocks.find(b=>b.key===key)
   if(!block||typeof name!=='string'||name.length>100||/[\x00-\x1f]/.test(name))throw Error('Check the selected block and street name.')
   if(scope==='street'){
    const ways=connected(region,roads.find(r=>r[3]===block.id))
    const ids=new Set(ways.map(row=>row[3]))
    next.streets=data.streets.filter(s=>!ids.has(s.id))
    if(name.trim()&&name.trim()!==block.name)for(const [,original,path,id] of ways)
     next.streets.push({whole:true,group:"street:"+Math.min(...ids),id,path,original:original||'',name:name.trim()})
   }else if(scope==='block'){
    next.streets=data.streets.filter(s=>s.key!==key)
    const inherited=next.streets.find(s=>s.whole&&s.id===block.id)
    const label=name.trim()||block.name
    if(label!==(inherited?.name??block.name))next.streets.unshift({key,id:block.id,path:block.path,original:block.name,name:label})
   }else throw Error('Choose a street or a block.')
  }else throw Error('Unknown correction.')
  return persist(next)
 }
 function persist(next){
  mkdirSync(dir,{recursive:true})
  const temp=file+'.'+process.pid
  writeFileSync(temp,JSON.stringify(next),{mode:0o600})
  renameSync(temp,file)
  data=next
  cached=null
  return {saved:true}
 }
 function draw(view,[w,s,e,n]){
  if(e-w>.35)return view
  if(data.crosswalks.length)view.localCrossings=data.crosswalks.filter(([a,b])=>hitsArea(a,b,[[s,w],[n,e]]))
  if(e-w>.2)return view
  view.controls=data.controls.filter(({point:[y,x]})=>x>=w&&x<=e&&y>=s&&y<=n)
  if(!data.streets.length)return view
  const renamed=[]
  view.roads=view.roads.flatMap(row=>{
   const [level,name,path,id]=row
   const edits=data.streets.filter(b=>b.id===id)
   if(!edits.length)return [row]
   const whole=edits.find(b=>b.whole)
   const rows=[]
   const renamedPart=(title,part)=>row.length>4?[level,title,part,null,...row.slice(4)]:[level,title,part]
   const unchanged=part=>whole?renamedPart(whole.name,part):[level,name,part,id,...row.slice(4)]
   let start=0
   for(let i=0;i<path.length-1;i++){
    const block=edits.find(b=>!b.whole&&b.path[0].join(',')===path[i].join(',')&&b.path.at(-1).join(',')===path[i+b.path.length-1]?.join(','))
    if(!block)continue
    if(i>start)rows.push(unchanged(path.slice(start,i+1)))
    start=i+block.path.length-1
    renamed.push(renamedPart(block.name,path.slice(i,start+1)))
    i=start-1
   }
   if(start<path.length-1)rows.push(unchanged(path.slice(start)))
   return rows
  })
  view.roads.unshift(...renamed)
  return view
 }
 // Only credit a path the walking router actually returned. A signal
 // node needs a pedestrian edge. For drawn crossings match both curbs,
 // not a road passing under the middle of the stripes.
 function usesCrossing(path,edges){
  for(let start=0;start<path.length-1;start+=48){
   const part=path.slice(start,start+49),xs=part.map(p=>p[1]),ys=part.map(p=>p[0])
   const box=[Math.min(...xs)-.00005,Math.min(...ys)-.00005,Math.max(...xs)+.00005,Math.max(...ys)+.00005]
   const mapped=region?.crossingPaths?.(box)||[]
   for(const line of mapped){
    if(line.length!==1)continue
    const index=part.findIndex(p=>near(p,line[0],1.5))
    if(index>=0&&edges.some(e=>['footway','sidewalk','path','pedestrian'].includes(e.use)&&
      e.begin_shape_index<=start+index&&e.end_shape_index>=start+index))return true
   }
   for(const line of [...data.crosswalks,...mapped]){
    if(line.length<2)continue
    const a=line[0],b=line.at(-1),mid=a.map((x,i)=>(x+b[i])/2)
    const tolerance=Math.min(3,leg(a,b).meters/4)
    const matches=p=>part.some((q,i)=>i&&distanceTo(p,reverse(part[i-1]),reverse(q))<tolerance)
    if(matches(a)&&matches(b)&&matches(mid))return true
   }
  }
  return false
 }
 function apply(route){
  attachControls(route,()=>data.controls)
  nameSteps(route,data.streets)
  return route
 }
 let submitting=false,cached
 function pending(){
  if(unreadable)throw Error('Map corrections could not be read. Check the drive.')
  return cached??=changes(data)
 }
 async function submit({id,text,confirmed,retry},request){
  if(submitting)throw Error('Another report is being sent.')
  const row=pending().find(item=>item.id===id)
  if(!row)throw Error('This change is no longer pending. Reopen Map changes.')
  if(confirmed!==true||typeof text!=='string'||!text.trim()||text.length>1000)throw Error('Review and confirm the public note first.')
  if(row.uncertain&&retry!==true)throw Error('Check OpenStreetMap for an existing note before retrying.')
  // Write first so a crash after POST cannot cause a silent duplicate.
  const receipt=value=>persist({...data,reports:{...data.reports,[id]:value}})
  receipt({attempt:Date.now()})
  submitting=true
  try{
   const note=await sendMapNote(row.point,text.trim(),request)
   receipt({note})
   return {note}
  }catch(e){
   if(e.rejected||['ENOTFOUND','EAI_AGAIN','ENETUNREACH','ECONNREFUSED','UND_ERR_CONNECT_TIMEOUT'].includes(e.cause?.code)){
    receipt(null)
    throw Error(e.rejected?e.message:'Could not connect to OpenStreetMap. Your change is still saved.')
   }
   throw Error('Could not confirm delivery. Check OpenStreetMap for a duplicate before retrying.')
  }finally{submitting=false}
 }
 return {edit,draw,apply,place,pending,submit,usesCrossing,count:()=>unreadable?0:pending().length}
}
