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
 assert.throws(()=>favorites(entry,a))
 assert.deepEqual(favorites({},b),[])
 const moved=join(root,'remounted')
 renameSync(a,moved)
 assert.equal(favorites({},moved)[0].address,entry.address)
 assert.deepEqual(favorites({remove:'Museum'},moved),[])
})
