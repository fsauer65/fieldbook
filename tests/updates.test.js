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
