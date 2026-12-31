import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,rmSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {loadNavigation,saveNavigation,loadWakePhrase,saveWakePhrase} from '../navigation-settings.js'
import {languages} from '../public/languages.js'

function settings(t){
 const dir=mkdtempSync(join(tmpdir(),'navigation-'))
 t.after(()=>rmSync(dir,{recursive:true,force:true}))
 return dir
}
test('English defaults to imperial and every other directions language selects metric',t=>{
 const dir=settings(t)
 assert.deepEqual(loadNavigation(dir),{routeLanguage:'en',units:'imperial',autoZoom:true})
 for(const routeLanguage of Object.keys(languages)){
  saveNavigation(dir,routeLanguage)
  assert.deepEqual(loadNavigation(dir),{routeLanguage,units:routeLanguage==='en'?'imperial':'metric',autoZoom:true})
 }
})
test('manual unit overrides survive restart until the next language choice',t=>{
 const dir=settings(t)
 writeFileSync(join(dir,'directions-language.txt'),'nl')
 assert.equal(loadNavigation(dir).units,'metric')
 writeFileSync(join(dir,'units.txt'),'imperial')
 assert.equal(loadNavigation(dir).units,'imperial')
 saveNavigation(dir,'pl')
 assert.equal(loadNavigation(dir).units,'metric')
 saveNavigation(dir,'pl','imperial')
 assert.deepEqual(loadNavigation(dir),{routeLanguage:'pl',units:'imperial',autoZoom:true})
 assert.throws(()=>saveNavigation(dir,'invalid'))
 assert.throws(()=>saveNavigation(dir,'en','invalid'))
 assert.equal(loadNavigation(dir).routeLanguage,'pl')
 saveNavigation(dir,'de')
 assert.equal(loadNavigation(dir).units,'metric')
 saveNavigation(dir,'en')
 assert.equal(loadNavigation(dir).units,'imperial')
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
