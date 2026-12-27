import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {DatabaseSync} from 'node:sqlite'
import {collections} from '../collections.js'
import {currentEvidence,answer} from '../library.js'

test('historical passages remain searchable but cannot become answer evidence',async()=>{
 const old=['Historical · Home Vegetable Gardening','Shop Work (1942) - Lesson 8','Keep Food and Water Safe After a Natural Disaster - CDC (2008)'].map(title=>({title}))
 const recent={title:'Food storage - Build a rotating pantry'}
 assert.deepEqual(currentEvidence([...old,recent]),[recent])
 assert.match((await answer('food',old)).note,/No matching passage/)
})

test('topic shelves avoid long lists, support aliases and open the correct text and book',t=>{
 const root=mkdtempSync(join(tmpdir(),'fb-ref-test-'))
 t.after(()=>rmSync(root,{recursive:true,force:true}))
 for(const [name,title] of [['ref-medicine.topics','Heat illness'],['ref-knots.history-13510','Historical · Rope work']]){
  const db=new DatabaseSync(join(root,name+'.sqlite'))
  db.exec("create table docs(id integer primary key,title,source,original); create table gaps(item);create virtual table passages using fts5(doc,para,page,kind,body);insert into passages values(1,0,0,'text','Sample passage')")
  db.prepare('insert into docs values(1,?,?,null)').run(title,'Example')
  db.close()
 }
 // Keep installed reference shelves out of this two-document fixture.
 const env=process.env
 process.env={...env,FIELD_ARCHIVES:root,FIELD_OUTDOORS:root}
 t.after(()=>{process.env=env})
 const lib=collections(root)
 const visible=lib.catalog().docs.filter(d=>d.collection?.startsWith('ref-'))
 assert.equal(visible.length,1)
 assert.equal(lib.document(visible[0].id).edition,13510)
 const article=lib.catalog('Health topics').docs[0]
 assert.equal(article.title,'Heat illness')
 assert.equal(lib.document(article.id).body[0],'Sample passage')
 assert.equal(lib.resolveVector({collection:'ref-medicine.topics.sqlite',row:1}).doc,article.id)
})
