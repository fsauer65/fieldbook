import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,rmSync,readdirSync,readFileSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {EventEmitter} from 'node:events'
import {PassThrough} from 'node:stream'
import {createHash} from 'node:crypto'
import {catalog,accents} from '../piper-catalog.js'
import {fieldSpeech} from '../field-speech.js'
import {piperChoice,piperLibrary,piperPlayer,downloadVoice} from '../piper.js'
import {samples,voiceGroups,voiceLabel,mountSpeechSettings} from '../public/speech-settings.js'
import {languages} from '../public/languages.js'
import {speaker} from '../guidance.js'
import {loadVoices} from '../navigation-settings.js'

function scratch(t){
 const dir=mkdtempSync(join(tmpdir(),'field-speech-'))
 t.after(()=>rmSync(dir,{recursive:true,force:true}))
 return dir
}
const pack='en_GB-vctk-medium',irish='piper:'+pack+':97'
test('the catalog covers supported languages, every accent speaker and preview text',()=>{
 assert.deepEqual(Object.keys(samples).sort(),Object.keys(languages).sort())
 assert.equal(new Set(catalog.map(m=>m.key)).size,catalog.length)
 for(const m of catalog){
  assert.ok(languages[m.key.split('_')[0]])
  assert.match(m.key,/^[a-z]+_[A-Z]+-[\p{L}_0-9]+-(high|medium|low|x_low)$/iu)
  assert.match(m.sha256,/^[0-9a-f]{64}$/)
  assert.match(m.configBlob,/^[0-9a-f]{40}$/)
  assert.ok(m.bytes>0&&m.configBytes>0&&m.speakers>=1)
 }
 const groups=voiceGroups({models:piperLibrary('.').options('en')},true)
 assert.ok(groups.get('Indian').some(m=>m.key===pack&&m.ids.includes(87)))
 assert.ok(groups.get('Irish').some(m=>m.key===pack&&m.ids.includes(97)))
 assert.deepEqual(Object.values(accents).flat().sort((a,b)=>a-b),Array.from({length:109},(_,i)=>i))
 assert.equal(piperChoice('en',irish).speaker,97)
 for(const value of [irish+':0','piper:'+pack+':109','piper:../bad:0','piper:'+pack+':-1',null]){
  assert.equal(piperChoice('en',value),undefined)
 }
 assert.equal(piperChoice('fr',irish),undefined)
})
test('preview, Translate, and real guidance share the saved speaker, with explicit samples and live priority',async t=>{
 const root=scratch(t),played=[]
 let installed=true
 const library={ready:async()=>true,options:()=>[],installed:()=>installed,path:m=>m.key,cancel(){}}
 const player={cancel(){},stop(){},play:async(model,id,text)=>{played.push([model,id,text])}}
 const system={stop(){},async handle(action,code,text){
  if(action==='languages')return ['de']
  if(action==='voices')return [{name:'Ava'}]
  played.push(['system',code,text])
 }}
 const open=()=>fieldSpeech(root,{library,player,system})
 let service=open()
 const send=(action,extra={},live=false)=>service.request({action,language:'en',...extra},()=>live)
 await assert.rejects(send('select',{name:'missing'}))
 await assert.rejects(send('select',{name:irish,language:'nl'}))
 await send('select',{name:irish})
 await send('preview',{text:'Sample'})
 service.close()
 service=open()
 assert.equal((await send('options')).selected,irish)
 assert.deepEqual(await send('languages'),['de','en'])
 await send('play',{text:'Translation'})
 await speaker(service.narration).say('Turn left','en')
 assert.deepEqual(played,[[pack,97,'Sample'],[pack,97,'Translation'],[pack,97,'Turn left']])
 await assert.rejects(send('play',{text:'Blocked'},true),/guidance/)
 await assert.rejects(send('play',{text:'x'.repeat(5001)}))
 await send('play',{language:'de',text:'Hallo'})
 assert.deepEqual(played.at(-1),['system','de','Hallo'])
 player.play=async()=>{throw Error('Audio offline')}
 await assert.rejects(send('preview',{text:'Fallback'}),/Audio offline/)
 installed=false
 await assert.rejects(send('select',{name:irish}))
 assert.equal((await send('options')).selected,'')
 assert.equal(loadVoices(join(root,'Settings')).get('en'),irish)
 await send('select',{name:'Ava'})
 assert.equal((await send('options')).selected,'Ava')
 await send('select',{name:''})
 assert.equal(loadVoices(join(root,'Settings')).has('en'),false)
 service.close()
})
test('voice downloads check both files, clean partial writes and reject unknown paths',async t=>{
 const dir=scratch(t),signal=new AbortController().signal
 const config=Buffer.from('{}'),weights=Buffer.from('model')
 const model={key:pack,bytes:5,configBytes:2,configBlob:createHash('sha1').update('blob 2\0{}').digest('hex'),
  sha256:createHash('sha256').update(weights).digest('hex')}
 const get=async url=>new Response(url.endsWith('.json')?config:weights)
 for(const invalid of [{sha256:'bad'},{configBlob:'bad'},{bytes:1}]){
  await assert.rejects(downloadVoice({...model,...invalid},dir,signal,()=>{},get))
  assert.deepEqual(readdirSync(dir),[])
 }
 await downloadVoice(model,dir,signal,()=>{},get)
 assert.deepEqual(readFileSync(join(dir,pack+'.onnx')),weights)
 assert.deepEqual(readFileSync(join(dir,pack+'.onnx.json')),config)
 const library=piperLibrary(dir,{download:()=>assert.fail('unexpected download')})
 await assert.rejects(library.setup('en','../file'),/Unknown/)
 await assert.rejects(library.setup('nl',pack),/Unknown/)
})
test('Piper reuses the worker between cues and ignores stale replies after cancellation',async()=>{
 const launched=[]
 const player=piperPlayer(()=>{
  const child=Object.assign(new EventEmitter(),{stdout:new PassThrough(),stdin:new PassThrough(),kill(){this.killed=true}})
  launched.push(child)
  return child
 })
 const first=player.play('model',97,'First')
 launched[0].stdout.write('done\n')
 await first
 const second=player.play('model',87,'Second')
 assert.equal(launched.length,1)
 player.cancel()
 await second
 assert.ok(launched[0].killed)
 const third=player.play('model',97,'Third')
 launched[0].emit('close')
 launched[1].stdout.write('done\n')
 await third
 player.stop()
})

