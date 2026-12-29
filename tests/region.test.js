import {test} from 'node:test'
import assert from 'node:assert/strict'
import {existsSync} from 'node:fs'
import {join} from 'node:path'
import {area,data,mapsRoot} from '../data-paths.js'
import {maps,plan,valid,bikeOptions,driveOptions,walkingRoute,ascent} from '../regional.js'
import {profile,declination} from '../terrain.js'
import {memoryTier} from '../library.js'
import {collections} from '../collections.js'
import {parsePoint} from '../public/atlas.js'
const phoenix=[33.4484,-112.074], flagstaff=[35.1983,-111.6513]
const states=area?.states??[]
const hasAZ=states.includes('AZ')
const regional={skip:!hasAZ||!existsSync('runtime/roads/router')}
test('coordinate range and order',()=>{
 assert.deepEqual(parsePoint('33.4484, -112.074'),phoenix)
 assert.ok(!valid([-112,33])&&!parsePoint('30,')&&!parsePoint('90.01,10'))
})
test('model limits fall with memory pressure',()=>{
 assert.equal(memoryTier(8,1),4)
 assert.equal(memoryTier(8,2),1.5)
 assert.equal(memoryTier(8,4),.5)
})
test('declination outside supported dates is unavailable',()=>{
 assert.equal(declination([phoenix],new Date('2031-01-01')),null)
})
test('southwest terrain and declination',{skip:!hasAZ||!existsSync(join(mapsRoot,'elevation'))},()=>{
 const [first,last]=profile([phoenix,flagstaff],1)
 assert.ok(first>270&&first<460&&last>1900&&last<2300)
 const [dec]=declination([phoenix],new Date('2026-12-23'))
 assert.ok(dec>8&&dec<12)
})
test('indexed original PDFs resolve to exact paragraphs',{skip:!existsSync(join(data,'library'))},()=>{
 const db=collections()
 const hit=db.search('bowline knot').find(r=>r.page)
 assert.ok(hit)
 assert.ok(existsSync(db.pdf(hit.doc)))
 const section=db.document(hit.doc).body[hit.para]
 const fragment=hit.heading&&hit.body.startsWith(hit.heading+' — ')?hit.body.slice(hit.heading.length+3):hit.body
 assert.ok(section.includes(fragment))
 assert.ok(!db.pdf('../a'))
})
test('regional tile and town lookup',{skip:!hasAZ||!existsSync(join(mapsRoot,area?.nationwide?'AZ/map.sqlite':'map.sqlite'))},()=>{
 const db=maps()
 assert.equal(db.places('phoenix')[0].name,'Phoenix')
 assert.ok(db.draw({box:[-112.08,33.445,-112.069,33.454]}).roads.length)
})
test('cross state routes reach Utah and New Mexico',{skip:regional.skip||!states.includes('UT')||!states.includes('NM')},async()=>{
 for(const [end,min,max] of [[[40.76,-111.89],950,1300],[[35.0853,-106.6056],600,850]]){
  const trip=await plan({points:[phoenix,end],mode:'auto'})
  assert.ok(trip.km>min&&trip.km<max)
  assert.ok(Math.max(...trip.snaps)<100)
  assert.ok(trip.steps.length>1&&trip.path.every(valid))
 }
})
test('walk and bicycle trip, invalid profile rejection',regional,async()=>{
 for(const mode of ['pedestrian','bicycle']){
  const t=await plan({points:[phoenix,[33.461,-112.073]],mode})
  assert.ok(t.km>1&&t.km<3)
 }
 await assert.rejects(plan({points:[phoenix,flagstaff],mode:'unknown'}))
})

