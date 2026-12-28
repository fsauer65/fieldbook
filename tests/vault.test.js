import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {randomUUID} from 'node:crypto'
import {vault} from '../vault.cjs'
import {notebook} from '../notebook.cjs'
import {Readable} from 'node:stream'
import {DatabaseSync} from 'node:sqlite'
test('Personal starts empty and keeps pages, files and drafts encrypted across computers',async t=>{
 const root=await fs.mkdtemp(join(tmpdir(),'vault-test-')),key=randomUUID()
 const first=vault(root),second=vault(root)
 t.after(async()=>{first.lock();second.lock();await fs.rm(root,{recursive:true})})
 assert.equal(first.status().setup,true)
 await assert.rejects(first.enable('short'))
 await first.enable(key)
 const docs=first.documents(),book=notebook(docs)
 assert.deepEqual(await book.pages(),[])
 const name='secret-name.txt',body='private record'
 await docs.importStream(name,Readable.from(['private ','record']))
 await assert.rejects(docs.importStream(name,Readable.from(['oversize']),async()=>'replace',3))
 assert.equal(await docs.text(name),body)
 assert.equal((await docs.search('record')).results.length,1)
 await book.save({title:'secret page',body,files:[name]})
 await book.session({draft:'private draft'})
 first.lock()
 assert.throws(()=>docs.bytes(name,100))
 const file=join(root,'Personal.sqlite'),data=await fs.readFile(file)
 for(const s of [name,body,'secret page','private draft',key])assert.ok(!data.includes(s))
 await assert.rejects(second.unlock(randomUUID()))
 assert.equal(second.status().locked,true)
 await second.unlock(key)
 const fresh=second.documents(),next=notebook(fresh)
 assert.equal((await next.pages())[0].body,body)
 assert.equal((await next.session()).draft,'private draft')
 const dest=join(root,'export.txt')
 await fresh.exportFile(name,dest)
 assert.equal(await fs.readFile(dest,'utf8'),body)
 await assert.rejects(fresh.exportFile(name,dest))
 second.lock()
 const db=new DatabaseSync(file)
 db.exec('UPDATE chunks SET data=zeroblob(length(data))')
 db.close()
 await first.unlock(key)
 await assert.rejects(first.documents().exportFile(name,join(root,'broken')))
 assert.deepEqual((await fs.readdir(root)).sort(),['Personal.sqlite','export.txt'])
})
