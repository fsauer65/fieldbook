import test from 'node:test'
import assert from 'node:assert/strict'
import {wav,dictation,mapSpeech} from '../dictation.cjs'
import {insertSpeech} from '../public/dictation.js'
import {transform} from '../public/image-viewer.js'

test('dictation passes bounded 16 kHz mono PCM as an in-memory WAV',()=>{
 const bytes=wav(new Int16Array([-32768,0,32767]))
 assert.equal(bytes.toString('ascii',0,4),'RIFF')
 assert.equal(bytes.readUInt32LE(4),bytes.length-8)
 assert.equal(bytes.readUInt16LE(22),1)
 assert.equal(bytes.readUInt32LE(24),16000)
 assert.equal(bytes.readUInt16LE(34),16)
 assert.equal(bytes.readUInt32LE(40),6)
 assert.deepEqual([...bytes.subarray(44)],[0,128,0,0,255,127])
 for(const bad of [null,new Uint8Array(200),new Int16Array(),new Int16Array(960001)])assert.throws(()=>wav(bad))
})
test('missing dictation runtime does not accept audio',async()=>{
 const speech=dictation('missing-whisper-cli','missing-base.bin')
 assert.equal(speech.available(),false)
 await assert.rejects(speech.transcribe(new Int16Array(16000)),/Missing/)
})
test('speech appends to a typed question without silently truncating it',()=>{
 assert.equal(insertSpeech('', '  Test  ',350),'Test')
 assert.equal(insertSpeech('How do I  ','tie a knot?',350),'How do I tie a knot?')
 assert.equal(insertSpeech('Existing','dictation',9),null)
})
const frame={width:800,height:600,image:{width:800,height:600}}
const initial={scale:1,x:0,y:0}
test('zoom anchors the pointer and follows a moving pinch center',()=>{
 const from={x:100,y:-50}
 const view=transform(initial,frame,from,from,2)
 assert.deepEqual(view,{scale:2,x:-100,y:50})
 const to={x:40,y:10}
 const pinch=transform(view,frame,from,to,1.5)
 assert.deepEqual(pinch,{scale:3,x:-260,y:160})
 assert.deepEqual(transform(pinch,frame,to,to,.01),initial)
})
test('drag stays bounded at the edges and an image smaller than the frame stays centered',()=>{
 const center={x:0,y:0},end={x:2000,y:-2000}
 assert.deepEqual(transform(initial,frame,center,end,2),{x:400,y:-300,scale:2})
 assert.deepEqual(transform(initial,{...frame,image:{width:50,height:50}},center,end,2),{x:0,y:0,scale:2})
 assert.equal(transform(initial,frame,center,center,1000).scale,16)
})

import {mapCommands,phraseDetector,commandStream} from '../public/map-voice.js'

