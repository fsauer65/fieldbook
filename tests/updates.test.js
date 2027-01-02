import {test} from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,mkdirSync,writeFileSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {EventEmitter} from 'node:events'
import {PassThrough} from 'node:stream'
import {updates} from '../updates.js'
test('updates require an explicit known dataset, serialize, and reload only on success',t=>{
 const folder=mkdtempSync(join(tmpdir(),'fieldbook-test-'))
 t.after(()=>rmSync(folder,{recursive:true,force:true}))
 mkdirSync(join(folder,'US'))
 writeFileSync(join(folder,'US','stores.sqlite'),'original')
 let worker,calls=0
 const u=updates(()=>calls++,folder,()=>worker=Object.assign(new EventEmitter(),{stdout:new PassThrough()}))
 assert.equal(u.status().data.stores.updated,false)
 assert.equal(worker,undefined)
 assert.throws(()=>u.start('../other'))
 assert.throws(()=>u.start('places'))
 u.start('stores')
 assert.throws(()=>u.start('stores'))
 worker.stdout.write('records 120\n')
 assert.match(u.status().message,/120/)
 worker.emit('close',1)
 assert.equal(calls,0)
 assert.match(u.status().message,/unchanged/)
 u.start('stores')
 worker.emit('close',0)
 assert.equal(calls,1)
})

test('business refresh validates scope and resumes the saved area on startup',t=>{
 const root=mkdtempSync(join(tmpdir(),'fieldbook-business-'))
 t.after(()=>rmSync(root,{recursive:true,force:true}))
 for(const dir of ['Businesses','Updates'])mkdirSync(join(root,dir))
 const calls=[]
 let worker
 const launch=(_,args)=>{
  calls.push(args)
  return worker=Object.assign(new EventEmitter(),{stdout:new PassThrough()})
 }
 const u=updates(()=>{},root,launch)
 assert.equal(u.status().data.business.states.length,51)
 assert.throws(()=>u.start('business','../AZ'))
 assert.throws(()=>u.start('business'))
 u.start('business','US')
 assert.equal(calls[0].at(-1),'US')
 worker.stdout.write('progress AZ 3 51 40 Comparing listings\n')
 assert.match(u.status().message,/AZ · 3 of 51.*40 min/)
 worker.emit('close',1)
 writeFileSync(join(root,'Updates','business-job.json'),JSON.stringify({scope:'AZ',remaining:['AZ']}))
 for(const device of [undefined,'other']){
  const paused=updates(()=>{},root,launch,device)
  assert.equal(paused.status().active,'')
  assert.equal(paused.status().data.business.confirmResume,true)
 }
 writeFileSync(join(root,'Updates','business-job.json'),JSON.stringify({scope:'AZ',remaining:['AZ'],device:'here'}))
 assert.equal(updates(()=>{},root,launch,'other').status().active,'')
 assert.equal(calls.length,1)
 const resumed=updates(()=>{},root,launch,'here')
 assert.equal(calls[1].at(-1),'AZ')
 assert.equal(resumed.status().active,'business')
 worker.emit('close',0)
 assert.match(resumed.status().message,/complete/)
})

test('optional iFixit detects a complete drive and resumes an incomplete index',t=>{
 const root=mkdtempSync(join(tmpdir(),'fieldbook-repairs-'))
 t.after(()=>rmSync(root,{recursive:true,force:true}))
 const file='ifixit_en_all_2026-12.zim',dir=join(root,'Vectors',file)
 const worker=Object.assign(new EventEmitter(),{stdout:new PassThrough()})
 let launches=0
 const app=updates(()=>{},root,(exe,args)=>{
  launches++
  assert.match(exe,/python(3|\.exe)$/)
  assert.deepEqual(args,['-IB','scripts/importers.py','ifixit',root])
  return worker
 })
 assert.deepEqual(app.status().data.ifixit,{present:false,ready:false})
 writeFileSync(join(root,file),'zim')
 mkdirSync(dir,{recursive:true})
 for(const f of ['ids','vectors','signs'])writeFileSync(join(dir,f),'data')
 const save=cursor=>writeFileSync(join(dir,'state.json'),JSON.stringify({source:file,cursor,count:100001,total:10}))
 save(5)
 assert.equal(app.start('ifixit').active,'ifixit')
 save(10)
 assert.equal(app.status().data.ifixit.ready,false)
 writeFileSync(join(dir,'clusters'),'index')
 worker.emit('close',0)
 assert.equal(app.start('ifixit').data.ifixit.ready,true)
 assert.equal(launches,1)
})

test('Inventory updates report progress, serialize and invalidate only successful changes',t=>{
 const root=mkdtempSync(join(tmpdir(),'fieldbook-food-'))
 t.after(()=>rmSync(root,{recursive:true,force:true}))
 let worker,command
 const reloaded=[]
 const app=updates(name=>reloaded.push(name),root,(exe,args)=>{
  command=args
  return worker=Object.assign(new EventEmitter(),{stdout:new PassThrough()})
 })
 for(const [name,file] of [['usda','BrandedFoods.sqlite'],['world-foods','OpenFoodFacts.sqlite'],['food-images','FoodImages.sqlite']]){
  assert.equal(app.status().data[name].updated,false)
  app.start(name)
  assert.deepEqual(command,['-IB','scripts/importers.py',name,root])
  assert.throws(()=>app.start('usda'),/already running/)
  worker.stdout.write('Food Checking records…\n')
  assert.equal(app.status().message,'Checking records…')
  if(name==='food-images'){
   worker.stdout.write('123 processed; 3 photos, 0 labels this batch\n')
   assert.match(app.status().message,/123 product photo/)
  }
  writeFileSync(join(root,file),'sample')
  worker.emit('close',0)
  assert.ok(app.status().data[name].date>0)
  assert.match(app.status().message,/updated/)
 }
 app.start('usda')
 worker.stdout.write('Current release already installed\n')
 worker.emit('close',0)
 assert.match(app.status().message,/already up to date/)
 app.start('food-images')
 worker.emit('close',1)
 assert.match(app.status().message,/resume/)
 app.start('world-foods')
 worker.emit('close',1)
 assert.match(app.status().message,/preserved/)
 assert.deepEqual(reloaded,['usda','world-foods','food-images'])
})

