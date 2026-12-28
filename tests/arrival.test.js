import {test} from 'node:test'
import assert from 'node:assert/strict'
import {arrivalAccess,mappedLimits,decode} from '../regional.js'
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