import {exclusions,intersectsBox} from '../regional.js'
test('rectangles catch segment crossings, boundaries and invalid inputs',()=>{
 const box=[[1,1],[0,0]]
 assert.equal(intersectsBox([.5,-1],[.5,2],box),true)
 assert.equal(intersectsBox([1,-1],[1,2],box),true)
 assert.equal(intersectsBox([2,-1],[2,2],box),false)
 assert.throws(()=>exclusions([[[0,0],[.001,.001]]],[[.0005,.0005]]),/outside/)
 assert.throws(()=>exclusions([box],[]),/perimeter/)
 assert.throws(()=>exclusions([[[0,0],[0,1]]],[]),/rectangle|outline/)
})
test('detour around a drawn area and preserve multiple intermediate stops',regional,async()=>{
 const q={mode:'auto',points:[phoenix,[33.4484,-112.05]]}
 const original=await plan(q)
 const [x,y]=original.path[Math.floor(original.path.length/2)]
 const box=[[x-.0005,y-.0005],[x+.0005,y+.0005]]
 const detour=await plan({...q,boxes:[box]})
 assert.ok(!detour.path.some((p,i)=>i&&intersectsBox(detour.path[i-1],p,box)))
 const points=[phoenix,[33.447,-112.069],[33.448,-112.06],q.points[1]]
 const trip=await plan({points,mode:'auto'})
 assert.equal(trip.snaps.length,4)
 assert.equal(trip.steps.filter(s=>s.arrival).length,3)
})
import {simplifyStroke,checkAreas,hitsArea} from '../public/route.js'
test('freehand shapes simplify and concave areas retain their opening',()=>{
 const circle=Array.from({length:360},(_,i)=>[300+200*Math.sin(i*Math.PI/180),300+200*Math.cos(i*Math.PI/180)])
 const ring=simplifyStroke(circle)
 assert.ok(ring.length>=8&&ring.length<=40)
 const area=[[0,0],[.01,0],[.01,.01],[.005,.005],[0,.01]]
 checkAreas([area])
 assert.ok(hitsArea([.005,.002],[.005,.002],area))
 assert.ok(!hitsArea([.005,.009],[.005,.009],area))
 assert.ok(hitsArea([-.001,.002],[.02,.002],area))
 assert.throws(()=>checkAreas([[[0,0],[.01,.01],[.01,0],[0,.01]]]),/crosses/)
})
test('router excludes a nonrectangular polygon',regional,async()=>{
 const q={mode:'auto',points:[phoenix,[33.4484,-112.05]]}
 const original=await plan(q)
 const [x,y]=original.path[Math.floor(original.path.length/2)]
 const shape=[[x-.0005,y-.0005],[x+.0005,y-.0005],[x,y+.0006]]
 const trip=await plan({...q,boxes:[shape]})
 assert.ok(!trip.path.some((p,i)=>i&&hitsArea(trip.path[i-1],p,shape)))
})

test('bicycle preferences are restricted to the three offered profiles',()=>{
 assert.deepEqual(bikeOptions(),{use_roads:0.7})
 assert.deepEqual(bikeOptions('direct'),bikeOptions())
 assert.deepEqual(bikeOptions('quiet'),{})
 assert.deepEqual(bikeOptions('shortest'),{shortest:true})
 assert.throws(()=>bikeOptions('unknown'))
})

test('highway preferences compose with rough road avoidance',async()=>{
 assert.deepEqual(driveOptions(),{})
 assert.deepEqual(driveOptions('least',true),{use_highways:0,use_tracks:0,exclude_unpaved:true})
 assert.deepEqual(driveOptions('most'),{use_highways:1})
 assert.throws(()=>driveOptions('other'))
 await assert.rejects(plan({points:[phoenix,flagstaff],mode:'pedestrian',walkPreference:'other'}),/walking preference/)
})

test('walk ascent sums uphill sections and never counts missing terrain as flat',async()=>{
 assert.equal(ascent([100,80,105,104,110]),31)
 assert.equal(ascent([3,3,2]),0)
 assert.equal(ascent([3,null,5]),null)
 const trip={legs:[{}]}
 assert.deepEqual(await walkingRoute(trip,{},true,assert.fail,[],()=>null),{gainStatus:'missing'})
})

test('least climb compares each leg, retains exclusions and uses the selected directions and totals',async()=>{
 const segment=(shape,gain,length)=>({shape,gain,summary:{length,time:length*600},maneuvers:[shape]})
 const base=segment('??C?',30,1),flat=segment('??A?A?',10,2)
 const trip={legs:[base,base],summary:{}}
 const req={locations:[1,2,3],exclude_locations:[4],exclude_polygons:[5]}
 const calculate=async(input,final)=>{
  assert.deepEqual(input.locations,final?[2,3]:[1,2])
  assert.deepEqual(input.exclude_locations,[4])
  assert.deepEqual(input.exclude_polygons,[5])
  assert.equal(input.costing_options.pedestrian.use_hills,0)
  assert.equal(input.alternates,2)
  return {stdout:JSON.stringify({trip:{legs:[base]},alternates:[{trip:{legs:[final?{...flat,gain:40}:flat]}}]})}
 }
 const result=await walkingRoute(trip,req,true,calculate,[],s=>s.gain)
 assert.deepEqual(result,{gainMeters:40,gainStatus:'compared'})
 assert.deepEqual(trip.legs,[flat,base])
 assert.deepEqual(trip.summary,{length:3,time:1800})
})
