import {speech,systemVoices} from '../speech.cjs'
import {directions,arrivalPrompt,stopReached} from '../direction-languages.js'
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {EventEmitter} from 'node:events'
import {existsSync} from 'node:fs'
import {area as region} from '../data-paths.js'
import {distance,guidance,tracker,speaker} from '../guidance.js'
import {plan} from '../regional.js'

const router=process.env.FIELD_TILE_ROUTER||'runtime/roads/router'
const phoenixRouting={skip:!region?.states.includes('AZ')?'Arizona map unavailable':!existsSync(router)&&'Missing router at '+router}
const path=[[0,0],[0,.005],[.005,.005]]
const steps=['Drive east.','Turn left onto Pine.','Destination.'].map((instruction,shape)=>({instruction,shape,departure:shape===0,arrival:shape===2}))
const route={path,steps}
const fix=(time,lon,lat=0)=>({time,lon,lat})
test('distance along a bend, one approach, final turn, next turn and arrival',()=>{
 const track=tracker(route,'auto')
 const first=track(fix(0,0),0)
 assert.match(first.text,/Drive east.*600 meters.*Turn left/)
 assert.equal(track(fix(1000,.0002),1000).speak,false)
 assert.equal(track(fix(5000,.002),5000).speak,false)
 const advance=track(fix(6500,.0024),6500)
 assert.equal(advance.speak,true)
 assert.match(advance.text,/In 300 meters/)
 assert.equal(track(fix(12000,.0048),12000).speak,false)
 const turn=track(fix(13000,.0049),13000)
 assert.equal(turn.speak,true)
 assert.equal(turn.text,'Now, turn left onto Pine.')
 assert.equal(track(fix(13500,.0048),13500).speak,false)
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
  track(fix(0,.003),0)
  assert.equal(track(fix(10000,.0041),10000).speak,mode==='bicycle')
 }
 assert.throws(()=>tracker(route,'direct'))
})
test('fresh GPS automatically starts guidance, stale fixes stay quiet and arrival ends it',()=>{
 const messages=[]
 const v=guidance({stop(){},say:t=>messages.push(t)})
 v.command('test')
 const id=v.setRoute(route,'auto')
 v.update(null,10000)
 v.update(fix(0,.004),10000)
 assert.equal(messages.length,1)
 v.update(fix(11000,.004),11000)
 assert.match(messages.at(-1),/Turn left/i)
 v.update(fix(11000,.004),11000)
 assert.equal(messages.length,2)
 v.update(fix(15000,.005),15000)
 v.update(fix(21000,.005,.003),21000)
 v.update(fix(26000,.005,.00499),26000)
 assert.equal(v.status().active,false)
 assert.equal(v.command('status',id).arrived,true)
 assert.equal(messages.at(-1),'You have arrived at your destination.')
 v.setRoute(null)
 assert.equal(v.status().arrived,false)
 assert.throws(()=>v.command('discard',id))
})
test('a via stop and GPS loss leave the trip unfinished until final arrival',()=>{
 const nav=guidance({stop(){},say(){}})
 const via={...steps[1],arrival:true,reached:'You have arrived at your stop.'}
 const id=nav.setRoute({path,steps:[steps[0],via,steps[2]]},'auto')
 nav.update(fix(0,0),0)
 nav.update(fix(7500,.0025),7500)
 nav.update(fix(15000,.005),15000)
 assert.equal(nav.status().atStop,true)
 assert.equal(nav.command('status',id).arrived,false)
 nav.update(null,25000)
 assert.equal(nav.status().arrived,false)
 nav.update(fix(45000,.005,.005),45000)
 assert.equal(nav.status().arrived,true)
 nav.setRoute(route,'auto')
 assert.equal(nav.status().arrived,false)
 assert.throws(()=>nav.command('status',id),/Route changed/)
})

test('localized speech uses an installed voice, stdin only and cancels on stop',async()=>{
 let killed=0,line
 const player=speech((cmd,args,options,done)=>{
  assert.ok(!options.shell)
  assert.ok(!args.join(' ').includes('Turn'))
  assert.match(options.env?.FIELDBOOK_VOICE??args.join(' '),/nl-NL/)
  if(process.platform==='win32')assert.match(args.join(' '),/ReadToEnd/)
  const child=new EventEmitter()
  child.stdin=Object.assign(new EventEmitter(),{end:s=>line=s})
  child.kill=()=>{killed++;setImmediate(done)}
  return child
 },async()=>new Map([['nl','nl-NL']]))
 const voice=speaker(player)
 const first=voice.say('Turn right [[rate 900]]','nl')
 await new Promise(resolve=>setImmediate(resolve))
 assert.match(line,/^Turn right/)
 assert.ok(!line.includes('[['))
 const second=voice.say('Turn left','nl')
 await new Promise(resolve=>setImmediate(resolve))
 voice.stop()
 await Promise.all([first,second])
 assert.equal(killed,2)
 await voice.say('Test','de')
 assert.match(voice.error,/unavailable/)
})
test('guidance uses English by default and keeps the chosen language through GPS loss and arrival',async()=>{
 const spoken=[]
 const nav=guidance({stop(){},say:(text,code)=>spoken.push([text,code])})
 nav.command('test')
 assert.match(spoken.pop()[0],/In 200 meters/)
 for(const language of Object.keys(directions)){
  const words=directions[language]
  nav.command('test',null,null,language)
  assert.equal(spoken.at(-1)[1],language)
  const id=nav.setRoute({...route,language},'auto')
  nav.update(null)
  assert.equal(nav.status().text,words.waiting)
  const now=Date.now()-2000
  nav.update(fix(now,0),now)
  assert.ok(spoken.at(-1)[0].includes(words.prefix+' '))
  assert.equal(spoken.at(-1)[1],language)
  nav.update(null)
  assert.deepEqual(spoken.at(-1),[words.lost,language])
  nav.update(fix(now+8000,.004),now+8000)
  nav.update(fix(now+16000,.005,.002),now+16000)
  nav.update(fix(now+25000,.005,.005),now+25000)
  assert.deepEqual(spoken.at(-1),[words.arrived,language])
 }
 await assert.rejects(plan({mode:'auto',points:[[0,0],[1,1]],language:'constructor'}),/Unsupported/)
})
test('real Phoenix maneuvers across two legs',phoenixRouting,async()=>{
 const trip=await plan({points:[[33.4484,-112.074],[33.465,-112.06],[33.472,-112.07]],mode:'auto'})
 assert.ok(trip.steps.some(s=>s.seconds>0))
 const track=tracker(trip,'auto')
 for(const s of trip.steps)assert.deepEqual(s.point,trip.path[s.shape])
 const lot=trip.steps.at(-1).parking
 const entrance=lot?.shape??trip.path.length-1
 const toPin=tracker({...trip,steps:trip.steps.map(s=>({...s,parking:undefined}))},'auto')
 let last,initial,arrivalIndex,indexes=new Set()
 trip.path.forEach(([lat,lon],i)=>{
  const fix={lat,lon,time:i*5000}
  const baseline=toPin(fix,fix.time)
  if(!i)assert.equal(baseline.eta.seconds,trip.seconds)
  if(i===entrance&&lot)assert.equal(initial,trip.seconds-baseline.eta.seconds)
  if(last?.status==='arrived')return
  last=track(fix,fix.time)
  if(!i)initial=last.eta.seconds
  if(last.status==='arrived')arrivalIndex=i
  indexes.add(last.index)
 })
 if(lot)assert.ok(arrivalIndex>entrance&&arrivalIndex<=trip.path.length-1)
 else assert.equal(initial,trip.seconds)
 assert.ok(indexes.size>=5)
 assert.equal(last.status,'arrived')
})

test('live ETA follows maneuver times through a bend and stays available between fixes',()=>{
 const nav=guidance({say(){},stop(){}})
 const timed={path,seconds:240,steps:steps.map((s,i)=>({...s,seconds:[60,180,0][i]}))}
 const id=nav.setRoute(timed,'auto')
 const t=Date.now()-1000
 nav.update(fix(t,.0025),t)
 const start=nav.status()
 assert.equal(Math.round(start.eta.seconds),210)
 assert.equal(Math.round(start.eta.meters),834)
 assert.equal(start.eta.time,t)
 assert.equal(Math.round(start.turn.meters),278)
 assert.equal(start.turn.instruction,'Turn left onto Pine.')
 assert.deepEqual(nav.status().eta,start.eta)
 nav.update(fix(t+8000,.005,.001),t+8000)
 assert.equal(Math.round(nav.status().eta.seconds),144)
 assert.equal(nav.status().turn.arrival,true)
 nav.update(null,t+14000)
 assert.equal(nav.status().turn,undefined)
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
 nav.update(p)
 assert.equal(Math.round(nav.status().eta.seconds),150)
 assert.equal(nav.command('discard',id).eta,undefined)
 nav.setRoute({...route,seconds:200},'bicycle');nav.update(p)
 nav.setRoute(null)
 assert.equal(nav.status().eta,undefined)
})

