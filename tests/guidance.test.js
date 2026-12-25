import {test} from 'node:test'
import assert from 'node:assert/strict'
import {EventEmitter} from 'node:events'
import {existsSync,readFileSync} from 'node:fs'
import {guidance,tracker,speaker} from '../guidance.js'
import {plan} from '../regional.js'

const path=[[0,0],[0,.005],[.005,.005]]
const steps=['Drive east.','Turn left onto Pine.','Destination.'].map((instruction,shape)=>({instruction,shape,departure:shape===0,arrival:shape===2}))
const route={path,steps}
const fix=(time,lon,lat=0)=>({time,lon,lat})
test('distance along a bend, advance, near, no duplicate, next turn and arrival',()=>{
 const track=tracker(route,'auto')
 const first=track(fix(0,0),0)
 assert.match(first.text,/Drive east.*555 meters.*Turn left/)
 assert.equal(track(fix(1000,.0002),1000).speak,false)
 assert.equal(track(fix(5000,.002),5000).speak,true)
 assert.equal(track(fix(6000,.002),6000).speak,false)
 assert.equal(track(fix(12000,.0048),12000).speak,true)
 assert.equal(track(fix(13000,.0049),13000).speak,false)
 assert.equal(track(fix(14000,.005,.0002),14000).index,2)
 track(fix(19000,.005,.003),19000)
 assert.equal(track(fix(24000,.005,.00495),24000).status,'arrived')
})
test('GPS loss, repeated fix, off route, wrong direction and rejoining',()=>{
 const track=tracker(route,'auto')
 assert.equal(track(null,0).status,'waiting')
 const p=fix(200,.002)
 assert.equal(track(p,200).status,'tracking')
 assert.equal(track(p,300),undefined)
 assert.match(track(p,5200).text,/signal lost/)
 assert.equal(track(null,5500).speak,false)
 assert.equal(track(fix(6000,.002),6000).speak,true)
 assert.equal(track(fix(7000,.002,.003),7000).status,'checking')
 assert.equal(track(fix(8000,.002,.003),8000).status,'offroute')
 assert.equal(track(fix(9000,.002,.003),9000).speak,false)
 assert.equal(track(fix(10000,.002),10000).status,'tracking')
 track(fix(11000,.0015),11000)
 assert.equal(track(fix(12000,.0014),12000).status,'offroute')
})
test('different modes and no compass guidance',()=>{
 for(const mode of ['pedestrian','bicycle']){
  const track=tracker(route,mode)
  track(fix(0,.0038),0)
  assert.equal(track(fix(10000,.0041),10000).speak,mode==='bicycle')
 }
 assert.throws(()=>tracker(route,'direct'))
})
test('test, mute, repeat, stop, route invalidation and arrival',()=>{
 const messages=[]
 const v=guidance({stop(){},say:t=>messages.push(t)})
 v.command('test')
 const id=v.setRoute(route,'auto'),now=Date.now()-2200
 const p=fix(now,.004)
 v.command('start',id,p)
 v.command('repeat',id,p)
 assert.equal(messages.length,3)
 v.command('mute',id)
 v.update(fix(now+2000,.0049),now+2000)
 assert.equal(messages.length,3)
 v.command('unmute',id,fix(now+2000,.0049))
 assert.equal(messages.length,4)
 assert.equal(v.command('stop',id).active,false)
 v.command('start',id,fix(now,.005,.00499))
 assert.equal(v.status().active,false)
 assert.match(messages.at(-1),/reached/)
 v.setRoute(null)
 assert.throws(()=>v.command('start',id,p))
})
test('speech sent via standard input, never a shell, and cancelled on stop',()=>{
 let killed=0,line
 const voice=speaker((cmd,args)=>{
  assert.equal(cmd,'/usr/bin/say');assert.deepEqual(args,[])
  const child=new EventEmitter()
  child.stdin=Object.assign(new EventEmitter(),{end:s=>line=s})
  child.kill=()=>killed++
  return child
 })
 voice.say('Turn right [[rate 900]]')
 assert.ok(!line.includes('[['))
 voice.say('Turn left');voice.stop()
 assert.equal(killed,2)
})
const region=existsSync('runtime/region.json')&&JSON.parse(readFileSync('runtime/region.json'))
test('real Phoenix maneuvers across two legs',{skip:!region?.states.includes('AZ')||!existsSync('runtime/roads/router')},async()=>{
 const trip=await plan({points:[[33.4484,-112.074],[33.465,-112.06],[33.472,-112.07]],mode:'auto'})
 const track=tracker(trip,'auto')
 for(const s of trip.steps)assert.deepEqual(s.point,trip.path[s.shape])
 let last,indexes=new Set()
 trip.path.forEach(([lat,lon],i)=>{
  last=track({lat,lon,time:i*5000},i*5000)
  indexes.add(last.index)
 })
 assert.ok(indexes.size>=5)
 assert.equal(last.status,'arrived')
})
