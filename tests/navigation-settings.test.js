import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,rmSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {loadNavigation,saveNavigation} from '../navigation-settings.js'
import {languages} from '../public/languages.js'

function settings(t){
 const dir=mkdtempSync(join(tmpdir(),'navigation-'))
 t.after(()=>rmSync(dir,{recursive:true,force:true}))
 return dir
}
test('English defaults to imperial and every other directions language selects metric',t=>{
 const dir=settings(t)
 assert.deepEqual(loadNavigation(dir),{routeLanguage:'en',units:'imperial'})
 for(const routeLanguage of Object.keys(languages)){
  saveNavigation(dir,routeLanguage)
  assert.deepEqual(loadNavigation(dir),{routeLanguage,units:routeLanguage==='en'?'imperial':'metric'})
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
 assert.deepEqual(loadNavigation(dir),{routeLanguage:'pl',units:'imperial'})
 assert.throws(()=>saveNavigation(dir,'invalid'))
 assert.throws(()=>saveNavigation(dir,'en','invalid'))
 assert.equal(loadNavigation(dir).routeLanguage,'pl')
 saveNavigation(dir,'de')
 assert.equal(loadNavigation(dir).units,'metric')
 saveNavigation(dir,'en')
 assert.equal(loadNavigation(dir).units,'imperial')
})