test('speed limits follow driving segments, including via points, without leaking across gaps',()=>{
 const nav=guidance({say(){},stop(){}})
 const path=[[0,0],[0,.001],[0,.001],[0,.002],[0,.003]]
 const route={path,seconds:60,steps:[{shape:0,departure:true},{shape:4,arrival:true}],
  speedLimit:i=>[40,undefined,56,undefined][i]}
 const id=nav.setRoute(route,'auto'),t=Date.now()
 nav.update(fix(t,0),t)
 assert.equal(nav.status().limitKph,40)
 nav.update(fix(t+2000,.001),t+2000)
 assert.equal(nav.status().limitKph,56)
 nav.update(fix(t+4000,.0022),t+4000)
 assert.equal(nav.status().limitKph,undefined)
 nav.update(fix(t+6000,.0022,.01),t+6000)
 assert.equal(nav.status().limitKph,undefined)
 nav.update(null,t+12000)
 assert.equal(nav.status().limitKph,undefined)
 assert.equal(nav.command('discard',id).limitKph,undefined)
 for(const mode of ['bicycle','pedestrian']){
  const key=nav.setRoute(route,mode)
  nav.update(fix(t,0),t)
  assert.equal(nav.status().limitKph,undefined)
 }
})
test('offline routing localizes turns without changing the route',phoenixRouting,async()=>{
 const options={points:[[33.4484,-112.074],[33.465,-112.06]],mode:'auto'}
 const english=await plan(options)
 assert.equal(english.language,'en')
 for(const language of Object.keys(directions).filter(code=>code!=='en')){
  const localized=await plan({...options,language})
  assert.deepEqual(localized.path,english.path)
  assert.notEqual(localized.steps[0].instruction,english.steps[0].instruction)
  assert.equal(localized.language,language)
 }
})

test('a noisy start on the return leg of a shopping loop still guides to the first stop',()=>{
 const path=[[0,0],[0,.002],[.002,.002],[.002,0],[0,0]]
 const steps=path.map((_,shape)=>({shape,departure:shape===0,arrival:shape>0,instruction:'Vertrek.'}))
 const trip={path,steps,seconds:240,language:'nl'}
 const track=tracker(trip,'auto')
 assert.equal(track(null,0).status,'waiting')
 // The fix is 11 m from the departure but exactly on the inbound road.
 const start=track(fix(1000,0,.0001),1000)
 assert.equal(start.status,'tracking')
 assert.equal(start.index,1)
 assert.equal(start.segmentIndex,0)
 assert.equal(start.eta.seconds,240)
 assert.match(start.text,/volgende tussenstop/)
 assert.equal(track(fix(2000,0,.00025),2000).index,1)
 for(const [i,[lat,lon]] of path.slice(1).entries()){
  const time=7000+i*5000
  const result=track(fix(time,lon,lat),time)
  assert.equal(result.status,i===3?'arrived':'tracking')
 }
 // Starting well away from home should still join the current leg.
 assert.equal(tracker(trip,'auto')(fix(0,0,.001),0).segmentIndex,3)
})
test('round trips follow a retraced road back after the turnaround',()=>{
 const path=[[0,0],[0,.002],[0,.002],[0,0]]
 const steps=path.map((_,shape)=>({shape,departure:shape%2===0,arrival:shape%2===1,instruction:'Go.'}))
 const track=tracker({path,steps},'auto')
 assert.equal(track(fix(0,0),0).index,1)
 assert.equal(track(fix(5000,.002),5000).status,'tracking')
 assert.equal(track(fix(8000,.001),8000).index,3)
 assert.equal(track(fix(11000,0),11000).status,'arrived')
})

test('sleep at a via stop preserves progress and resumes the next leg without a new route',()=>{
 const path=[[0,0],[0,.002],[0,.002],[.012,.002],[.012,.004]]
 const steps=path.map((_,shape)=>({shape,departure:shape===0||shape===2,arrival:shape===1||shape===4,
  instruction:['Drive east.','First store.','Drive north.','Turn right.','Home.'][shape]}))
 const track=tracker({path,steps,seconds:180},'auto')
 track(fix(0,0),0)
 const store=track(fix(5000,.002),5000)
 assert.equal(store.covered,2)
 assert.equal(track(null,10000).covered,2)
 const awake=track(fix(1800000,.002),1800000)
 assert.equal(awake.index,3)
 assert.match(awake.text,/Drive north.*Turn right/)
 assert.ok(awake.speak)
 const ahead=track(fix(3600000,.002,.006),3600000)
 assert.equal(ahead.status,'tracking')
 assert.equal(ahead.covered,2.5)
 assert.ok(ahead.eta.meters<awake.eta.meters)
 assert.equal(track(fix(3601000,.002,.0059),3601000).covered,2.5)
 assert.equal(track(null,3700000).covered,2.5)
})
test('a long pause cannot jump across an unvisited store',()=>{
 const path=[[0,0],[0,.001],[0,.002],[0,.012]]
 const steps=path.map((_,shape)=>({shape,arrival:shape>=2,departure:shape===0,instruction:'Continue.'}))
 const track=tracker({path,steps},'auto')
 track(fix(0,.001),0)
 track(null,10000)
 track(fix(599000,.011),599000)
 const distant=track(fix(600000,.011),600000)
 assert.equal(distant.status,'offroute')
 assert.equal(distant.covered,1)
})

test('sustained misses replace the trip from GPS through every remaining original pin',async()=>{
 const requests=[],messages=[]
 const nav=guidance({stop(){},say:text=>messages.push(text)})
 const pins=[[0,0],[0,.0051],[.0051,.0051],[0,0]]
 const via={...steps[1],arrival:true}
 const trip={seconds:240,path:[...path,path[0]],steps:[steps[0],via,{...via,shape:2},{...via,shape:3}]}
 const plan=async points=>{
  requests.push(points)
  return {seconds:90,path:points,snaps:points.map(()=>0),steps:points.map((_,shape)=>({
   shape,arrival:shape>0,departure:shape===0,instruction:shape?'Stop.':'Drive north.'}))}
 }
 const id=nav.setRoute(trip,'auto',plan,pins)
 const now=Date.now()
 nav.update(fix(now-11000,.004),now-11000)
 for(let i=10;i>0;i--)nav.update(fix(now-i*1000,.002,.001),now-i*1000)
 assert.equal(requests.length,0)
 nav.update(fix(now,.002,.002),now)
 await new Promise(resolve=>setImmediate(resolve))
 assert.deepEqual(requests[0],[[.002,.002],...pins.slice(1)])
 const fresh=nav.status(0,id,0)
 assert.equal(fresh.revision,1)
 assert.deepEqual(fresh.replacement.route.path,requests[0])
 assert.equal(fresh.eta.seconds,90)
 assert.match(messages.at(-1),/Drive north/)
 assert.equal(nav.status(0,id,1).replacement,undefined)
 nav.update(fix(now+7000,.0051),now+7000)
 for(let i=8;i<18;i++)nav.update(fix(now+i*1000,.009,.003),now+i*1000)
 assert.equal(requests.length,1)
 nav.update(fix(now+18000,.009,.004),now+18000)
 await new Promise(resolve=>setImmediate(resolve))
 assert.deepEqual(requests[1],[[.004,.009],pins[2],pins[3]])
 assert.equal(nav.status().revision,2)
 assert.equal(nav.status().id,id)
})
test('getting back on course cancels a pending recalculation',async()=>{
 const nav=guidance({stop(){},say(){}})
 const pending=Promise.withResolvers()
 let signal
 nav.setRoute(route,'auto',(_,s)=>{signal=s;return pending.promise})
 for(let t=0;t<=10000;t+=1000)nav.update(fix(t,.002,.002),t)
 assert.ok(nav.status().rerouting)
 nav.update(fix(11000,.002),11000)
 assert.ok(signal.aborted)
 pending.resolve({...route,snaps:[0,0]})
 await new Promise(resolve=>setImmediate(resolve))
 assert.equal(nav.status().revision,0)
 assert.equal(nav.status().rerouting,false)
})
test('clearing the route cancels pending recalculation, and a failed snap offers no invented turns',async()=>{
 const nav=guidance({stop(){},say(){}})
 const now=Date.now()
 const miss=()=>{
  for(let t=now-10000;t<=now;t+=1000)nav.update(fix(t,.002,.002),t)
 }
 let signal
 const pending=Promise.withResolvers()
 nav.setRoute(route,'auto',(_,s)=>{signal=s;return pending.promise})
 miss()
 nav.setRoute(null)
 assert.ok(signal.aborted)
 pending.resolve({...route,snaps:[0,0]})
 await new Promise(resolve=>setImmediate(resolve))
 assert.equal(nav.status().replacement,undefined)
 nav.setRoute(route,'auto',async()=>({...route,snaps:[100,0]}))
 miss()
 await new Promise(resolve=>setImmediate(resolve))
 assert.match(nav.status().text,/No new route/)
 assert.equal(nav.status().replacement,undefined)
})

