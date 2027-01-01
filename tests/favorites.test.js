import {test} from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,rmSync,renameSync,readdirSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {favorites} from '../favorites.js'

test('bookmarks follow the drive, including the saved address',t=>{
 const root=mkdtempSync(join(tmpdir(),'fieldbook-bookmarks-'))
 t.after(()=>rmSync(root,{recursive:true,force:true}))
 const a=mkdtempSync(join(root,'a')),b=mkdtempSync(join(root,'b'))
 const entry={name:'Museum',address:'100 Main St',point:[34,-112]}
 assert.deepEqual(favorites({},a),[])
 assert.deepEqual(readdirSync(a),[])
 favorites(entry,a)
 assert.equal(favorites(entry,a).status,'already')
 assert.equal(favorites({...entry,point:[34.000001,-112]},a).status,'already')
 assert.equal(favorites({},a).length,1)
 assert.deepEqual(favorites({},b),[])
 const moved=join(root,'remounted')
 renameSync(a,moved)
 assert.equal(favorites({},moved)[0].address,entry.address)
 assert.deepEqual(favorites({remove:'Museum'},moved),[])
})

test('replacement requires confirmation of the current saved location',t=>{
 const root=mkdtempSync(join(tmpdir(),'fieldbook-replace-'))
 t.after(()=>rmSync(root,{recursive:true,force:true}))
 const a={name:'Home',point:[34,-112],address:'First'}
 const b={...a,point:[35,-111],address:'Second'}
 assert.equal(favorites(a,root).status,'saved')
 const {status,place}=favorites(b,root)
 assert.equal(status,'conflict')
 assert.deepEqual(favorites({},root),[place])
 assert.equal(favorites({...b,replace:place},root).status,'replaced')
 assert.equal(favorites({...a,replace:place},root).status,'conflict')
 assert.equal(favorites({},root)[0].address,'Second')
 assert.throws(()=>favorites(a,join(root,'missing')),/Cannot open saved places/)
})

test('full screen shortcuts follow the drive, survive replacement and free their slots on removal',t=>{
 const root=mkdtempSync(join(tmpdir(),'fieldbook-shortcuts-'))
 t.after(()=>rmSync(root,{recursive:true,force:true}))
 const save=name=>favorites({name,point:[34,-112]},root)
 const pin=(name,shortcut=true)=>favorites({name,shortcut},root)
 const selected=()=>favorites({},root).filter(p=>p.shortcut).map(p=>p.name)
 for(const name of ['Park','Home','Work'])save(name)
 assert.deepEqual(selected(),[])
 pin('Home');pin('Work');pin('Work')
 assert.throws(()=>pin('Park'),/up to two/)
 assert.deepEqual(selected(),['Home','Work'])
 const replace=favorites({},root).find(p=>p.name==='Home')
 favorites({name:'Home',point:[35,-111],replace},root)
 assert.equal(favorites({},root).find(p=>p.shortcut&&p.name==='Home').lat,35)
 pin('Work',false);pin('Park')
 favorites({remove:'Home'},root)
 assert.throws(()=>pin('Home'),/no longer saved/)
 save('Home');pin('Work')
 assert.deepEqual(selected(),['Park','Work'])
})
