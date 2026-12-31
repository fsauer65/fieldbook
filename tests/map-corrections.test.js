import {test} from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {mapCorrections} from '../map-corrections.js'
import {tracker} from '../guidance.js'

const point=[0,0],radius=12
const roads=[
 [3,'Main',[[0,-.002],[0,0],[0,.002]],1],
 [4,'Pine',[[0,0],[.002,0]],2],
 [3,'Main',[[0,.002],[0,.004]],3],
 [3,'Main',[[.001,.003],[.002,.003]],4],
 [4,'',[[.002,0],[.004,0]],5]
]
const region={draw:()=>({roads})}
const box=[-.01,-.01,.01,.01]
function setup(t){
 const dir=mkdtempSync(join(tmpdir(),'fieldbook-corrections-'))
 t.after(()=>rmSync(dir,{recursive:true,force:true}))
 return ()=>mapCorrections(dir,region)
}
function route(){
 return {path:[[.002,0],point,[0,.002]],steps:[
  {shape:0,departure:true,names:['Main'],instruction:'Head south on Main.'},
  {shape:1,type:15,streetTurn:true,names:['Pine'],instruction:'Turn left onto Pine.'},
  {shape:2,arrival:true,instruction:'Arrive.'}
 ],trafficSignals:()=>[],stopSigns:()=>[],signalsBetween:()=>undefined,stopsBetween:()=>[]}
}
test('directional corrections update an active route, survive restart, and can be cleared',t=>{
 const load=setup(t),edits=load(),trip=edits.apply(route())
 const {junction}=edits.edit({point:[.00002,0],radius})
 assert.deepEqual(junction.arms.map(a=>a.travel),['Northbound','Southbound','Westbound'])
 const set=(...kinds)=>edits.edit({point,radius,action:'controls',kinds})
 set(null,'stop','light')
 assert.deepEqual(trip.stopSigns(box),[1])
 assert.deepEqual(trip.trafficSignals(box),[])
 const cue=()=>tracker(trip,'auto')({time:0,lat:.002,lon:0,speedMps:8},0)
 assert.match(cue().voiceText,/next stop sign/)
 assert.match(cue().turn.instruction,/next stop sign/)
 const back=load().apply({...route(),path:[[0,.002],point,[.002,0],point,[-.002,0]]})
 assert.deepEqual(back.trafficSignals(box),[1])
 assert.deepEqual(back.stopSigns(box),[3])
 set(null,'light',null)
 assert.match(cue().voiceText,/next light/)
 assert.deepEqual(trip.stopSigns(box),[])
 set(null,null,null)
 assert.deepEqual(load().draw({roads},box).controls,[])
 assert.deepEqual(trip.trafficSignals(box),[])
 assert.throws(()=>set('stop'))
 assert.throws(()=>set(null,'bad',null))
})
test('block and connected names remain local, update labels and instructions, and reset',t=>{
 const load=setup(t),edits=load()
 const blocks=edits.edit({point}).blocks
 const north=blocks.find(b=>b.toward==='North')
 const change=(key,name,scope='block')=>edits.edit({point,key,name,scope,action:'street'})
 change(north.key,'Local Street')
 const labels=()=>load().draw({roads},box).roads.map(r=>r[1])
 assert.equal(labels().filter(n=>n==='Local Street').length,1)
 assert.equal(load().apply(route()).steps[0].instruction,'Head south on Local Street.')
 change(north.key,'Whole Street','street')
 assert.equal(labels().filter(n=>n==='Whole Street').length,2)
 assert.equal(labels().filter(n=>n==='Main').length,1)
 change(north.key,'','street')
 assert.deepEqual(labels(),roads.map(r=>r[1]))
 change(blocks.find(b=>b.name==='Pine').key,'Juniper')
 assert.equal(load().apply(route()).steps[1].instruction,'Turn left onto Juniper.')
 const middle=[0,.003],key=edits.edit({point:middle}).blocks[0].key
 edits.edit({point:middle,key,name:'New Road',action:'street'})
 assert.ok(labels().includes('New Road'))
 assert.throws(()=>change('not-a-block','Bad'))
})

test('place renames persist by OSM feature, survive road edits, and reset to the latest source',t=>{
 const open=setup(t),edits=open()
 const row={osm:'n4321',name:'Kings Döner',lat:0,lon:0,type:'food'}
 const edit={action:'place',point,osm:row.osm,type:row.type,name:' New Café '}
 edits.edit(edit)
 const {blocks}=edits.edit({point})
 edits.edit({action:'street',point,key:blocks[0].key,name:'Test Street'})
 const saved=open()
 assert.deepEqual(saved.place(row),{...row,name:'New Café',originalName:row.name})
 assert.equal(saved.place({...row,osm:'n5678'}).name,row.name)
 const updated={...row,lat:.00005,name:'New tenant'}
 assert.equal(saved.place(updated).name,'New Café')
 saved.edit({...edit,name:''})
 assert.deepEqual(open().place(updated),updated)
})

test('place corrections in legacy maps stay scoped to the category and coordinates',t=>{
 const edits=setup(t)()
 const row={type:'food',lat:0,lon:0,name:'Restaurant'}
 const change={action:'place',point,type:'food',name:'Café'}
 edits.edit(change)
 assert.equal(edits.place(row).name,'Café')
 assert.equal(edits.place({...row,lon:.0001}).name,row.name)
 assert.equal(edits.place({...row,type:'fuel'}).name,row.name)
 for(const bad of [{name:'a\nb'},{name:'a'.repeat(101)},{type:''},{osm:'bad'},{point:[100,0]}])
  assert.throws(()=>edits.edit({...change,...bad}))
})