test('speech rounds long distances and keeps short distances useful',()=>{
 assert.equal(distance(1430,'metric','nl'),'1,5 kilometer')
 assert.equal(distance(1240,'metric'),'1 kilometer')
 assert.equal(distance(11430,'metric'),'11.5 kilometers')
 assert.equal(distance(1990,'metric','nl'),'2 kilometer')
 assert.equal(distance(1430,'metric'),'1.5 kilometers')
 assert.equal(distance(1609.344*1.43,'imperial'),'1.5 miles')
 assert.equal(distance(348),'350 meters')
 assert.equal(distance(44),'45 meters')
})
test('Dutch final instruction survives GPS jitter and is not interrupted by the next advance',()=>{
 const track=tracker({...route,language:'nl',steps:[steps[0],{...steps[1],instruction:'Sla linksaf.'},steps[2]]},'auto')
 const at=(t,x,y)=>track(fix(t,x,y),t)
 assert.match(at(0,.0046).text,/Over 45 meter/)
 const turn=at(2000,.0049)
 assert.equal(turn.text,'Sla nu linksaf.')
 assert.equal(turn.speak,true)
 assert.equal(at(2500,.0048).speak,false)
 assert.equal(at(3000,.005,.0001).speak,false)
 assert.equal(at(4600,.005,.0002).speak,false)
 assert.equal(at(6100,.005,.0003).speak,true)
})
test('a fast approach gets a final cue before a fix skips over the intersection',()=>{
 const track=tracker(route,'auto')
 track(fix(0,.00455),0)
 assert.match(track(fix(1000,.0048),1000).text,/^Now, turn left/)
})

test('a short retraced driveway matches both turns even within GPS tolerance',()=>{
 const path=[[0,0],[0,.001],[.0001,.001],[.0001,.001],[0,.001],[0,0]]
 const steps=path.map((_,shape)=>({shape,departure:shape===0||shape===3,arrival:shape===2||shape===5,
  instruction:shape===1?'Turn left.':'Turn right.'}))
 const track=tracker({path,steps},'auto')
 track(fix(0,.0008),0)
 assert.equal(track(fix(1000,.00095),1000).text,'Now, turn left.')
 track(fix(2000,.001,.0001),2000)
 const back=track(fix(3000,.001,.00006),3000)
 assert.ok(back.covered>3)
 assert.equal(back.text,'Now, turn right.')
})

test('brief detours, stale fixes and GPS gaps do not trigger a reroute or spoken warning',()=>{
 const calls=[]
 const nav=guidance({stop(){},say:t=>calls.push(t)})
 nav.setRoute(route,'auto',()=>calls.push('replanned'))
 const miss=t=>nav.update(fix(t,.002,.002),t)
 for(let t=0;t<=9000;t+=1000)miss(t)
 assert.deepEqual(calls,[])
 nav.update(fix(9500,.002),9500)
 calls.length=0
 for(let t=10000;t<=19000;t+=1000)miss(t)
 miss(26000)
 for(let t=27000;t<=34000;t+=1000)miss(t)
 assert.deepEqual(calls,[])
 nav.update(null,35000)
 calls.length=0
 for(let t=36000;t<=45000;t+=1000)miss(t)
 assert.deepEqual(calls,[])
 assert.equal(nav.status().rerouting,false)
})

test('a failed calculation backs off while the same detour continues',async()=>{
 let attempts=0
 const nav=guidance({stop(){},say(){}})
 nav.setRoute(route,'auto',async()=>{attempts++;throw Error('No route')})
 const start=Date.now()-10000
 const miss=t=>nav.update(fix(t,.002,.002),t)
 for(let t=start;t<=start+10000;t+=1000)miss(t)
 await new Promise(resolve=>setImmediate(resolve))
 const end=Date.now()
 for(let t=end+1000;t<=end+29000;t+=1000)miss(t)
 assert.equal(attempts,1)
 assert.equal(nav.status().rerouting,false)
 miss(end+30000)
 assert.equal(attempts,2)
})

test('each instruction including numbered streets uses one utterance in the selected voice',async()=>{
 const heard=[]
 const voice=speaker({stop(){},async handle(action,lang,text){
  if(action==='languages')return ['nl','es','en']
  heard.push([lang,text])
 }})
 const dutch=tracker({...route,language:'nl',steps:[steps[0],
  {...steps[1],instruction:'Sla rechtsaf naar North 22nd Way.',names:['North 22nd Way']},steps[2]]},'auto')
 const cue=dutch(fix(0,.0049),0)
 await voice.say(cue.text,cue.language,cue.names)
 assert.deepEqual(heard,[['nl','Sla nu rechtsaf naar North twenty-second Way.']])
 assert.equal(cue.text,'Sla nu rechtsaf naar North 22nd Way.')
 heard.length=0
 await voice.say('Gire en 21st Street hacia Pine Road.','es',['1st Street','21st Street','Pine Road'])
 assert.deepEqual(heard,[['es','Gire en twenty-first Street hacia Pine Road.']])
 heard.length=0
 await voice.say('Turn right onto 22nd Way.','en',['22nd Way'])
 assert.deepEqual(heard,[['en','Turn right onto twenty-second Way.']])
})
test('without English audio the local voice gets expanded ordinals only in street names',async()=>{
 const heard=[]
 const voice=speaker({stop(){},async handle(action,lang,text){
  if(action==='languages')return ['nl']
  heard.push([lang,text])
 }})
 const names=['1st','2nd','3rd','8th','11th','12th','13th','20th','21st','23RD','100th','101st','112th','122nd']
 await voice.say('Over 1,5 kilometer, '+names.join(', ')+'.','nl',names)
 assert.deepEqual(heard,[['nl','Over 1,5 kilometer, first, second, third, eighth, eleventh, twelfth, thirteenth, twentieth, twenty-first, twenty-third, one hundredth, one hundred first, one hundred twelfth, one hundred twenty-second.']])
 const unchanged='Over 1,5 kilometer, I-17, 22 Way, 2ndA, 12nd, 22 St.'
 await voice.say(unchanged,'nl',['I-17','22 Way','12nd'])
 assert.equal(heard.at(-1)[1],unchanged)
})
test('canceling during voice discovery prevents the turn from playing',async()=>{
 const pending=Promise.withResolvers(),heard=[]
 const voice=speaker({stop(){},async handle(action,lang,text){
  if(action==='languages')return pending.promise
  heard.push(text)
 }})
 const cue=voice.say('Sla linksaf naar North 22nd Way.','nl',['North 22nd Way'])
 voice.stop()
 pending.resolve(['nl','en'])
 await cue
 assert.deepEqual(heard,[])
})

test('a short driving leg announces 400 feet once, skips 215 feet and keeps the turn cue',()=>{
 const track=tracker(route,'auto',()=>'imperial')
 const at=(t,feet,busy=false)=>track(fix(t,.005-feet*.3048/111195),t,busy)
 assert.equal(at(0,385).text,'In 400 feet, Turn left onto Pine.')
 assert.equal(at(3000,215).speak,false)
 assert.equal(at(6000,180).speak,false)
 const turn=at(9500,40)
 assert.ok(turn.speak)
 assert.equal(turn.text,'Now, turn left onto Pine.')
 assert.equal(at(10000,30).speak,false)
})
test('a long driving leg gives a single 1,000-foot reminder despite GPS jitter',()=>{
 const track=tracker(route,'auto',()=>'imperial')
 const at=(t,feet)=>track(fix(t,.005-feet*.3048/111195),t)
 assert.ok(at(0,1800).speak)
 const reminder=at(8000,925)
 assert.equal(reminder.text,'In 1,000 feet, Turn left onto Pine.')
 assert.ok(reminder.speak)
 assert.equal(at(9000,1010).speak,false)
 assert.equal(at(10000,960).speak,false)
 assert.equal(at(20000,215).speak,false)
 assert.ok(at(25000,40).speak)
})
test('an approach waits for speech to finish and a turn never restarts the same active cue',()=>{
 const track=tracker(route,'auto')
 assert.ok(track(fix(0,0),0).speak)
 assert.equal(track(fix(8000,.0024),8000,true).speak,false)
 assert.ok(track(fix(9000,.0025),9000,false).speak)
 const turn=track(fix(15000,.0049),15000,true)
 assert.match(turn.text,/Now, turn left/)
 assert.equal(turn.speak,false)
 assert.equal(track(fix(15500,.005),15500).speak,false)
})