test('canceling a pack download releases the lock and allows a retry',async t=>{
 const dir=scratch(t)
 let attempts=0
 const library=piperLibrary(dir,{download:async(model,folder,signal,progress)=>{
  attempts++
  if(attempts>1)return
  progress(1024)
  await new Promise((resolve,reject)=>signal.addEventListener('abort',()=>reject(Error('stopped'))))
 }})
 const first=library.setup('en',pack)
 assert.deepEqual(library.progress(),{busy:true,bytes:1024})
 await assert.rejects(library.setup('en',pack),/already running/)
 library.cancel()
 await assert.rejects(first,/canceled/)
 await library.setup('en',pack)
 assert.equal(attempts,2)
 assert.equal(library.progress().busy,false)
})

test('preparation stays silent, deduplicates predictions and respects a changed speaker',async()=>{
 const child=Object.assign(new EventEmitter(),{stdout:new PassThrough(),stdin:new PassThrough(),kill(){}})
 const player=piperPlayer(()=>child)
 const calls=[]
 child.stdin.on('data',data=>calls.push(JSON.parse(data)))
 player.prepare('model',97,'Turn left.')
 player.prepare('model',97,'Turn left.')
 player.prepare('model',87,'Turn left.')
 assert.deepEqual(calls.map(c=>[c.prepare,c.speaker]),[[true,97],[true,87]])
 const cue=player.play('model',87,'Turn right.',true)
 assert.equal(calls.at(-1).text,'Turn right.')
 assert.equal(calls.at(-1).prepare,undefined)
 child.stdout.write('started\ndone\n')
 await cue
 player.stop()
})

test('stalled guidance expires without cutting off started audio',async t=>{
 t.mock.timers.enable({apis:['setTimeout']})
 const workers=[]
 const player=piperPlayer(()=>{
  const child=Object.assign(new EventEmitter(),{stdout:new PassThrough(),stdin:new PassThrough(),kill(){this.killed=true}})
  workers.push(child)
  return child
 })
 const cue=player.play('model',97,'Turn left.',true)
 t.mock.timers.tick(3000)
 await assert.rejects(cue,/timed out/)
 assert.equal(workers[0].killed,true)
 const next=player.play('model',97,'Turn right.',true)
 workers[1].stdout.write('started\n')
 t.mock.timers.tick(3000)
 assert.ok(!workers[1].killed)
 workers[1].stdout.write('done\n')
 await next
 player.stop()
})

