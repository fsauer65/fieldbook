import {test} from 'node:test'
import assert from 'node:assert/strict'
import {arrivalAccess} from '../regional.js'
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