test('paired ramp speech and prepared cues use the banner distance in the selected units',()=>{
 for(const [language,embedded] of Object.entries({en:'in 30 meters',de:'in 30 Meter',nl:'over 30 meter',
   es:'en 30 metros',fr:'dans 30 mètres',it:'tra 30 metri ',pt:'in 30 metros'})){
  const paired='Take the ramp. Then, '+embedded+', Keep left to take AZ 101 Loop.'
  const route={language,path:[[0,0],[0,.005],[.00025,.005],[.00025,.009]],steps:[
   steps[0],{...steps[1],instruction:'Take the ramp.',ramp:true,km:.027,paired},
   {shape:2,instruction:'Keep left to take AZ 101 Loop.'},{shape:3,arrival:true,instruction:'End.'}
  ]}
  let units='metric'
  const track=tracker(route,'auto',()=>units)
  const first=track(fix(0,0),0)
  assert.ok(first.text.includes(embedded))
  assert.equal(first.turn.then.meters,27)
  units='imperial'
  const span=distance(27,units,language,true)
  if(language==='en')assert.equal(span,'90 feet')
  const prepared=track(fix(6000,.003),6000).prepare.text
  assert.ok(prepared.includes(span),prepared)
  const final=track(fix(18000,.00499),18000)
  assert.equal(final.text,prepared)
  assert.equal(final.speak,true)
  assert.ok(tracker(route,'auto',()=>units)(fix(0,0),0).text.includes(span))
 }
})

test('a combined instruction finishes across consecutive turns without replaying the second one',()=>{
 const track=tracker({path:[[0,0],[0,.005],[.00015,.005],[.00015,.009]],steps:[
  steps[0],{...steps[1],paired:'Turn left. Then turn right onto 22nd Way.'},
  {shape:2,instruction:'Turn right onto 22nd Way.',names:['22nd Way']},
  {shape:3,arrival:true,instruction:'End.'}
 ]},'auto')
 const pair=track(fix(0,.0049),0)
 assert.match(pair.text,/Then turn right/)
 assert.ok(pair.speak)
 assert.deepEqual(pair.names,['22nd Way'])
 const second=track(fix(1200,.005,.0001),1200,true)
 assert.equal(second.index,2)
 assert.equal(second.speak,false)
})

test('a restored route with a turn 90 feet away speaks on the first live fix only once',()=>{
 for(const waiting of [false,true]){
  const heard=[]
  const nav=guidance({stop(){},say:text=>heard.push(text)},()=>'imperial')
  const short={...route,path:[[0,0],[0,.000247],[.005,.000247]]}
  nav.setRoute(short,'auto')
  if(waiting)nav.update(null,0)
  nav.update(fix(1000,0),1000)
  nav.update(fix(2000,.00001),2000)
  nav.update(fix(8000,0),8000)
  assert.deepEqual(heard,['In 90 feet, Turn left onto Pine.'])
  nav.update(fix(12000,.0002),12000)
  assert.equal(heard.length,2)
  assert.match(heard[1],/^Now, turn left/)
 }
})

test('at the same distance a slow approach has time for a reminder and a fast one does not',()=>{
 for(const speedMps of [5,25]){
  const track=tracker(route,'auto')
  track({...fix(0,0),speedMps},0)
  const reminder=track({...fix(10000,.004),speedMps},10000)
  assert.equal(reminder.speak,speedMps===5)
  assert.ok(track({...fix(20000,.00495),speedMps},20000).speak)
 }
})
test('stationary GPS gives the first instruction, defers later reminders and rechecks on motion',()=>{
 const track=tracker(route,'auto')
 const at=(t,lon,speedMps)=>track({...fix(t,lon),speedMps},t)
 assert.ok(at(0,0,0).speak)
 assert.equal(at(7000,.0024,0).speak,false)
 assert.equal(at(10000,.00241,.1).speak,false)
 assert.ok(at(11000,.00243,3).speak)
 assert.equal(at(12000,.00245,4).speak,false)
})

test('driving cues leave time to hear the direction after a missed threshold and delayed poll',()=>{
 for(const units of ['imperial','metric']){
  for(const [speed,ramp] of [[12,false],[20,false],[30,true]]){
   const track=tracker({...route,steps:[steps[0],{...steps[1],ramp},steps[2]]},'auto',()=>units)
   const at=(t,m)=>track({...fix(t,.005-m/111195),speedMps:speed},t+400)
   // Cross the threshold just after a one-second fix. Even with 400 ms
   // of polling delay and 500 ms of startup, the cue starts before the turn.
   const seconds=ramp?2:3.5
   const before=Math.min(ramp?120:90,(seconds+1.9)*speed)+1
   at(0,before+speed)
   assert.doesNotMatch(at(1000,before).text,/^Now/)
   const cue=at(2000,before-speed)
   assert.match(cue.text,/^Now, turn left/)
   assert.ok(cue.speak)
   assert.ok((before-speed)/speed-.9>=Math.min(seconds,(ramp?120:90)/speed-1.9))
   assert.equal(at(3000,before-2*speed).speak,false)
  }
 }
})
test('mapped street turns give notice before simulated braking across GPS sampling offsets',()=>{
 const trip={path,steps:[steps[0],{...steps[1],streetTurn:true},steps[2]]}
 // Decelerate to 10 mph at 2.5 m/s². Shift the one-second GPS cycle
 // through the approach, with a 400 ms poll delay and 500 ms audio startup.
 for(const mph of [25,35,45]){
  const speed=mph*.44704,final=10*.44704,deceleration=2.5
  const brakeDistance=(speed**2-final**2)/(2*deceleration)
  for(let phase=0;phase<1000;phase+=50){
   const heard=[]
   let time
   const nav=guidance({stop(){},say(text){if(text.startsWith('Now,'))heard.push(time+900)}})
   nav.setRoute(trip,'auto')
   for(time=phase;time<15000+1000*(speed-final)/deceleration;time+=1000){
    const dt=time/1000-15
    const meters=brakeDistance-speed*dt+deceleration*Math.max(0,dt)**2/2
    const speedMps=speed-deceleration*Math.max(0,dt)
    nav.update({...fix(time,.005-meters/111195),speedMps},time+400)
   }
   assert.equal(heard.length,1)
   assert.ok(heard[0]<15000,mph+' mph, GPS offset '+phase+' ms')
  }
 }
})
test('street cue anticipates braking and stays early as the driver slows down',()=>{
 // Distances follow one-second fixes on the same approach. Each profile
 // would still be outside a window computed from its final speed alone.
 for(const samples of [
  [[120,20],[101,18],[84,16],[69,14],[56,12],[45,10]],
  [[110,20],[92,16],[79,10],[71,6],[66,4]],
  [[120,20],[101,18],[84,16],[75,2],[74,0],[74,0],[73,2]]
 ]){
  const track=tracker(route,'auto')
  const spoken=[]
  for(const [i,[meters,speedMps]] of samples.entries()){
   const result=track({...fix(i*1000,.005-meters/111195),speedMps},i*1000)
   if(result.speak&&result.text.startsWith('Now,'))spoken.push(i)
  }
  assert.deepEqual(spoken,[2])
 }
})
test('an approach at 27 mph gets its cue before braking starts',()=>{
 const track=tracker(route,'auto')
 const at=(t,m,speedMps)=>track({...fix(t,.005-m/111195),speedMps},t)
 at(0,82,12)
 assert.equal(at(1000,70,12).speak,false)
 const cue=at(2000,58,12)
 assert.equal(cue.text,'Now, turn left onto Pine.')
 assert.ok(cue.speak)
 assert.equal(at(3000,47,10).speak,false)
})
test('a stop, GPS interruption or sustained crawl clears the old approach speed',()=>{
 for(const reason of ['stopped','lost','slow']){
  const track=tracker(route,'auto')
  const at=(t,m,speedMps)=>track({...fix(t,.005-m/111195),speedMps},t)
  at(0,110,20)
  if(reason==='stopped')at(1000,98,0)
  if(reason==='lost')track(null,1000)
  if(reason==='slow')for(let i=1;i<=5;i++)at(i*1000,101-2*i,2)
  const crawl=at(reason==='slow'?6000:2000,89,2)
  assert.doesNotMatch(crawl.text,/^Now/)
 }
})
test('slow street turns stay close and fast approaches have a bounded lead',()=>{
 for(const [speed,outside,inside] of [[1,17,16],[35,91,89]]){
  const track=tracker(route,'auto')
  const at=(t,m)=>track({...fix(t,.005-m/111195),speedMps:speed},t)
  assert.doesNotMatch(at(0,outside).text,/^Now/)
  assert.match(at(1000,inside).text,/^Now/)
 }
})
test('a skipped intersection never starts a new turn cue on the outbound street',()=>{
 const track=tracker(route,'auto')
 track({...fix(0,.004),speedMps:20},0)
 const passed=track({...fix(5000,.005,2/111195),speedMps:20},5000)
 assert.equal(passed.speak,false)
 assert.equal(track({...fix(6000,.005,.0002),speedMps:20},6000).index,2)
})
test('lane preparation moves the single reminder earlier for fast roads and ramps',()=>{
 for(const [ramp,speedMps,meters,metric,imperial] of [
  [false,23,475,'500 meters','half a mile'],[true,18,490,'500 meters','half a mile']
 ]){
  for(const units of ['metric','imperial']){
   const track=tracker({path:[[0,0],[0,.02],[.005,.02]],steps:[steps[0],{...steps[1],ramp},steps[2]]},'auto',()=>units)
   const at=(t,m,speedMps)=>track({...fix(t,.02-m/111195),speedMps},t)
   assert.ok(at(0,1600,speedMps).speak)
   assert.equal(at(29000,850,speedMps).speak,false)
   const reminder=at(50000,units==='imperial'?790:meters,speedMps)
   assert.ok(reminder.speak)
   assert.ok(reminder.text.includes(units==='metric'?metric:imperial),reminder.text)
   assert.equal(at(56000,360,17).speak,false)
   assert.equal(at(61000,290,17).speak,false)
  }
 }
})