test('offline review groups connected ways and folds repeated edits and undo into current changes',t=>{
 const open=setup(t),edits=open()
 const {blocks}=edits.edit({point})
 const key=blocks.find(b=>b.name==='Pine').key
 edits.edit({point,key,action:'street',scope:'street',name:'Forest'})
 assert.equal(open().count(),1)
 const set=kinds=>edits.edit({point,action:'controls',kinds})
 set(['stop',null,'light'])
 assert.equal(open().count(),2)
 assert.match(open().pending()[0].summary,/Northbound traffic on Main.*stop sign.*Westbound traffic on Forest.*traffic light/)
 set([null,null,'light'])
 assert.equal(open().count(),2)
 assert.doesNotMatch(open().pending()[0].summary,/stop sign/)
 set([null,null,null])
 edits.edit({point,key,action:'street',scope:'street',name:''})
 assert.equal(open().count(),0)
})

test('only explicitly reviewed changes send one public note, preserving the local rename',async t=>{
 const open=setup(t),edits=open()
 const edit={action:'place',point,type:'food',osm:'n123',original:'Old café',name:'New café'}
 edits.edit(edit)
 const [change]=edits.pending()
 assert.match(change.summary,/Old café.*New café/)
 const body={id:change.id,text:'I visited the new café.'}
 let calls=0
 const mock=async(url,options)=>{
  calls++
  assert.equal(url,'https://api.openstreetmap.org/api/0.6/notes.json')
  assert.equal(options.method,'POST')
  assert.deepEqual(JSON.parse(options.body),{lat:0,lon:0,text:body.text})
  return {ok:true,json:async()=>({properties:{id:987}})}
 }
 await assert.rejects(edits.submit(body,mock),/confirm/)
 assert.equal(calls,0)
 body.confirmed=true
 const sending=edits.submit(body,mock)
 await assert.rejects(edits.submit(body,mock),/already|another/i)
 assert.deepEqual(await sending,{note:987})
 assert.equal(open().count(),0)
 assert.equal(open().place({osm:'n123'}).name,'New café')
 await assert.rejects(open().submit(body,mock),/no longer/)
 edits.edit({...edit,name:'Another café'})
 assert.equal(open().count(),1)
 await assert.rejects(edits.submit(body,mock),/no longer/)
 assert.equal(calls,1)
})

test('offline failures retain changes and ambiguous delivery requires manual duplicate verification',async t=>{
 const open=setup(t),edits=open()
 edits.edit({point,action:'controls',kinds:['stop',null,null]})
 const body={id:edits.pending()[0].id,text:'Verified stop sign.',confirmed:true}
 await assert.rejects(edits.submit(body,async()=>{throw Error('Offline',{cause:{code:'ENOTFOUND'}})}),/connect/)
 assert.equal(open().pending()[0].uncertain,false)
 await assert.rejects(edits.submit(body,async()=>({ok:false,status:403})),/Anonymous/)
 await assert.rejects(edits.submit(body,async()=>{throw Error('Timeout')}),/delivery/)
 assert.equal(open().pending()[0].uncertain,true)
 await assert.rejects(open().submit(body,()=>assert.fail()),/existing note/)
})

test('manual crosswalks survive restart, support reverse lookup and stay separate from vehicle controls',t=>{
 const load=setup(t),edits=load()
 const a=[0,-.0002],b=[0,.0002]
 edits.edit({point,action:'controls',kinds:['stop',null,null]})
 edits.edit({action:'crosswalk',point:a,end:b})
 const saved=load()
 assert.equal(saved.count(),2)
 assert.equal(saved.pending().find(r=>r.kind==='Crosswalk').point[1],0)
 assert.deepEqual(saved.edit({point}).crosswalk,[a,b])
 assert.deepEqual(saved.draw({roads},[-.0001,-.0001,.0001,.0001]).localCrossings,[[a,b]])
 assert.deepEqual(saved.draw({roads},[1,1,1.01,1.01]).localCrossings,[])
 assert.ok(saved.usesCrossing([[0,.001],point,[0,-.001]],[]))
 assert.ok(!saved.usesCrossing([[-.001,0],point,[.001,0]],[]))
 saved.edit({action:'crosswalk',point:b,end:a})
 assert.equal(saved.count(),2)
 saved.edit({action:'removeCrosswalk',point:a,end:b})
 assert.equal(load().count(),1)
 assert.equal(load().edit({point}).junction.arms[0].kind,'stop')
 assert.equal(load().edit({point}).crosswalk,undefined)
 for(const end of [null,point,[90,0],[0,.01],[NaN,0]])
  assert.throws(()=>saved.edit({action:'crosswalk',point,end}),/curbs/)
})
test('point-only crossing signals count on pedestrian paths but not passing vehicle roads',t=>{
 const dir=mkdtempSync(join(tmpdir(),'fieldbook-signals-'))
 t.after(()=>rmSync(dir,{recursive:true,force:true}))
 const saved=mapCorrections(dir,{crossingPaths:()=>[[point]]})
 const matches=use=>saved.usesCrossing([[0,-.001],point,[0,.001]],[{use,begin_shape_index:0,end_shape_index:2}])
 assert.ok(matches('footway'))
 assert.equal(matches('road'),false)
})
