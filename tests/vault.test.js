import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {randomUUID} from 'node:crypto'
import {vault} from '../vault.cjs'
import {personal} from '../personal.cjs'
import {notebook} from '../notebook.cjs'
test('encrypted Personal migration, bad password, reopen and relock',{skip:process.platform!=='darwin'},async()=>{
 const root=await fs.mkdtemp(join(tmpdir(),'vault-test-')),key=randomUUID()
 const v=vault(root),plain=personal(root)
 try{
  const folder=await plain.folder()
  await fs.writeFile(join(folder,'record.txt'),'private record')
  await notebook(plain).save({title:'Test',body:'hello',files:['record.txt']})
  await assert.rejects(v.enable('short'))
  await fs.symlink(root,join(folder,'external'))
  await assert.rejects(v.enable(key))
  await fs.unlink(join(folder,'external'))
  assert.equal((await v.enable(key)).duplicate,false)
  await assert.rejects(fs.stat(folder))
  await v.lock()
  await assert.rejects(v.location())
  await assert.rejects(v.unlock(randomUUID()))
  await v.unlock(key)
  const opened=personal(await v.location())
  assert.equal((await opened.search('private')).total,1)
  assert.deepEqual((await notebook(opened).pages())[0].files,['record.txt'])
  assert.equal((await v.lock()).locked,true)
 }finally{await v.lock();await fs.rm(root,{recursive:true,force:true})}
})
