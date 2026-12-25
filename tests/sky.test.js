import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {skyAt,livePoint,project} from '../public/sky.js'
const catalog=JSON.parse(readFileSync(new URL('../sky/catalog.json',import.meta.url)))
test('GPS needs a fresh valid fix',()=>{
 const gps={live:true,fix:{lat:33,lon:-112,time:1000}}
 assert.deepEqual(livePoint(gps,1001),[33,-112])
 assert.equal(livePoint(gps,11000),undefined)
 assert.equal(livePoint({...gps,live:false},1001),undefined)
 assert.equal(livePoint(null),undefined)
})
test('J2000 Greenwich sidereal angle places the meridian overhead and the eastern sky on the left',()=>{
 const ra=280.46061837
 const {objects}=skyAt({stars:[[ra,0],[ra+60,0],[ra-60,0]],lines:[]},[0,0],new Date('2000-01-01T12:00Z'))
 const [zenith,east,west]=objects.slice(-3)
 assert.ok(zenith.alt>89.98)
 assert.ok(Math.abs(east.alt-30)<.08&&Math.abs(east.az-90)<.05)
 assert.ok(Math.abs(west.alt-30)<.08&&Math.abs(west.az-270)<.05)
 assert.ok(east.x<350&&west.x>350)
 assert.deepEqual(project(0,0),[350,50])
})
test('offline sky changes with time and location',()=>{
 const at=(lat,hour)=>skyAt(catalog,[lat,-112.07],new Date(Date.UTC(2026,11,25,hour))).objects
 const night=at(33.45,10),day=at(33.45,19)
 assert.ok(night.length>5000&&night.every(p=>Number.isFinite(p.x+p.y)))
 const pole=night.find(o=>o.name==='Polaris')
 assert.ok(Math.min(pole.az,360-pole.az)<1&&Math.abs(pole.alt-33.45)<1)
 assert.ok(at(-34,10).find(o=>o.name==='Polaris').alt<0)
 assert.ok(night[0].alt<0&&day[0].alt>30&&day[0].alt<35)
})

import {panSky,horizonPoint} from '../public/sky.js'
test('horizon pans through north, with east right and elevation increasing upward',()=>{
 const north={az:0,alt:30}
 assert.deepEqual(horizonPoint(359,0,north),[414,450])
 assert.deepEqual(horizonPoint(1,60,north),[426,30])
 const high=panSky(north,-5,100)
 assert.deepEqual(high,{az:355,alt:60})
 assert.deepEqual(horizonPoint(355,90,high),[420,30])
 assert.deepEqual(panSky(high,725,-100),north)
})

test('resized horizon keeps facing centered and elevation aligned to the axes',()=>{
 for(const [width,height] of [[447,326],[1462,756],[900,540]]){
  const view={az:359,alt:30}
  assert.deepEqual(horizonPoint(359,0,view,width,height),[width/2+20,height-70])
  assert.deepEqual(horizonPoint(359,60,view,width,height),[width/2+20,30])
  assert.ok(horizonPoint(1,30,view,width,height)[0]>width/2+20)
 }
})
