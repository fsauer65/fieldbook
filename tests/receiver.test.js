import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {receiverPoll} from '../gps.js'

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
