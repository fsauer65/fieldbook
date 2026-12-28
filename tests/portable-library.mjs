// Build a tiny FTS catalog and simulate one download, then reopen offline.
import {resolve,join} from 'node:path'
import {pathToFileURL} from 'node:url'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {existsSync} from 'node:fs'

const [core,folder,mode]=process.argv.slice(2)
const root=resolve(folder)
process.env.FIELD_ARCHIVES=root
const {books}=await import(pathToFileURL(resolve(core,'gutenberg.js')))
const catalog=join(root,'Gutenberg.sqlite')
const text='Test book *** END OF THE PROJECT GUTENBERG EBOOK TEST ***'
if(mode==='create'){
 assert.equal(existsSync(catalog),false)
 const db=new DatabaseSync(catalog)
 db.exec(`CREATE VIRTUAL TABLE books USING fts5(title,author,language UNINDEXED);
 INSERT INTO books VALUES('Fieldbook sample','Example','en');
 CREATE TABLE formats(id INTEGER PRIMARY KEY,mask INTEGER);
 INSERT INTO formats VALUES(1,2)`)
 db.close()
 globalThis.fetch=async()=>new Response(text)
 await books({action:'download',format:'text',id:1},root)
}
globalThis.fetch=async()=>{throw Error('Unexpected network access')}
assert.equal((await books({q:'sample'},root)).items.length,1)
assert.equal((await books({action:'read',format:'text',id:1},root)).text,text)
console.log(process.platform,process.arch,'searched and opened sample book offline')
