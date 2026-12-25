// Exercise the actual complete graph before exposing it to the desktop app.
import {plan} from '../regional.js'
import {join} from 'node:path'
import assert from 'node:assert/strict'
const folder=join(process.argv[2]||join(process.env.FIELD_ARCHIVES,'Maps'),'roads')
const points=[[33.44838,-112.07404],[39.73915,-104.9847],[40.71427,-74.00597]]
const result=await plan({points,mode:'auto'},folder)
assert.equal(result.snaps.length,3)
assert.equal(result.steps.filter(s=>s.arrival).length,2)
assert.ok(result.snaps.every(m=>m<=500))
assert.ok(result.km>3300&&result.km<5700)
assert.ok(result.path.every(p=>p.every(Number.isFinite)))
console.log('Phoenix via Denver to New York City',JSON.stringify({km:result.km,snaps:result.snaps,steps:result.steps.length}))
for(const mode of ['pedestrian','bicycle']){
 const r=await plan({points:[[39.73915,-104.9847],[39.746,-104.985]],mode},folder)
 assert.ok(r.km>0&&r.km<10&&r.steps.length)
}
