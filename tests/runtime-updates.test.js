import test from 'node:test'
import assert from 'node:assert/strict'
import {EventEmitter} from 'node:events'
import {execFileSync} from 'node:child_process'
import {PassThrough} from 'node:stream'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {existsSync,mkdtempSync,mkdirSync,promises,readFileSync,renameSync,rmSync,writeFileSync} from 'node:fs'
import {setImmediate as settle,setTimeout as delay} from 'node:timers/promises'
import {runtimeUpdates} from '../runtime-updates.js'
import activation from '../activate.cjs'

function fixture(t){
 const drive=mkdtempSync(join(tmpdir(),'fieldbook-updates-'))
 t.after(()=>rmSync(drive,{recursive:true,force:true}))
 const archives=join(drive,'Archives'),settings=join(archives,'Settings')
 mkdirSync(settings,{recursive:true})
 const stamp=join(drive,'Fieldbook.release.json')
 writeFileSync(stamp,JSON.stringify({tag:'runtime-v1.0.0'}))
 const file=join(settings,'runtime-updates.json')
 const calls=[],downloads=[],restarts=[]
 const refresh={status:()=>({}),start(name,scope,done){downloads.push(scope?name+":"+scope:name);done(true)}}
 const launch=(exe,args)=>{
  const child=Object.assign(new EventEmitter(),{stdin:new PassThrough(),stdout:new PassThrough(),stderr:new PassThrough(),kill(){}})
  calls.push({mode:args[2],child})
  return child
 }
 function finish(result,code=0){
  const {child}=calls.at(-1)
  child.stdout.end(JSON.stringify(result)+'\n')
  child.emit('close',code)
 }
 function start(refreshStartup){
  const u=runtimeUpdates({archives,launch,refresh,refreshStartup,restart:()=>restarts.push(true),clock:()=>10*86400000})
  t.after(()=>u.stop())
  return u
 }
 return {drive,archives,stamp,file,calls,downloads,restarts,start,finish}
}
const report={pin:{tag:'runtime-v1.1.0-preview.1',assets:{a:{size:10}}},required:{dailymed:'reindex'},
 data:{usda:'available',wikimed:'available',dailymed:'available',ifixit:'unknown'}}

test('only stamped drives check, channel preference survives updates and manual means no automatic requests',async t=>{
 const f=fixture(t)
 rmSync(f.stamp)
 assert.equal(f.start().request({}).enabled,false)
 writeFileSync(f.stamp,JSON.stringify({tag:'runtime-v1.0.0'}))
 const u=f.start()
 const initial=u.request({})
 assert.equal(initial.channel,'stable')
 assert.equal(initial.schedule,'daily')
 assert.equal(f.calls.length,1)
 f.finish({data:{}})
 await settle()
 assert.equal(f.start().request({}).task,'')
 u.request({action:'save',channel:'preview',schedule:'manual'})
 const updated=f.start()
 assert.equal(updated.request({}).channel,'preview')
 assert.equal(f.calls.length,1)
 updated.request({action:'check'})
 assert.deepEqual(JSON.parse(f.calls.at(-1).child.stdin.read()),{channel:'preview'})
 f.finish(report)
 await settle()
 assert.equal(updated.request({}).version,report.pin.tag)
 assert.deepEqual(f.downloads,[])
 assert.throws(()=>updated.request({action:'install',selected:['dailymed']}))
 assert.throws(()=>updated.request({action:'install',selected:['ifixit']}))
 updated.request({action:'install',selected:['usda']})
 assert.deepEqual(f.downloads,['usda'])
})
test('daily, weekly and startup schedules honor the saved last check',t=>{
 const f=fixture(t)
 for(const [schedule,days,due] of [['daily',1,true],['weekly',6,false],['weekly',7,true],['startup',0,true],['manual',9,false]]){
  writeFileSync(f.file,JSON.stringify({schedule,last:(10-days)*86400000}))
  assert.equal(f.start().request({}).task==='checking',due)
 }
})
test('failed preparation never signals restart, retry needs the offered version',async t=>{
 const f=fixture(t),u=f.start()
 u.request({})
 f.finish(report)
 await settle()
 assert.throws(()=>u.request({action:'install',version:'other'}))
 u.request({action:'install',version:report.pin.tag})
 assert.equal(f.calls.at(-1).mode,'stage')
 f.finish({},1)
 await settle()
 assert.equal(u.request({}).ready,false)
 u.request({action:'install',version:report.pin.tag})
 f.finish({})
 await settle()
 assert.equal(u.request({}).ready,true)
 assert.ok(u.busy())
})