test('Hey Map requires a wake phrase and an exact, supported display command',()=>{
 const parse=mapCommands({atm:'ATMs',food:'Restaurants',fuel:'Gas stations',relief:'Elevation',aerial:'NAIP',coffee:'Cafés'})
 assert.equal(parse('Show restaurants'),null)
 assert.deepEqual(parse('Hey Map, show ATMs'),{id:'atm',show:true})
 assert.deepEqual(parse('Hey Map, hide A.T.M.s'),{id:'atm',show:false})
 assert.equal(parse('They map restaurants'),null)
 assert.equal(parse('Hey mapping, hide restaurants'),null)
 assert.deepEqual(parse('Hey, Map!'),{wake:true})
 assert.deepEqual(parse('show restaurants.',true),{id:'food',show:true})
 assert.deepEqual(parse('Hey Map, hide restaurants'),{id:'food',show:false})
 assert.deepEqual(parse('Hey Map, show gas stations.'),{id:'fuel',show:true})
 assert.deepEqual(parse('Hey Map turn off the elevation layer'),{id:'relief',show:false})
 assert.deepEqual(parse('Hey Map, switch aerial imagery on'),{id:'aerial',show:true})
 for(const name of ['cafes','coffee','coffee shop','coffee shops','coffeeshop','coffeeshops','coffee houses','coffeehouses']){
  assert.deepEqual(parse('Hey Map, show '+name),{id:'coffee',show:true})
  assert.deepEqual(parse('hide '+name,true),{id:'coffee',show:false})
 }
 assert.equal(parse('show coffee shops'),null)
 assert.deepEqual(parse('Hey Map, show coffee shop supplies'),{unknown:true})
 assert.deepEqual(parse('Hey Map clear all places'),{clear:true})
 assert.deepEqual(parse('Hey Map stop listening'),{stop:true})
 for(const text of ['add gas stop','show restaurants and hide coffee','hide toString','show unknown'])assert.deepEqual(parse('Hey map '+text),{unknown:true})
})
test('voice detection retains the onset, skips clicks and probes continuous sound without silence',()=>{
 const detect=phraseDetector()
 const run=(count,value)=>Array.from({length:count},()=>detect(new Int16Array(2048).fill(value))).filter(Boolean)
 assert.deepEqual(run(12,20),[])
 run(1,800)
 assert.deepEqual(run(6,0),[])
 const [probe]=run(5,800)
 assert.equal(probe.samples[2*2048],800)
 assert.equal(probe.final,false)
 const [end]=run(2,0)
 assert.equal(end.final,true)
 const clips=run(200,9000)
 assert.ok(clips.length>35)
 assert.ok(clips.every(c=>c.samples.length<=32*2048&&!c.final))
 detect.consume(clips.at(-1).group)
 assert.deepEqual(run(3,0),[])
})

test('continuous recognition announces wake early without acting on a partial guess',()=>{
 const read=commandStream(mapCommands({}))
 const hear=(text,time,final=false)=>read(text,{time,group:1,final},time+80)
 assert.deepEqual(hear('Hey map, zoom in',0),{wake:true})
 assert.equal(hear('Hey map, zoom out',512),null)
 assert.deepEqual(hear('Hey map, zoom out',1024),{view:'zoom out'})
 assert.equal(hear('zoom in',1500,true),null)
 assert.deepEqual(hear('Hey map',2000),{wake:true})
 assert.equal(hear('Hey map',2512,true),null)
 assert.equal(hear('I need gas',8000,true),null)
})
test('a custom wake phrase replaces the default and matches whole words',()=>{
 const parse=mapCommands({food:'Restaurants'},'Computer')
 assert.deepEqual(parse('Computer, show restaurants.'),{id:'food',show:true})
 assert.deepEqual(parse('COMPUTER!'),{wake:true})
 assert.equal(parse('computers show restaurants'),null)
 assert.equal(parse('Hey Map show restaurants'),null)
 assert.equal(parse('The computer, show restaurants'),null)
})

test('requesting a gas stop requires an exact command after the wake phrase',()=>{
 const parse=mapCommands({fuel:'Gas stations'})
 assert.deepEqual(parse('Hey Map, I need gas!'),{gasStop:true})
 assert.deepEqual(parse('I need gas.',true),{gasStop:true})
 assert.deepEqual(mapCommands({},'Computer')('Computer, I need gas.'),{gasStop:true})
 assert.deepEqual(parse('Hey Map, show gas stations.'),{id:'fuel',show:true})
 assert.equal(parse('I need gas.'),null)
 for(const text of ['I need gas later','I do not need gas','Do I need gas?'])assert.deepEqual(parse('Hey Map, '+text),{unknown:true})
})

test('speedometer commands specify visibility and respect the configured wake phrase',()=>{
 const parse=mapCommands({})
 for(const text of ['show speedometer','show the speedometer','turn on the speed ometer','speedometer on']){
  assert.deepEqual(parse('Hey Map, '+text),{id:'speedometer',show:true})
  assert.equal(parse(text),null)
 }
 assert.deepEqual(parse('hide the speedometer',true),{id:'speedometer',show:false})
 assert.deepEqual(mapCommands({},'Computer')('Computer, hide speedometer.'),{id:'speedometer',show:false})
 assert.deepEqual(parse('Hey Map, hide the speed limit'),{unknown:true})
})

