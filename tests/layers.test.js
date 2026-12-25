import test from 'node:test'
import assert from 'node:assert/strict'
import {layers} from '../public/layers.js'

function fixture(){
 const requests=[],drawn=[],pending=[]
 let peak=0,active=0
 globalThis.document={
  getElementById:id=>({checked:id==='aerial',value:100}),
  createElement:()=>({getContext:()=>({drawImage:b=>drawn.push(b.url)})})
 }
 globalThis.requestAnimationFrame=()=>1
 globalThis.createImageBitmap=async blob=>({...blob,width:128,height:128,close(){}})
 globalThis.fetch=async url=>{
  if(url.endsWith('aerial-index'))return {json:async()=>Array.from({length:10},(_,i)=>i+'_0.jpg')}
  requests.push(url)
  peak=Math.max(peak,++active)
  await new Promise(resolve=>pending.push(resolve))
  active--
  return {ok:true,headers:{get:()=>null},blob:async()=>({url})}
 }
 const map=layers({canvas:{width:1200,height:800}},()=>[0,0],()=>{})
 async function flush(){
  do{
   for(const resolve of pending.splice(0))resolve()
   await new Promise(resolve=>setImmediate(resolve))
  }while(pending.length)
 }
 return {map,requests,drawn,flush,peak:()=>peak}
}

test('street imagery prioritizes center, skips previews and discards superseded views',async()=>{
 const {map,requests,drawn,flush,peak}=fixture()
 const first=map.load([0,0,.03,.03])
 assert.equal(requests[0],'/layers/naip/1_1.jpg')
 const second=map.load([.1,0,.13,.03])
 await flush()
 await Promise.all([first,second])
 assert.equal(peak(),3)
 assert.equal(drawn.length,9)
 assert.ok(drawn.every(url=>url.startsWith('/layers/naip/1')))
 assert.equal(requests.length,12)
})

test('overview fills visible previews in bounded batches and reuses them on pan',async()=>{
 const {map,requests,drawn,flush,peak}=fixture()
 await map.load([0,0,.1,.01])
 await flush()
 assert.equal(peak(),5)
 assert.equal(drawn.length,10)
 await map.load([.01,0,.11,.01])
 await flush()
 assert.equal(requests.length,10)
 assert.equal(drawn.length,19)
})
