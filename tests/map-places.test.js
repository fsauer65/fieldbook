import {test} from 'node:test'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {mkdirSync,mkdtempSync,rmSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {travelTimes} from '../regional.js'
import {rankStores,mapDestination,mapPlaces,nearbyATMs,fuelCandidates,planFuelStop} from '../business.js'

test('place layers combine exact offline categories and respect map bounds and updates',t=>{
 const root=mkdtempSync(join(tmpdir(),'place-layers-'))
 t.after(()=>rmSync(root,{recursive:true,force:true}))
 const area={nationwide:true,states:['AZ'],boxes:[[-115,31,-109,37]]}
 const box=[-112.05,32.95,-111.95,33.05]
 assert.equal(mapPlaces(box,['food'],area,root).partial,true)
 mkdirSync(join(root,'Updates'))
 const db=new DatabaseSync(join(root,'Updates','business-AZ.sqlite'))
 db.exec(`CREATE TABLE poi(name,address,city,state,lat,lon,kind,cell);
 INSERT INTO poi VALUES ('Gas','','','AZ',33,-112,'amenity=fuel brand=Example',3298880),
 ('Bank','','','AZ',33,-112,'amenity=bank',3298880),
 ('Cash','','','AZ',33,-112,'amenity=atm',3298880),
 ('Branch','','','AZ',33.001,-112,'amenity=bank drive_through=yes',3298880),
 ('Union','','','AZ',33.002,-112,'amenity=credit_union',3298880),
 ('Teller','','','AZ',33.003,-112,'amenity=bank atm=no drive_through=yes',3298880),
 ('Local','','','AZ',33.004,-112,'amenity=bank atm=yes',3298880),
 ('Cafe','','','AZ',33.01,-112,'amenity=restaurant cuisine=pizza',3298880),
 ('Wrong','','','AZ',33.02,-112,'amenity=fuel_storage',3298880),
 ('Outside','','','AZ',33.09,-112,'amenity=fuel',3298880)`)
 db.close()
 const get=types=>mapPlaces(box,types,area,root).results.map(r=>r.name).sort()
 assert.deepEqual(get(['food','fuel']),['Cafe','Gas'])
 assert.deepEqual(get(['fuel']),['Gas'])
 assert.deepEqual(get(['atm']),['Branch','Cash','Local','Union'])
 const rows=mapPlaces(box,['atm'],area,root).results
 assert.deepEqual(rows.map(r=>[r.name,r.atmConfirmed,r.atmInferred]),[
  ['Cash',true,false],['Branch',true,true],['Union',false,false],['Local',true,false]
 ])
 assert.deepEqual(get([]),[])
 assert.throws(()=>get(['unknown']))
 assert.throws(()=>mapPlaces([-180,-90,180,90],['fuel'],area,root))
})

test('fuel search follows the unfinished leg, including long segments, without doubling back',()=>{
 const path=[[0,0],[0,.1],[0,.2]],origin=[0,.05],remaining=path.slice(1)
 const context={path,origin,covered:.5,end:1,remaining}
 const rows=[[0,.049],[0,.055],[.01,.06],[0,.101],[0,.08]].map(([lat,lon])=>({lat,lon}))
 const lookup=(box,types)=>{assert.deepEqual(types,['fuel']);return {results:rows}}
 assert.deepEqual(fuelCandidates(context,null,lookup).map(c=>c.row.lon),[.055,.08])
 rows.push({lat:0,lon:.1})
 assert.throws(()=>fuelCandidates(context,null,lookup),/already/)
})

test('fuel routing checks road access, preserves the unvisited suffix and skips excessive detours',async()=>{
 const origin=[0,.01],remaining=[[0,.04],[0,0]],context={origin,remaining,meters:7000}
 const options={places:[null,{name:'Visited'},{name:'Market'},{name:'Home'}],avoid:[[0,1]]}
 const candidates=[1,2,3].map(i=>({row:{lat:0,lon:.01+i*.001,name:'Pump '+i},direct:i*110}))
 const plan=async o=>{
  assert.equal(o.avoid,options.avoid)
  if(o.places[1].name==='Pump 1')throw Error('Disconnected')
  return {snaps:[1,4,2,3],km:o.places[1].name==='Pump 2'?13:7.2,steps:[{km:.6,seconds:75},{arrival:true}]}
 }
 const chosen=await planFuelStop(context,options,candidates,plan)
 assert.deepEqual(chosen.points,[origin,[0,candidates[2].row.lon],...remaining])
 assert.deepEqual(chosen.places.map(p=>p?.name),[undefined,'Pump 3','Market','Home'])
 await assert.rejects(planFuelStop(context,options,candidates.slice(0,2),plan),/unchanged/)
 await assert.rejects(planFuelStop({...context,remaining:Array(9)},options,[],plan),/full/)
})

test('ATM request routes only to a mapped ATM ahead and preserves later stops',async()=>{
 const origin=[0,0],remaining=[[0,.1],[0,.2]]
 const context={origin,remaining,covered:0,path:[origin,...remaining],end:1,meters:22240}
 const candidates=fuelCandidates(context,null,(_,types)=>{
  assert.deepEqual(types,['atm'])
  return {results:[{lat:0,lon:-.01},{lat:0,lon:.02}]}
 },'atm')
 const plan=async()=>({snaps:[0,0,0,0],km:22.24,steps:[{km:2.2,seconds:130},{arrival:true}]})
 const result=await planFuelStop(context,{},candidates,plan,'atm')
 assert.deepEqual(result.points,[origin,[0,.02],...remaining])
 assert.equal(result.places[1].name,'ATM')
 await assert.rejects(planFuelStop(context,{},[],plan,'atm'),/No nearby ATM.*unchanged/)
})

test('cash search includes an ATM just past the parking entrance and skips crypto kiosks',()=>{
 const context={origin:[0,0],path:[[0,0],[0,.02]],covered:0,end:1,remaining:[[0,.02]]}
 const lookup=()=>({results:[
  {name:'Bitcoin ATM',lat:0,lon:.01},
  {name:'Credit Union',atmConfirmed:false,lat:0,lon:.005},
  {name:'Mall ATM',lat:.001,lon:.021},
  {name:'Distant ATM',lat:0,lon:.03}
 ]})
 assert.deepEqual(fuelCandidates(context,null,lookup,'atm').map(c=>c.row.name),['Mall ATM'])
})

test('nearby ATM search includes unconfirmed branches and sorts by distance across tiles',async()=>{
 const rows=[{name:'Machine',lat:33.09,lon:-112,atmConfirmed:true},{name:'Union',lat:33.01,lon:-112,atmConfirmed:false}]
 const data=await nearbyATMs([33,-112],null,([w,s,e,n],types)=>{
  assert.deepEqual(types,['atm'])
  return {partial:false,results:rows.filter(r=>r.lat>=s&&r.lat<=n&&r.lon>=w&&r.lon<=e)}
 })
 assert.deepEqual(data.results.map(r=>[r.business,r.atmConfirmed]),[['Union',false],['Machine',true]])
})

test('hospital and ER destinations require facility evidence before ranking by distance',async t=>{
 const root=mkdtempSync(join(tmpdir(),'medical-map-'))
 t.after(()=>rmSync(root,{recursive:true,force:true}))
 mkdirSync(join(root,'PlaceSearch'))
 const db=new DatabaseSync(join(root,'PlaceSearch','places.sqlite'))
 t.after(()=>db.close())
 db.exec(`CREATE TABLE poi(name,address,city,state,lat,lon,kind,cell);
 INSERT INTO poi VALUES
 ('Animal Hospital','','','AZ',33.001,-112,'amenity=hospital emergency=yes',3298880),
 ('Access road','','','AZ',33.002,-112,'emergency=yes service=emergency_access',3298880),
 ('Emergency Room','','','AZ',33.003,-112,'amenity=hospital emergency=no',3298880),
 ('Medical Center','','','AZ',33.004,-112,'healthcare=hospital',3298880),
 ('Regional Campus','','','AZ',33.01,-112,'amenity=hospital emergency=yes',3298880)`)
 function lookup(box,types){
  const data=mapPlaces(box,types,null,root)
  data.results.push({name:'Helicopters',lat:33,lon:-112,type:'hospital',category:'hospital'})
  return data
 }
 const route=q=>mapDestination(q,[33,-112],true,null,null,lookup,async(_,rows)=>rows)
 assert.equal((await route('hospital')).destination.lat,33.003)
 for(const name of ['emergency room','emergency department','er','e r']){
  assert.equal((await route(name)).destination.name,'Regional Campus')
 }
 db.exec("delete from poi where name='Regional Campus'")
 assert.match((await route('emergency room')).message,/No emergency department/)
 db.exec("insert into poi values ('Emergency Wing','','','AZ',33.015,-112,'healthcare=emergency_ward',3298880)")
 assert.equal((await route('er')).destination.name,'Emergency Wing')
})

test('nearest by road skips unreachable pins and prefers a faster drive over a shorter distance',async()=>{
 const origin=[33,-112]
 const rows=[1,2,3].map(i=>({business:'Example Coffee',address:i+' Main St',lat:33+i*.01,lon:-112,chain:'Coffee'}))
 const rank=(start,list)=>travelTimes(start,list,{drivePreference:'least'},async request=>{
  assert.equal(request.costing_options.auto.use_highways,0)
  assert.deepEqual(request.targets.map(t=>t.lat),rows.map(r=>r.lat))
  return [{to_index:2,time:150,distance:6},{to_index:0,time:null,distance:null},{to_index:1,time:270,distance:3}]
 })
 const results=await rank(origin,rows)
 assert.deepEqual(results.map(r=>r.travelSeconds),[150,270])
 assert.equal(results[0].travelMeters,6000)
 const named=await mapDestination('example coffee',origin,true,{search:()=>rows},null,null,rank)
 assert.equal(named.destination.address,'3 Main St')
 const category=await mapDestination('coffee shop',origin,true,null,null,()=>({results:rows.map(r=>({...r,name:r.business}))}),rank)
 assert.equal(category.destination.lat,33.03)
 const stores=await rankStores(origin,{installed:true,results:[{locations:rows}]},rank)
 assert.equal(stores.results[0].address,'3 Main St')
 const none=await mapDestination('example coffee',origin,true,{search:()=>rows},null,null,async()=>[])
 assert.match(none.message,/No reachable/)
})

test('fuel and ATM stops compare elapsed time up to the first arrival only',async()=>{
 const context={origin:[0,0],remaining:[[0,.1]],meters:10000}
 const candidates=[1,2].map(i=>({row:{name:'Stop '+i,lat:0,lon:i*.01}}))
 const plan=async({points})=>{
  const first=points[1][1]===.01
  return {km:first?10:11,snaps:[0,1,0],steps:[{seconds:first?180:120,km:first?1:2},{arrival:true},{seconds:first?50:600}]}
 }
 for(const type of ['fuel','atm'])assert.equal((await planFuelStop(context,{},candidates,plan,type)).station.name,'Stop 2')
})

test('nearest results change with travel mode and use the route preferences',async()=>{
 const rows=[1,2,3].map(i=>({lat:33,lon:-112+i*.01}))
 for(const [index,mode] of ['auto','pedestrian','bicycle'].entries()){
  const results=await travelTimes([33,-112],rows,{mode,bikePreference:'quiet'},async req=>{
   assert.equal(req.costing,mode)
   assert.deepEqual(req.costing_options,{[mode]:mode==='pedestrian'?{sidewalk_factor:.9,walkway_factor:.95}:{}})
   return rows.map((_,i)=>({to_index:i,distance:i+1,time:i===index?10:100}))
  })
  assert.equal(results[0].lon,rows[index].lon)
 }
})
