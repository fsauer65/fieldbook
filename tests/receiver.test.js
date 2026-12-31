import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,rmSync,existsSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {receiverPoll,mapEditGuard} from '../gps.js'

test('prefer the saved receiver among multiple ports and honor Disconnect',t=>{
 const dir=mkdtempSync(join(tmpdir(),'fieldbook-receiver-'))
 t.after(()=>rmSync(dir,{recursive:true,force:true}))
 const file=join(dir,'receiver.json'),devices=['cu.usbOther','cu.usbOther2'],calls=[]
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

function fixture(t){
 const dir=mkdtempSync(join(tmpdir(),'fieldbook-receiver-'))
 t.after(()=>rmSync(dir,{recursive:true,force:true}))
 const file=join(dir,'receiver.json'),calls=[]
 const state={devices:[],port:'',nmea:false,fix:null}
 let time=0
 const gps={status:()=>({...state}),connect:(device,baud)=>{
  calls.push([device,baud])
  state.port=device
  state.nmea=false
 }}
 const restart=()=>receiverPoll(gps,file,()=>time)
 return {file,calls,state,restart,poll:restart(),advance:ms=>time+=ms}
}

test('hot plug learns a receiver before a satellite fix and follows a changed port name',t=>{
 const {file,calls,state,restart,poll,advance}=fixture(t)
 poll()
 assert.deepEqual(calls,[])
 state.devices=['usb1']
 assert.equal(poll().baud,'9600')
 advance(2000)
 poll()
 assert.equal(calls.length,1)
 advance(2000)
 assert.equal(poll().baud,'4800')
 assert.equal(existsSync(file),false)
 state.nmea=true
 assert.equal(poll().remembered,'usb1')
 advance(60000)
 assert.equal(poll().port,'usb1')
 state.port=''
 state.devices=['usb2']
 const again=restart()
 assert.equal(again().remembered,'usb1')
 assert.deepEqual(calls.at(-1),['usb2','4800'])
 state.nmea=true
 assert.equal(again().remembered,'usb2')
 state.devices=[]
 state.port=''
 again()
 state.devices=['usb2']
 assert.equal(again().port,'usb2')
 assert.deepEqual(calls.at(-1),['usb2','4800'])
})

test('a silent serial device is released and never remembered, and manual choices take priority',t=>{
 const {file,state,calls,poll,advance,restart}=fixture(t)
 state.devices=['usb']
 for(const rate of ['9600','4800','38400','115200']){
  assert.equal(poll().baud,rate)
  advance(4000)
 }
 assert.equal(poll().port,'')
 advance(90000)
 poll()
 assert.equal(calls.length,8)
 assert.equal(existsSync(file),false)
 state.devices=[]
 poll()
 state.devices=['usb']
 poll()
 poll('usb','38400')
 advance(40000)
 assert.equal(poll().baud,'38400')
 assert.deepEqual(calls.at(-1),['usb','38400'])
 poll('')
 assert.equal(restart()().port,'')
 assert.equal(poll('usb','9600').port,'usb')
})

test('an unavailable port backs off before retrying the preferred speed',t=>{
 const {state,calls,poll,advance}=fixture(t)
 state.devices=['usb']
 poll()
 state.port=''
 state.error='Receiver disconnected'
 poll()
 advance(29000)
 poll()
 assert.equal(calls.length,1)
 advance(1000)
 poll()
 assert.deepEqual(calls,[['usb','9600'],['usb','9600']])
})
