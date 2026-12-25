import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtemp,rm,readFile} from 'node:fs/promises'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {bulkMetrics,aerial,grid,url,key,regions} from '../naip.js'
const box=[-112.01,33.67,-111.99,33.68]
test('NAIP cells span a longitude boundary without rounding gaps',()=>{
 assert.deepEqual(grid(box),[[-11201,3367],[-11200,3367]])
 assert.match(url(grid(box)[0]),/bbox=-112.0100,33.6700,-112.0000,33.6800/)
 for(const bad of [[0,0,1,1],[-115,35,-110,33],[],[...box,2]])assert.throws(()=>grid(bad))
})
test('NAIP retries preserve files and saved areas survive restart without network',async t=>{
 const root=await mkdtemp(join(tmpdir(),'fbnaip'))
 t.after(()=>rm(root,{recursive:true,force:true}))
 let calls=0
 const a=aerial(root,async()=>{if(++calls===2)throw Error();return Buffer.from('photo')})
 const save=async()=>{
  a({action:'save',name:'Test',box})
  while(a({action:'status'}).busy)await new Promise(r=>setTimeout(r,5))
 }
 await save()
 assert.deepEqual(aerial(root)({action:'status'}).draft,{name:'Test',box})
 assert.equal(a({action:'estimate',box}).count,1)
 await save()
 const offline=aerial(root,()=>assert.fail())
 assert.equal(offline({action:'status'}).draft,null)
 assert.equal(calls,3)
 assert.equal(offline({action:'estimate',box}).count,0)
 assert.equal(offline({action:'status'}).areas[0].name,'Test')
 assert.equal(await readFile(join(root,key(grid(box)[0])),'utf8'),'photo')
})
test('USGS metadata after JPEG is allowed, incomplete responses rejected',async()=>{
 const {jpeg}=await import('../naip.js')
 const file=Buffer.alloc(3000)
 Buffer.from([255,216,255,192,0,17,8,6,0,6,0]).copy(file)
 file.writeUInt16BE(0xffd9,2700)
 assert.equal(jpeg(file).length,2702)
 assert.throws(()=>jpeg(file.subarray(0,2600)))
 assert.throws(()=>jpeg(Buffer.from('Service unavailable')))
})
test('a multi-batch selection saves once and skips existing tiles',async t=>{
 const root=await mkdtemp(join(tmpdir(),'fb-large'))
 t.after(()=>rm(root,{recursive:true,force:true}))
 const box=[-112.15,33.6,-111.97,33.75]
 const batches=new Set()
 const a=aerial(root,async()=>{batches.add(a({action:'status'}).progress.split(' · ')[0]);return Buffer.from('photo')})
 assert.equal(a({action:'estimate',box}).count,270)
 a({action:'save',box,name:'Large'})
 while(a({action:'status'}).busy)await new Promise(r=>setTimeout(r,10))
 assert.equal(batches.size,3)
 assert.equal(a({action:'status'}).areas.length,1)
 assert.equal(a({action:'estimate',box}).count,0)
 assert.equal(grid([-113,33,-112,34]).length,10000)
 assert.equal(grid([-113,33,-112,35]).length,20000)
})
test('resume skips saved cells, waits for network, then turns each tile green',async t=>{
 const root=await mkdtemp(join(tmpdir(),'fb-progress'))
 t.after(()=>rm(root,{recursive:true,force:true}))
 let n=0
 const a=aerial(root,async()=>{if(++n===2)throw Error('Interrupted');return Buffer.from('jpg')})
 a({action:'save',name:'Trip',box})
 await new Promise(done=>setImmediate(done))
 assert.equal(a({action:'status'}).coverage.bits,'10')
 let tries=0
 const b=aerial(root,async cell=>{
  assert.deepEqual(cell,[-11200,3367])
  if(++tries===1)throw Object.assign(Error('Offline'),{code:6})
  return Buffer.from('jpg')
 },1)
 assert.equal(b({action:'resume'}).coverage.bits,'10')
 await new Promise(done=>setTimeout(done,30))
 assert.equal(b({action:'status'}).coverage.bits,'11')
 assert.equal(tries,2)
 const c=aerial(root,async()=>{throw Object.assign(Error('Offline'),{code:6})})
 c({action:'save',box:[-113,33,-112.99,33.01],name:'Paused'})
 await new Promise(done=>setImmediate(done))
 c({action:'cancel'})
 assert.equal(aerial(root)({action:'resume'}).busy,false)
})
test('grouped requests preserve existing files, crop north up and resume',async t=>{
 const {locate,packKey,packs}=await import('../naip.js')
 const {writeFile,readdir}=await import('node:fs/promises')
 const root=await mkdtemp(join(tmpdir(),'fb-group'))
 t.after(()=>rm(root,{recursive:true,force:true}))
 const box=[-112.03,33.64,-112,33.66],cells=grid(box)
 await writeFile(join(root,key(cells[0])),'old')
 const calls=[]
 const a=aerial(root,async(cell,signal,side)=>{calls.push(url(cell,side));return Buffer.from('new')})
 a({action:'save',box,name:'Mix'})
 while(a({action:'status'}).busy)await new Promise(done=>setImmediate(done))
 assert.equal(calls.length,2)
 assert.match(calls[0],/bbox=-112.0200,33.6400,-112.0000,33.6600.*size=3072,3072/)
 const files=await readdir(root)
 assert.ok(files.includes(packKey(cells[1])))
 assert.equal(await readFile(join(root,key(cells[0])),'utf8'),'old')
 assert.deepEqual([1,2,4,5].map(i=>locate(cells[i],f=>files.includes(f)).crop),[[0,1536],[1536,1536],[0,0],[1536,0]])
 assert.equal(aerial(root)({action:'estimate',box}).count,0)
 assert.equal(a({action:'status'}).coverage.bits,'111111')
 assert.equal(packs(grid([-113,33,-112,34])).length,2500)
})
test('invalid large response falls back to four individual cells',async t=>{
 const root=await mkdtemp(join(tmpdir(),'fb-fallback'))
 t.after(()=>rm(root,{recursive:true,force:true}))
 const sides=[]
 const a=aerial(root,async(cell,signal,side)=>{
  sides.push(side)
  if(side===2)throw Error('Unexpected image')
  return Buffer.from('single')
 })
 a({action:'save',box:[-112.02,33.64,-112,33.66],name:'Fallback'})
 while(a({action:'status'}).busy)await new Promise(done=>setImmediate(done))
 assert.deepEqual(sides,[2,1,1,1,1])
 assert.equal(a({action:'status'}).coverage.bits,'1111')
})
test('two requests maximum with out-of-order completion and no duplicate tiles',async t=>{
 const root=await mkdtemp(join(tmpdir(),'fb-pair'))
 t.after(()=>rm(root,{recursive:true,force:true}))
 const calls=new Set()
 let running=0,peak=0
 const a=aerial(root,async(cell,signal,side)=>{
  calls.add(key(cell))
  peak=Math.max(peak,++running)
  await new Promise(done=>setTimeout(done,calls.size===1?25:3))
  running--
  return Buffer.from('jpeg')
 })
 const box=[-112.08,33.6,-112,33.62]
 a({action:'save',box,name:'Parallel'})
 while(a({action:'status'}).busy)await new Promise(done=>setTimeout(done,4))
 assert.equal(peak,2)
 assert.equal(calls.size,4)
 assert.equal(a({action:'status'}).coverage.bits,'1'.repeat(16))
})
test('on service throttling requeue second lane without losing work',async t=>{
 const root=await mkdtemp(join(tmpdir(),'fb-backoff'))
 t.after(()=>rm(root,{recursive:true,force:true}))
 let n=0
 const a=aerial(root,async()=>{
  if(++n===2)throw Object.assign(Error(),{code:22,stderr:'returned error: 429'})
  return Buffer.from('jpeg')
 },1)
 a({action:'save',box,name:'backoff'})
 while(a({action:'status'}).busy)await new Promise(done=>setTimeout(done,5))
 assert.equal(n,3)
 assert.equal(a({action:'status'}).coverage.bits,'11')
})
test('gateway outage reports timing, backs off and keeps the pending group',async t=>{
 const root=await mkdtemp(join(tmpdir(),'fb-gateway'))
 t.after(()=>rm(root,{recursive:true,force:true}))
 let calls=0
 const a=aerial(root,async()=>{
  if(!calls++)throw Object.assign(Error(),{code:22,http:504,seconds:60,bytes:0})
  return Buffer.from('jpeg')
 },100)
 const status=()=>a({action:'status'})
 a({action:'save',box:[-112.01,33.67,-111.99,33.69],name:'test'})
 await new Promise(resolve=>setImmediate(resolve))
 assert.match(status().failures[0].cause,/504.*Gateway timeout/)
 assert.equal(status().failures[0].seconds,60)
 assert.equal(status().limited,true)
 assert.ok(status().retryAt>Date.now())
 while(status().busy)await new Promise(resolve=>setTimeout(resolve,10))
 assert.equal(status().coverage.bits,'1111')
 assert.ok(status().lastSaved)
 assert.equal(status().retryAt,0)
})
test('distinguishes timeout, DNS and explicit rate limiting',async()=>{
 const {explainFailure}=await import('../naip.js')
 assert.match(explainFailure({code:28,first:0,bytes:0}).cause,/before first byte/)
 assert.match(explainFailure({code:6}).cause,/DNS/)
 assert.match(explainFailure({code:22,stderr:'returned error: 429'}).cause,/Rate limit/)
})
test('recover parallelism twice after gateway and rate-limit failures',async t=>{
 const root=await mkdtemp(join(tmpdir(),'fb-recover'))
 t.after(()=>rm(root,{recursive:true,force:true}))
 let running=0,peak=0,errors=0,recoveries=0,previous=false
 const saved=new Set(),states=[]
 const a=aerial(root,async cell=>{
  const {limited,streak}=a({action:'status'})
  if(previous&&!limited)recoveries++
  previous=limited
  peak=Math.max(peak,++running)
  const fail=running===2&&errors<2
  if(limited)states.push(streak)
  await new Promise(resolve=>setTimeout(resolve,fail?1:5))
  running--
  if(fail)throw Object.assign(Error(),{http:[504,429][errors++],code:22})
  assert.ok(!saved.has(key(cell)))
  saved.add(key(cell))
  return Buffer.from('jpeg')
 },2)
 a({action:'save',box:[-112.16,33.6,-112,33.61],name:'Recover'})
 while(a({action:'status'}).busy)await new Promise(resolve=>setTimeout(resolve,5))
 assert.equal(peak,2)
 assert.equal(errors,2)
 assert.equal(recoveries,2)
 assert.deepEqual(states,[0,1,2,0,1,2])
 assert.equal(saved.size,16)
 assert.equal(a({action:'status'}).coverage.bits,'1'.repeat(16))
})