function prepared(t){
 const {drive}=fixture(t)
 const tx=activation.transaction(drive)
 const next=join(tx.work,'next')
 mkdirSync(join(next,'Archives'),{recursive:true})
 const names=['Runtime','Fieldbook.app','Start Fieldbook.sh','Start Fieldbook.cmd','Prepare Fieldbook',
              'Fieldbook.sha256.json','Fieldbook.release.json','Archives/DailyMed.sqlite']
 const contents=(name,value)=>name==='Fieldbook.release.json'?JSON.stringify({tag:value}):value
 for(const name of names){
  writeFileSync(join(drive,name),contents(name,'old'))
  writeFileSync(join(next,name),contents(name,'new'))
 }
 writeFileSync(join(drive,'Personal.sqlite'),'personal')
 writeFileSync(join(tx.work,'ready.json'),'["DailyMed.sqlite"]')
 function verify(value){
  for(const name of names)assert.equal(readFileSync(join(drive,name),'utf8'),contents(name,value))
  assert.equal(readFileSync(join(drive,'Personal.sqlite'),'utf8'),'personal')
 }
 return {drive,tx,next,verify}
}
test('a failed first launch restores matching files and data',t=>{
 const {tx,verify}=prepared(t)
 tx.activate()
 verify('new')
 assert.ok(existsSync(tx.trial))
 tx.activate()
 verify('old')
 assert.ok(!tx.hasUpdate())
})
test('Mac restart rechecks the staged kit with the old reader before moving files',{skip:process.platform!=='darwin'},t=>{
 const {drive,tx}=prepared(t)
 const arm=process.arch==='arm64'
 rmSync(join(drive,'Fieldbook.app'))
 if(!arm)rmSync(join(drive,'Runtime'))
 const mac=join(drive,'Fieldbook.app/Contents/MacOS')
 mkdirSync(mac,{recursive:true})
 writeFileSync(join(mac,'Electron'),'#!/bin/sh\nexit 0\n',{mode:0o755})
 const core=join(drive,arm?'Fieldbook.app/Contents/Resources/app/core':'Runtime/mac-x64/resources/app/core')
 const bin=join(core,'runtime/reader/bin')
 mkdirSync(bin,{recursive:true})
 writeFileSync(join(bin,'python3'),'#!/bin/sh\necho "$3" > checked\nexit 1\n',{mode:0o755})
 execFileSync(process.execPath,['activate.cjs',drive,'0'],{timeout:10000})
 assert.equal(readFileSync(join(core,'checked'),'utf8').trim(),'preactivate')
 assert.ok(existsSync(join(tx.work,'failed')))
 assert.ok(!existsSync(tx.trial))
 assert.equal(readFileSync(join(drive,'Archives/DailyMed.sqlite'),'utf8'),'old')
})
test('power loss mid-swap restores only the files already moved',t=>{
 const {drive,tx,next,verify}=prepared(t)
 const old=join(tx.work,'previous')
 mkdirSync(old)
 renameSync(join(drive,'Runtime'),join(old,'Runtime'))
 renameSync(join(next,'Runtime'),join(drive,'Runtime'))
 renameSync(join(drive,'Fieldbook.app'),join(old,'Fieldbook.app'))
 tx.activate()
 verify('old')
})
test('successful startup commits once, cleanup can resume safely',async t=>{
 const {tx,verify}=prepared(t)
 tx.activate()
 tx.commit()
 assert.ok(existsSync(tx.committed))
 await tx.cleanup()
 await tx.cleanup()
 verify('new')
 assert.ok(!tx.hasUpdate())
 assert.ok(!existsSync(join(tx.work,'previous')))
})
test('cleanup retries partial directory removal and leaves the optional queue intact',async t=>{
 const {tx,verify}=prepared(t)
 tx.activate()
 tx.commit()
 const previous=join(tx.work,'previous'),pending=join(tx.work,'optional.json')
 writeFileSync(pending,'["dailymed"]')
 const remove=promises.rm
 let attempts=0
 t.mock.method(promises,'rm',async(path,options)=>{
  if(path===previous){
   attempts++
   if(attempts===1)return
   if(attempts===2)throw Object.assign(Error('busy'),{code:'ENOTEMPTY'})
  }
  return remove(path,options)
 })
 await tx.cleanup()
 assert.equal(attempts,3)
 assert.ok(!existsSync(previous)&&!existsSync(tx.committed))
 assert.equal(readFileSync(pending,'utf8'),'["dailymed"]')
 verify('new')
})
test('a committed cleanup failure cannot block queued or manual data downloads',async t=>{
 const f=fixture(t),tx=activation.transaction(f.drive)
 mkdirSync(tx.work)
 writeFileSync(tx.committed,'pending')
 writeFileSync(join(tx.work,'optional.json'),'["dailymed"]')
 writeFileSync(f.file,JSON.stringify({schedule:'manual',report}))
 const remove=promises.rm
 let fail
 const blocked=new Promise((_,reject)=>{fail=reject})
 t.mock.method(promises,'rm',(path,options)=>path===join(tx.work,'ready.json')?blocked:remove(path,options))
 const u=f.start()
 const offer=u.request({})
 assert.deepEqual(f.downloads,['dailymed'])
 assert.equal(u.busy(),false)
 assert.throws(()=>u.request({action:'install',version:offer.version}),/cleanup/)
 fail(Object.assign(Error('disk error'),{code:'EIO'}))
 await settle()
 assert.match(u.request({}).message,/EIO/)
 assert.ok(existsSync(tx.committed))
 assert.equal(u.busy(),false)
 u.request({action:'install',selected:['wikimed']})
 assert.deepEqual(f.downloads,['dailymed','wikimed'])
 assert.deepEqual(f.restarts,[])
})
test('journal cannot replace personal files',t=>{
 const {tx,verify}=prepared(t)
 writeFileSync(join(tx.work,'ready.json'),'["../Personal.sqlite"]')
 assert.throws(()=>tx.activate(),/inventory/)
 verify('old')
})

