import {test} from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,rmSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {zones} from '../zones.js'
import {exclusions} from '../regional.js'

test('zones survive reopening, switch independently and validate updates atomically',t=>{
 const root=mkdtempSync(join(tmpdir(),'fieldbook-zones-'))
 t.after(()=>rmSync(root,{recursive:true,force:true}))
 const call=req=>zones(req,root)
 const area=[[33,-112],[33.001,-111.999]]
 const other=[[33.01,-112],[33.011,-111.999],[33.012,-112]]
 assert.deepEqual(call(),[])
 const [a]=call({action:'save',name:'Flood',area})
 call({action:'save',name:'Fire',area:other})
 assert.throws(()=>call({action:'rename',id:a.id,name:'fire'}),/unique/)
 assert.throws(()=>call({action:'save',name:'Duplicate',area}),/already/)
 assert.throws(()=>call({action:'save',name:'Huge',area:[[0,0],[5,5]]}),/perimeter/)
 assert.equal(call().length,2)
 call({action:'toggle',id:a.id,enabled:false})
 call({action:'rename',id:a.id,name:'Water'})
 const active=call().filter(z=>z.enabled).map(z=>z.area)
 assert.deepEqual(active,[other])
 assert.doesNotThrow(()=>exclusions(active,[area[0]]))
 assert.throws(()=>exclusions(active,[other[0]]),/outside/)
 assert.equal(call().find(z=>z.name==='Water').enabled,false)
 assert.equal(call({action:'delete',id:a.id}).length,1)
})