test('guidance never switches voices after a timeout, interrupted prompt or unsaved preview',async t=>{
 const root=scratch(t),heard=[]
 const library={ready:async()=>true,options:()=>[],installed:()=>true,path:m=>m.key,cancel(){}}
 const system={stop(){},async handle(action,code,text){
  if(action==='languages')return ['en']
  if(action==='voices')return []
  heard.push('system '+text)
 }}
 const player={cancel(){},stop(){},async play(model,id,text){
  if(text==='Slow')throw Error('Piper timed out.')
  heard.push('Piper '+text)
  if(text==='Interrupted')throw Object.assign(Error('Audio disconnected'),{started:true})
 }}
 const service=fieldSpeech(root,{library,system,player})
 await service.request({action:'select',language:'en',name:irish})
 const audio=speaker(service.narration)
 await audio.say('Interrupted')
 await audio.say('Slow')
 assert.match(audio.error,/unavailable/)
 await audio.say('Next')
 await service.request({action:'preview',language:'en',name:'',text:'Sample'})
 assert.equal(loadVoices(join(root,'Settings')).get('en'),irish)
 await audio.say('Final')
 await audio.say('New trip')
 assert.deepEqual(heard,['Piper Interrupted','Piper Next','system Sample','Piper Final','Piper New trip'])
 assert.equal(audio.error,'')
})

test('preview identifies a numbered speaker separately from the saved single voice',async t=>{
 const root=scratch(t),heard=[]
 const cori='piper:en_GB-cori-high:0'
 const info={models:piperLibrary(root).options('en')}
 assert.equal(voiceLabel(info,cori),'Piper · British · Cori · high')
 assert.equal(voiceLabel(info,irish),'Piper · Irish · VCTK · medium · Speaker 97')
 const player={cancel(){},stop(){},async play(model,id){heard.push([model,id])}}
 const system={stop(){},async handle(action){assert.notEqual(action,'play');return []}}
 const library={ready:async()=>true,options:()=>info.models,installed:()=>true,path:m=>m.key,cancel(){}}
 const service=fieldSpeech(root,{library,system,player})
 const send=(action,name)=>service.request({action,language:'en',name,text:'Test'})
 await send('select',cori)
 await send('preview',irish)
 await send('play',irish)
 await speaker(service.narration).say('Turn right')
 assert.deepEqual(heard,[[pack,97],['en_GB-cori-high',0],['en_GB-cori-high',0]])
 assert.equal((await send('options')).saved,cori)
 library.installed=()=>false
 await assert.rejects(send('play'),/unavailable/)
 assert.equal((await send('options')).saved,cori)
})

test('one language picker loads the saved speaker after navigation accepts the change',async t=>{
 const elements=new Map()
 function getElementById(id){
  if(!elements.has(id))elements.set(id,{
   value:'',add(){},querySelector(){return {}},
   replaceChildren(...options){this.value=options[0]?.value??''}
  })
  return elements.get(id)
 }
 globalThis.document={getElementById}
 globalThis.Option=class {constructor(label,value){this.value=String(value)}}
 t.after(()=>{delete globalThis.document;delete globalThis.Option})
 const calls=[]
 const api=async(path,{action,language})=>{
  calls.push([path,action,language])
  const saved=language==='en'?irish:'piper:nl_NL-alex-medium:0'
  return {saved,selected:saved,ready:true,models:piperLibrary('.').options(language),voices:[]}
 }
 const settings=mountSpeechSettings(api,'en')
 const picker=getElementById('speechLanguage')
 const current=getElementById('speechCurrent')
 const changes=[]
 settings.onLanguageChange(async code=>{
  changes.push(code)
  if(code==='de')throw Error('Save failed')
  settings.setNavigationBusy(true)
  return code
 })
 await new Promise(setImmediate)
 assert.match(current.textContent,/English.*Speaker 97/)
 assert.deepEqual(changes,[])
 picker.value='nl'
 await picker.onchange()
 assert.match(current.textContent,/Dutch.*Alex/)
 assert.equal(picker.disabled,true)
 settings.setNavigationBusy(false)
 assert.equal(picker.disabled,false)
 picker.value='de'
 await picker.onchange()
 assert.equal(picker.value,'nl')
 assert.match(current.textContent,/Dutch.*Alex/)
 assert.deepEqual(changes,['nl','de'])
 assert.deepEqual(calls.filter(([,action])=>action!=='stopPreview'),[['speech','options','en'],['speech','options','nl']])
})

