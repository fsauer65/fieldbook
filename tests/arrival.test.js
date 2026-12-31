import {test} from 'node:test'
import assert from 'node:assert/strict'
import {signalAtJunction,arrivalAccess,parkingEntrance,parkingExit,mappedLimits,decode,localTurns,walkingTurns,walkingEdges} from '../regional.js'
const path=[[33,-111],[33,-111.01],[33,-111.02],[33,-111.03]]
const road={use:'road',names:['Main Street'],begin_shape_index:0,end_shape_index:1}
const aisle={use:'parking_aisle',begin_shape_index:1,end_shape_index:2}
const last={use:'driveway',begin_shape_index:2,end_shape_index:3}
test('marks the first turn of the final parking approach',()=>{
 assert.deepEqual(arrivalAccess([road,aisle,last],path),{point:path[1],road:'Main Street',kind:'Parking area'})
})
test('skip through traffic, missing transition and inconsistent geometry',()=>{
 for(const edges of [[road,aisle,{...last,use:'road'}],[aisle,last],[road,{...aisle,begin_shape_index:0},last],[]])
  assert.equal(arrivalAccess(edges,path),undefined)
})

test('speed signs use mapped limits only on verified, aligned geometry',()=>{
 const shape='???A?A?A?A?A?A'
 const points=decode(shape)
 const edge=(a,b,v)=>({begin_shape_index:a,end_shape_index:b,speed_limit:v,speed:65})
 const trace={shape,edges:[edge(0,2,40),edge(2,3),edge(3,4,0),edge(4,5,255),edge(5,6,56)]}
 assert.deepEqual([...mappedLimits(trace,points)],[40,40,0,0,0,56])
 assert.equal(mappedLimits(trace,points.slice(1)),undefined)
 assert.equal(mappedLimits(trace,points.map(([x,y])=>[x+.001,y])),undefined)
 for(const edges of [[edge(0,7,45)],[edge(0,3,45)],[edge(0,2,40),edge(1,6,56)]]){
  assert.equal(mappedLimits({shape,edges},points),undefined)
 }
})

test('short local turn channel keeps the named turn, start index and total time',()=>{
 const steps=[
  {type:1,verbal_multi_cue:true},
  {type:17,begin_shape_index:18,end_shape_index:20,length:.013,time:.954},
  {type:15,begin_shape_index:20,end_shape_index:37,length:.393,time:19.764,
   sign:{},street_names:['East Deer Valley Road'],instruction:'Turn left toward East Deer Valley Road.'}
 ]
 const edges=[
  {use:'road',road_class:'tertiary',begin_shape_index:2},
  {use:'ramp',road_class:'secondary',begin_shape_index:4},
  {use:'turn_channel',road_class:'secondary',begin_shape_index:6},
  {use:'road',road_class:'secondary',begin_shape_index:12,names:['East Deer Valley Road']}
 ]
 const result=localTurns(steps,edges,14)
 assert.equal(result.length,2)
 assert.equal(result[0].verbal_multi_cue,false)
 assert.deepEqual(result[1],{...steps[2],begin_shape_index:18,length:.013+.393,time:.954+19.764})
 for(const change of [{length:.2},{type:18},{sign:{exit_number:['4']}},{street_names:['Ramp A']}]){
  const other=[steps[0],{...steps[1],...change},steps[2]]
  assert.deepEqual(localTurns(other,edges,14),other)
 }
 for(const [i,change] of [[0,{road_class:'motorway'}],[1,{road_class:'trunk'}],[2,{use:'road'}],[3,{names:['Other Road']}],[3,{road_class:undefined}]]){
  const other=edges.map((e,j)=>i===j?{...e,...change}:e)
  assert.deepEqual(localTurns(steps,other,14),steps)
 }
 assert.deepEqual(localTurns(steps,[],14),steps)
})

test('a signal on a short incoming road can identify the turn but a distant crossing cannot',()=>{
 const approach={...road,traffic_signal:true}
 const short=[[0,0],[0,.00042]]
 assert.ok(signalAtJunction(approach,short))
 assert.equal(signalAtJunction({...approach,use:'ramp'},short),false)
 assert.equal(signalAtJunction(approach,path),false)
 assert.ok(signalAtJunction({...road,end_node:{traffic_signal:true}},path))
 assert.equal(signalAtJunction(road,short),false)
})

