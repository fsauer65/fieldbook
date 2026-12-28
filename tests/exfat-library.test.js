import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,mkdirSync,writeFileSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'

test('exFAT AppleDouble files are not guides, archive indexes or ZIMs',async t=>{
 const root=mkdtempSync(join(tmpdir(),'fb-exfat-'))
 const old=process.env.FIELD_ARCHIVES
 t.after(()=>{
  if(old===undefined)delete process.env.FIELD_ARCHIVES
  else process.env.FIELD_ARCHIVES=old
  rmSync(root,{recursive:true,force:true})
 })
 process.env.FIELD_ARCHIVES=root
 const guides=join(root,'Data','guides')
 const indexes=join(root,'Indexed')
 mkdirSync(guides,{recursive:true})
 mkdirSync(indexes)
 for(const path of [join(guides,'._water.txt'),join(indexes,'._water.sqlite'),join(root,'._sample.zim')]){
  writeFileSync(path,Buffer.from([0,5,22,7]))
 }
 writeFileSync(join(guides,'water.txt'),'Water\nSample\nTest')
 writeFileSync(join(root,'sample.zim'),'fixture')
 const {collections}=await import('../collections.js')
 const {inventory}=await import('../archives.js')
 assert.deepEqual(collections().catalog().docs.map(d=>d.title),['Water'])
 assert.deepEqual(inventory().map(f=>f.name),['sample.zim'])
})
