import test from 'node:test'
import {navigationNight} from '../public/atlas.js'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {almanac,eventLabel,skyAt,livePoint,project} from '../public/sky.js'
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
test('Sun and Moon events follow the selected UTC date across midnight',()=>{
 const t=new Date('2026-12-25T01:00Z')
 const a=almanac([33,-112],t,true)
 for(const event of [a.sunrise,a.sunset,a.moonrise,a.moonset])assert.equal(event.toISOString().slice(0,10),'2026-12-25')
 assert(a.sunset<t&&t<a.sunrise)
 assert.equal(a.remaining,Date.parse('2026-12-26T00:00Z')-a.sunrise)
 assert.equal(a.phase,'Waning gibbous')
 assert(a.percent>=95&&a.percent<=100)
})
test('local polar day and night have no rise or set and account for remaining hours',()=>{
 const t=new Date(2026,5,21,12)
 for(const lat of [89,-89]){
  const a=almanac([lat,0],t)
  assert.equal(a.sunrise,null)
  assert.equal(a.sunset,null)
  assert.equal(a.remaining,lat>0?12*3600000:0)
 }
})
test('no moonrise on either day keeps the No event label',()=>{
 const a=almanac([89,0],new Date('2026-06-21T12:00Z'),true)
 assert.equal(eventLabel(a,'moonrise',new Intl.DateTimeFormat()),'No event')
})
test('Phoenix shows the next moonrise after midnight and keeps earlier events',()=>{
 const previous=process.env.TZ
 try{
  process.env.TZ='America/Phoenix'
  const date=new Date(2026,11,29,14)
  const a=almanac([33.45,-112.07],date)
  const clock=new Intl.DateTimeFormat('en-US',{hour:'numeric',minute:'2-digit'})
  assert.equal(a.moonrise,null)
  assert.equal(a.tomorrow.moonrise.getDate(),30)
  assert.equal(eventLabel(a,'moonrise',clock).replace(/\s/g,' '),'Tomorrow, 12:09 AM')
  for(const key of ['sunrise','moonset']){
   assert(a[key]&&a[key]<date)
   assert.equal(eventLabel(a,key,clock),clock.format(a[key]))
  }
 }finally{
  if(previous===undefined)delete process.env.TZ
  else process.env.TZ=previous
 }
})
test('missing lunar events are labeled separately for the following UTC day',()=>{
 const days=Array.from({length:31},(_,i)=>almanac([35,0],new Date(Date.UTC(2026,0,i+1,12)),true))
 for(const key of ['moonrise','moonset']){
  const i=days.findIndex(d=>!d[key])
  assert(i>=0)
  const next=days[i].tomorrow[key]
  assert.equal(next.toISOString().slice(0,10),new Date(Date.UTC(2026,0,i+2)).toISOString().slice(0,10))
  const clock=new Intl.DateTimeFormat('en-GB',{timeZone:'UTC',timeStyle:'short'})
  assert.equal(eventLabel(days[i],key,clock),'Tomorrow, '+clock.format(next))
 }
 assert(days.some(d=>d.phase==='New moon'&&d.percent<4))
})

test('a waning Moon well above half illumination is still gibbous',()=>{
 const a=almanac([33,-112],new Date('2026-12-29T02:00Z'),true)
 assert(a.percent>60&&a.percent<75)
 assert.equal(a.phase,'Waning gibbous')
})

test('navigation follows Sky at both horizons even when sunset comes first in UTC',()=>{
 const point=[33.68,-112.03]
 const {sunrise,sunset}=almanac(point,new Date('2026-12-30T12:00Z'),true)
 assert.ok(sunset<sunrise)
 for(const [event,before] of [[sunrise,true],[sunset,false]]){
  assert.equal(navigationNight(point,new Date(+event-5000)),before)
  assert.equal(navigationNight(point,new Date(+event+5000)),!before)
 }
})
test('navigation uses the fix in polar day and night and yields to the host without GPS',()=>{
 const date=new Date('2026-06-21T00:00Z')
 assert.equal(navigationNight([80,0],date),false)
 assert.equal(navigationNight([-80,0],date),true)
 for(const point of [null,[NaN,0],[91,0],[0,181]])assert.equal(navigationNight(point,date),undefined)
})
