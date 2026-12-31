import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {receiverPoll,mapEditGuard} from '../gps.js'

test('only reconnect the saved receiver, and forget on Stop',t=>{
 const dir=mkdtempSync(join(tmpdir(),'fieldbook-receiver-'))
 t.after(()=>rmSync(dir,{recursive:true,force:true}))
 const file=join(dir,'receiver.json'),devices=['cu.usbOther'],calls=[]
 let port=''
 const gps={status:()=>({devices,port}),connect:(name,baud)=>{port=name;calls.push([name,baud])}}
 const poll=receiverPoll(gps,file)
 poll()
 assert.equal(calls.length,0)
 devices.push('cu.usbGPS')
 poll('cu.usbGPS','9600')
 port='';devices.pop()
 const restart=receiverPoll(gps,file)
 assert.equal(restart().port,'')
 devices.push('cu.usbGPS')
 assert.equal(restart().port,'cu.usbGPS')
 restart()
 assert.deepEqual(calls,Array(2).fill(['cu.usbGPS','9600']))
 restart('')
 assert.equal(receiverPoll(gps,file)().port,'')
})

test('map corrections require fresh stationary speed and stay locked through motion and signal loss',()=>{
 const guard=mapEditGuard()
 const check=(time,speedMps)=>guard(true,{time,speedMps},time)
 assert.equal(guard(false,null),'')
 assert.ok(guard(true,null))
 assert.ok(check(1000,0))
 assert.ok(check(2000,.2))
 assert.equal(check(3000,.1),'')
 assert.ok(check(3100,.5))
 assert.ok(guard(false,null))
 assert.ok(check(4000,0))
 assert.ok(guard(true,{time:6000,speedTime:4000,speedMps:0},6000))
 assert.ok(check(7000,0))
 assert.ok(check(8000,0))
 assert.equal(check(9000,0),'')
 assert.equal(guard(false,null),'')
})
