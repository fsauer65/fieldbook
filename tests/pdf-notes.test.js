import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,writeFileSync,readFileSync,rmSync,readdirSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {createServer} from 'node:http'
import {pdfNotes} from '../pdf-notes.js'

test('PDF autosave preserves source and rejects stale or truncated saves',async t=>{
 const root=mkdtempSync(join(tmpdir(),'fieldbook-notes-'))
 const name='a'.repeat(64)+'.pdf', path=join(root,name)
 const original='%PDF-1.7\n%%EOF', marked=original+'\nnote\n%%EOF'
 writeFileSync(path,original)
 const server=createServer(async(req,res)=>{
  try{await pdfNotes(req,res,{pdf:()=>path},req.headers.host,root)}
  catch{res.writeHead(400);res.end()}
 })
 t.after(()=>{server.close();rmSync(root,{recursive:true,force:true})})
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
 const origin='http://127.0.0.1:'+server.address().port,url=origin+'/annotated/1:1.pdf'
 const put=(body,tag,doc=name)=>fetch(url,{method:'PUT',body,headers:{
  origin,'content-type':'application/pdf','if-match':tag,'x-document':doc
 }})
 const first=await fetch(url),tag=first.headers.get('etag')
 assert.equal(await first.text(),original)
 assert.equal((await put(marked,tag,'wrong')).status,400)
 const saved=await put(marked,tag)
 assert.equal(saved.status,200)
 assert.equal((await put(original,tag)).status,412)
 assert.equal((await put('%PDF-1.7 incomplete',saved.headers.get('etag'))).status,400)
 assert.equal(await (await fetch(url)).text(),marked)
 assert.equal(readFileSync(path,'utf8'),original)
 assert.deepEqual(readdirSync(join(root,'PDF Annotations')),[name])
})
