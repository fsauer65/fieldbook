import {join} from 'node:path'
import {speech} from './speech.cjs'
import {loadVoices,saveVoice} from './navigation-settings.js'
import {directionLanguage} from './direction-languages.js'
import {piperChoice,piperLibrary,piperPlayer} from './piper.js'

// One language preference and playback queue for guidance, previews and Translate.
export function fieldSpeech(root,{library=piperLibrary(root),player=piperPlayer(),system}={}){
 const dir=join(root,'Settings'),preferences=loadVoices(dir)
 system??=speech(undefined,undefined,{navigation:true,preferences})
 let generation=0,owner
 function stop(){
  generation++
  owner=null
  system.stop()
  player.cancel()
 }
 async function languages(){
  const codes=new Set(await system.handle('languages'))
  for(const [code,value] of preferences){
   const choice=piperChoice(code,value)
   if(choice){
    if(library.installed(choice.model)&&await library.ready())codes.add(code)
    else codes.delete(code)
   }else if(value&&!(await system.handle('voices',code)).some(v=>v.name===value))codes.delete(code)
  }
  return [...codes]
 }
 async function play(source,code,text,value=preferences.get(code)){
  if(typeof text!=='string'||!text.trim()||text.length>5000)throw Error('Invalid speech text.')
  stop()
  const id=generation
  owner=source
  const choice=piperChoice(code,value)
  try{
   if(choice){
    if(!library.installed(choice.model)||!await library.ready())throw Error('Selected Piper voice unavailable. Check Settings → Speech.')
    if(id!==generation)return
    await player.play(library.path(choice.model),choice.speaker,text.replace(/\[\[|\]\]/g,' '),source==='guidance')
    return
   }
   await system.handle('languages')
   if(id!==generation)return
   await system.handle('play',code,text,value)
  }finally{if(id===generation)owner=null}
 }
 async function prepare(code,text=''){
  const choice=piperChoice(code,preferences.get(code))
  if(!choice||owner||!player.prepare)return
  const id=generation
  if(await library.ready()&&id===generation&&library.installed(choice.model)){
   player.prepare(library.path(choice.model),choice.speaker,text.replace(/\[\[|\]\]/g,' '))
  }
 }
 const narration={stop,prepare(code,text){prepare(code,text).catch(()=>{})},handle(action,code,text){
  if(action==='languages')return system.handle('languages')
  if(action==='play')return play('guidance',code,text)
  throw Error('Invalid speech action.')
 }}
 async function request({action,language,name,text,key},live=()=>false){
  if(action==='languages')return languages()
  if(action==='stopPreview'){if(owner==='preview')stop();return {}}
  if(action==='stop'){
   if(owner==='translate'||owner==='preview')stop()
   return {}
  }
  if(action==='progress')return library.progress()
  if(action==='cancel'){library.cancel();return {}}
  directionLanguage(language)
  if(action==='play'||action==='preview'){
   if(live()||owner==='guidance')throw Error('Speech is reserved for guidance right now.')
   const message=await play(action==='play'?'translate':'preview',language,text,action==='preview'?name:undefined)
   return {message}
  }
  if(action==='download'){
   if(!await library.ready())throw Error('Bundled Piper runtime unavailable.')
   await library.setup(language,key)
   return {}
  }
  if(action!=='options'&&action!=='select')throw Error('Unknown speech action.')
  const voices=await system.handle('voices',language)
  const ready=await library.ready()
  const valid=value=>{
   const choice=piperChoice(language,value)
   return choice?ready&&library.installed(choice.model):voices.some(v=>v.name===value)
  }
  if(action==='select'){
   if(name!==''&&!valid(name))throw Error('Install this voice before selecting it.')
   saveVoice(dir,preferences,language,name)
   if(owner==='preview')stop()
  }
  const saved=preferences.get(language)||''
  return {voices,ready,models:library.options(language),saved,selected:valid(saved)?saved:''}
 }
 return {narration,request,close(){stop();player.stop();library.cancel()}}
}
