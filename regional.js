import {profile} from './terrain.js'
import {routerPath} from './runtime-paths.js'
import {area,mapsRoot} from './data-paths.js'
import {DatabaseSync} from 'node:sqlite'
import {existsSync,readFileSync,readdirSync} from 'node:fs'
import {execFile} from 'node:child_process'
import {promisify} from 'node:util'
import {resolve,join,dirname} from 'node:path'
import {leg,checkAreas,outline,hitsArea} from './public/route.js'
const run=promisify(execFile)
export function valid(p){
 return Array.isArray(p)&&p.length===2&&p.every(Number.isFinite)&&Math.abs(p[0])<=90&&Math.abs(p[1])<=180
}
export function decode(line){
 const path=[]
 let i=0,a=0,b=0
 function delta(){
  let value=0,shift=0,c
  do{
   if(i>=line.length||shift>30)throw Error('Invalid geometry')
   c=line.charCodeAt(i++)-63
   value|=(c&31)<<shift
   shift+=5
  }while(c>=32)
  return (value&1)?~(value>>>1):value>>>1
 }
 while(i<line.length){a+=delta();b+=delta();path.push([a/1e6,b/1e6])}
 return path
}
// Only display data may come from an in-progress pack. Routing stays on
// mapsRoot, selected at launch from the published pack or the regional data.
export function incrementalMaps(base,archives,regional,now=Date.now){
 const open=new Map()
 let nextScan=0,states=new Map()
 function refresh(){
  if(now()<nextScan)return
  nextScan=now()+3000
  const published=join(archives,'Maps')
  const root=existsSync(join(published,'ready'))?published:join(archives,'Maps.building')
  const found=new Map()
  try{
   for(const entry of readdirSync(root,{withFileTypes:true})){
    const code=entry.name
    if(!entry.isDirectory()||!(/^[A-Z]{2}$/).test(code))continue
    const dir=join(root,code)
    if(!existsSync(join(dir,'ready')))continue
    try{
     const meta=JSON.parse(readFileSync(join(dir,'region.json'),'utf8'))
     const bounds=meta.boxes[0]
     if(meta.states[0]!==code||bounds.length!==4||!bounds.every(Number.isFinite))continue
     if(existsSync(join(dir,'map.sqlite'))&&existsSync(join(dir,'overview.sqlite')))
      found.set(code,{dir,bounds})
    }catch{continue}
   }
  }catch{ /* A pack can be renamed between directory reads. */ }
  for(const [code,item] of open)if(found.get(code)?.dir!==states.get(code)?.dir){
   item.close()
   open.delete(code)
  }
  states=found
 }
 function draw({box}){
  if(!Array.isArray(box)||box.length!==4||!box.every(Number.isFinite))throw Error('Invalid bounds')
  const [w,s,e,n]=box
  if(e<=w||n<=s)throw Error('Empty area')
  refresh()
  const overlaps=([a,b,c,d])=>a<=e&&b<=n&&c>=w&&d>=s
  const roads=[],labels=[],used=new Set()
  let limited=false
  function append(view){
   labels.push(...view.labels)
   limited||=view.limited
   roads.push(...view.roads.slice(0,16000-roads.length))
   if(roads.length>=16000)limited=true
  }
  for(const [code,{dir,bounds}] of states){
   if(!overlaps(bounds))continue
   try{
    const item=open.get(code)||singleMap(join(dir,'map.sqlite'))
    if(!item)continue
    open.delete(code)
    open.set(code,item)
    if(open.size>8){
     const oldest=open.keys().next().value
     open.get(oldest).close()
     open.delete(oldest)
    }
    append(item.draw({box}))
    used.add(code)
    if(roads.length>=16000)break
   }catch{
    open.get(code)?.close()
    open.delete(code)
    limited=true
   }
  }
  if(base&&(!used.size||regional?.states?.some((code,i)=>!used.has(code)&&overlaps(regional.boxes[i])))){
   const old=base.draw({box})
   if(!used.size)return old
   // Border views can still need a neighboring state from the combined map.
   const known=new Set(roads.map(row=>JSON.stringify(row)))
   old.roads=old.roads.filter(row=>!known.has(JSON.stringify(row)))
   const names=new Set(labels.map(p=>p.name))
   old.labels=old.labels.filter(p=>!names.has(p.name))
   append(old)
  }
  return {roads,labels:labels.slice(0,130),limited}
 }
 return {draw,places:q=>base?.places(q)||[],close(){
  for(const item of open.values())item.close()
  open.clear()
  base?.close()
 }}
}