test('fresh bulk job archives old packs and USGS fills only uncovered cells',async t=>{
 const root=await mkdtemp(join(tmpdir(),'fb-bulk'))
 t.after(()=>rm(root,{recursive:true,force:true}))
 const {writeFile,readdir}=await import('node:fs/promises')
 const box=[-112,33,-111.96,33.04]
 await (await import('node:fs/promises')).mkdir(join(root,'.partials'))
 for(const file of ['-11200_3300.zip','-11100_3310.zip'])await writeFile(join(root,'.partials',file),'old')
 await writeFile(join(root,'-11200_3300.2x2.jpg'),'old')
 await writeFile(join(root,'-11100_3310.jpg'),'outside')
 let total,missing=[]
 const api=aerial(root,async cell=>{missing.push(cell);return Buffer.from('fallback')},1,async(dir,cells,signal,report)=>{
  total=cells.length
  for(const cell of cells.slice(1)){
   await writeFile(join(dir,key(cell)),'new')
   report({saved:cell})
  }
 })
 api({action:'save',box,name:'Example',fresh:true})
 for(let i=0;i<100&&api({action:'status'}).busy;i++)await new Promise(r=>setTimeout(r,10))
 assert.deepEqual(await readdir(join(root,'.partials')),['-11100_3310.zip'])
 assert.equal(total,16)
 assert.deepEqual(missing,[[-11200,3300]])
 assert.equal(api({action:'status'}).coverage.bits,'1'.repeat(16))
 const backup=(await readdir(root)).find(f=>f.startsWith('.previous-'))
 assert.equal(await readFile(join(root,backup,'-11200_3300.2x2.jpg'),'utf8'),'old')
 assert.equal(await readFile(join(root,'-11100_3310.jpg'),'utf8'),'outside')
})

