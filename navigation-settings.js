import {mkdirSync,readFileSync,renameSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {directionLanguage} from './direction-languages.js'

function preferences(routeLanguage,units='imperial',autoZoom=true){
 directionLanguage(routeLanguage)
 if(!['metric','imperial'].includes(units))throw Error('Invalid measurement system')
 if(typeof autoZoom!=='boolean')throw Error('Invalid automatic zoom setting')
 return {routeLanguage,units,autoZoom}
}

export function loadNavigation(dir){
 try{
  const {routeLanguage,units,autoZoom}=JSON.parse(readFileSync(join(dir,'navigation.json'),'utf8'))
  return preferences(routeLanguage,units,autoZoom!==false)
 }catch{}
 // Older drives stored these independently. Preserve explicit unit choices.
 let language='en',units
 try{
  const saved=readFileSync(join(dir,'directions-language.txt'),'utf8').trim()
  directionLanguage(saved)
  language=saved
 }catch{}
 try{units=readFileSync(join(dir,'units.txt'),'utf8').trim()}catch{}
 return preferences(language,['imperial','metric'].includes(units)?units:undefined)
}

export function saveNavigation(dir,language,units,autoZoom){
 const current=loadNavigation(dir)
 const value=preferences(language,units===undefined?current.units:units,autoZoom===undefined?current.autoZoom:autoZoom)
 mkdirSync(dir,{recursive:true,mode:0o700})
 const file=join(dir,'navigation.json'),temp=file+'.'+process.pid
 writeFileSync(temp,JSON.stringify(value),{mode:0o600})
 renameSync(temp,file)
 return value
}

function wakePhrase(text){
 const phrase=typeof text==='string'?text.trim().replace(/\s+/g,' '):''
 if(phrase.length>40||!/^[A-Za-z]+(?: [A-Za-z]+){0,4}$/.test(phrase))throw Error('Choose one to five English words, up to 40 letters and spaces.')
 return phrase
}

export function loadWakePhrase(dir){
 try{return wakePhrase(readFileSync(join(dir,'map-wake.txt'),'utf8'))}catch{return 'Hey Map'}
}

export function saveWakePhrase(dir,text){
 const phrase=wakePhrase(text)
 mkdirSync(dir,{recursive:true,mode:0o700})
 const file=join(dir,'map-wake.txt'),temp=file+'.'+process.pid
 writeFileSync(temp,phrase,{mode:0o600})
 renameSync(temp,file)
 return phrase
}

export function loadVoices(dir){
 try{
  const saved=JSON.parse(readFileSync(join(dir,'navigation-voices.json'),'utf8'))
  return new Map(Object.entries(saved).filter(([,name])=>typeof name==='string'))
 }catch{return new Map()}
}

export function saveVoice(dir,preferences,language,name){
 directionLanguage(language)
 const next=new Map(preferences)
 if(name==='')next.delete(language)
 else next.set(language,name)
 mkdirSync(dir,{recursive:true,mode:0o700})
 const file=join(dir,'navigation-voices.json'),temp=file+'.'+process.pid
 writeFileSync(temp,JSON.stringify(Object.fromEntries(next)),{mode:0o600})
 renameSync(temp,file)
 if(name==='')preferences.delete(language)
 else preferences.set(language,name)
}