// The overview is already simplified. A row limit cuts off entire states
// because the importer appends each state's highway segments together.
export function nationalView(db,[w,s,e,n]){
 const roads=[]
 const segments=db.prepare('select level,name,path from roads where maxx>=? and minx<=? and maxy>=? and miny<=?')
 for(const r of segments.iterate(w,e,s,n))roads.push([r.level,r.name,JSON.parse(r.path)])
 const labels=db.prepare(`select name,lat,lon from (
   select name,lat,lon,level,row_number() over (partition by region order by level,rowid) as position
   from cities where lon between ? and ? and lat between ? and ?
 ) order by level,position limit 200`).all(w,e,s,n)
 return {roads,labels,limited:false}
}

export function maps(path=join(mapsRoot,'map.sqlite')){
 if(arguments.length===0&&!area?.nationwide){
  const base=singleMap(path)
  const archives=resolve(process.env.FIELD_ARCHIVES||'runtime/archives')
  if(!base&&!existsSync(join(archives,'Maps.building')))return null
  return incrementalMaps(base,archives,area)
 }
 if(area?.nationwide&&path===join(mapsRoot,'map.sqlite')){
  const open=new Map()
  function shard(state){
   let item=open.get(state)
   if(!item)item=maps(join(mapsRoot,state,'map.sqlite'))
   if(!item)throw Error('Missing map for '+state)
   open.delete(state);open.set(state,item)
   if(open.size>8){const oldest=open.keys().next().value;open.get(oldest).close();open.delete(oldest)}
   return item
  }
  function draw({box}){
   if(!Array.isArray(box)||box.length!==4||!box.every(Number.isFinite))throw Error('Invalid bounds')
   const [w,s,e,n]=box,roads=[],labels=[]
   if(e<=w||n<=s)throw Error('Empty area')
   const wide=e-w>7
   let limited=false
   for(const [i,[a,b,c,d]] of area.boxes.entries()){
    if(a>e||b>n||c<w||d<s)continue
    const state=area.states[i]
    if(wide){
     const view=overview()
     if(view)return view.draw(box)
    }
    const result=shard(state).draw({box})
    labels.push(...result.labels);limited||=result.limited
    roads.push(...result.roads.slice(0,16000-roads.length))
    if(roads.length>=16000){limited=true;break}
   }
   return {roads,labels:labels.slice(0,130),limited}
  }
  let national
  function overview(){
   if(national)return national
   const file=join(mapsRoot,'national.sqlite')
   if(!existsSync(file))return null
   const db=new DatabaseSync(file,{readOnly:true})
   national={places(q){return db.prepare('select * from cities where name like ? order by level,length(name) limit 12').all(q.trim().replace(/[%_]/g,'')+'%')},draw([w,s,e,n]){
    return nationalView(db,[w,s,e,n])
   }}
   return national
  }
  return {draw,places(q){
   overview()
   return national?.places?.(q)||[]
  }}
 }
 return singleMap(path)
}
function singleMap(path){
 if(!existsSync(path))return null
 const db=new DatabaseSync(path,{readOnly:true})
 const overviewFile=join(dirname(path),'overview.sqlite')
 const overview=existsSync(overviewFile)?new DatabaseSync(overviewFile,{readOnly:true}):null
 function places(q){
  return db.prepare('select name,region,lat,lon from places where name like ? order by level,length(name) limit 12').all(q.trim().slice(0,80).replace(/[%_]/g,'')+'%')
 }
 function draw({box}){
  if(!Array.isArray(box)||box.length!==4||!box.every(Number.isFinite))throw Error('Invalid bounds')
  const [w,s,e,n]=box,span=e-w
  if(span<=0||n<=s)throw Error('Empty area')
  const level=span>.022?4:5
  const wide=span>.065
  const roads=wide?(overview?overview.prepare('select level,name,path from layer not indexed where z=? and maxx>=? and minx<=? and maxy>=? and miny<=?').all(span>4?0:span>.65?1:2,w,e,s,n):[]):db.prepare('select id,level,name,path from bounds cross join roads using(id) where maxX>=? and minX<=? and maxY>=? and minY<=? and level<=? order by level limit 6500').all(w,e,s,n,level)
  const labels=db.prepare('select name,lat,lon from places where lon between ? and ? and lat between ? and ? order by level limit 80').all(w,e,s,n)
  return {labels,limited:wide?!overview:roads.length===6500,roads:roads.map(r=>[r.level,r.name,JSON.parse(r.path),r.id])}
 }
 return {draw,places,close(){db.close();overview?.close()}}
}
export {hitsArea as intersectsBox}
export function exclusions(boxes,points){
 checkAreas(boxes)
 return boxes.map(area=>{
  if(points.some(p=>hitsArea(p,p,area)))throw Error('Move stops outside blocked areas.')
  const ring=outline(area)
  return [...ring,ring[0]].map(([lat,lon])=>[lon,lat])
 })
}
// Only the final uninterrupted approach counts. Road use says nothing about ownership.
export function arrivalAccess(edges,path){
 const access=new Set(['parking_aisle','driveway'])
 let i=edges.length
 while(i&&access.has(edges[i-1].use))i--
 if(!i||i===edges.length)return
 const road=edges[i-1],entry=edges[i],index=entry.begin_shape_index
 if(road.use!=='road'||!Number.isInteger(index)||index<=0||index>=path.length-1||
    road.end_shape_index!==index||edges.at(-1).end_shape_index!==path.length-1)return
 return {point:path[index],road:road.names?.[0]||'',kind:entry.use==='driveway'?'Driveway':'Parking area'}
}
// Limits are per path segment, in km/h. Never substitute a routing speed for
// a missing limit. Reject traces with changed geometry or inconsistent indices.
export function mappedLimits(trace,path){
 if(!trace.shape||!Array.isArray(trace.edges))return
 const matched=decode(trace.shape)
 if(matched.length!==path.length||matched.some((p,i)=>!valid(p)||leg(p,path[i]).meters>1))return
 const limits=new Uint8Array(path.length-1)
 let cursor=0
 for(const edge of trace.edges){
  const {begin_shape_index:start,end_shape_index:end,speed_limit:limit}=edge
  if(start!==cursor||!Number.isInteger(end)||end<=start||end>=path.length)return
  if(Number.isInteger(limit)&&limit>0&&limit<255)limits.fill(limit,start,end)
  cursor=end
 }
 if(cursor===limits.length)return limits
}

