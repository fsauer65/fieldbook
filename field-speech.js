import {join} from 'node:path'
import {speech} from './speech.cjs'
import {loadVoices,saveVoice} from './navigation-settings.js'
import {directionLanguage} from './direction-languages.js'
import {piperChoice,piperLibrary,piperPlayer} from './piper.js'

// One language preference and playback queue for guidance, previews and Translate.
export function fieldSpeech(root,{library=piperLibrary(root),player=piperPlayer(),livePreview=piperPlayer(),system}={}){
 const dir=join(root,'Settings'),preferences=loadVoices(dir)
 system??=speech(undefined,undefined,{navigation:true,preferences})
 let generation=0,owner,reading
 function stop(){
  generation++
  owner=null
  reading=null
  system.stop()
  player.cancel()
  livePreview.cancel()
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
 async function play(source,code,text,value=preferences.get(code),output=player){
  if(typeof text!=='string'||!text.trim()||text.length>5000)throw Error('Invalid speech text.')
  stop()
  const id=generation
  owner=source
  const choice=piperChoice(code,value)
  try{
   if(choice){
    if(!library.installed(choice.model)||!await library.ready())throw Error('Selected Piper voice unavailable. Check Settings → Speech.')
    if(id!==generation)return
    await output.play(library.path(choice.model),choice.speaker,text.replace(/\[\[|\]\]/g,' '),source==='guidance')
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
 async function request({action,language,name,text,key,id:session},live=()=>false){
  if(action==='languages')return languages()
  if(action==='stopReading'){
   if(owner==='reader'&&reading===session)stop()
   return {}
  }
  if(action==='stopPreview'){if(owner==='preview')stop();return {}}
  if(action==='stop'){
   if(owner==='translate'||owner==='preview')stop()
   return {}
  }
  if(action==='progress')return library.progress()
  if(action==='cancel'){library.cancel();return {}}
  directionLanguage(language)
  if(action==='read'){
   if(typeof session!=='string'||!session||session.length>64)throw Error('Invalid reading session.')
   if(owner==='guidance')throw Error('A navigation prompt is playing. Try again when it finishes.')
   const playback=play('reader',language,text,preferences.get(language),live()?livePreview:player)
   reading=session
   const id=generation
   await playback
   return {interrupted:generation!==id}
  }
  if(action==='play'||action==='preview'){
   if(owner==='guidance')throw Error('A navigation prompt is playing. Try again when it finishes.')
   if(action==='play'){
    if(live())throw Error('Stop live guidance to play a translation.')
    return {message:await play('translate',language,text)}
   }
   // Keep the navigation model and its prepared cue warm while sampling.
   // The next prompt calls stop() before playback, cancelling the sample.
   const sample=play('preview',language,text,name,live()?livePreview:player)
   const id=generation
   await sample
   return id===generation?{}:{message:'Preview interrupted. Try again between navigation prompts.'}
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
 return {narration,request,close(){stop();player.stop();livePreview.stop();library.cancel()}}
}
