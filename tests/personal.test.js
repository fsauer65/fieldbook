import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import mod from '../personal.cjs'
test('personal files, keyword search, conflicts and boundaries',async t=>{
 const base=await fs.mkdtemp(join(tmpdir(),'fieldbook-docs-'))
 t.after(()=>fs.rm(base,{recursive:true,force:true}))
 const d=mod.personal(base),root=await d.folder(),f=join(base,'Contacts.vcf')
 await fs.writeFile(f,'FN:José Smith')
 await d.copy(f)
 assert.equal((await d.search('contacts JOSE')).results.length,1)
 await fs.writeFile(f,'FN:Other')
 await d.copy(f,async()=> 'skip')
 assert.equal((await d.search('Smith')).results.length,1)
 await d.copy(f,async()=> 'both')
 assert.equal((await d.search('Other')).results[0].name,'Contacts (2).vcf')
 await d.copy(f,async()=> 'replace')
 assert.equal((await d.search('Smith')).results.length,0)
 await fs.mkdir(join(root,'Records'))
 await fs.writeFile(join(root,'Records','Will.png'),'private')
 await fs.symlink(base,join(root,'link'))
 assert.equal((await d.search('will')).results.length,1)
 assert.equal((await d.search('private')).results.length,0)
 await assert.rejects(d.resolve('../Contacts.vcf'))
 await assert.rejects(d.resolve('link/Contacts.vcf'))
 await fs.unlink(join(root,'Contacts.vcf'))
 assert.equal((await d.search('')).total,2)
})
