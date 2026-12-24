import {test} from 'node:test'
import assert from 'node:assert/strict'
import {existsSync,readFileSync} from 'node:fs'
import {maps,plan,valid} from '../regional.js'
import {profile,declination} from '../terrain.js'
import {memoryTier} from '../library.js'
import {collections} from '../collections.js'
import {parsePoint} from '../public/atlas.js'
const phoenix=[33.4484,-112.074], flagstaff=[35.1983,-111.6513]
const states=existsSync('runtime/region.json')?JSON.parse(readFileSync('runtime/region.json')).states:[]
const regional={skip:!states.includes('AZ')||!existsSync('runtime/roads/router')}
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
test('southwest terrain and declination',{skip:regional.skip||!existsSync('runtime/elevation')},()=>{
 const [first,last]=profile([phoenix,flagstaff],1)
 assert.ok(first>270&&first<460&&last>1900&&last<2300)
 const [dec]=declination([phoenix],new Date('2026-12-23'))
 assert.ok(dec>8&&dec<12)
})
test('indexed original PDFs resolve to exact paragraphs',{skip:!existsSync('runtime/library')},()=>{
 const db=collections()
 const hit=db.search('bowline knot').find(r=>r.page)
 assert.ok(hit)
 assert.ok(existsSync(db.pdf(hit.doc)))
 assert.equal(db.document(hit.doc).body[hit.para],hit.body)
 assert.ok(!db.pdf('../a'))
})
test('regional tile and town lookup',{skip:regional.skip||!existsSync('runtime/map.sqlite')},()=>{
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