test('motorway through lanes are shown in order and repeated patterns stay quiet',()=>{
 const middle={text:'Stay in the middle 3 lanes.',active:[false,true,true,true,false]}
 const exit={text:'Use the right lane.',active:[false,false,true]}
 const track=tracker({path:[[0,0],[0,.01],[0,.015],[0,.04],[.005,.04]],steps:[steps[0],{...steps[1],shape:3,lane:exit},{...steps[2],shape:4}],
  through:[{...middle,shape:1},{...middle,shape:2}]},'auto')
 const at=(t,lon)=>track({...fix(t,lon),speedMps:28},t)
 const start=at(0,0)
 assert.ok(start.speak)
 assert.equal(start.turn.hint,undefined)
 const first=at(15000,.004)
 assert.equal(first.turn.hint,middle.text)
 assert.deepEqual(first.lanes,middle.active)
 assert.equal(first.voiceText,middle.text)
 assert.ok(first.speak)
 assert.equal(at(25000,.008).speak,false)
 const second=at(44000,.012)
 assert.deepEqual(second.lanes,middle.active)
 assert.equal(second.speak,false)
 const past=at(60000,.016)
 assert.equal(past.lanes,undefined)
 assert.equal(past.turn.hint,exit.text)
})
test('short street legs combine lanes with the first light cue and keep turn now short',()=>{
 const calls=[]
 const audio={say(text){calls.push(text)},stop(){},speaking:false}
 const nav=guidance(audio)
 const lane={text:'Stay in the right 2 lanes.',active:[false,false,false,true,true]}
 nav.setRoute({...route,steps:[steps[0],{...steps[1],instruction:'Turn right onto North Cave Creek Road.',lane,streetTurn:true},steps[2]],signalsBetween:()=>[1]},'auto')
 const at=(time,lon)=>nav.update({...fix(time,lon),speedMps:15},time)
 at(0,.0015) // 389 m out, inside the short-leg reminder cutoff
 assert.equal(calls.length,1)
 audio.speaking=true
 at(7000,.0025)
 assert.equal(nav.status().turn.hint,lane.text)
 assert.equal(calls.length,1)
 audio.speaking=false
 at(8000,.00265)
 at(9000,.0028)
 at(15000,.0036)
 assert.deepEqual(calls,['Use the right two lanes to turn right at the next light onto North Cave Creek Road.'])
 at(25000,.00495)
 assert.equal(calls[1],'Now, turn right onto North Cave Creek Road.')
})
test('banner previews lane choices from the start and shows both near and distant second maneuvers',()=>{
 const lane={text:'Use the left lane.',active:[true,false]}
 const corner={...steps[1],lane,type:15,km:.08,seconds:7}
 const following={shape:2,type:10,instruction:'Turn right onto Oak.'}
 const trip={path:[[0,0],[0,.005],[.00072,.005],[.00072,.009]],
  steps:[steps[0],corner,following,{...steps[2],shape:3}]}
 const track=tracker(trip,'auto')
 const start=track(fix(0,0),0)
 assert.deepEqual(start.turn.lanes,lane.active)
 assert.doesNotMatch(start.text,/Use the left lane/)
 assert.deepEqual(start.turn.then,{label:'Then',type:10,meters:80,instruction:following.instruction})
 track(fix(15000,.0026),15000)
 const after=track(fix(29000,.005,.00026),29000)
 assert.equal(after.turn.instruction,following.instruction)
 assert.equal(after.turn.then,undefined)
 assert.equal(after.turn.lanes,undefined)
 for(const change of [{km:5,seconds:210},{km:.2,seconds:13}]){
  const far=tracker({...trip,steps:[steps[0],{...corner,...change},...trip.steps.slice(2)]},'auto')
  assert.equal(far(fix(0,0),0).turn.then.meters,change.km*1000)
 }
 const stop=tracker({...route,steps:[steps[0],corner,steps[2]]},'auto')
 assert.equal(stop(fix(0,0),0).turn.then,undefined)
})
test('lane guidance accompanies the advance call without lengthening turn now',()=>{
 const lane={text:'Use the left lane.',active:[true,false]}
 const track=tracker({...route,steps:[steps[0],{...steps[1],lane},steps[2]]},'auto')
 const at=(t,lon)=>track({...fix(t,lon),speedMps:12},t)
 assert.equal(at(0,0).lanes,undefined)
 const advance=at(22000,.0024)
 assert.ok(advance.speak)
 assert.match(advance.text,/Use the left lane/)
 assert.deepEqual(advance.lanes,lane.active)
 const near=at(44000,.00495)
 assert.equal(near.text,'Now, turn left onto Pine.')
 assert.deepEqual(near.turn.lanes,lane.active)
 assert.equal(near.turn.hint,lane.text)
 assert.ok(near.turn.meters<6)
})

test('signals replace only the advance audio, keep the lane and ignore duplicate carriageways',()=>{
 const path=[[0,0],[0,.003],[0,.00315],[0,.004],[0,.0049],[0,.005],[.005,.005]]
 function drive(signals,language='en',speedMps=12){
  const turn={...steps[1],shape:5,streetTurn:true,lane:{text:'Use the left lane.',active:[true,false]}}
  if(language==='nl'){turn.instruction='Sla linksaf naar Pine.';delete turn.lane}
  const track=tracker({language,path,steps:[steps[0],turn,{...steps[2],shape:6}],signalsBetween:()=>signals},'auto')
  return (time,lon)=>track({...fix(time,lon),speedMps},time)
 }
 const at=drive([1,2,4,5])
 const first=at(0,.0024)
 assert.equal(first.voiceText,'Go past this light, then use the left lane to turn left at the next light onto Pine.')
 assert.match(first.text,/meters/)
 assert.equal(at(1000,.0026).speak,false)
 const final=at(20000,.00495)
 assert.equal(final.text,'Now, turn left onto Pine.')
 assert.equal(final.voiceText,undefined)
 assert.match(drive([4,5])(0,.0024).voiceText,/^Use the left lane to turn left at the next light/)
 assert.match(drive([1,5],'nl')(0,.0024).voiceText,/Sla bij het volgende verkeerslicht linksaf/)
 for(const signals of [undefined,[],[1],[1,3,5]])assert.match(drive(signals)(0,.0024).voiceText,/meters, use the left lane to turn left onto Pine/)
 assert.match(drive([1,5])(0,.00295).voiceText,/meters, use the left lane/)
 assert.match(drive([1,5],'en',28)(0,.0024).voiceText,/meters, use the left lane/)
 // At 33 m/s there is no longer time for a seven-second lane prompt.
 assert.equal(drive([1,5],'en',33)(0,.0024).voiceText,undefined)
})
test('visible signal requests are scoped to the current route and valid viewport',()=>{
 const nav=guidance({say(){},stop(){}})
 const id=nav.setRoute({...route,trafficSignals:()=>[1,2],stopSigns:()=>[3]},'auto')
 assert.equal(nav.status(0,id-1,0,[1,2,3,4]).signals,undefined)
 assert.equal(nav.status(0,id,0,[1,2,3,NaN]).signals,undefined)
 assert.deepEqual(nav.status(0,id,0,[1,2,3,4]).signals,[1,2])
 assert.deepEqual(nav.status(0,id,0,[1,2,3,4]).stopSigns,[3])
 assert.equal(nav.status(0,id-1,0,[1,2,3,4]).stopSigns,undefined)
 assert.equal(nav.status(0,id,0,[1,2,3,NaN]).stopSigns,undefined)
})

test('next-light voice cue keeps the departure, paired follow-up and final turn',()=>{
 const turn={...steps[1],paired:'Turn left. Then bear left onto North 22nd Street.',streetTurn:true}
 const track=tracker({path:[[0,0],[0,.002],[.002,.002]],steps:[steps[0],turn,steps[2]],signalsBetween:()=>[1]},'auto')
 const first=track({...fix(0,0),speedMps:12},0)
 assert.equal(first.voiceText,'Drive east. At the next light, turn left. Then bear left onto North 22nd Street.')
 assert.match(first.text,/meters/)
 const final=track({...fix(17000,.00197),speedMps:12},17000)
 assert.match(final.text,/^Now, turn left/)
 assert.equal(final.voiceText,undefined)
})

