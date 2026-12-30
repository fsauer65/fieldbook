import {test} from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,rmSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {routingEngine} from '../router-runner.js'

const worker=`
let count=0
console.log('ready')
require('node:readline').createInterface({input:process.stdin}).on('line',line=>{
 const [action,body]=line.split('\\t')
 const value=JSON.parse(body)
 if(value==='fail')return console.log(JSON.stringify({error_code:171,error:'No edge'}))
 if(value==='hang')return
 console.log(JSON.stringify({action,value,pid:process.pid,count:++count}))
})
`
function setup(t,source=worker,cli=()=>assert.fail('unexpected fallback')){
 const cwd=mkdtempSync(join(tmpdir(),'fb-runner-'))
 const engine=routingEngine(()=>[process.execPath,'-e',source],cli)
 t.after(()=>{engine.close();rmSync(cwd,{recursive:true,force:true})})
 return {cwd,engine,async call(value,action='route',signal){
  const {stdout}=await engine.run('router',['config.json',action,JSON.stringify(value)],{cwd,timeout:2000,signal})
  return JSON.parse(stdout)
 }}
}
test('one warm actor serves routes, traces and detours, with a cache per graph',async t=>{
 const {call,cwd,engine}=setup(t)
 await engine.run(null,null,{cwd})
 const [a,b,c]=await Promise.all([call(1),call(1,'trace_attributes'),call(2)])
 assert.equal(a.pid,b.pid)
 assert.equal(b.pid,c.pid)
 assert.equal(c.count,3)
 assert.deepEqual(await call(1,'trace_attributes'),b)
 await assert.rejects(call('fail'),e=>JSON.parse(e.stdout).error_code===171)
 assert.equal((await call(3)).count,4)
 writeFileSync(join(cwd,'config.json'),'{}')
 assert.equal((await call(1,'trace_attributes')).count,1)
})
test('cancel a running comparison and skip queued work without blocking the next route',async t=>{
 const {call}=setup(t)
 await call(1)
 const controller=new AbortController()
 const jobs=['hang',2].map(v=>assert.rejects(call(v,'route',controller.signal),{name:'AbortError'}))
 setImmediate(()=>controller.abort())
 await Promise.all(jobs)
 assert.equal((await call(3)).value,3)
})
test('failed worker falls back to the installed router',async t=>{
 const {call}=setup(t,'process.exit(1)',async()=>({stdout:'{"fallback":true}'}))
 assert.ok((await call(1)).fallback)
})