test('live previews leave prepared guidance intact and yield immediately to the saved speaker',async t=>{
 const root=scratch(t),heard=[]
 const library={ready:async()=>true,options:()=>[],installed:()=>true,path:m=>m.key,cancel(){}}
 const system={stop(){},async handle(){return []}}
 const sample=Promise.withResolvers(),cue=Promise.withResolvers()
 const player={
  cancel(){},stop(){},
  prepare(model,id,text){heard.push(['prepare',id,text])},
  play(model,id,text){heard.push(['cue',id,text]);return cue.promise}
 }
 let sampling=false
 const livePreview={
  cancel(){if(sampling){sampling=false;heard.push(['cancel']);sample.resolve()}},
  stop(){},
  play(model,id,text){sampling=true;heard.push(['preview',id,text]);return sample.promise}
 }
 const service=fieldSpeech(root,{library,player,livePreview,system})
 t.after(()=>service.close())
 await service.request({action:'select',language:'en',name:irish})
 service.narration.prepare('en','Turn left')
 await Promise.resolve()
 const preview=()=>service.request({action:'preview',language:'en',name:'piper:'+pack+':26',text:'Sample'},()=>true)
 const playing=preview()
 await Promise.resolve()
 const prompt=service.narration.handle('play','en','Turn left')
 assert.match((await playing).message,/interrupted/)
 await assert.rejects(preview(),/navigation prompt is playing/)
 cue.resolve()
 await prompt
 assert.deepEqual(heard,[['prepare',97,'Turn left'],['preview',26,'Sample'],['cancel'],['cue',97,'Turn left']])
 assert.deepEqual(await preview(),{})
 assert.equal((await service.request({action:'options',language:'en'})).saved,irish)
})

import {speechChunks,selectedText} from '../public/read-aloud.js'

test('long readings preserve text and Unicode and prefer sentence boundaries',()=>{
 const text='One sentence. Two sentences. '+'word '.repeat(1500)+'🌈'.repeat(800)
 const parts=[...speechChunks(text,25)]
 assert.equal(parts[0],'One sentence.')
 assert(parts.every(p=>p.length<=25&&p.isWellFormed()))
 assert.equal(parts.join('').replaceAll(' ',''),text.replaceAll(' ',''))
 assert.deepEqual([...speechChunks('   ')],[])
 const selection={anchorNode:1,focusNode:2,toString:()=> '  highlight '}
 const root={ownerDocument:{getSelection:()=>selection},contains:n=>n>0}
 assert.equal(selectedText(root),'highlight')
 selection.focusNode=0
 assert.equal(selectedText(root),'')
})

test('a library reading uses its saved language and only its own stop or a cue can interrupt it',async t=>{
 const heard=[],pending=Promise.withResolvers()
 let playing=false
 const player={stop(){},cancel(){if(playing)pending.resolve()},play(model,id,text){
  heard.push([model,id,text])
  if(text==='English article'){playing=true;return pending.promise}
 }}
 const library={ready:async()=>true,options:()=>[],installed:()=>true,path:m=>m.key,cancel(){}}
 const system={stop(){},async handle(){return []}}
 const service=fieldSpeech(scratch(t),{library,system,player})
 t.after(()=>service.close())
 await service.request({action:'select',language:'en',name:irish})
 const read=service.request({action:'read',id:'book',language:'en',name:'',text:'English article'})
 await service.request({action:'stopReading',id:'other-window'})
 assert.deepEqual(heard,[[pack,97,'English article']])
 await service.narration.handle('play','en','Turn left')
 assert.equal((await read).interrupted,true)
 assert.deepEqual(heard.at(-1),[pack,97,'Turn left'])
 assert.equal((await service.request({action:'read',id:'result',language:'en',text:'Next result'})).interrupted,false)
})