test('parking entry side comes from the street turn, not the final aisle',()=>{
 const toLot=[road,aisle,last]
 assert.deepEqual(parkingEntrance(toLot,[[0,0],[0,.001],[.001,.001],[.001,.002]]),{shape:1,side:'left'})
 assert.deepEqual(parkingEntrance(toLot,[[0,0],[0,.001],[-.001,.001],[-.001,.002]]),{shape:1,side:'right'})
 assert.equal(parkingEntrance(toLot,path).side,undefined)
 assert.equal(parkingEntrance([road,{...aisle,use:'driveway'},last],path),undefined)
 assert.equal(parkingEntrance([road,aisle,{...last,use:'road'}],path),undefined)
})

test('parking exits distinguish traffic lights, right turns and private driveways',()=>{
 const edge={use:'parking_aisle',begin_shape_index:0,end_shape_index:1}
 const street={use:'road',begin_shape_index:1,end_shape_index:2}
 const left=[{type:15,begin_shape_index:1}]
 assert.deepEqual(parkingExit([edge,street],left),{shape:1,side:'left',signal:false})
 assert.equal(parkingExit([{...edge,end_node:{traffic_signal:true}},street],left).signal,true)
 assert.equal(parkingExit([edge,street],[{type:9,begin_shape_index:1}]).side,'right')
 assert.equal(parkingExit([{...edge,use:'driveway'},street],left),undefined)
})

test('walking turns merge a short local ramp directly into a named road without changing driving',()=>{
 const before={type:1,begin_shape_index:0,verbal_multi_cue:true}
 const link={type:17,begin_shape_index:1,end_shape_index:2,length:.013,time:9}
 const left={type:15,begin_shape_index:2,end_shape_index:3,length:.29,time:205,
  street_names:['Main Street'],instruction:'Turn left onto Main Street.'}
 const steps=[before,link,left,{type:15,begin_shape_index:3}]
 const edges=[{...road,road_class:'tertiary'},{...aisle,use:'ramp',road_class:'secondary'},
  {...road,begin_shape_index:2,end_shape_index:3,road_class:'secondary'}]
 const result=walkingTurns(steps,edges,'en')
 assert.equal(result.length,3)
 assert.equal(result[0].verbal_multi_cue,false)
 assert.equal(result[1].begin_shape_index,1)
 assert.equal(result[1].time,214)
 assert.equal(result[1].length,.013+.29)
 assert.match(result[1].instruction,/Main Street\. Use the left sidewalk/)
 assert.deepEqual(localTurns(steps,edges),steps)
 for(const values of [{names:['Named ramp']},{road_class:'trunk'},{use:'pedestrian_crossing'}]){
  const other=[edges[0],{...edges[1],...values},edges[2]]
  assert.equal(walkingTurns(steps,other,'en')[1],link)
 }
})

test('sidewalk suggestions respect the next turn, direction of travel and pedestrian paths',()=>{
 const step={instruction:'Turn right.',begin_shape_index:0,street_names:road.names,length:.1,type:10}
 const advice=(edge={},next=10,language='en',changes={})=>walkingTurns(
  [{type:1},{...step,...changes},{type:next,begin_shape_index:1}],
  [{...road,road_class:'residential',...edge}],language)[1].instruction
 assert.match(advice(),/right sidewalk/)
 assert.match(advice({sidewalk:'left',forward:false}),/right sidewalk/)
 assert.match(advice({},10,'nl'),/rechterkant/)
 assert.equal(advice({},15),step.instruction)
 assert.equal(advice({},10,'en',{length:.015}),step.instruction)
 for(const edge of [{sidewalk:'left',forward:true},{sidewalk:'right',forward:false},
   {use:'sidewalk'},{use:'pedestrian_crossing'},{roundabout:true},{road_class:'motorway'}]){
  assert.equal(advice(edge),step.instruction)
 }
})

test('walking traces trim only sub-meter endpoint extensions and preserve edge indices',()=>{
 const edge=(a,b)=>({begin_shape_index:a,end_shape_index:b})
 const route=[[0,0],[0,.0001],[0,.0002]]
 const shape='???gE?gE'
 assert.deepEqual(decode(shape),route)
 const expected=[edge(0,1),edge(1,2)]
 const both={shape:'?@?A?gE?gE?A',edges:[edge(0,1),edge(1,2),edge(2,3),edge(3,4)]}
 assert.deepEqual(walkingEdges(both,route),expected)
 assert.deepEqual(walkingEdges({shape:shape+'?A',edges:[edge(0,1),edge(1,3)]},route),expected)
 assert.equal(walkingEdges({shape:shape+'?gE',edges:[edge(0,3)]},route),undefined)
 assert.equal(walkingEdges({shape:'???gE?A?eE',edges:[edge(0,3)]},route),undefined)
 assert.equal(walkingEdges({...both,edges:[edge(0,1),edge(2,4)]},route),undefined)
 assert.equal(mappedLimits(both,route),undefined)
})