test('large selections split into bounded windows, skipping completed cells',()=>{
 const view={x:-11500,y:3300,width:500,height:200,flags:Buffer.alloc(100000,48)}
 view.flags[0]=49
 const found=new Set()
 for(const cells of regions(view)){
  assert.ok(cells.length<=128*128)
  for(const cell of cells)found.add(key(cell))
 }
 assert.equal(found.size,99999)
 assert.ok(!found.has(key([view.x,view.y])))
})

test('telemetry counts overlapping guard intervals once and freezes on completion',()=>{
 let now=0
 const m=bulkMetrics(()=>now)
 m.record({stage:'pause',lane:1})
 now=1000;m.record({stage:'pause',lane:2})
 now=2000;m.record({stage:'resume',lane:1})
 now=3000;assert.equal(m.snapshot().paused,3)
 m.record({stage:'resume',lane:2})
 m.record({stage:'conversion',warp:.1,encode:.05,complete:true,peakMiB:105})
 m.record({stage:'transfer',bytes:300,seconds:2})
 now=4000;m.finish();now=9000
 assert.deepEqual(m.snapshot(),{elapsed:4,paused:3,conversions:1,warp:.1,encode:.05,complete:1,peakMiB:105,photos:1,bytes:300,transfer:2})
})

test('bulk imagery expands all four bounds without requesting surrounding gaps',async t=>{
 const root=await mkdtemp(join(tmpdir(),'fb-edges-'))
 t.after(()=>rm(root,{recursive:true,force:true}))
 const {writeFile}=await import('node:fs/promises')
 const {displayNAIP}=await import('../naip.js')
 const box=[-112,33,-111.96,33.04]
 let calls=0
 const api=aerial(root,async()=>assert.fail('unexpected fallback'),1,async(dir,cells,signal,report,selection)=>{
  calls++
  assert.deepEqual(selection,[-11200,3300,-11196,3304])
  for(const extra of [[-11201,3299],[-11196,3304]]){
   await writeFile(join(dir,extra.join('_')+'.png'),'edge')
   report({extra})
  }
  for(const cell of cells){
   await writeFile(join(dir,key(cell)),'image')
   report({saved:cell})
  }
 })
 api({action:'save',box,name:'All edges'})
 for(let i=0;i<100&&api({action:'status'}).busy;i++)await new Promise(r=>setTimeout(r,10))
 const status=api({action:'status'})
 assert.equal(calls,1)
 assert.deepEqual(status.areas[0].extent,[-112.01,32.99,-111.95,33.05])
 assert.equal(status.coverage.total,16)
 assert.equal(displayNAIP(root).length,18)
 assert.equal(api({action:'estimate',box:status.extent}).count,20)
})