test('parking arrival targets the entrance and waits for entry, not a nearby street fix',()=>{
 const path=[[0,0],[0,.002],[.001,.002],[.001,.003]]
 const steps=path.map((_,shape)=>({shape,departure:shape===0,arrival:shape===3,instruction:'Continue.'}))
 steps[3].parking={shape:1,side:'left'}
 steps[3].approach=arrivalPrompt('en',true,true,'left')
 const track=tracker({path,steps,seconds:80},'auto')
 const first=track(fix(0,.0005),0)
 assert.match(first.text,/Enter the parking lot for your destination on your left/)
 assert.equal(Math.round(first.eta.meters),167)
 assert.equal(first.turn.type,15)
 assert.equal(track(fix(12000,.0019),12000).text,'Now, enter the parking lot for your destination on your left.')
 assert.equal(track(fix(13000,.002),13000).status,'tracking')
 const arrived=track(fix(14000,.002,.00008),14000,true)
 assert.equal(arrived.covered,path.length-1)
 assert.equal(arrived.status,'arrived')
 assert.equal(arrived.speak,true)
 assert.equal(arrived.queue,true)
})
test('a via lot counts as visited before the pin and skips subsequent aisle directions',()=>{
 const path=[[0,0],[0,.002],[.001,.002],[.001,.002],[.001,.003],[0,.003],[0,.006]]
 const steps=path.map((_,shape)=>({shape,departure:shape===0||shape===3,arrival:shape===2||shape===6,
  instruction:shape===5?'Turn left onto Main Street.':'Aisle.'}))
 steps[2].parking={shape:1,side:'left',exitShape:5}
 steps[2].approach=arrivalPrompt('en',false,true,'left')
 const track=tracker({path,steps,seconds:140},'auto')
 assert.match(track(fix(0,.0006),0).text,/parking lot for your stop on your left/)
 const arrival=track(fix(15000,.002,.0001),15000)
 assert.equal(arrival.text,'You have arrived at your stop.')
 assert.equal(arrival.covered,2)
 assert.equal(Math.round(arrival.eta.meters),556)
 const parked=track(fix(17000,.002,.0003),17000)
 assert.equal(parked.speak,false)
 assert.equal(parked.covered,2)
 assert.equal(parked.eta.seconds,arrival.eta.seconds)
 const leaving=track(fix(40000,.0024,.001),40000)
 assert.match(leaving.text,/Main Street/)
 assert.doesNotMatch(leaving.text,/Aisle/)
 track(fix(42000,.008,.005),42000)
 assert.equal(track(fix(44000,.008,.005),44000).completed,1)
})
test('roadside guidance distinguishes stops and destinations with a rounded distance',()=>{
 const final={...steps[2],approach:arrivalPrompt('en',true,false,'right')}
 const track=tracker({...route,steps:[steps[0],steps[1],final]},'auto',()=>'imperial')
 assert.equal(track(fix(0,.005,.0036),0).text,'Your destination is on your right in 500 feet.')
 const stop={...steps[1],arrival:true,approach:arrivalPrompt('en',false,false,'left')}
 assert.equal(tracker({...route,steps:[steps[0],stop,final]},'auto')(fix(0,.00365),0).text,'Your stop is on your left in 150 meters.')
 assert.equal(arrivalPrompt('nl',true,false,'right'),'Je bestemming ligt aan je rechterkant.')
})

test('leaving a space short of the store pin can match the retraced parking exit',()=>{
 const path=[[0,0],[0,.002],[.001,.002],[.001,.002],[0,.002],[0,.005]]
 const steps=path.map((_,shape)=>({shape,departure:shape===0||shape===3,arrival:shape===2||shape===5,
  instruction:shape===4?'Turn left onto Main Street.':'Aisle.'}))
 steps[2].parking={shape:1,side:'left',exitShape:4}
 steps[2].approach=arrivalPrompt('en',false,true,'left')
 const track=tracker({path,steps},'auto')
 track(fix(0,.0015),0)
 assert.equal(track(fix(10000,.002,.0005),10000).text,'You have arrived at your stop.')
 track(null,20000)
 const leave=track(fix(1800000,.002,.0003),1800000)
 assert.ok(leave.covered>3)
 assert.match(leave.text,/Main Street/)
})

test('short roadside approaches include the store in the preceding turn and announce arrival once',()=>{
 const path=[[0,0],[0,.002],[.001,.002],[.001,.002],[.001,.005]]
 const steps=path.map((_,shape)=>({shape,departure:shape===0||shape===3,arrival:shape===2||shape===4,instruction:'Turn left onto Beardsley.'}))
 steps[2].approach=arrivalPrompt('en',false,false,'left','Costco')
 steps[2].reached=stopReached('en','Costco')
 steps[4].reached=stopReached('en','Albertsons',true)
 const track=tracker({path,steps},'auto',()=>'imperial')
 const turn=track(fix(0,.0019),0)
 assert.equal(turn.voiceText,'Now, turn left onto Beardsley. Costco is on your left in 400 feet.')
 assert.equal(track(fix(4500,.002,.0006),4500).speak,false)
 const stop=track(fix(6000,.002,.00094),6000,true)
 assert.equal(stop.text,'You have arrived at Costco.')
 assert.ok(stop.speak&&stop.queue)
 assert.equal(track(fix(6500,.002,.001),6500).speak,false)
 assert.equal(track(fix(30000,.005,.001),30000).text,'You have arrived at Albertsons.')
 assert.equal(arrivalPrompt('en',true,true,'left','Albertsons'),'Enter the Albertsons parking lot on your left.')
 assert.equal(stopReached('en'),'You have arrived at your stop.')
})
test('arrival waits for current speech and a new route cancels pending arrivals',async()=>{
 const heard=[]
 let finish
 const voice=speaker({stop(){finish?.()},async handle(action,language,text){
  if(action!=='play')return
  heard.push(text)
  if(text==='Turn')await new Promise(resolve=>{finish=resolve})
 }})
 for(const cancel of [false,true]){
  heard.length=0
  const first=voice.say('Turn')
  await new Promise(resolve=>setImmediate(resolve))
  const arrival=voice.say('Arrived','en',[],true)
  assert.deepEqual(heard,['Turn'])
  if(cancel)voice.stop()
  else finish()
  await Promise.all([first,arrival])
  assert.deepEqual(heard,cancel?['Turn']:['Turn','Arrived'])
 }
})

test('parking upgrades the displayed route without replacing the original pins',async()=>{
 const nav=guidance({stop(){},say(){}})
 const work=Promise.withResolvers(),points=[path[0],path.at(-1)]
 const args=[]
 const id=nav.setRoute(route,'auto',(...a)=>{args.push(a);return work.promise},points,true)
 assert.equal(nav.status().optimizing,true)
 assert.equal(nav.status().revision,0)
 await new Promise(setImmediate)
 assert.equal(args[0][0],points)
 assert.equal(args[0][2],true)
 const better={...route,path:[path[0],[0,.004],path[2]]}
 work.resolve(better)
 await new Promise(setImmediate)
 const state=nav.status(0,id,0)
 assert.equal(state.replacement.route,better)
 assert.equal(state.replacement.parkingOnly,true)
 assert.equal(state.optimizing,false)
 assert.equal(nav.status(0,id,1).replacement,undefined)
 nav.setRoute(null)
})

test('new trips, driving and detours cancel unfinished parking without changing guidance',async()=>{
 for(const action of ['new','moving','detour']){
  const nav=guidance({stop(){},say(){}})
  const work=Promise.withResolvers()
  let signal
  nav.setRoute(route,'auto',(_,s)=>{signal=s;return work.promise},undefined,true)
  await new Promise(setImmediate)
  if(action==='new')nav.setRoute(route,'auto')
  else nav.update({...fix(Date.now(),action==='moving'?0:.08),speedMps:action==='moving'?5:0})
  assert.equal(signal.aborted,true)
  work.resolve({...route,path:[path[0],[0,.003],path[2]]})
  await new Promise(setImmediate)
  assert.equal(nav.status().revision,0)
  assert.equal(nav.status().optimizing,false)
  nav.setRoute(null)
 }
})

