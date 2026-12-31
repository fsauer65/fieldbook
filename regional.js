import {open} from 'node:fs/promises'
import {directionLanguage,laneAdvice,arrivalPrompt,stopReached} from './direction-languages.js'
import {profile} from './terrain.js'
import {routerPath} from './runtime-paths.js'
import {area,mapsRoot} from './data-paths.js'
import {DatabaseSync} from 'node:sqlite'
import {existsSync,readFileSync,readdirSync} from 'node:fs'
import {runRouter as run} from './router-runner.js'
import {resolve,join,dirname} from 'node:path'
import {leg,checkAreas,outline,hitsArea} from './public/route.js'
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
  const roads=[],labels=[],areas=[],features=[],used=new Set()
  let limited=false
  function append(view){
   areas.push(...(view.areas||[]))
   features.push(...(view.features||[]))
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
  return {roads,areas,features,labels:labels.slice(0,130),limited}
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
   const [w,s,e,n]=box,roads=[],labels=[],areas=[],features=[]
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
    areas.push(...result.areas)
    features.push(...result.features)
    labels.push(...result.labels);limited||=result.limited
    roads.push(...result.roads.slice(0,16000-roads.length))
    if(roads.length>=16000){limited=true;break}
   }
   return {roads,areas,features,labels:labels.slice(0,130),limited}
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
const areaPriority={farm:0,park:1,wood:2,wetland:3,water:4,parking:5}
const areaOrder=kind=>areaPriority[kind]??0
function singleMap(path){
 if(!existsSync(path))return null
 const db=new DatabaseSync(path,{readOnly:true})
 const detailed=db.prepare("select 1 from sqlite_master where name='area_bounds'").get()
 const enriched=db.prepare("select 1 from sqlite_master where name='feature_bounds'").get()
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
  const roads=wide?(overview?overview.prepare('select level,name,path from layer not indexed where z=? and maxx>=? and minx<=? and maxy>=? and miny<=?').all(span>4?0:span>.65?1:2,w,e,s,n):[]):db.prepare('select id,level,name,path'+(enriched?',lanes,kind,style':detailed?',lanes,kind':'')+' from bounds cross join roads using(id) where maxX>=? and minX<=? and maxY>=? and minY<=? and level<=? order by level limit 6500').all(w,e,s,n,level)
  const labels=db.prepare('select name,lat,lon from places where lon between ? and ? and lat between ? and ? order by level limit 80').all(w,e,s,n)
  const bounds='maxX>=? and minX<=? and maxY>=? and minY<=?'
  const areas=detailed&&span<=.25?db.prepare(`select kind,rings from area_bounds cross join areas using(id)
   where ${bounds} and (kind!='parking' or ?<=.06)
   order by (maxX-minX)*(maxY-minY) desc limit 1500`).all(w,e,s,n,span)
   .sort((a,b)=>areaOrder(a.kind)-areaOrder(b.kind)).map(r=>[r.kind,JSON.parse(r.rings)]):[]
  if(enriched&&span<=.032){
   for(const r of db.prepare(`select rings from building_bounds cross join buildings using(id)
      where ${bounds} limit 4500`).iterate(w,e,s,n))areas.push(['building',JSON.parse(r.rings)])
  }
  const features=enriched&&span<=.25?db.prepare(`select kind,name,path from feature_bounds cross join features using(id)
    where ${bounds} and (?<=.065 or kind not in ('ditch','drain','crossing'))
    order by kind='obstacles',kind in ('ditch','drain','stream') limit 3500`).all(w,e,s,n,span)
    .map(r=>[r.kind,r.name,JSON.parse(r.path)]):[]
  return {labels,areas,features,limited:wide?!overview:roads.length===6500,roads:roads.map(r=>{
   const row=[r.level,r.name,JSON.parse(r.path),r.id]
   if(r.lanes||r.kind||r.style)row.push(r.lanes,r.kind)
   if(r.style)row.push(JSON.parse(r.style))
   return row
  })}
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
// Use the turn into the lot, not the side of the store at the end of
// an aisle. Sample past small shape points at the mouth of the entrance.
export function parkingEntrance(edges,path){
 const access=arrivalAccess(edges,path)
 if(!access)return
 const shape=path.indexOf(access.point)
 if(!edges.some(e=>e.begin_shape_index>=shape&&e.use==='parking_aisle'))return
 const point=access.point
 function sample(delta){
  let i=shape+delta
  while(path[i+delta]&&leg(point,path[i]).meters<10)i+=delta
  return path[i]
 }
 const inbound=leg(sample(-1),point),outbound=leg(point,sample(1))
 const angle=(outbound.bearing-inbound.bearing+540)%360-180
 const side=Math.min(inbound.meters,outbound.meters)>=3&&Math.abs(angle)>=25&&Math.abs(angle)<=155
  ?angle>0?'right':'left':undefined
 return {shape,side}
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

// Some local turn lanes start with a tiny unnamed link that the router
// describes as a straight ramp (17), followed by a right (10) or left (15).
function shortLink(link,turn){
 return link.type===17&&link.length>0&&link.length<=.025&&
  !link.street_names?.length&&!link.begin_street_names?.length&&
  !Object.keys(link.sign||{}).length&&!Object.keys(turn?.sign||{}).length&&
  [10,15].includes(turn?.type)&&link.end_shape_index===turn.begin_shape_index
}
const localClasses=new Set(['secondary','tertiary','unclassified','residential','service_other'])
export function localTurns(maneuvers,edges,start=0){
 const result=[]
 for(let i=0;i<maneuvers.length;i++){
  const link=maneuvers[i],turn=maneuvers[i+1]
  if(i>0&&shortLink(link,turn)){
   const j=edges.findIndex(edge=>edge.begin_shape_index+start===link.begin_shape_index)
   const [before,ramp,lane,after]=j>0?edges.slice(j-1,j+3):[]
   if(before?.use==='road'&&ramp?.use==='ramp'&&!ramp.names?.length&&
      lane?.use==='turn_channel'&&lane.begin_shape_index+start===turn.begin_shape_index&&
      after?.use==='road'&&after.names?.some(name=>turn.street_names?.includes(name))&&
      [before,ramp,lane,after].every(edge=>localClasses.has(edge.road_class))){
    // Keep the localized turn and start it at the entrance to the lane.
    // Do not announce the removed link in the preceding combined cue.
    const prior=result.at(-1)
    if(prior.verbal_multi_cue)result[result.length-1]={...prior,verbal_multi_cue:false}
    result.push({...turn,begin_shape_index:link.begin_shape_index,
     length:link.length+turn.length,time:link.time+turn.time})
    i++
    continue
   }
  }
  result.push(link)
 }
 return result
}

// Some intersections have a signal on the incoming road, before the
// junction itself. Only associate short approaches ending at the turn.
export function signalAtJunction(edge,points){
 if(edge.end_node?.traffic_signal===true)return true
 if(edge.traffic_signal!==true||edge.use!=='road')return false
 let length=0
 for(let i=edge.begin_shape_index;i<edge.end_shape_index;i++){
  length+=leg(points[i],points[i+1]).meters
  if(length>60)return false
 }
 return true
}

export function parkingExit(edges,maneuvers){
 const index=edges.findIndex(e=>!['parking_aisle','driveway'].includes(e.use))
 if(index<1||edges[index].use!=='road'||!edges.slice(0,index).some(e=>e.use==='parking_aisle'))return
 const shape=edges[index].begin_shape_index
 const type=maneuvers.find(m=>m.begin_shape_index===shape)?.type
 const side=[14,15,16].includes(type)?'left':[9,10,11].includes(type)?'right':undefined
 const approach=edges[index-1]
 return {shape,side,signal:approach.end_node?.traffic_signal===true||approach.traffic_signal===true}
}

// Valhalla 3.9.3 stores stop signs on incoming DirectedEdges. trace_attributes
// gives us their GraphIds, but does not expose the stop bit. Read only the
// relevant records, rejecting other layouts and partial edges at window ends.
export async function mappedStops(folder,edges,points){
 const handles=new Map(),indices=[]
 const tileSize=2**25
 async function tile(key){
  if(handles.has(key))return handles.get(key)
  const level=key%8
  if(level>2)throw Error('Not a road tile')
  const digits=String(key>>3).padStart(level===2?9:6,'0')
  const parts=digits.match(/.../g)
  const file=await open(join(folder,'tiles',String(level),...parts.slice(0,-1),parts.at(-1)+'.gph'),'r')
  handles.set(key,{file})
  async function read(pos,size){
   const buf=Buffer.alloc(size)
   if((await file.read(buf,0,size,pos)).bytesRead!==size)throw Error('Incomplete road tile')
   return buf
  }
  const h=await read(0,272)
  const nodes=h.readUInt32LE(40)&0x1fffff,count=(h.readUInt32LE(42)>>>5)&0x1fffff
  const start=272+nodes*32+(h.readUInt32LE(48)&0x3fffff)*8
  if(h.toString('latin1',16,22)!=='3.9.3\0'||h.readUIntLE(0,6)%2**46!==key||
     h.readUInt32LE(224)!==(await file.stat()).size||start+count*48>h.readUInt32LE(96))throw Error('Unknown road tile')
  const info={file,read,nodes,count,start,lat:h.readFloatLE(12),lon:h.readFloatLE(8)}
  handles.set(key,info)
  return info
 }
 try{
  for(const edge of edges){
   const {id,end_shape_index:end}=edge
   if(!Number.isSafeInteger(id)||id<0||id>=2**46)return
   const source=await tile(id%tileSize),index=Math.floor(id/tileSize)
   if(index>=source.count)return
   const record=await source.read(source.start+48*index,32)
   // Fourth 64-bit word, bit 55. Do not confuse a yield or signal with a stop.
   if(!(record[30]&128)||record[30]&8||record[31]&1||edge.end_node?.traffic_signal||edge.traffic_signal)continue
   const node=record.readUIntLE(0,6)%2**46
   const target=await tile(node%tileSize),i=Math.floor(node/tileSize)
   if(i>=target.nodes)return
   const coord=await target.read(272+i*32,8)
   const lat=target.lat+(coord.readUInt32LE(0)&0x3fffff)*1e-6
   const lon=target.lon+((coord.readUInt32LE(3)>>>2)&0x3fffff)*1e-6
   if(leg(points[end],[lat,lon]).meters<=1)indices.push(end)
  }
  return indices
 }catch{
  // Missing tiles or an unsupported version leave distance guidance intact.
 }finally{
  await Promise.allSettled([...handles.values()].map(({file})=>file.close()))
 }
}

async function roadAttributes(folder,paths,includeArrival,legs,checkExits=false,signal){
 // Validate the approach to each stop. Other windows stay lazy.
 const limits=new Uint8Array(paths.reduce((n,p)=>n+p.length,0)),windows=[]
 let offset=0
 for(const [i,path] of paths.entries()){
  const leg=legs[i]
  const links=leg.maneuvers.filter((m,j)=>j>0&&shortLink(m,leg.maneuvers[j+1]))
  for(let end=path.length-1;end>0;end-=255){
   const start=Math.max(0,end-255)
   const points=path.slice(start,end+1)
   const xs=points.map(p=>p[1]),ys=points.map(p=>p[0])
   const bounds=[Math.min(...xs),Math.min(...ys),Math.max(...xs),Math.max(...ys)]
   windows.push({path,start,end,offset,leg,bounds,previous:legs[i-1],checkTurns:links.some(m=>m.begin_shape_index>=start&&m.begin_shape_index<end)})
  }
  offset+=path.length
 }
 async function load(window){
  const {path,start,end,offset}=window
  const points=path.slice(start,end+1)
  const request={shape:points.map(([lat,lon])=>({lat,lon})),shape_match:'edge_walk',costing:'auto',units:'kilometers',
   filters:{action:'include',attributes:['edge.id','edge.names','edge.use','edge.road_class','edge.speed_limit','edge.traffic_signal','node.traffic_signal','edge.begin_shape_index','edge.end_shape_index','shape']}}
  try{
   const {stdout}=await run(resolve(routerPath),['config.json','trace_attributes',JSON.stringify(request)],
    {cwd:folder,signal,timeout:3000,maxBuffer:1024*1024})
   const trace=JSON.parse(stdout)
   const values=mappedLimits(trace,points)
   if(!values)return
   limits.set(values,offset+start)
   window.signals=trace.edges.filter(e=>e.end_node?.traffic_signal===true||e.traffic_signal===true)
    .map(e=>offset+start+e.end_shape_index)
   window.junctions=trace.edges.filter(e=>signalAtJunction(e,points))
    .map(e=>offset+start+e.end_shape_index)
   window.stops=(await mappedStops(folder,trace.edges,points))?.map(i=>offset+start+i)
   if(window.checkTurns)window.leg.maneuvers=localTurns(window.leg.maneuvers,trace.edges,start)
   if(start===0){
    window.leg.exit=parkingExit(trace.edges,window.leg.maneuvers)
    const road=trace.edges.find(e=>!['parking_aisle','driveway'].includes(e.use))
    if(road?.use==='road'&&road.begin_shape_index>0)window.leg.exitShape=offset+road.begin_shape_index
   }
   if(end===path.length-1){
    const entry=parkingEntrance(trace.edges,points)
    if(entry)window.leg.parking={...entry,shape:offset+start+entry.shape}
    return arrivalAccess(trace.edges,points)
   }
  }catch(error){if(signal?.aborted)throw error;return undefined} // Optional guidance must never prevent routing.
 }
 const last=windows.find(w=>w.path===paths.at(-1))

 let access
 for(const window of windows){
  const arrival=window.end===window.path.length-1&&(includeArrival||window!==last)
  const departure=window.start===0&&(checkExits||window.previous?.parking)
  if(!window.checkTurns&&!arrival&&!departure)continue
  window.requested=true
  const entry=await load(window)
  if(includeArrival&&window===last)access=entry
 }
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
 // Reuse the validated speed-limit traces. Fetch at most one extra visible
 // window per poll, without delaying a route or scanning distant highways.
 let pending=false
 function trafficSignals([w,s,e,n],kind='signals'){
  const indices=[]
  for(const window of windows){
   const [west,south,east,north]=window.bounds
   if(west>e||east<w||south>n||north<s)continue
   if(window.signals)indices.push(...(window[kind]||[]))
   else if(!window.requested&&!pending){
    window.requested=pending=true
    void load(window).finally(()=>{pending=false})
   }
  }
  return indices
 }
 // Keep both passes through an intersection for voice guidance, even
 // when the map groups the approaches into one symbol.
 function signalsBetween(first,last){
  const indices=[]
  let confirmed=false
  for(const window of windows){
   if(window.offset+window.end<=first||window.offset+window.start>=last)continue
   if(!window.signals)return
   if(window.junctions.includes(last))confirmed=true
   indices.push(...window.signals.filter(i=>i>first&&i<=last))
  }
  if(confirmed)return indices.sort((a,b)=>a-b)
 }
 function stopsBetween(first,last){
  const indices=[]
  for(const window of windows){
   if(window.offset+window.end<=first||window.offset+window.start>=last)continue
   if(!window.stops)return
   indices.push(...window.stops.filter(i=>i>first&&i<=last))
  }
  return indices.sort((a,b)=>a-b)
 }
 return {access,speedLimit,trafficSignals,signalsBetween,stopSigns:box=>trafficSignals(box,'stops'),stopsBetween}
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
// Only for intermediate motorway intersections. A nearly parallel split
// on the left can be tagged as a turn lane even when our route goes straight.
// Keep actual maneuver lanes (including left exits) on the separate path below.
export function motorwayThroughAdvice(junction,language){
 const {classes,lanes,bearings,entry,out}=junction
 if(!classes?.includes('motorway')||!lanes?.length||
    lanes.some(l=>l.active&&l.valid_indication!=='straight'))return
 const leftOnly=lanes.every(l=>l.active||l.indications?.length===1&&l.indications[0]==='slight left')
 if(leftOnly&&!lanes[0].active&&Number.isFinite(bearings?.[out])){
  const alternatives=bearings.filter((_,i)=>entry?.[i]&&i!==out&&i!==junction.in)
  if(alternatives.length===1){
   const left=(bearings[out]-alternatives[0]+360)%360
   if(left<=15)return
  }
 }
 return laneAdvice(lanes,language)
}

// Valhalla exposes active lanes in OSRM output, localized instructions in
// native output. Never join by step number or nearest coordinates alone.
async function routeLanes(request,folder,paths,language,signal){
 try{
  const {stdout}=await run(resolve(routerPath),['config.json','route',JSON.stringify({...request,format:'osrm'})],
   {cwd:folder,signal,timeout:5000,maxBuffer:24*1024*1024})
  const {legs}=JSON.parse(stdout).routes[0]
  return paths.map((path,i)=>{
   const lanes=new Map(),through=[]
   let end=0
   for(const step of legs[i].steps){
    if(step.maneuver.type==='arrive')break
    const shape=decode(step.geometry)
    if(!shape.length||step.intersections[0]?.geometry_index!==end||
       shape.some(([lat,lon],j)=>lat!==path[end+j]?.[0]||lon!==path[end+j]?.[1]))return
    end+=shape.length-1
    for(const junction of step.intersections){
     const index=junction.geometry_index
     if(!junction.lanes?.length||path[index]?.[0]!==junction.location[1]||path[index]?.[1]!==junction.location[0])continue
     if(junction===step.intersections[0])lanes.set(index,junction.lanes)
     else{
      const advice=motorwayThroughAdvice(junction,language)
      if(advice)through.push({...advice,shape:index})
     }
    }
   }
   if(end===path.length-1)return {lanes,through}
  })
 }catch(error){
  if(signal?.aborted)throw error
  return [] // Lane data is optional, including on older routers.
 }
}
// An active lane shared with through traffic isn't a dedicated turn lane.
// Missing lane data invites a comparison, never a ban on the original route.
export function dedicatedLeft(lanes){
 return !!lanes?.some(l=>l.valid&&l.indications?.length===1&&l.indications[0]==='left')
}

function earlyReversal(leg){
 let km=0
 for(const m of leg.maneuvers){
  if(km>.4)break
  if(m.type===12||m.type===13)return true
  km+=m.length
 }
 return false
}

// Only exclude an aisle on the affected leg. Keep a usable entrance
// when comparing exits, and vice versa.
function awkwardAccess(data,advice,offset=0){
 const {exit,parking}=data
 if(exit&&(exit.side==='left'&&!exit.signal||earlyReversal(data)))return exit.shape-1
 if(parking?.side==='left'&&!dedicatedLeft(advice?.lanes.get(parking.shape-offset)))return parking.shape-offset
}
// A U-turn just to reach a driveway can cost almost the same as a
// direct turn onto the cross street. Compare the inbound leg on its own.
function reversalBeforeParking(data,offset){
 if(data.parking?.side!=='right')return false
 const entrance=data.parking.shape-offset
 const turn=data.maneuvers.findLast(m=>m.begin_shape_index<entrance)
 return turn?.type===13&&turn.end_shape_index===entrance&&turn.length<=.4
}
async function easierParking({trip,paths,advice,request,calculate,folder,language,boxes,cautious,signal,preferEasyParking}){
 let offset=0,changed=false
 for(const [i,original] of trip.legs.entries()){
  const start=offset
  offset+=paths[i].length
  const reversal=i<trip.legs.length-1&&reversalBeforeParking(original,start)
  if(!reversal&&!preferEasyParking)continue
  // A replacement for a U-turn must actually remove it and stay close
  // to the original drive. Keep the wider limits for optional parking work.
  const maxTime=original.summary.time+(reversal?30:120)
  const maxLength=original.summary.length+(reversal ? .25 : 1.5)
  const maxReversals=original.maneuvers.filter(m=>[12,13].includes(m.type)).length-(reversal?1:0)
  let excludedEdge=reversal?original.parking.shape-start:awkwardAccess(original,advice[i],start)
  if(excludedEdge==null)continue
  const excluded=[...request.exclude_locations]
  const locations=request.locations.slice(i,i+2)
  const originalPath=paths[i]
  let candidate=originalPath
  for(let attempt=0;attempt<5&&excluded.length<50;attempt++){
   const a=candidate[excludedEdge],b=candidate[excludedEdge+1]
   const lat=(a[0]+b[0])/2,lon=(a[1]+b[1])/2
   if(excluded.some(p=>p.lat===lat&&p.lon===lon))break
   excluded.push({lat,lon,search_cutoff:20})
   try{
    const input={...request,locations,exclude_locations:excluded}
    let actual
    const runLeg=q=>{actual=q;return calculate(q,false)}
    const {stdout}=await (cautious?driveRoute(input,runLeg):runLeg(input))
    const legData=JSON.parse(stdout).trip.legs[0]
    candidate=decode(legData.shape)
    // Preserve the exact snapped stops, exclusions and travel preferences.
    if(leg(originalPath[0],candidate[0]).meters>1||leg(originalPath.at(-1),candidate.at(-1)).meters>1||
       legData.summary.time>maxTime||legData.summary.length>maxLength||
       legData.maneuvers.filter(m=>[12,13].includes(m.type)).length>maxReversals||
       boxes.length&&candidate.some((p,j)=>j&&boxes.some(box=>hitsArea(candidate[j-1],p,box))))break
    await roadAttributes(folder,[candidate],true,[legData],true,signal)
    if(original.parking?.side&&!legData.parking?.side||original.exit?.side&&!legData.exit?.side)break
    if(preferEasyParking&&legData.exit?.side==='left'&&!legData.exit.signal){
     excludedEdge=legData.exit.shape-1
     continue
    }
    const [lanes]=await routeLanes(actual,folder,[candidate],language,signal)
    excludedEdge=reversal?undefined:awkwardAccess(legData,lanes)
    if(excludedEdge!=null)continue
    for(const key of ['time','length'])trip.summary[key]+=legData.summary[key]-original.summary[key]
    trip.legs[i]=legData
    paths[i]=candidate
    advice[i]=lanes
    changed=true
    break
   }catch(error){
    if(signal?.aborted)throw error
    break
   }
  }
 }
 return changed
}
export function routerFailure(err){
 if(err.killed&&err.signal==='SIGTERM')return 'Route calculation timed out. Try a shorter leg.'
 // Windows loader failures can arrive as signed or unsigned exit codes without stderr.
 const loaderFailure=Number.isInteger(err.code)&&[0xc000007b,0xc0000135,0xc0000138,0xc0000139].includes(err.code>>>0)
 if(loaderFailure||/Symbol not found:|Library not loaded:|error while loading shared libraries:|undefined symbol:/i.test(err.stderr||'')){
  return 'The routing engine could not start because a required library is missing or incompatible. Update the Fieldbook runtime on this drive.'
 }
 if(['ENOENT','EACCES','ENOEXEC','EPERM'].includes(err.code))return 'The routing engine could not start. Check the Fieldbook installation and drive permissions.'
 if(err.signal)return 'The routing engine stopped unexpectedly. Restart Fieldbook and try again.'
 return 'No connected route found. Check map coverage, distance to mapped paths, exclusions and travel mode.'
}
export async function plan({points,places,resolveSide,resolveStore,preferEasyParking=false,mode,language='en',bikePreference,drivePreference,walkPreference='standard',avoid4wd=false,avoid=[],boxes=[],landPin=false},folder=join(mapsRoot,'roads'),signal){
 if(!['auto','pedestrian','bicycle'].includes(mode)||!Array.isArray(points)||points.length<2||points.length>10||!points.every(valid)||!Array.isArray(avoid)||avoid.length>12||!avoid.every(valid))throw Error('Check coordinates and mode.')
 const loc=([lat,lon])=>({lat,lon,search_cutoff:500})
 const locale=directionLanguage(language)
 const req={language:locale.locale,exclude_polygons:exclusions(boxes,points),locations:points.map(loc),costing:mode,units:'kilometers',exclude_locations:avoid.map(loc),shape_format:'polyline6'}
 const cautious=mode==='auto'&&avoid4wd===true
 if(mode==='auto')req.costing_options={auto:driveOptions(drivePreference,cautious)}
 if(mode==='pedestrian'&&!['standard','gain'].includes(walkPreference))throw Error('Invalid walking preference.')
 if(mode==='bicycle')req.costing_options={bicycle:bikeOptions(bikePreference)}
 if(!existsSync(folder+'/config.json')||!existsSync(routerPath))throw Error('Routing data is not installed.')
 if(routing)throw Error('Still calculating the previous route.')
 if(!signal)routing=true
 try{
  let routed
  const calculate=(input,final=true)=>landRoute(input,final&&landPin,request=>{
   routed=request
   return run(resolve(routerPath),
   ['config.json','route',JSON.stringify(request)],{cwd:folder,signal,timeout:90000,maxBuffer:24*1024*1024})
  })
  const {stdout}=await (cautious?driveRoute(req,calculate):calculate(req))
  let {trip,error,error_code}=JSON.parse(stdout)
  if(!trip?.legs?.length)throw Error(error ? `Valhalla ${error_code??''} ${error}` : 'No route legs returned')
  // Directory pins can land on the opposite carriageway. Compare a verified
  // storefront only at intermediate stops, keeping the saved address intact.
  const parkingPins={}
  if(mode==='auto'&&preferEasyParking&&resolveStore&&places?.length===points.length){
   for(let i=1;i<trip.legs.length;i++){
    if(!places[i]?.address||!earlyReversal(trip.legs[i]))continue
    const previous=routed
    try{
     const store=resolveStore(points[i],{...places[i],name:places[i].storeName||places[i].name})
     if(!store||leg(store,points[i]).meters<10)continue
     const locations=previous.locations.slice()
     locations[i]=loc(store)
     const input={...previous,locations}
     const result=await (cautious?driveRoute(input,calculate):calculate(input))
     const alt=JSON.parse(result.stdout).trip
     if(alt.legs.length!==trip.legs.length||earlyReversal(alt.legs[i])||
        alt.summary.time>trip.summary.time+120||alt.summary.length>trip.summary.length+1.5)continue
     const paths=alt.legs.map(l=>decode(l.shape))
     const pin=paths[i-1].at(-1)
     if(leg(pin,store).meters>80||paths.some((path,j)=>path.length<2||
        j&&leg(paths[j-1].at(-1),path[0]).meters>10||
        boxes.length&&path.some((p,k)=>k&&boxes.some(box=>hitsArea(path[k-1],p,box)))))continue
     const pair=alt.legs.slice(i-1,i+1).map(l=>({...l}))
     await roadAttributes(folder,paths.slice(i-1,i+1),true,pair,true,signal)
     const exit=pair[1].exit
     if(!pair[0].parking||!(exit?.side==='right'||exit?.side==='left'&&exit.signal))continue
     parkingPins[i]=pin
     trip=alt
    }catch(err){
     if(signal?.aborted)throw err
    }finally{
     if(!parkingPins[i])routed=previous
    }
   }
  }
  const walking=mode==='pedestrian'?await walkingRoute(trip,req,walkPreference==='gain',calculate,boxes):{}
  const paths=trip.legs.map(l=>decode(l.shape))
  if(paths.length!==points.length-1||paths.some(path=>path.length<2))throw Error()
  if(boxes.length){
   const full=paths.flat()
   if(full.some((p,i)=>i&&boxes.some(box=>hitsArea(full[i-1],p,box))))throw Error('Blocked area crossed')
  }
  const matchedStops=[paths[0][0],...paths.map(p=>p.at(-1))]
  const snaps=matchedStops.map((p,i)=>Math.round(leg(p,parkingPins[i]||points[i]).meters))
  if(paths.some((p,i)=>i&&leg(paths[i-1].at(-1),p[0]).meters>10))throw Error('Disconnected legs')
  const remote=landPin===true&&snaps.at(-1)>=46
  let [attributes,advice]=mode==='auto'?await Promise.all([
   roadAttributes(folder,paths,!remote,trip.legs,preferEasyParking,signal),routeLanes(routed,folder,paths,language,signal)
  ]):[{},[]]
  if(mode==='auto'&&await easierParking({trip,paths,advice,request:routed,calculate,folder,language,boxes,cautious,signal,preferEasyParking})){
   // Changed shapes shift subsequent speed, signal and entrance indices.
   for(const leg of trip.legs){delete leg.parking;delete leg.exitShape}
   attributes=await roadAttributes(folder,paths,!remote,trip.legs,false,signal)
  }
  const through=[]
  let offset=0
  const steps=trip.legs.flatMap((l,i)=>{
   for(const lane of advice[i]?.through??[])through.push({...lane,shape:offset+lane.shape})
   const rows=l.maneuvers.map((m,j)=>({
    type:m.type,lane:j&&j<l.maneuvers.length-1?laneAdvice(advice[i]?.lanes.get(m.begin_shape_index),language,m,l.maneuvers[j+1]):undefined,
    instruction:m.instruction,names:[...(m.street_names||[]),...(m.begin_street_names||[])],road:m.street_names?.find(n=>/^(I|US|Interstate)[ -]?[0-9]/i.test(n)),km:m.length,point:paths[i][m.begin_shape_index],
    paired:m.verbal_multi_cue&&m.time<=5?(m.verbal_succinct_transition_instruction||m.verbal_pre_transition_instruction):undefined,
    // Ramp straight/right/left and exit right/left start at the router's
    // branch point. Keep the local street turn after turn-lane cleanup.
    streetTurn:mode==='auto'&&[10,15].includes(m.type)||undefined,
    ramp:mode==='auto'&&[17,18,19,20,21].includes(m.type)||undefined,
    shape:offset+m.begin_shape_index,seconds:m.time,departure:j===0,arrival:j===l.maneuvers.length-1
   }))
   const final=i===trip.legs.length-1
   if(!(remote&&final)){
    const arrival=rows.at(-1)
    const place=Array.isArray(places)&&places.length===points.length?places[i+1]:null
    const name=typeof place?.name==='string'?place.name.replace(/\s+/g,' ').trim().slice(0,100):''
    arrival.reached=stopReached(language,name,final)
    if(name)arrival.placeName=name
    const side=arrival.type===5?'right':arrival.type===6?'left':
     !l.parking&&name&&resolveSide?.(paths[i],{name:place.storeName||name,address:place.address})
    if(l.parking||side||name){
     if(l.parking)arrival.parking={...l.parking,exitShape:trip.legs[i+1]?.exitShape}
     arrival.approach=arrivalPrompt(language,final,!!l.parking,l.parking?l.parking.side:side,name)
     // A paired instruction ending in the lot would direct the driver
     // past the entrance or announce the wrong side of the street.
     const target=l.parking?.shape??arrival.shape
     const before=rows.findLast(row=>row.shape<target)
     if(before)before.paired=undefined
    }
   }
   offset+=paths[i].length
   return rows
  })
  if(remote&&steps.length)steps.at(-1).instruction=locale.remote
  return {language,through,parkingPins,...attributes,...walking,path:paths.flat(),snaps,matchedStops,km:trip.summary.length,seconds:trip.summary.time,steps}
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
  const message=routerFailure(err)
  const reason=timedOut?'Valhalla exceeded 90 seconds':err.signal||err.code||err.message
  const detail=[reason,err.stderr?.trim().slice(-1500),err.stdout?.trim().slice(0,500)].filter(Boolean).join('\n')
  throw Error(message,{cause:Error(detail)})
 }
 finally{if(!signal)routing=false}
}
