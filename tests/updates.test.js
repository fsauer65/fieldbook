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
 const resumed=updates(()=>{},root,launch)
 assert.equal(calls[1].at(-1),'AZ')
 assert.equal(resumed.status().active,'business')
 worker.emit('close',0)
 assert.match(resumed.status().message,/complete/)
})
