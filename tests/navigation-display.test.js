import test from 'node:test'
import assert from 'node:assert/strict'
import {navigationDisplay} from '../public/atlas.js'

test('desktop guidance holds one display request and releases it when hidden or ended',()=>{
 const doc=new EventTarget(),calls=[]
 const update=navigationDisplay(doc,value=>calls.push(value))
 const hide=hidden=>{doc.hidden=hidden;doc.dispatchEvent(new Event('visibilitychange'))}
 update(false)
 update(true)
 update(true)
 hide(true)
 update(true)
 hide(false)
 update(false)
 hide(true)
 hide(false)
 assert.deepEqual(calls,[true,false,true,false])
})

test('a late browser wake lock cannot keep the screen awake after navigation ends',async()=>{
 const doc=new EventTarget(),pending=[],released=[]
 const update=navigationDisplay(doc,null,{request:type=>{
  assert.equal(type,'screen')
  return new Promise(resolve=>pending.push(resolve))
 }})
 update(true)
 update(false)
 update(true)
 pending[1]({release:async()=>released.push(1)})
 pending[0]({release:async()=>released.push(0)})
 await Promise.resolve()
 assert.deepEqual(released,[0])
 update(false)
 assert.deepEqual(released,[0,1])
})
