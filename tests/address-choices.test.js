import {test} from 'node:test'
import assert from 'node:assert/strict'
import {addressChoices,nearbyRoad} from '../public/atlas.js'

test('letter distinct points at one address and leave other addresses alone',()=>{
 const a={kind:'address',label:'10 North Main Street',city:'A',state:'AZ',lat:33,lon:-112}
 const rows=[a,{...a},{...a,lat:33.002},{...a,city:'B'},{...a,kind:'landmark'}]
 assert.deepEqual(addressChoices(rows).map(c=>[c.letter,c.direction]),[
  ['A','South'],['B','North'],[undefined,undefined],[undefined,undefined]])
})
test('nearby street uses distance to a segment, ignoring the address street and distant roads',()=>{
 const roads=[[2,'North Main Street',[[-112,33],[-112,33.01]]],[3,'West Pine Road',[[-112.01,33.001],[-111.99,33.001]]]]
 assert.equal(nearbyRoad([33,-112],'10 North Main Street',roads),'West Pine Road')
 assert.equal(nearbyRoad([33.01,-112],'10 North Main Street',roads),'')
})
