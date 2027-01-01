import test from 'node:test'
import assert from 'node:assert/strict'
import {existsSync} from 'node:fs'
import {mapIntent,closeMapIntent} from '../map-intent.js'
import {commandStream,mapCommands,semanticCommand} from '../public/map-voice.js'

const subjects={
 coffee:'espresso bars',food:'somewhere to eat',fuel:'petrol stations',atm:'cash machines',
 groceries:'buy groceries',charging:'electric vehicle chargers',repair:'car mechanics',
 hospital:'medical centers',pharmacy:'get my prescription filled',water:'water fountains',
 toilets:'public toilets',lodging:'place to sleep',camp:'pitch a tent',sources:'natural water sources',
 emergency:'fire stations',obstacles:'road hazards',backcountry:'trailheads',
 satellite:'satellite view',aerial:'aerial photography',nir:'infrared view',relief:'topography',
 publicLand:'public land boundaries',wildlife:'animal sightings',speedometer:'my current speed'
}
const labels=Object.fromEntries(Object.keys(subjects).map(id=>[id,id]))
test('semantic fallback keeps wake, direction and route actions separate',async()=>{
 const read=commandStream(mapCommands(labels,'Computer'))
 assert.equal(read('find espresso bars',{time:1,final:true},1),null)
 assert.deepEqual(read('Computer, find espresso bars',{time:2,final:true},2),{unknown:true})
 const resolve=(text,key)=>semanticCommand(text,'Computer',labels,async()=>key)
 assert.deepEqual(await resolve('Computer, hide espresso bars','coffee'),{id:'coffee',show:false})
 assert.deepEqual(await resolve('show petrol stations','fuel'),{id:'fuel',show:true})
 assert.deepEqual(await resolve('add a fuel stop','fuel'),{gasStop:true})
 assert.deepEqual(await resolve('add a cash machine','atm'),{atmStop:true})
 for(const phrase of ['I do not need gas','add a gas stop later','add gas or money','hide fuel and show restaurants','add a gas station sign','add a bank','add a stop at a restaurant','do I need gas','turn off gas then show food']){
  assert.equal(await resolve(phrase,'fuel'),null,phrase)
 }
 assert.equal(await resolve('show something','unknown'),null)
 assert.equal(await resolve('find cafes',null),null)
 assert.equal(await resolve('show gas stations','stop'),null)
 assert.equal(await resolve('add a gas stop','atm'),null)
 assert.equal(await resolve('hide everything','clear'),null)
})
test('offline map model resolves place categories, layers, views and explicit stops',async t=>{
 if(!existsSync((process.env.FIELD_ARCHIVES||'runtime/archives')+'/Data/embed/model_quantized.onnx'))return t.skip('Offline embedding model not mounted')
 t.after(closeMapIntent)
 const resolve=text=>semanticCommand('Hey Map, '+text,'Hey Map',labels,(_,body)=>mapIntent(body.q))
 for(const [id,name] of Object.entries(subjects)){
  for(const verb of ['show','hide'])assert.deepEqual(await resolve(verb+' '+name),{id,show:verb==='show'},verb+' '+name)
 }
 for(const [phrase,command] of Object.entries({
  'where can I get a latte':{id:'coffee',show:true},
  'find somewhere to grab a coffee':{id:'coffee',show:true},
  "I'm almost out of gas":{id:'fuel',show:true},
  'add a gas stop':{gasStop:true},'stop at the nearest cash machine':{atmStop:true},
  'show me a closer look':{view:'zoom in'},'pull back a bit':{view:'zoom out'},
  'follow my location':{view:'recenter'},'keep north at the top':{view:'north'},
  'rotate with my heading':{view:'course'},'remove all the pins':{clear:true},
  'mute the microphone':{stop:true},'show the speed limit':null,'show coffee shop supplies':null,
  'find an airport':null,'show traffic':null,'show purple elephants':null
 }))assert.deepEqual(await resolve(phrase),command,phrase)
})
test('voice routing waits for the complete command and requires a unique saved name',async()=>{
 const read=commandStream(mapCommands(labels))
 const partial={time:20,group:1,final:false}
 assert.deepEqual(read('Hey Map navigate to Work',partial,20),{wake:true})
 assert.equal(read('Hey Map navigate to Work',partial,21),null)
 const work={name:'Work'},west={name:'Work West'}
 const resolve=(phrase,items)=>semanticCommand(phrase,'Computer',labels,async key=>{
  assert.equal(key,'favorites')
  return items
 })
 assert.deepEqual(await resolve('Computer, navigate to Work West.',[work,west]),{destination:west,mode:'auto'})
 assert.deepEqual(await resolve('drive to work',[work]),{destination:work,mode:'auto'})
 assert.ok((await resolve('route to work',[work,{name:'Work!'}])).message)
 assert.ok((await resolve('navigate to work',[west])).message)
 assert.equal(await resolve('do not navigate to Work',[work]),null)
})
test('nearby voice routes use GPS and explicit distance qualifiers, never embeddings',async()=>{
 const origin=[33.69,-112.03]
 const destination={name:'Starbucks',lat:33.688,lon:-112.032}
 const requests=[]
 const request=async(key,body)=>{
  if(key==='favorites')return [{name:'Starbucks',lat:34,lon:-113}]
  assert.equal(key,'map-destination')
  requests.push(body)
  return {destination}
 }
 for(const text of ['Hey Map, take me to the nearest Starbucks.','drive to closest Starbucks']){
  assert.deepEqual(await semanticCommand(text,'Hey Map',{},request,origin),{destination,mode:'auto'})
  assert.deepEqual(requests.at(-1),{q:'starbucks',origin,nearest:true,mode:'auto'})
 }
 assert.equal((await semanticCommand('navigate to Starbucks','Hey Map',{},request,origin)).destination.lat,34)
 assert.match((await semanticCommand('take me to nearest Starbucks','Hey Map',{},request,null)).message,/GPS/)
 assert.equal(await semanticCommand('do not take me to Starbucks','Hey Map',{},request,origin),null)
 assert.equal(requests.length,2)
 await semanticCommand('navigate to Albertsons','Hey Map',{},request,origin)
 assert.deepEqual(requests.at(-1),{q:'albertsons',origin,nearest:false,mode:'auto'})
})

