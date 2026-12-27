import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,rmSync,renameSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {activity} from '../activity.js'
import {trips} from '../trips.js'

test('a new mount restores route drafts, named trips and answer history independently',t=>{
 const root=mkdtempSync(join(tmpdir(),'fieldbook-session-'))
 t.after(()=>rmSync(root,{recursive:true,force:true}))
 const a=mkdtempSync(join(root,'first')),b=join(root,'second')
 const trip={version:3,mode:'auto',stops:[[30,40],[32,42]],boxes:[],avoid:[]}
 trips({action:'save',name:'Day trip',trip},a)
 assert.throws(()=>trips({action:'save',name:'Day trip',trip},a))
 activity({action:'save',value:{route:trip,tab:'atlas'}},a)
 for(let i=0;i<26;i++)activity({action:'record',value:{kind:'AI answer',text:String(i)}},a)
 renameSync(a,b)
 assert.deepEqual(activity({},b).route,trip)
 const page=activity({action:'list'},b)
 assert.equal(page[0].text,'25')
 assert.equal(activity({action:'list',before:page.at(-1).id},b)[0].text,'0')
 activity({action:'clear'},b)
 assert.deepEqual(activity({},b),{})
 assert.deepEqual(activity({action:'list'},b),[])
 assert.deepEqual(trips({action:'open',name:'Day trip'},b),trip)
})