test('stop signs guide the approach, preserve lanes and distance, then give way to the final cue',()=>{
 const lane={active:[true,false],text:'Use the left lane.'}
 const turn={...steps[1],streetTurn:true,lane}
 const track=tracker({...route,steps:[steps[0],turn,steps[2]],stopsBetween:()=>[1]},'auto')
 const approach=track({...fix(0,.0024),speedMps:12},0)
 assert.equal(approach.voiceText,'Use the left lane to turn left at the next stop sign onto Pine.')
 assert.equal(approach.turn.instruction,'At the next stop sign, turn left onto Pine.')
 assert.ok(approach.turn.meters>280&&approach.turn.meters<300)
 assert.deepEqual(approach.turn.lanes,lane.active)
 const next=track({...fix(1000,.0025),speedMps:12},1000)
 assert.equal(next.speak,false)
 assert.equal(next.turn.instruction,approach.turn.instruction)
 const final=track({...fix(25000,.00495),speedMps:12},25000)
 assert.equal(final.text,'Now, turn left onto Pine.')
 assert.equal(final.turn.instruction,turn.instruction)
})
test('a second stop sign is distinct from a light and unclear approaches retain distance cues',()=>{
 const path=[[0,0],[0,.0033],[0,.004],[0,.005],[.005,.005]]
 function drive(signs,light=false,language='en'){
  const turn={...steps[1],streetTurn:true,shape:3}
  if(language==='nl')turn.instruction='Sla linksaf naar Pine.'
  const track=tracker({path,language,steps:[steps[0],turn,{...steps[2],shape:4}],
   stopsBetween:()=>signs,signalsBetween:()=>light?[3]:undefined},'auto')
  return track({...fix(0,.0024),speedMps:12},0)
 }
 assert.equal(drive([1,3]).voiceText,'At the second stop sign, turn left onto Pine.')
 assert.equal(drive([3],false,'nl').voiceText,'Sla bij het volgende stopbord linksaf naar Pine.')
 assert.match(drive([3],true).turn.instruction,/next light/)
 for(const signs of [[],undefined,[1],[1,2,3]]){
  const result=drive(signs)
  assert.equal(result.turn.instruction,steps[1].instruction)
  assert.match(result.text,/meters/)
  assert.equal(result.voiceText,undefined)
 }
})

test('a U-turn is explicit in both the advance lane instruction and the final cue',()=>{
 const turn={...steps[1],type:13,instruction:'Make a left U-turn onto West Deer Valley Road.',
  lane:{active:[true,false],directions:[['uturn'],['straight']],text:'Use the left lane.'}}
 const drive=tracker({...route,steps:[steps[0],turn,steps[2]]},'auto')
 const first=drive({...fix(0,.0024),speedMps:12},0)
 assert.match(first.voiceText,/use the left lane to make a left U-turn onto West Deer Valley Road/)
 assert.equal(first.turn.type,13)
 assert.deepEqual(first.turn.directions[0],['uturn'])
 const now=drive({...fix(25000,.00495),speedMps:12},25000)
 assert.match(now.text,/Now, make a left U-turn/)
})

test('gas stops require the current live driving route and skip completed stops',()=>{
 const voice=guidance({stop(){},say(){}})
 const trip={path,seconds:90,steps:steps.map((s,i)=>({...s,arrival:i>0}))}
 const id=voice.setRoute(trip,'auto',null,path)
 assert.throws(()=>voice.fuelContext(id,0))
 const time=Date.now()
 voice.update(fix(time-1000,.0048))
 voice.update(fix(time,.005,.0004))
 const context=voice.fuelContext(id,0)
 assert.deepEqual(context.remaining,[path.at(-1)])
 assert.deepEqual(context.origin,[.0004,.005])
 assert.throws(()=>voice.fuelContext(id,1))
 voice.setRoute(null)
 assert.throws(()=>voice.fuelContext(id,0))
})

test('map reporting stays unavailable across loss of a fix until navigation ends',()=>{
 const voice=guidance({stop(){},say(){}})
 voice.setRoute({...route,seconds:90},'auto')
 assert.equal(voice.status().navigating,false)
 voice.update(fix(1000,0),1000)
 assert.equal(voice.status().navigating,true)
 voice.update(null,7000)
 assert.equal(voice.status().navigating,true)
 voice.setRoute(null)
 assert.equal(voice.status().navigating,false)
})

test('a turn 75 feet from departure speaks once, then the next close turn still speaks',()=>{
 const trip={path:[[0,0],[0,.000207],[-.0007,.000207],[-.0007,0]],steps:[
  steps[0],{shape:1,type:10,instruction:'Turn right onto North 22nd Way.'},
  {shape:2,type:10,instruction:'Turn right onto East Robin Lane.'},{shape:3,arrival:true}]}
 for(const speedMps of [0,11]){
  const track=tracker(trip,'auto',()=>'imperial')
  const first=track({...fix(0,0),speedMps},0)
  assert.ok(first.speak)
  assert.match(first.text,/North 22nd Way/)
  const now=track({...fix(1000,.0001),speedMps:11},1000)
  assert.match(now.text,/Now, turn right/)
  assert.equal(now.speak,false)
  const following=track({...fix(7000,.000207,-.00058),speedMps:11},7000)
  assert.match(following.text,/East Robin Lane/)
  assert.ok(following.speak)
 }
})
test('parking refresh keeps an announced turn quiet even if its name gains a compass prefix',async()=>{
 for(const type of [10,15]){
  const calls=[],audio={speaking:false,say(t){calls.push(t);this.speaking=true},stop(){}}
  const nav=guidance(audio)
  const corner=[0,.000207]
  const trip={path:[path[0],corner,path[2]],steps:[steps[0],
   {shape:1,point:corner,type:10,streetTurn:true,instruction:'Turn right onto 22nd Way.'},steps[2]]}
  const revised={path:[path[0],corner,[.005,.004]],steps:[steps[0],
   {...trip.steps[1],type,instruction:type===10?'Turn right onto North 22nd Way.':'Turn left onto Elm.'},steps[2]]}
  nav.setRoute(trip,'auto',async()=>revised,[path[0],path[2]],true)
  nav.update({...fix(Date.now(),0),speedMps:0})
  await new Promise(setImmediate)
  assert.equal(nav.status().revision,1)
  audio.speaking=false
  const time=Date.now()+1000
  nav.update({...fix(time,.0001),speedMps:11},time)
  assert.equal(calls.length,type===10?1:2)
  assert.equal(nav.status().turn.instruction,revised.steps[1].instruction)
 }
})

test('navigation plays a selected installed voice and refuses missing or mismatched names',async()=>{
 const preferences=new Map(),played=[]
 const discover=async options=>systemVoices('Alex en_US # Hi\nAlex en_US # Hi\nSamantha en_US # Hi\nAnna de_DE # Hallo','darwin',true,options)
 const player=speech((cmd,args,config,done)=>{
  played.push(config.env?.FIELDBOOK_VOICE??args[1])
  return {stdin:{on(){},end(){setImmediate(done)}}}
 },discover,{navigation:true,preferences})
 assert.deepEqual((await player.handle('voices','en')).map(v=>v.name),['Samantha','Alex'])
 assert.equal((await player.handle('voices','de')).length,1)
 assert.deepEqual(await player.handle('voices','fr'),[])
 const audio=speaker(player)
 for(const name of ['Alex','Anna','Missing','']){
  preferences.set('en',name)
  await audio.say('Turn left','en')
 }
 assert.deepEqual(played,['Alex','Samantha'])
})

test('Windows and Linux distinguish installed voices sharing a locale',()=>{
 const windows=new Map(),linux=new Map()
 systemVoices('en-US\tMicrosoft David Desktop\r\nen-US\tMicrosoft Zira Desktop\r\n','win32',true,windows)
 assert.deepEqual([...windows.get('en').keys()],['Microsoft David Desktop','Microsoft Zira Desktop'])
 const defaults=systemVoices('Pty Language Age/Gender VoiceName File\n 5 en-us --/M English_US gmw/en-US\n 5 en-us --/F Other_US other/us','linux',true,linux)
 assert.equal(defaults.get('en'),'en-us')
 assert.deepEqual([...linux.get('en').keys()],['gmw/en-US','other/us'])
})

test('a quiet GPS update prepares the exact final prompt without advancing its timing',async()=>{
 const prepared=[],played=[]
 const audio=speaker({
  stop(){},
  prepare:(...args)=>prepared.push(args),
  async handle(action,code,text){if(action==='play')played.push([code,text])}
 })
 const nav=guidance(audio)
 nav.setRoute({...route,steps:[steps[0],{...steps[1],instruction:'Turn left onto 22nd Way.',names:['22nd Way']},steps[2]]},'auto')
 assert.deepEqual(prepared,[['en','']])
 nav.update(fix(0,0),0)
 await new Promise(resolve=>setImmediate(resolve))
 nav.update(fix(1000,.0002),1000)
 assert.deepEqual(prepared.at(-1),['en','Now, turn left onto twenty-second Way.'])
 assert.equal(played.length,1)
 nav.update(fix(6000,.0024),6000)
 await new Promise(resolve=>setImmediate(resolve))
 nav.update(fix(12000,.0048),12000)
 nav.update(fix(13000,.0049),13000)
 await new Promise(resolve=>setImmediate(resolve))
 assert.deepEqual(played.at(-1),prepared.at(-1))
 assert.equal(played.length,3)
})

