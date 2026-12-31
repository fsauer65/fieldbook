import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,rmSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {loadVoices,saveVoice,loadNavigation,saveNavigation,loadWakePhrase,saveWakePhrase} from '../navigation-settings.js'
import {languages} from '../public/languages.js'

function settings(t){
 const dir=mkdtempSync(join(tmpdir(),'navigation-'))
 t.after(()=>rmSync(dir,{recursive:true,force:true}))
 return dir
}
test('every speech and navigation language preserves either choice of units across restarts',t=>{
 const dir=settings(t)
 assert.deepEqual(loadNavigation(dir),{routeLanguage:'en',units:'imperial',autoZoom:true})
 for(const units of ['metric','imperial']){
  saveNavigation(dir,'en',units)
  for(const routeLanguage of Object.keys(languages)){
   saveNavigation(dir,routeLanguage)
   assert.deepEqual(loadNavigation(dir),{routeLanguage,units,autoZoom:true})
  }
 }
})
test('legacy units remain independent of language and invalid settings cannot overwrite them',t=>{
 const dir=settings(t)
 writeFileSync(join(dir,'directions-language.txt'),'nl')
 assert.equal(loadNavigation(dir).units,'imperial')
 writeFileSync(join(dir,'units.txt'),'metric')
 assert.equal(loadNavigation(dir).units,'metric')
 saveNavigation(dir,'en')
 assert.deepEqual(loadNavigation(dir),{routeLanguage:'en',units:'metric',autoZoom:true})
 assert.throws(()=>saveNavigation(dir,'invalid'))
 assert.throws(()=>saveNavigation(dir,'en','invalid'))
 assert.deepEqual(loadNavigation(dir),{routeLanguage:'en',units:'metric',autoZoom:true})
})

test('wake phrase persists across unit and language changes and rejects unusable values',t=>{
 const dir=settings(t)
 assert.equal(loadWakePhrase(dir),'Hey Map')
 assert.equal(saveWakePhrase(dir,'  Computer  '),'Computer')
 saveNavigation(dir,'nl')
 for(const text of ['',null,'---','a b c d e f','a'.repeat(41)])assert.throws(()=>saveWakePhrase(dir,text))
 assert.equal(loadWakePhrase(dir),'Computer')
 saveWakePhrase(dir,'Hey Map')
 assert.equal(loadWakePhrase(dir),'Hey Map')
 assert.equal(loadNavigation(dir).routeLanguage,'nl')
})

test('automatic zoom defaults on for older drives and keeps its setting across restarts and language changes',t=>{
 const dir=settings(t)
 writeFileSync(join(dir,'navigation.json'),JSON.stringify({routeLanguage:'nl',units:'imperial'}))
 assert.equal(loadNavigation(dir).autoZoom,true)
 saveNavigation(dir,'nl','imperial',false)
 assert.deepEqual(loadNavigation(dir),{routeLanguage:'nl',units:'imperial',autoZoom:false})
 saveNavigation(dir,'en')
 saveNavigation(dir,'en','metric')
 assert.throws(()=>saveNavigation(dir,'en','metric','false'))
 assert.deepEqual(loadNavigation(dir),{routeLanguage:'en',units:'metric',autoZoom:false})
 saveNavigation(dir,'en','metric',true)
 assert.equal(loadNavigation(dir).autoZoom,true)
})

test('navigation voices persist per language and can be reset independently',t=>{
 const dir=settings(t),voices=loadVoices(dir)
 saveVoice(dir,voices,'en','Alex')
 saveVoice(dir,voices,'nl','Ellen')
 saveNavigation(dir,'nl')
 assert.deepEqual(loadVoices(dir),new Map([['en','Alex'],['nl','Ellen']]))
 saveVoice(dir,voices,'en','')
 assert.deepEqual(loadVoices(dir),new Map([['nl','Ellen']]))
 assert.deepEqual(voices,loadVoices(dir))
})
