import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,mkdirSync,writeFileSync,rmSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {DatabaseSync} from 'node:sqlite'
import {outdoorDirectory,outdoors} from '../outdoors.js'
import {updates} from '../updates.js'
import {EventEmitter} from 'node:events'
import {PassThrough} from 'node:stream'
import {inView} from '../public/outdoor-map.js'

function fixture(t){
 const dir=mkdtempSync(join(tmpdir(),'outdoor-map-'))
 t.after(()=>rmSync(dir,{recursive:true,force:true}))
 mkdirSync(join(dir,'Outdoors'))
 mkdirSync(join(dir,'Updates'))
 return dir
}
test('Maps use physical bounds and reject unsafe requests',t=>{
 const root=fixture(t)
 const db=new DatabaseSync(join(root,'Outdoors','land.sqlite'))
 db.exec("create table parcels(name,owner,access,rings);create virtual table bounds using rtree(id,w,e,s,n);insert into bounds values(1,-113,-112,33,34);insert into parcels values('Example','STAT','RA','[]')")
 db.close()
 const box=[-112.5,33.25,-112.1,33.9]
 assert.equal(inView([33.3,-112.2],box),true)
 assert.equal(outdoors({box},root)[0].access,'RA')
 assert.deepEqual(outdoors({box:[-80,33,-79,34]},root),[])
 assert.throws(()=>outdoors({range:'../foo'},root))
 assert.throws(()=>outdoors({box:[-120,0,-80,34]},root))
})
test('Only a completed edition can be selected, failed refresh keeps the baseline',t=>{
 const root=fixture(t)
 const proc=Object.assign(new EventEmitter(),{stdout:new PassThrough()})
 const u=updates(()=>assert.fail(),root,(_,argv)=>{
  assert.deepEqual(argv,['-IB','scripts/outdoor_release.py',root])
  return proc
 })
 assert.equal(u.start('outdoors').active,'outdoors')
 assert.throws(()=>u.start('outdoors'))
 proc.emit('close',1)
 assert.equal(outdoorDirectory(root),join(root,'Outdoors'))
 const ptr=join(root,'Updates','outdoors.current')
 writeFileSync(ptr,'../other')
 assert.equal(outdoorDirectory(root),join(root,'Outdoors'))
 const generation='outdoors-'+'a'.repeat(32)
 writeFileSync(ptr,generation)
 assert.equal(outdoorDirectory(root),join(root,'Updates',generation))
})

import {nearestStation,containsPoint} from '../public/outdoor-map.js'
test('closest transmitter follows location and handles longitudes across the date line',()=>{
 const stations=[{pos:[52,170]},{pos:[52,-179.9]}]
 assert.equal(nearestStation(stations,[52,179.9]).station,stations[1])
 assert.equal(nearestStation(stations,[52,170]).meters,0)
 assert.equal(nearestStation([],[52,170]),null)
})
test('hover labels respect holes and longitude-first coordinates',()=>{
 const rings=[[[-114,33],[-112,33],[-112,35],[-114,35]],[[-113.5,33.5],[-112.5,33.5],[-112.5,34.5],[-113.5,34.5]]]
 assert.equal(containsPoint(rings,[33.1,-113]),true)
 assert.equal(containsPoint(rings,[34,-113]),false)
 assert.equal(containsPoint(rings,[30,-113]),false)
})

import {landRoute} from '../regional.js'
test('only retry missing edges at a public land destination',async()=>{
 const request={locations:[1,2,3].map(lat=>({lat,search_cutoff:500})),exclude_polygons:[[1,2]]}
 const missing=Object.assign(Error('missing'),{stdout:'{"error_code":171}'})
 const calculate=async req=>{if(req===request)throw missing;return req}
 const result=await landRoute(request,true,calculate)
 assert.deepEqual(result.locations.map(p=>p.search_cutoff),[500,500,3000])
 assert.equal(request.locations[2].search_cutoff,500)
 assert.equal(result.exclude_polygons,request.exclude_polygons)
 await assert.rejects(landRoute(request,false,calculate),missing)
 let attempts=0
 await assert.rejects(landRoute(request,true,async()=>{attempts++;throw Error('timeout')}))
 assert.equal(attempts,1)
})

import {driveRoute} from '../regional.js'
test('4WD avoidance preserves exclusions and rejects a repeated rough segment',async()=>{
 const req={exclude_locations:[{lat:1,lon:2}]}
 const route=name=>({stdout:JSON.stringify({trip:{legs:[{shape:'??AA',maneuvers:[
  {street_names:[name],begin_shape_index:0,end_shape_index:1}
 ]}]}})})
 const good=route('Main Street')
 const result=await driveRoute(req,async r=>r.exclude_locations.length===1?route('[FR 1099] **4WD**'):good)
 assert.equal(result,good)
 assert.equal(req.exclude_locations.length,1)
 await assert.rejects(driveRoute(req,async()=>route('4x4 only')),/avoiding 4WD/)
})

import {landCrossings} from '../public/outdoor-map.js'
test('entry search follows the route start and ignores highway crossings',async()=>{
 const ring=[[0,0],[.04,0],[.04,.01],[0,.01],[0,0]]
 const read=()=>({roads:[[0,'Motorway',[[-.01,.002],[.05,.002]]],[4,'Road',[[-.01,.005],[.05,.005]]]]})
 for(const [lon,expected] of [[-.01,0],[.05,.04]]){
  const hits=[]
  for await(const hit of landCrossings([ring],[.002,lon],read))hits.push(hit)
  assert.equal(hits.length,2)
  assert.equal(hits[0].name,'Road')
  assert.ok(Math.abs(hits[0].point[1]-expected)<1e-8)
 }
})