test('Overture refresh is independent, tracks installed states and supports retry',t=>{
 const root=mkdtempSync(join(tmpdir(),'fieldbook-directory-'))
 t.after(()=>rmSync(root,{recursive:true,force:true}))
 const reloads=[]
 let worker
 const u=updates(name=>reloads.push(name),root,(_,args)=>{
  assert.deepEqual(args,['-IB','scripts/importers.py','overture',root])
  return worker=Object.assign(new EventEmitter(),{stdout:new PassThrough()})
 })
 assert.throws(()=>u.start('overture'))
 for(const path of ['US','Businesses','Overture'])mkdirSync(join(root,path))
 writeFileSync(join(root,'US/stores.sqlite'),'stores')
 assert.equal(u.start('overture').data.overture.count,0)
 worker.stdout.write('Directory Building DC · 1 of 51\n')
 assert.match(u.status().message,/Building DC/)
 assert.throws(()=>u.start('business','US'))
 writeFileSync(join(root,'Overture/DC.sqlite'),'verified')
 worker.emit('close',1)
 assert.match(u.status().message,/resume/)
 assert.equal(u.start('overture').data.overture.count,1)
 worker.emit('close',0)
 assert.deepEqual(reloads,['overture','overture'])
 assert.match(u.status().message,/updated/)
})

test('elevation requires installed maps and only starts by request, with progress and retry',async t=>{
 const root=mkdtempSync(join(tmpdir(),'fieldbook-elevation-'))
 t.after(()=>rmSync(root,{recursive:true,force:true}))
 const folder=join(root,'Maps','elevation')
 let worker,args,completed
 const updater=updates(()=>assert.fail('unrelated catalog reload'),root,(exe,a)=>{
  args=a
  return worker=Object.assign(new EventEmitter(),{stdout:new PassThrough()})
 })
 assert.throws(()=>updater.start('elevation'),/Unavailable/)
 mkdirSync(folder,{recursive:true})
 for(const file of ['ready','region.json'])writeFileSync(join(root,'Maps',file),'')
 assert.equal(updater.status().data.elevation.ready,false)
 assert.equal(worker,undefined)
 updater.start('elevation')
 assert.deepEqual(args,['-IB','scripts/importers.py','elevation',root])
 worker.stdout.write('Elevation 34 of 1385 USGS files\n')
 assert.match(updater.status().message,/34 of 1385/)
 writeFileSync(join(folder,'terrain.building'),'partial')
 worker.kill=()=>true
 updater.start('elevation','pause')
 assert.match(updater.status().message,/Pausing/)
 worker.emit('close',1)
 assert.equal(updater.status().data.elevation.pending,true)
 assert.match(updater.status().message,/paused/i)
 updater.start('elevation',undefined,ok=>completed=ok)
 writeFileSync(join(folder,'terrain.sqlite'),'ready')
 worker.emit('close',0)
 await Promise.resolve()
 assert.equal(completed,true)
 assert.equal(updater.status().data.elevation.ready,true)
 const last=worker
 updater.start('elevation')
 assert.equal(worker,last)
})

test('state upgrades validate the area, track separate progress and leave the next selection available',t=>{
 const root=mkdtempSync(join(tmpdir(),'fieldbook-area-'))
 t.after(()=>rmSync(root,{recursive:true,force:true}))
 const folder=join(root,'Maps','elevation')
 mkdirSync(folder,{recursive:true})
 for(const file of ['ready','region.json'])writeFileSync(join(root,'Maps',file),'')
 writeFileSync(join(folder,'terrain-AZ.building'),'partial')
 const calls=[]
 let child
 const updater=updates(()=>{},root,(exe,args)=>{
  calls.push(args)
  return child=Object.assign(new EventEmitter(),{stdout:new PassThrough()})
 })
 const initial=updater.status().data.elevation
 assert.equal(Object.keys(initial.areas).length,52)
 assert.ok(initial.areas.AZ.space<initial.areas.US.space)
 assert.deepEqual(initial.paused,['AZ'])
 for(const bad of ['XX','../AZ','',42])assert.throws(()=>updater.start('elevation',bad),/area/)
 updater.start('elevation','AZ')
 assert.equal(calls[0].at(-1),'AZ')
 assert.equal(updater.status().data.elevation.building,'AZ')
 writeFileSync(join(folder,'terrain-AZ.sqlite'),'ready')
 child.emit('close',0)
 assert.deepEqual(updater.status().data.elevation.saved,['AZ'])
 assert.equal(updater.status().data.elevation.ready,false)
 updater.start('elevation','AZ')
 assert.equal(calls.length,1)
 updater.start('elevation','DC')
 assert.equal(calls[1].at(-1),'DC')
 child.emit('close',1)
})
