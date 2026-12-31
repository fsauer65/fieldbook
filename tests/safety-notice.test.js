import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,readFileSync,rmSync,writeFileSync,existsSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {safetyNotice} from '../safety-notice.js'

const origin='http://127.0.0.1:12345'
function account(t){
 const home=mkdtempSync(join(tmpdir(),'fieldbook-notice-'))
 t.after(()=>rmSync(home,{recursive:true,force:true}))
 return home
}
async function request(gate,url='/',data,source=origin){
 const req={url,method:data?'POST':'GET',headers:{origin:source,'content-type':'application/x-www-form-urlencoded'},
  async *[Symbol.asyncIterator](){yield data}}
 const res={setHeader(){},writeHead(code,headers){this.code=code;this.headers=headers},end(body){this.body=body}}
 return await gate(req,res,origin)?res:null
}
test('first use requires an explicit, same-origin acceptance of the displayed notice',async t=>{
 const home=account(t),gate=safetyNotice(home)
 const {body}=await request(gate)
 assert.match(body,/type="checkbox"[^>]+required/)
 assert.doesNotMatch(body,/\bchecked\b|app\.js/)
 const version=body.match(/name="version" value="([a-f0-9]+)"/)[1]
 for(const url of ['/app.js','/guide','/original/1:1.pdf'])assert.equal((await request(gate,url)).code,403)
 assert.equal((await request(gate,'/ask','{}')).code,403)
 for(const data of ['version='+version,'accept=yes','version=old&accept=yes']){
  await request(gate,'/accept-safety',data)
  assert.equal((await request(gate)).body,body)
 }
 const valid='version='+version+'&accept=yes'
 await assert.rejects(request(gate,'/accept-safety',valid,'https://example.org'))
 assert.equal(existsSync(join(home,'.fieldbook')),false)
 const result=await request(gate,'/accept-safety',valid)
 assert.equal(result.code,303)
 assert.equal(result.headers.Location,'/')
 assert.equal(await request(gate),null)
 assert.equal(await request(safetyNotice(home)),null)
 assert.ok(await request(safetyNotice(account(t))))
 const guide=readFileSync('USER_GUIDE.md','utf8')
 assert.equal(await request(safetyNotice(home,guide+'\nUnrelated change')),null)
 assert.ok(await request(safetyNotice(home,guide.replace('Live positioning','Live GPS positioning'))))
 writeFileSync(join(home,'.fieldbook','safety-acceptance.json'),'invalid')
 assert.ok(await request(safetyNotice(home)))
})
test('an unwritable profile still requires acceptance each session',async t=>{
 const home=account(t)
 writeFileSync(join(home,'.fieldbook'),'not a folder')
 const gate=safetyNotice(home)
 const version=(await request(gate)).body.match(/name="version" value="([a-f0-9]+)"/)[1]
 await request(gate,'/accept-safety','accept=yes&version='+version)
 assert.equal(await request(gate),null)
 assert.ok(await request(safetyNotice(home)))
})