test('stationary drift does not reroute, advance or repeat the opening cue on return',()=>{
 for(const mode of ['pedestrian','bicycle','auto']){
  const heard=[]
  const nav=guidance({stop(){},say:t=>heard.push(t)})
  let plans=0
  nav.setRoute(route,mode,async()=>{plans++;throw Error('unexpected detour')})
  const update=(t,lon,lat,speedMps)=>nav.update({...fix(t,lon,lat),speedMps},t)
  update(0,0,0,0)
  const first=nav.status()
  assert.equal(heard.length,1)
  for(let t=1000;t<=65000;t+=1000)update(t,.0004,.0006,t%3000?.35:0)
  update(66000,0,0,.1)
  update(67000,0,0,1.4)
  assert.equal(nav.status().covered,first.covered)
  assert.equal(nav.status().index,first.index)
  assert.equal(plans,0)
  assert.equal(heard.length,1)
  for(let t=68000;t<=79000;t+=1000)update(t,.0004,.0006,1.4)
  assert.equal(plans,1)
 }
})
test('a short GPS-to-road gap starts guidance once, then normal matching takes over',()=>{
 for(const [mode,lat] of [['pedestrian',.0003],['bicycle',.0003],['auto',.00039]]){
  const heard=[]
  const nav=guidance({stop(){},say:t=>heard.push(t)})
  const trip={...route,seconds:600}
  nav.setRoute(trip,mode,()=>{},[[lat,0],path.at(-1)],false,true)
  for(let t=0;t<=3000;t+=1000)nav.update({...fix(t,0,lat),speedMps:0},t)
  assert.equal(heard.length,1)
  assert.ok(nav.status().eta)
  assert.equal(nav.status().covered,0)
  nav.update({...fix(4000,0),speedMps:1},4000)
  assert.equal(heard.length,1)
  nav.update({...fix(5000,0,lat),speedMps:1},5000)
  assert.match(nav.status().text,/Checking position/)
 }
})
test('departure tolerance excludes manual starts, large gaps and unrelated fixes',()=>{
 for(const [gps,origin,lat] of [[false,.0003,.0003],[true,.0005,.0005],[true,.0003,-.0003]]){
  const heard=[]
  const nav=guidance({stop(){},say:t=>heard.push(t)})
  nav.setRoute({...route,seconds:600},'pedestrian',()=>{},[[origin,0],path.at(-1)],false,gps)
  nav.update({...fix(0,0,lat),speedMps:0},0)
  assert.equal(nav.status().eta,undefined)
  assert.deepEqual(heard,[])
 }
})

test('an unmatched stationary start waits for movement or a valid match',()=>{
 const heard=[]
 const nav=guidance({stop(){},say:t=>heard.push(t)})
 nav.setRoute(route,'pedestrian',()=>heard.push('replanned'))
 for(let t=0;t<=20000;t+=1000)nav.update({...fix(t,0,.001),speedMps:0},t)
 assert.deepEqual(heard,[])
 nav.update({...fix(21000,0),speedMps:0},21000)
 assert.equal(heard.length,1)
 assert.match(heard[0],/Drive east/)
})

test('sidewalk advice is visible in advance and spoken at the walking turn',()=>{
 const sidewalk='Use the left sidewalk if available.'
 const track=tracker({...route,steps:[steps[0],{...steps[1],sidewalk,instruction:steps[1].instruction+' '+sidewalk},steps[2]]},'pedestrian')
 const first=track(fix(0,.0046),0)
 assert.ok(first.turn.instruction.endsWith(sidewalk))
 assert.doesNotMatch(first.voiceText??first.text,/sidewalk/)
 const turn=track(fix(12000,.00498),12000)
 assert.ok(turn.speak)
 assert.match(turn.voiceText??turn.text,/left sidewalk/)
})

test('imperial prompts use familiar fractions and round feet between milestones',()=>{
 for(const [miles,text] of [[.25,'a quarter of a mile'],[.3,'1,600 feet'],[.5,'half a mile'],[.75,'three quarters of a mile'],[.98,'1 mile']]){
  assert.equal(distance(miles*1609.344,'imperial','en',true),text)
 }
 assert.equal(distance(804.672,'imperial','nl',true),'een halve mijl')
 assert.equal(distance(804.672,'metric','en',true),'800 meters')
})

test('short driving approaches use a single round reminder with room for the final cue',()=>{
 for(const [start,units,threshold,text] of [[330,'imperial',152.4,'500 feet'],[180,'imperial',60.96,'200 feet'],[330,'metric',150,'150 meters'],[180,'metric',50,'50 meters']]){
  const track=tracker(route,'auto',()=>units)
  const at=(time,m)=>track({...fix(time,.005-m/111195),speedMps:3},time)
  assert.ok(at(0,start).speak)
  assert.equal(at(20000,threshold+2).speak,false)
  const cue=at(21000,threshold-1)
  assert.ok(cue.speak)
  assert.equal(cue.text,'In '+text+', Turn left onto Pine.')
  assert.equal(at(27000,threshold-3).speak,false)
  assert.match(at(35000,12).text,/^Now,/)
 }
})

test('a highway exit gets one short prepared cue at the split with full details on screen',async()=>{
 const {highwayRampPrompt}=await import('../direction-languages.js')
 const rampCue=highwayRampPrompt('en',{type:20},{highway:true})
 assert.equal(highwayRampPrompt('en',{type:17},{}),undefined)
 assert.equal(highwayRampPrompt('en',{type:24},{highway:true}),undefined)
 assert.equal(highwayRampPrompt('en',{type:19,highway:true},{}),'Take the ramp on the left now.')
 const instruction='Take exit 298 on the right toward Sedona.'
 const track=tracker({...route,steps:[steps[0],{...steps[1],ramp:true,rampCue,instruction},steps[2]]},'auto')
 const at=(time,m)=>track({...fix(time,.005-m/111195),speedMps:28},time)
 assert.ok(at(0,490).text.includes(instruction))
 const prepared=at(13000,126).prepare
 assert.equal(prepared.text,'Take the ramp on the right now.')
 const cue=at(15000,70)
 assert.equal(cue.text,prepared.text)
 assert.ok(cue.speak)
 assert.equal(cue.turn.instruction,instruction)
 assert.equal(at(16000,42).speak,false)
})

test('long local and highway legs announce both milestones before the normal approach and turn',()=>{
 for(const ramp of [false,true])for(const units of ['imperial','metric']){
  const track=tracker({path:[[0,0],[0,.05],[.005,.05]],steps:[steps[0],{...steps[1],ramp},steps[2]]},'auto',()=>units)
  const calls=[]
  for(let m=4200,t=0;m>0;m-=15,t+=1000){
   const cue=track({...fix(t,.05-m/111195),speedMps:15},t)
   if(cue.speak)calls.push(cue.text)
  }
  assert.equal(calls.length,5,calls.join(' / '))
  const expected=units==='imperial'?['2 miles','1 mile',ramp?'half a mile':'1,000 feet']:
   ['2 kilometers','1 kilometer',ramp?'500 meters':'300 meters']
  assert.deepEqual(calls.slice(1,4),expected.map(d=>'In '+d+', Turn left onto Pine.'))
  assert.equal(calls[4],'Now, turn left onto Pine.')
 }
})

test('a rounded opening call and GPS jitter do not repeat the two- or one-mile warning',()=>{
 for(const miles of [1,2]){
  const track=tracker({path:[[0,0],[0,.05],[.005,.05]],steps},'auto',()=>'imperial')
  const at=(t,offset)=>track({...fix(t,.05-(miles*1609.344+offset)/111195),speedMps:10},t)
  assert.ok(at(0,90).speak)
  assert.equal(at(10000,-10).speak,false)
  assert.equal(at(11000,5).speak,false)
  assert.equal(at(18000,-20).speak,false)
 }
})

test('slow driving adds only the close reminders that fit before the final turn',()=>{
 for(const units of ['imperial','metric'])for(const speedMps of [3,9,18]){
  const track=tracker(route,'auto',()=>units)
  const calls=[]
  for(let m=550,t=0;m>0;m-=speedMps,t+=1000){
   const cue=track({...fix(t,.005-m/111195),speedMps},t)
   if(cue.speak)calls.push(cue.text)
  }
  const distances=units==='imperial'?['1,000 feet','500 feet','200 feet']:['300 meters','150 meters','50 meters']
  const count=speedMps===3?3:speedMps===9?2:1
  assert.deepEqual(calls.slice(1),[
   ...distances.slice(0,count).map(d=>'In '+d+', Turn left onto Pine.'),
   'Now, turn left onto Pine.'
  ])
 }
})

test('close warnings stay quiet through a stop and jitter and yield to the final turn',()=>{
 const track=tracker(route,'auto',()=>'imperial')
 const at=(time,m,speedMps=3,busy=false)=>track({...fix(time,.005-m/111195),speedMps},time,busy)
 at(0,550)
 at(15000,300)
 assert.equal(at(30000,152,0).speak,false)
 assert.equal(at(32000,151,3,true).speak,false)
 assert.ok(at(33000,148).speak)
 assert.equal(at(40000,154).speak,false)
 assert.equal(at(42000,149).speak,false)
 assert.ok(at(58000,60).speak)
 const final=at(62000,14,3,true)
 assert.ok(final.speak)
 assert.match(final.text,/^Now,/)
 assert.equal(at(63000,11).speak,false)
})
