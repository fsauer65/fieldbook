import {mkdirSync,readFileSync,renameSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {directionLanguage} from './direction-languages.js'

function preferences(routeLanguage,units=routeLanguage==='en'?'imperial':'metric'){
 directionLanguage(routeLanguage)
 if(!['metric','imperial'].includes(units))throw Error('Invalid measurement system')
 return {routeLanguage,units}
}

export function loadNavigation(dir){
 try{
  const {routeLanguage,units}=JSON.parse(readFileSync(join(dir,'navigation.json'),'utf8'))
  return preferences(routeLanguage,units)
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

export function saveNavigation(dir,language,units){
 const value=preferences(language,units)
 mkdirSync(dir,{recursive:true,mode:0o700})
 const file=join(dir,'navigation.json'),temp=file+'.'+process.pid
 writeFileSync(temp,JSON.stringify(value),{mode:0o600})
 renameSync(temp,file)
 return value
}