test('voice destination lookup and guidance share the selected or spoken mode',async()=>{
 const destination={name:'Work',lat:33,lon:-112}
 for(const [text,selected,expected] of [
  ['take me to the nearest cafe','pedestrian','pedestrian'],
  ['navigate to the closest cafe','bicycle','bicycle'],
  ['drive to nearest cafe','pedestrian','auto'],
  ['bike to nearest cafe','auto','bicycle'],
  ['walk to nearest cafe','bicycle','pedestrian'],
  ['navigate to Work','bicycle','bicycle']
 ]){
  const result=await semanticCommand(text,'Hey Map',{},async(key,body)=>{
   if(key==='favorites')return [destination]
   assert.equal(body.mode,expected)
   return {destination}
  },[33,-112],false,selected)
  assert.deepEqual(result,{destination,mode:expected})
 }
})

test('home commands resolve only a unique saved Home and respect travel mode',async()=>{
 const home={name:'Home',lat:33,lon:-112}
 const resolve=(phrase,places=[home])=>semanticCommand(phrase,'Hey Map',{},async key=>{
  assert.equal(key,'favorites')
  return places
 },[33.01,-112],false,'bicycle')
 for(const phrase of ['Hey Map, go home.', 'Take me home!', 'navigate to home', 'go to Home','Please take me home']){
  assert.deepEqual(await resolve(phrase),{destination:home,mode:'bicycle'})
 }
 assert.deepEqual(await resolve('Hey Map, drive home'),{destination:home,mode:'auto'})
 assert.deepEqual(await resolve('walk home'),{destination:home,mode:'pedestrian'})
 assert.match((await resolve('go home',[{name:'Home Depot'}])).message,/Save a place named Home/)
 assert.match((await resolve('take me home',[home,{name:'HOME'}])).message,/More than one/)
 assert.equal(await resolve("Don't take me home"),null)
 assert.equal(await resolve('drive home later'),null)
})