async function roadAttributes(folder,paths,includeArrival){
 // Use the existing arrival trace for the final approach. Load other windows
 // only when driving there, keeping command size and planning latency bounded.
 const limits=new Uint8Array(paths.reduce((n,p)=>n+p.length,0)),windows=[]
 let offset=0
 for(const path of paths){
  for(let end=path.length-1;end>0;end-=255){
   const start=Math.max(0,end-255)
   windows.push({path,start,end,offset})
  }
  offset+=path.length
 }
 async function load(window){
  const {path,start,end,offset}=window
  const points=path.slice(start,end+1)
  const request={shape:points.map(([lat,lon])=>({lat,lon})),shape_match:'edge_walk',costing:'auto',units:'kilometers',
   filters:{action:'include',attributes:['edge.names','edge.use','edge.speed_limit','edge.begin_shape_index','edge.end_shape_index','shape']}}
  try{
   const {stdout}=await run(resolve(routerPath),['config.json','trace_attributes',JSON.stringify(request)],
    {cwd:folder,timeout:3000,maxBuffer:1024*1024})
   const trace=JSON.parse(stdout)
   const values=mappedLimits(trace,points)
   if(!values)return
   limits.set(values,offset+start)
   if(path===paths.at(-1)&&end===path.length-1)return arrivalAccess(trace.edges,points)
  }catch{return undefined} // Optional guidance must never prevent routing.
 }
 const last=windows.find(w=>w.path===paths.at(-1))
 const access=includeArrival?await load(last):undefined
 if(includeArrival)last.requested=true
 function speedLimit(index){
  if(!limits[index]){
   const window=windows.find(w=>index>=w.offset+w.start&&index<w.offset+w.end)
   if(window&&!window.requested){
    window.requested=true
    void load(window)
   }
  }
  return limits[index]||undefined
 }
 return {access,speedLimit}
}
let routing=false
export function bikeOptions(preference='direct'){
 if(preference==='quiet')return {}
 if(preference==='direct')return {use_roads:0.7}
 if(preference==='shortest')return {shortest:true}
 throw Error('Invalid bicycle routing preference.')
}
export async function landRoute(request,landPin,calculate){
 try{return await calculate(request)}
 catch(error){
  let code
  try{code=JSON.parse(error.stdout).error_code}catch{}
  if(landPin!==true||code!==171)throw error
  // Off-road pins may have no suitable edge within the normal 500 m.
  // Keep the origin, via points and exclusions at their original precision.
  const locations=request.locations.slice()
  locations[locations.length-1]={...locations.at(-1),search_cutoff:3000}
  return calculate({...request,locations})
 }
}
const fourWheel=/\b(?:4\s*wd|4\s*[x×]\s*4|four[- ]wheel[- ]drive)\b/i
const noDrive='Could not find a driving route avoiding 4WD roads. Try a different access point or trailhead.'
export async function driveRoute(req,calculate){
 const excluded=[...req.exclude_locations]
 for(let pass=0;pass<3;pass++){
  const before=excluded.length
  const result=await calculate({...req,exclude_locations:[...excluded]})
  const {trip}=JSON.parse(result.stdout)
  let blocked=false
  for(const leg of trip?.legs??[]){
   const path=decode(leg.shape)
   for(const m of leg.maneuvers){
    if(!fourWheel.test([...(m.street_names||[]),...(m.begin_street_names||[]),m.instruction].join(' ')))continue
    blocked=true
    if(excluded.length>=50||m.end_shape_index<=m.begin_shape_index)continue
    const i=Math.floor((m.begin_shape_index+m.end_shape_index)/2)
    const a=path[i],b=path[i+1]
    const lat=(a[0]+b[0])/2,lon=(a[1]+b[1])/2
    if(!excluded.some(p=>p.lat===lat&&p.lon===lon))excluded.push({lat,lon,search_cutoff:20})
   }
  }
  if(!blocked)return result
  if(excluded.length===before)break
 }
 throw Error(noDrive)
}
export function driveOptions(preference='balanced',cautious=false){
 const options=cautious?{use_tracks:0,exclude_unpaved:true}:{}
 if(preference==='least')options.use_highways=0
 else if(preference==='most')options.use_highways=1
 else if(preference!=='balanced')throw Error('Invalid driving preference.')
 return options
}
export function ascent(samples){
 if(!samples.length||!samples.every(Number.isFinite))return null
 let gain=0
 for(let i=1;i<samples.length;i++)gain+=Math.max(0,samples[i]-samples[i-1])
 return gain
}
function walkGain(segment){
 // Use comparable sampling density on detours and the standard walk.
 return ascent(profile(decode(segment.shape),Math.min(5000,Math.max(1,Math.ceil(segment.summary.length*10)))))
}
export async function walkingRoute(trip,req,compare,calculate,boxes,measure=walkGain){
 const gains=trip.legs.map(measure)
 if(gains.includes(null))return compare?{gainStatus:'missing'}:{}
 const legs=trip.legs.slice()
 let compared=false,unavailable=false
 // Valhalla returns alternates for two stops. Keep the original leg as a
 // candidate and match the same snapped endpoints at every intermediate stop.
 if(compare)for(const [i,base] of trip.legs.entries()){
  const path=decode(base.shape)
  const locations=req.locations.slice(i,i+2)
  let response
  try{
   const result=await calculate({...req,locations,alternates:2,costing_options:{pedestrian:{use_hills:0}}},i===legs.length-1)
   response=JSON.parse(result.stdout)
  }catch{unavailable=true;continue}
  for(const candidate of [response,...(response.alternates??[])]){
   const alt=candidate.trip?.legs?.[0]
   if(!alt||alt.shape===base.shape)continue
   const points=decode(alt.shape)
   if(points.length<2||leg(path[0],points[0]).meters>1||leg(path.at(-1),points.at(-1)).meters>1)continue
   if(points.some((p,j)=>j&&boxes.some(box=>hitsArea(points[j-1],p,box))))continue
   const gain=measure(alt)
   if(gain===null){unavailable=true;continue}
   compared=true
   if(gain<gains[i]||gain===gains[i]&&alt.summary.time<legs[i].summary.time){
    legs[i]=alt
    gains[i]=gain
   }
  }
 }
 if(compared){
  trip.legs=legs
  for(const key of ['length','time'])trip.summary[key]=legs.reduce((sum,l)=>sum+l.summary[key],0)
 }
 const result={gainMeters:gains.reduce((a,b)=>a+b,0)}
 if(compare)result.gainStatus=unavailable?'incomplete':compared?'compared':'single'
 return result
}
export async function plan({points,mode,bikePreference,drivePreference,walkPreference='standard',avoid4wd=false,avoid=[],boxes=[],landPin=false},folder=join(mapsRoot,'roads')){
 if(!['auto','pedestrian','bicycle'].includes(mode)||!Array.isArray(points)||points.length<2||points.length>10||!points.every(valid)||!Array.isArray(avoid)||avoid.length>12||!avoid.every(valid))throw Error('Check coordinates and mode.')
 const loc=([lat,lon])=>({lat,lon,search_cutoff:500})
 const req={exclude_polygons:exclusions(boxes,points),locations:points.map(loc),costing:mode,units:'kilometers',exclude_locations:avoid.map(loc),shape_format:'polyline6'}
 const cautious=mode==='auto'&&avoid4wd===true
 if(mode==='auto')req.costing_options={auto:driveOptions(drivePreference,cautious)}
 if(mode==='pedestrian'&&!['standard','gain'].includes(walkPreference))throw Error('Invalid walking preference.')
 if(mode==='bicycle')req.costing_options={bicycle:bikeOptions(bikePreference)}
 if(!existsSync(folder+'/config.json')||!existsSync(routerPath))throw Error('Routing data is not installed.')
 if(routing)throw Error('Still calculating the previous route.')
 routing=true
 try{
  const calculate=(input,final=true)=>landRoute(input,final&&landPin,request=>run(resolve(routerPath),
   ['config.json','route',JSON.stringify(request)],{cwd:folder,timeout:90000,maxBuffer:24*1024*1024}))
  const {stdout}=await (cautious?driveRoute(req,calculate):calculate(req))
  const {trip,error,error_code}=JSON.parse(stdout)
  if(!trip?.legs?.length)throw Error(error ? `Valhalla ${error_code??''} ${error}` : 'No route legs returned')
  const walking=mode==='pedestrian'?await walkingRoute(trip,req,walkPreference==='gain',calculate,boxes):{}
  const paths=trip.legs.map(l=>decode(l.shape))
  if(paths.length!==points.length-1||paths.some(path=>path.length<2))throw Error()
  if(boxes.length){
   const full=paths.flat()
   if(full.some((p,i)=>i&&boxes.some(box=>hitsArea(full[i-1],p,box))))throw Error('Blocked area crossed')
  }
  const matchedStops=[paths[0][0],...paths.map(p=>p.at(-1))]
  const snaps=matchedStops.map((p,i)=>Math.round(leg(p,points[i]).meters))
  if(paths.some((p,i)=>i&&leg(paths[i-1].at(-1),p[0]).meters>10))throw Error('Disconnected legs')
  let offset=0
  const steps=trip.legs.flatMap((l,i)=>{
   const rows=l.maneuvers.map((m,j)=>({
    instruction:m.instruction,road:m.street_names?.find(n=>/^(I|US|Interstate)[ -]?[0-9]/i.test(n)),km:m.length,point:paths[i][m.begin_shape_index],
    shape:offset+m.begin_shape_index,seconds:m.time,departure:j===0,arrival:j===l.maneuvers.length-1
   }))
   offset+=paths[i].length
   return rows
  })
  const remote=landPin===true&&snaps.at(-1)>=46
  if(remote&&steps.length)steps.at(-1).instruction='End of mapped route. The selected land pin is farther away.'
  const attributes=mode==='auto'?await roadAttributes(folder,paths,!remote):{}
  return {...attributes,...walking,path:paths.flat(),snaps,matchedStops,km:trip.summary.length,seconds:trip.summary.time,steps}
 }catch(err){
  const timedOut=err.killed && err.signal==='SIGTERM'
  if(err.message===noDrive)throw err
  let edgeMissing=false
  try{edgeMissing=JSON.parse(err.stdout).error_code===171}catch{}
  if(cautious&&!timedOut&&err.stdout){
   let code
   try{code=JSON.parse(err.stdout).error_code}catch{}
   if([171,440,442].includes(code))throw Error(noDrive,{cause:err})
  }
  if(landPin===true&&edgeMissing)throw Error('No suitable road or path near one of the stops. Try a public trailhead or a pin closer to a mapped road.')
  const message=timedOut?'Route calculation timed out. Try a shorter leg.':'No connected route found. Check map coverage, distance to mapped paths, exclusions and travel mode.'
  const reason=timedOut?'Valhalla exceeded 90 seconds':err.signal||err.code||err.message
  const detail=[reason,err.stderr?.trim().slice(-1500),err.stdout?.trim().slice(0,500)].filter(Boolean).join('\n')
  throw Error(message,{cause:Error(detail)})
 }
 finally{routing=false}
}
