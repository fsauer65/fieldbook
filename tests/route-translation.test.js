import test from 'node:test'
import assert from 'node:assert/strict'
import {setImmediate as tick} from 'node:timers/promises'
import {lookAhead,translateCue} from '../route-translation.js'
import {guidance} from '../guidance.js'
import {translationQueue} from '../translate.js'

const route={
 language:'pl',path:[[0,0],[0,.005],[.005,.005]],
 steps:[
  {instruction:'Drive east.',shape:0,departure:true},
  {instruction:'Turn left onto Pine Street.',names:['Pine Street'],shape:1},
  {instruction:'Destination.',arrival:true,shape:2}
 ]
}
const translated=text=>({text:text.replace('Drive east.','Jedź na wschód.').replace('Turn left onto','Skręć w lewo w').replace('Destination.','Cel.')})
const long={language:'pl',steps:Array.from({length:19},(_,i)=>({instruction:'Turn left on road '+i+'.'}))}
const convert=({text})=>({text:text.replaceAll('Turn left','Skręć w lewo')})

test('all turns translate during planning, including duplicates, with incremental progress',async()=>{
 const requests=[]
 const worker=lookAhead({...long,steps:[...long.steps,long.steps[0]]},input=>{
  requests.push(input)
  return convert(input)
 })
 assert.equal(requests.length,1)
 await tick()
 assert.equal(worker.status().count,20)
 assert.equal(worker.status().pending,false)
 assert.equal(worker.status(18).rows.length,2)
 assert.equal(worker.get(long.steps[18].instruction),'Skręć w lewo on road 18.')
 assert.equal(requests.filter(r=>r.text.includes('road 0.')).length,1)
})
test('live voice never waits for the model and uses the translated cue on the next announcement',async()=>{
 const calls=[],spoken=[]
 const voice=guidance({stop(){},say:(...args)=>spoken.push(args)},()=> 'metric',({text},signal)=>new Promise(resolve=>calls.push({text,signal,resolve})))
 const id=voice.setRoute(route,'auto')
 assert.equal(calls.length,1)
 assert.ok(!calls[0].text.includes('Pine Street'))
 const time=Date.now()-500
 voice.update({lat:0,lon:0,time})
 assert.equal(spoken[0][1],'en')
 assert.match(spoken[0][0],/600 meters/)
 calls[0].resolve(translated(calls[0].text))
 await tick()
 assert.equal(spoken.length,1)
 assert.equal(voice.status(0).translation.count,3)
 voice.update({lat:0,lon:.003,time:time+6000},time+6000)
 assert.equal(spoken[1][1],'pl')
 assert.match(spoken[1][0],/Skręć w lewo w Pine Street/)
 voice.command('discard',id)
 assert.equal(calls.at(-1).signal.aborted,true)
 assert.equal(voice.status(0).translation,undefined)
})
test('GPS prioritizes new turns and discarded batches cannot update the route',async()=>{
 const calls=[]
 const worker=lookAhead(long,(input,signal)=>new Promise(resolve=>calls.push({input,signal,resolve})))
 worker.advance(14)
 assert.ok(calls[0].signal.aborted)
 calls[0].resolve(convert(calls[0].input))
 await tick()
 assert.match(calls[1].input.text,/^1\. Turn left on road 14\./)
 assert.equal(worker.status().count,0)
 worker.close()
 calls[1].resolve(convert(calls[1].input))
 await tick()
 assert.equal(worker.status().count,0)
})
test('lost markers, changed exits and malformed lists never replace original instructions',async()=>{
 for(const text of ['Wyjazd 6 @1@','Wyjazd 5 1','Wyjazd 5 @2@']){
  assert.equal(await translateCue('pl','Exit 5 Pine',['Pine'],null,()=>({text})),null)
 }
 const worker=lookAhead(route,({text})=>text.includes('\n')?{text:'2. Wrong order\n1. Wrong turn'}:translated(text))
 await tick()
 assert.equal(worker.get(route.steps[1].instruction),'Skręć w lewo w Pine Street.')
})
test('foreground translation preempts the route job, which resumes after the user finishes',async()=>{
 let attempts=0
 const run=translationQueue(async(input,signal,background)=>{
  if(!background)return {text:'manual'}
  if(++attempts===1)await new Promise((resolve,reject)=>signal.addEventListener('abort',()=>reject(signal.reason)))
  return convert(input)
 })
 const worker=lookAhead(long,run)
 assert.equal((await run({},new AbortController().signal)).text,'manual')
 await tick()
 assert.equal(worker.status().count,19)
 assert.equal(worker.status().pending,false)
})
