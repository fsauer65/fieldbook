import test from 'node:test'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {createRequire} from 'node:module'
import {readFileSync,writeFileSync,mkdirSync,mkdtempSync,rmSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {runInNewContext} from 'node:vm'

const launcher=readFileSync(new URL('../scripts/universal.cjs',import.meta.url),'utf8')
const native=createRequire(import.meta.url)
test('universal launcher keeps ARM independent and requires a matching external Intel runtime',t=>{
 const kit=mkdtempSync(join(tmpdir(),'Fieldbook USB '))
 t.after(()=>rmSync(kit,{recursive:true,force:true}))
 const app=join(kit,'Fieldbook.app/Contents/Resources/app')
 const intel=join(kit,'Runtime/mac-x64/resources/app')
 const file=join(intel,'desktop.cjs')
 const expected={'desktop.cjs':createHash('sha256').update('test').digest('hex')}
 const launch=arch=>{
  let loaded
  runInNewContext(launcher,{
   __dirname:app,console:{error(){}},process:{arch,exit(code){throw Error('Exit '+code)}},
   require(name){
    if(name.startsWith('node:'))return native(name)
    if(name==='electron')return {dialog:{showErrorBox(){}}}
    if(name==='./mac-x64.json')return expected
    loaded=name
   }
  })
  return loaded
 }
 assert.equal(launch('arm64'),'./desktop.cjs')
 assert.throws(()=>launch('x64'),/Exit 1/)
 mkdirSync(intel,{recursive:true})
 writeFileSync(file,'test')
 assert.equal(launch('x64'),file)
 writeFileSync(file,'changed')
 assert.throws(()=>launch('x64'),/Exit 1/)
 writeFileSync(file,'test')
 writeFileSync(join(intel,'extra.js'),'unexpected')
 assert.throws(()=>launch('x64'),/Exit 1/)
})
