import test from 'node:test'
import assert from 'node:assert/strict'
import {splitProgress,routeDrafts,resumeFields,routeRequests,routePinAt,routeLinePicker,mapHintText} from '../public/atlas.js'

test('disable repeat planning and run only the newest edited route after a slow request',async()=>{
 let rev=1,disabled=false
 const first=Promise.withResolvers(),sent=[]
 const routes=routeRequests(async body=>{
  sent.push(body)
  return body==='A'?first.promise:body
 },()=>rev,()=>{disabled=routes.busy()})
 const a=routes.request(rev,'A')
 assert.equal(disabled,true)
 rev++
 assert.equal(routes.busy(),false)
 const b=routes.request(rev,'B')
 const c=routes.request(++rev,'C')
 assert.deepEqual(sent,['A'])
 first.reject(Error('No connected route'))
 await assert.rejects(a,/No connected route/)
 assert.equal(await b,undefined)
 assert.equal(await c,'C')
 assert.deepEqual(sent,['A','C'])
 assert.equal(disabled,false)
})

test('clearing a route cancels a waiting calculation',async()=>{
 let rev=1
 const first=Promise.withResolvers(),sent=[]
 const routes=routeRequests(body=>{sent.push(body);return first.promise},()=>rev,()=>{})
 const a=routes.request(rev,'A')
 const b=routes.request(++rev,'B')
 rev++
 first.resolve('old')
 await Promise.all([a,b])
 assert.deepEqual(sent,['A'])
 assert.equal(routes.busy(),false)
})

test('map pin dragging picks the nearest stop and preserves the grab offset',()=>{
 const stops=[[0,1],[3,5],[4,5]]
 const xy=([a,b])=>[b*10,a*10]
 assert.deepEqual(routePinAt(stops,xy,[55,31]),{point:stops[1],index:1,dx:-5,dy:-1})
 assert.equal(routePinAt(stops,xy,[10,0]).index,0)
 assert.equal(routePinAt(stops,xy,[50,35]).index,2)
 assert.equal(routePinAt(stops,xy,[50,67]),null)
 assert.equal(routePinAt([],xy,[10,0]),null)
})

test('a hidden GPS reroute origin cannot be dragged and later stops keep their index',()=>{
 const stops=[[0,0],[50,0],[100,0]]
 const project=(p,i)=>i===0?null:p
 assert.equal(routePinAt(stops,project,[0,0]),null)
 assert.equal(routePinAt(stops,project,[50,0]).index,1)
 assert.equal(routePinAt(stops,project,[100,0]).index,2)
})

test('blue line selects the dragged leg, including a long segment with both ends offscreen',()=>{
 const path=[[-100,20],[200,20],[200,40],[30,40],[30,80],[90,80]]
 const steps=[{departure:true,shape:0},{shape:1},{departure:true,shape:2},{departure:true,shape:4}]
 const pick=routeLinePicker({path,steps},p=>p,100,100)
 assert.equal(pick([65,22]),1)
 assert.equal(pick([65,34]),2)
 assert.equal(pick([65,80]),3)
 assert.equal(pick([30,60]),null) // gap between two independently snapped legs
 assert.equal(pick([5,90]),null)
})

test('compass line shares stop vertices and ignores zero length segments',()=>{
 const path=[[10,10],[80,80],[80,80],[80,10]]
 const pick=routeLinePicker({path,direct:true},p=>p,100,100)
 assert.equal(pick([45,45]),1)
 assert.equal(pick([82,35]),3)
 assert.equal(pick([10,60]),null)
})

test('map hints describe available gestures and never offer an extra stop at the limit',()=>{
 assert.match(mapHintText('map',0),/Click to drop a pin/)
 assert.match(mapHintText('pin',2),/move this pin.*Space/)
 assert.match(mapHintText('line',2),/Hold.*drag to add a stop.*Space/)
 assert.equal(mapHintText('map',2,false,true),'Drag to pan')
 assert.match(mapHintText('pin',2,true),/Esc to cancel/)
 assert.match(mapHintText('line',2,true),/Esc to cancel/)
 assert.doesNotMatch(mapHintText('map',10),/drop/)
 assert.match(mapHintText('line',10),/Remove a stop/)
})

test('resume repairs a GPS shopping loop even after a blocked plan was saved',()=>{
 const stops=[[33,-112],[34,-112],[35,-112],[36,-112],[33,-112]]
 const selected=['GPS pin · 33.00000, -112.00000','Return to start','']
 const fields=['My Location','Return to start','']
 for(const planned of [false,true]){
  assert.deepEqual(resumeFields({stops,fields,planned},selected),{fields:selected,plan:true})
 }
 const saved=routeDrafts(fields,fields)
 assert.deepEqual(saved,[null,null,null])
 assert.deepEqual(resumeFields({stops,fields:saved,planned:true},selected),{fields:selected,plan:true})
 assert.equal(resumeFields({stops,fields:saved,planned:false},selected).plan,false)
})
test('restoring stops keeps genuine edits and never routes through an unconfirmed field',()=>{
 const stops=[[33,-112],[34,-112]]
 const selected=['Start','End','']
 for(const draft of [['My Location','End',''],['Start','',''],['Start','End','Coffee']]){
  const fields=routeDrafts(selected,draft)
  assert.deepEqual(resumeFields({stops,fields,planned:true},selected),{fields:draft,plan:false})
 }
})

test('progress splits inside a segment and keeps the remaining loop intact',()=>{
 const path=[[0,0],[0,2],[2,2],[0,0]]
 assert.deepEqual(splitProgress(path,undefined),[[],path])
 assert.deepEqual(splitProgress(path,1.5),[[[0,0],[0,2],[1,2]],[[1,2],[2,2],[0,0]]])
 assert.deepEqual(splitProgress(path,3),[path,[]])
})