test('startup registration refresh follows validation and cannot block queued data',async t=>{
 const f=fixture(t),tx=activation.transaction(f.drive)
 mkdirSync(tx.work)
 writeFileSync(tx.trial,'pending')
 writeFileSync(join(tx.work,'optional.json'),'["dailymed"]')
 writeFileSync(f.file,JSON.stringify({schedule:'manual'}))
 const refresh=t.mock.fn(()=>{throw Error('unavailable')})
 const u=f.start(refresh)
 assert.equal(u.request({}).task,'validating')
 assert.equal(refresh.mock.callCount(),0)
 f.finish({})
 await settle()
 assert.equal(refresh.mock.callCount(),1)
 assert.deepEqual(f.downloads,['dailymed'])
 assert.deepEqual(f.restarts,[])
 assert.match(u.request({}).message,/automatic startup/)
 for(let i=0;i<100&&existsSync(tx.committed);i++)await delay(10)
 assert.ok(!existsSync(tx.committed))
})
test('a failed compatibility check requests rollback before cleaning up',async t=>{
 const f=fixture(t)
 const tx=activation.transaction(f.drive)
 mkdirSync(tx.work)
 writeFileSync(tx.trial,'pending')
 const refresh=t.mock.fn()
 const u=f.start(refresh)
 assert.equal(u.request({}).task,'validating')
 f.finish({},1)
 await delay(310)
 assert.equal(refresh.mock.callCount(),0)
 assert.equal(f.restarts.length,1)
 assert.ok(existsSync(tx.trial))
 assert.equal(f.calls.length,1)
})

