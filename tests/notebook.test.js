import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {personal} from '../personal.cjs'
import {notebook} from '../notebook.cjs'

async function setup(t){
 const dir=await fs.mkdtemp(join(tmpdir(),'notebook-'))
 t.after(()=>fs.rm(dir,{recursive:true,force:true}))
 const docs=personal(dir)
 return {dir,docs,book:notebook(docs)}
}
test('rename preserves links, stale edits fail and archive is reversible',async t=>{
 const {book,docs,dir}=await setup(t)
 const {page}=await book.save({title:'Family',body:'[[Home]]',files:[]})
 const renamed=(await book.save({...page,title:'Contacts'})).page
 assert.deepEqual(renamed.aliases,['Family'])
 assert.ok((await book.save({...page,title:'Other'})).error)
 assert.ok((await book.save({title:'family',files:[],body:''})).error)
 const archived=(await book.save({...renamed,archived:true})).page
 assert.equal((await notebook(personal(dir)).pages())[0].archived,true)
 assert.equal((await book.save({...archived,archived:false})).page.body,'[[Home]]')
 assert.equal((await docs.search('')).total,0)
})
test('duplicate filenames, media previews and safe detaching',async t=>{
 const {dir,docs,book}=await setup(t)
 const f=join(dir,'map.png')
 await fs.writeFile(f,'bytes')
 await docs.copy(f)
 const name=await docs.copy(f,async()=> 'both')
 assert.equal(name,'map (2).png')
 const {page}=await book.save({title:'Maps',files:[name],body:''})
 await book.save({...page,files:[]})
 assert.equal((await book.media(name)).bytes.toString(),'bytes')
 await assert.rejects(book.media('../map.png'))
 await assert.rejects(book.save({title:'Bad',files:['../map.png'],body:''}))
})
test('no private-network URLs, non-HTTPS requests or symlink storage',async t=>{
 const {book,docs,dir}=await setup(t)
 for(const url of ['https://127.0.0.1/test','http://example.org','https://169.254.169.254/','file:///etc/hosts','https://[::1]/'])await assert.rejects(book.download(url))
 await fs.symlink(dir,join(await docs.folder(),'.wiki'))
 await assert.rejects(book.pages())
})

test('draft survives reopening inside Personal without becoming a page or a file search result',async t=>{
 const {book,dir,docs}=await setup(t)
 const state={draft:{title:'Private',body:'unsaved text',files:[]},dirty:true}
 await book.session(state)
 assert.deepEqual(await notebook(personal(dir)).session(),state)
 assert.deepEqual(await book.pages(),[])
 assert.equal((await docs.search('')).total,0)
})
