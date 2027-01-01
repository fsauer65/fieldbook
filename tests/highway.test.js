import test from 'node:test'
import assert from 'node:assert/strict'
import {highwaySigns,roadShields} from '../public/highway.js'

test('map and maneuver references share shields without turning exits or streets into signs',()=>{
 const keys=text=>highwaySigns(text).map(s=>s.key)
 assert.deepEqual(keys('Maricopa Freeway (I 17 / US 60)'),keys('Take Interstate 17 North / U.S. 60.'))
 assert.deepEqual(keys('Take exit 298 toward SR 179/Sedona.'),['SR179'])
 assert.deepEqual(keys('AZ 101 Loop, AZ-89A, I-10, CR 47'),['AZ101','AZ89A','interstate10','county47'])
 assert.deepEqual(keys('In 500 ft turn left onto North 22nd Street at exit 14A.'),[])
})

test('repeat shields across the viewport, sharing spacing across both carriageways',()=>{
 const roads=[60,80].map(y=>[0,'Black Canyon Freeway (I 17)',[[-2000,y],[3000,y]]])
 const positions=[]
 const signed=roadShields(roads,([y,x])=>[x,y],900,160,36,(sign,x,y)=>{
  if(x<90)return false
  positions.push([x,y])
  return true
 })
 assert.deepEqual([...signed],['interstate17'])
 assert.equal(positions.length,3)
 assert.ok(positions.every(([x,y],i)=>x>=90&&y===60&&(!i||x-positions[i-1][0]>=324)))
})

test('shared highways get both shields while ramps and blocked positions are skipped',()=>{
 const path=[[0,0],[0,550]]
 const roads=[[0,'I 17 / US 60',path],[0,'I 10',path,1,1,'ramp']]
 const render=place=>[...roadShields(roads,([y])=>[80,y],160,550,36,place)]
 assert.deepEqual(render(()=>false),[])
 assert.deepEqual(render(()=>true),['interstate17','us60'])
})

test('shields stay on the same road points during pan, rotation, zoom and a reordered refresh',()=>{
 const roads=[0,20].map(y=>[0,'I 17',[[-3000,y],[3000,y]]])
 const anchors=[]
 function frame(data,project,blocked=false){
  const points=[]
  roadShields(data,project,900,900,36,(sign,x,y)=>{
   if(blocked)return false
   points.push([Math.round(x),Math.round(y)])
   return true
  },anchors)
  return points
 }
 const original=frame(roads,([y,x])=>[450+x,450+y])
 assert.ok(original.length>=2)
 const moved=([y,x])=>[460-y,450+1.05*x+64]
 const expected=original.map(([x,y])=>moved([y-450,x-450]).map(Math.round)).filter(([,y])=>y>=21&&y<=879)
 const refreshed=structuredClone(roads).reverse()
 const after=frame(refreshed,moved)
 for(const point of expected)assert.ok(after.some(([x,y])=>x===point[0]&&Math.abs(y-point[1])<=1))
 assert.deepEqual(frame(refreshed,moved,true),[])
 assert.deepEqual(frame(refreshed,moved),after)
 assert.deepEqual(frame([],moved),[])
 assert.equal(anchors.length,0)
})

test('a temporary obstruction hides a shield without moving it down the highway',()=>{
 const anchors=[],roads=[[0,'US 60',[[0,70],[900,70]]]]
 function frame(offset,blocked){
  const xs=[]
  roadShields(roads,([y,x])=>[x+offset,y],900,160,36,(sign,x)=>{
   if(Math.abs(x-blocked)<20)return false
   xs.push(Math.round(x))
   return true
  },anchors)
  return xs
 }
 const xs=frame(0)
 assert.equal(xs.length,3)
 assert.deepEqual(frame(8,xs[1]+8),[xs[0]+8,xs[2]+8])
 assert.deepEqual(frame(16),xs.map(x=>x+16))
})
