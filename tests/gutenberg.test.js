import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {DatabaseSync} from 'node:sqlite'
import {books} from '../gutenberg.js'

test('book search stays local and only complete selected books become available offline',async t=>{
 const root=mkdtempSync(join(tmpdir(),'books-'))
 t.after(()=>rmSync(root,{recursive:true,force:true}))
 const db=new DatabaseSync(join(root,'Gutenberg.sqlite'))
 db.exec("CREATE VIRTUAL TABLE books USING fts5(title,author,language UNINDEXED); INSERT INTO books VALUES('Pride and Prejudice','Austen, Jane','en')")
 db.exec('CREATE TABLE formats(id INTEGER PRIMARY KEY,mask INTEGER); INSERT INTO formats VALUES(1,2)')
 db.close()
 const fetch=t.mock.method(globalThis,'fetch',async()=>new Response('partial'))
 assert.equal((await books({q:'Jane Aust Pride'},root)).items.length,1)
 assert.deepEqual((await books({},root)).items[0].available,['text'])
 assert.ok((await books({action:'download',id:1,format:'html'},root)).error)
 await assert.rejects(books({action:'download',id:9},root))
 assert.equal(fetch.mock.callCount(),0)
 const request={action:'download',format:'text',id:1}
 assert.ok((await books(request,root)).error)
 assert.deepEqual((await books({saved:true},root)).items,[])
 const text='Test book *** END OF THE PROJECT GUTENBERG EBOOK TEST ***'
 fetch.mock.mockImplementation(async()=>new Response(text))
 await books(request,root)
 await books(request,root)
 assert.equal((await books({saved:true},root)).items[0].saved,true)
 assert.equal((await books({action:'read',format:'text',id:1},root)).text,text)
 await books({action:'remove',format:'text',id:1},root)
 assert.deepEqual((await books({saved:true},root)).items,[])
 assert.equal(fetch.mock.callCount(),3)
 assert.deepEqual(fetch.mock.calls.map(call=>new URL(call.arguments[0]).hostname),['www.gutenberg.org','gutenberg.pglaf.org','www.gutenberg.org'])
 fetch.mock.mockImplementation(async url=>{
  if(url.includes('www.gutenberg.org'))return new Response('',{status:503})
  const state=await books({...request,action:'progress'},root)
  assert.equal(state.mirror,true)
  let stream
  const body=new ReadableStream({start(c){stream=c}})
  stream.enqueue(Buffer.from(text.slice(0,10)))
  setTimeout(()=>{stream.enqueue(Buffer.from(text.slice(10)));stream.close()},100)
  return new Response(body,{headers:{'content-length':String(text.length)}})
 })
 const saving=books(request,root)
 await new Promise(resolve=>setImmediate(resolve))
 const progress=await books({...request,action:'progress'},root)
 assert.equal(progress.received,10)
 assert.equal(progress.total,text.length)
 assert.equal((await saving).saved,true)
 assert.deepEqual(await books({...request,action:'progress'},root),{})
})