test('a cached preview must still match GitHub when approved',async t=>{
 const f=fixture(t)
 writeFileSync(f.file,JSON.stringify({schedule:'manual',channel:'preview',report}))
 const u=f.start()
 const offer=u.request({})
 assert.equal(offer.version,report.pin.tag)
 u.request({action:'install',version:offer.version})
 assert.equal(f.calls[0].mode,'check')
 f.finish({data:{}})
 await settle()
 assert.equal(f.calls.length,1)
 assert.equal(u.request({}).ready,false)
 assert.match(u.request({}).message,/again/)
})

test('platform selection locks the host, requires removal confirmation and forwards only the approved set',async t=>{
 const f=fixture(t),u=f.start()
 u.request({})
 f.finish(report)
 await settle()
 const {host,installedPlatforms}=u.request({})
 const install={action:'install',version:report.pin.tag}
 for(const platforms of [[],['other'],[host,host],installedPlatforms.filter(p=>p!==host)]){
  assert.throws(()=>u.request({...install,platforms,confirmRemoval:true}),/computer/)
 }
 assert.throws(()=>u.request({...install,platforms:[host]}),/Confirm/)
 u.request({...install,platforms:[host],confirmRemoval:true})
 assert.deepEqual(JSON.parse(f.calls.at(-1).child.stdin.read()).platforms,[host])
 f.finish({})
 await settle()
})
test('adding or removing macOS restores the exact old platform set after a failed launch',t=>{
 for(const adding of [true,false]){
  const {drive,tx,next}=prepared(t)
  const partial=adding?drive:next
  writeFileSync(join(partial,'Fieldbook.release.json'),JSON.stringify({platforms:['linux-x64']}))
  rmSync(join(partial,'Fieldbook.app'))
  tx.activate()
  assert.equal(existsSync(join(drive,'Fieldbook.app')),adding)
  tx.activate()
  assert.equal(existsSync(join(drive,'Fieldbook.app')),!adding)
  assert.equal(readFileSync(join(drive,'Runtime'),'utf8'),'old')
 }
})
test('a deferred update must activate on an included host',t=>{
 const {drive,next}=prepared(t)
 writeFileSync(join(next,'Fieldbook.release.json'),JSON.stringify({platforms:[activation.host==='mac'?'win-x64':'mac']}))
 assert.equal(activation.intercept(drive,''),false)
 assert.equal(readFileSync(join(drive,'Runtime'),'utf8'),'old')
})
test('retain the committed marker until startup registration has finished',async t=>{
 const {tx}=prepared(t)
 tx.activate()
 tx.commit()
 let done
 const cleanup=tx.cleanup(new Promise(resolve=>{done=resolve}))
 for(let i=0;i<100&&existsSync(join(tx.work,'previous'));i++)await delay(10)
 assert.ok(existsSync(tx.committed))
 done()
 await cleanup
 assert.ok(!existsSync(tx.committed))
})

test('checking for elevation never starts a build without an explicit selection',async t=>{
 const f=fixture(t),u=f.start()
 u.request({})
 f.finish({data:{elevation:'available'}})
 await settle()
 assert.deepEqual(f.downloads,[])
 u.request({action:'install',selected:['elevation']})
 await settle()
 assert.deepEqual(f.downloads,['elevation'])
 assert.equal(u.request({}).data.elevation,undefined)
})

test('the optional queue preserves individual elevation areas after restarting',async t=>{
 const f=fixture(t),u=f.start()
 u.request({})
 f.finish({data:{elevation:'available'}})
 await settle()
 assert.throws(()=>u.request({action:'install',selected:['elevation'],elevationScope:'XX'}),/area/)
 u.request({action:'install',selected:['elevation'],elevationScope:'AZ'})
 await settle()
 assert.deepEqual(f.downloads,['elevation:AZ'])
 assert.equal(u.request({}).data.elevation,'available')
 const tx=activation.transaction(f.drive)
 mkdirSync(tx.work,{recursive:true})
 writeFileSync(join(tx.work,'optional.json'),'["elevation:CA","elevation:XX"]')
 f.start().request({})
 await settle()
 assert.deepEqual(f.downloads,['elevation:AZ','elevation:CA'])
})
