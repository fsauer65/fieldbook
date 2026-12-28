import {test} from 'node:test'
import assert from 'node:assert/strict'
import {EventEmitter} from 'node:events'
import {existsSync} from 'node:fs'
import {area as region} from '../data-paths.js'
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
test('speech goes through standard input, stays out of commands and cancels on stop',()=>{
 let killed=0,line
 const voice=speaker((cmd,args,options)=>{
  assert.ok(!options.shell)
  if(process.platform==='win32'){
   assert.equal(cmd,'powershell.exe')
   assert.deepEqual(args.slice(0,3),['-NoProfile','-NonInteractive','-Command'])
   assert.match(args[3],/SAPI\.SpVoice/)
   assert.match(args[3],/\[Console\]::In\.ReadToEnd\(\)/)
   assert.ok(!args.join(' ').includes('Turn'))
  }else if(process.platform==='linux'){
   assert.equal(cmd,'/usr/bin/espeak-ng');assert.deepEqual(args,['--stdin'])
  }else{
   assert.equal(cmd,'/usr/bin/say');assert.deepEqual(args,[])
  }
  const child=new EventEmitter()
  child.stdin=Object.assign(new EventEmitter(),{end:s=>line=s})
  child.kill=()=>killed++
  return child
 })
 voice.say('Turn right [[rate 900]]')
 assert.match(line,/^Turn right/)
 assert.ok(!line.includes('[['))
 voice.say('Turn left');voice.stop()
 assert.equal(killed,2)
})
test('real Phoenix maneuvers across two legs',{skip:!region?.states.includes('AZ')||!existsSync('runtime/roads/router')},async()=>{
 const trip=await plan({points:[[33.4484,-112.074],[33.465,-112.06],[33.472,-112.07]],mode:'auto'})
 assert.ok(trip.steps.some(s=>s.seconds>0))
 const track=tracker(trip,'auto')
 for(const s of trip.steps)assert.deepEqual(s.point,trip.path[s.shape])
 let last,indexes=new Set()
 trip.path.forEach(([lat,lon],i)=>{
  last=track({lat,lon,time:i*5000},i*5000)
  if(i===0)assert.equal(last.eta.seconds,trip.seconds)
  indexes.add(last.index)
 })
 assert.ok(indexes.size>=5)
 assert.equal(last.status,'arrived')
})

test('live ETA follows maneuver times through a bend and stays available while muted',()=>{
 const nav=guidance({say(){},stop(){}})
 const timed={path,seconds:240,steps:steps.map((s,i)=>({...s,seconds:[60,180,0][i]}))}
 const id=nav.setRoute(timed,'auto')
 const t=Date.now()-1000
 const start=nav.command('start',id,fix(t,.0025))
 assert.equal(Math.round(start.eta.seconds),210)
 assert.equal(Math.round(start.eta.meters),834)
 assert.equal(start.eta.time,t)
 assert.deepEqual(nav.command('mute',id).eta,start.eta)
 nav.update(fix(t+8000,.005,.001),t+8000)
 assert.equal(Math.round(nav.status().eta.seconds),144)
 nav.update(null,t+14000)
 assert.equal(nav.status().eta,undefined)
 nav.update(fix(t+15000,.005,.002),t+15000)
 assert.equal(Math.round(nav.status().eta.seconds),108)
 nav.update(fix(t+16000,.008,.002),t+16000)
 assert.equal(nav.status().eta,undefined)
 nav.update(fix(t+17000,.008,.002),t+17000)
 assert.equal(nav.status().eta,undefined)
 nav.update(fix(t+24000,.005,.005),t+24000)
 assert.equal(nav.status().active,false)
 assert.equal(nav.status().eta,undefined)
})
test('ETA falls back to total distance and clears on stop and route changes',()=>{
 const nav=guidance({say(){},stop(){}})
 const id=nav.setRoute({...route,seconds:200},'bicycle')
 const p=fix(Date.now(),.0025)
 assert.equal(Math.round(nav.command('start',id,p).eta.seconds),150)
 assert.equal(nav.command('stop',id).eta,undefined)
 nav.command('start',id,p)
 nav.setRoute(null)
 assert.equal(nav.status().eta,undefined)
})

test('speed limits follow driving segments, including via points, without leaking across gaps',()=>{
 const nav=guidance({say(){},stop(){}})
 const path=[[0,0],[0,.001],[0,.001],[0,.002],[0,.003]]
 const route={path,seconds:60,steps:[{shape:0,departure:true},{shape:4,arrival:true}],
  speedLimit:i=>[40,undefined,56,undefined][i]}
 const id=nav.setRoute(route,'auto'),t=Date.now()
 assert.equal(nav.command('start',id,fix(t,0)).limitKph,40)
 assert.equal(nav.command('mute',id).limitKph,40)
 nav.update(fix(t+2000,.001),t+2000)
 assert.equal(nav.status().limitKph,56)
 nav.update(fix(t+4000,.0022),t+4000)
 assert.equal(nav.status().limitKph,undefined)
 nav.update(fix(t+6000,.0022,.01),t+6000)
 assert.equal(nav.status().limitKph,undefined)
 nav.update(null,t+12000)
 assert.equal(nav.status().limitKph,undefined)
 assert.equal(nav.command('stop',id).limitKph,undefined)
 for(const mode of ['bicycle','pedestrian']){
  const key=nav.setRoute(route,mode)
  assert.equal(nav.command('start',key,fix(t,0)).limitKph,undefined)
 }
})