test('map view commands require a trigger and specify an absolute orientation',()=>{
 const parse=mapCommands({},'Computer')
 for(const view of ['zoom in','zoom out','recenter']){
  assert.equal(parse(view),null)
  assert.deepEqual(parse('Computer, '+view),{view})
 }
 assert.deepEqual(parse('Computer, Northup.'),{view:'north'})
 assert.deepEqual(parse('Computer, follow my location'),{view:'recenter'})
 assert.deepEqual(parse('Re-center the map.',true),{view:'recenter'})
 for(const prefix of ['','switch to ','set the map to ']){
  assert.deepEqual(parse('Computer, '+prefix+'north up.'),{view:'north'})
  assert.deepEqual(parse('Computer, '+prefix+'direction-up.'),{view:'course'})
 }
 assert.deepEqual(parse('Computer, zoom in and recenter'),{unknown:true})
 assert.deepEqual(parse('Computer, switch to north'),{unknown:true})
})

test('map worker refuses audio without a session and bounds each message',async()=>{
 const worker=mapSpeech('missing-whisper-map','missing-base.bin')
 assert.equal(await worker.start(),false)
 await assert.rejects(worker.recognize(new Int16Array(32000)),/unavailable/)
 await assert.rejects(worker.recognize(new Int16Array(16000*8+1)),/Invalid/)
 worker.stop()
})
test('wake permission lasts for one command only even across audio windows',()=>{
 const read=commandStream(mapCommands({}))
 const hear=(text,time)=>read(text,{time,group:time,final:true},time+100)
 assert.equal(hear('zoom in',100),null)
 assert.deepEqual(hear('Hey Map',200),{wake:true})
 assert.deepEqual(hear('zoom in',1500),{view:'zoom in'})
 assert.equal(hear('zoom out',2000),null)
 assert.equal(hear('I need gas',2200),null)
})

test('spelled NAIP, Whisper letter groupings and photos control only the aerial layer',()=>{
 const parse=mapCommands({aerial:'Aerial photos',satellite:'Satellite'})
 for(const name of ['N A I P','N.A.I.P.','NAIP','N AIP','NA IP','an AIP','an A I P','and AIP','& A.I.P.', 'an AIT','NAPIP','photos','aerial photos']){
  assert.deepEqual(parse('Hey Map, show '+name),{id:'aerial',show:true})
  assert.deepEqual(parse('Hey Map, turn off the '+name+' layer'),{id:'aerial',show:false})
 }
 assert.deepEqual(parse('Hey Map, show an airport'),{unknown:true})
 assert.deepEqual(parse('Hey Map, hide satellite'),{id:'satellite',show:false})
 assert.equal(parse('Show photos'),null)
})

test('ATM stops require an explicit request and stay distinct from markers and gas',()=>{
 const parse=mapCommands({atm:'ATMs'})
 for(const phrase of ['add an ATM','add an A.T.M.','I need an ATM','I need cash','I need cache','I need money']){
  assert.deepEqual(parse('Hey Map, '+phrase),{atmStop:true})
  assert.equal(parse(phrase),null)
 }
 assert.deepEqual(mapCommands({},'Computer')('Computer, I need money!'),{atmStop:true})
 assert.deepEqual(parse('I need money',true),{atmStop:true})
 assert.deepEqual(parse('I need gas',true),{gasStop:true})
 assert.deepEqual(parse('show ATMs',true),{id:'atm',show:true})
 for(const phrase of ['I need','I need cash later','I need money later','I need gas or money','I need gas or cash','I need a bank'])
  assert.deepEqual(parse(phrase,true),{unknown:true})
})
