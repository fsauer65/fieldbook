/* Verify through the same local HTTP service used by the desktop window.
   Usage: node scripts/check-addresses.mjs /Volumes/Fieldbook/Fieldbook.app */
import {DatabaseSync} from 'node:sqlite'
import {spawn} from 'node:child_process'
import {once} from 'node:events'
import {join,resolve,dirname} from 'node:path'
import {existsSync,readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
const app=process.argv[2]&&resolve(process.argv[2])
const core=app?join(app,'Contents/Resources/app/core'):process.cwd()
const root=app?join(dirname(app),'Archives'):resolve(process.env.FIELD_ARCHIVES||'runtime/archives')
const server=spawn(app?join(core,'node'):process.execPath,['server.js'],{cwd:core,env:{...process.env,FIELD_ARCHIVES:root,PORT:'0'},stdio:['ignore','pipe','inherit']})
const abort=AbortSignal.timeout(90000)
try{
 const [data]=await Promise.race([once(server.stdout,'data',{signal:abort}),once(server,'exit',{signal:abort}).then(()=>{throw Error('Server failed to start')})])
 const origin=data.toString().trim()
 assert.match(origin,/^http:\/\/127\.0\.0\.1:\d+$/)
 async function call(path,body){
  const response=await fetch(origin+path,{method:'POST',body:JSON.stringify(body),headers:{Origin:origin,'Content-Type':'application/json'},signal:abort})
  const result=await response.json()
  assert.ok(response.ok,result.error)
  return result
 }
 // Sample each jurisdiction through the packaged HTTP API. Some have
 // Census ranges but no usable records in the current DOT release.
 const folder=join(root,'US')
 const coverage=JSON.parse(readFileSync(join(folder,'coverage.json')))
 assert.equal(Object.keys(coverage.states).length,51)
 for(const [state,counts] of Object.entries(coverage.states)){
  assert.match(state,/^[A-Z]{2}$/)
  const points=counts.points>0
  const db=new DatabaseSync(join(folder,(points?'points-':'')+state+'.sqlite'),{readOnly:true})
  let samples
  try{
   const query=points?'select num,street,zip,lat,lon from points':'select a as num,street,zip from ranges'
   samples=db.prepare(query+" where length(zip)=5 and num>0 and length(street)>4 limit 80").all()
  }finally{db.close()}
  let found=false
  for(const r of samples){
   const q=[r.num,r.street,state,r.zip].join(' ')
   const results=await call('/places',{q})
   found=results.some(p=>p.state===state&&p.zip===r.zip&&p.kind==='address'&&
    (points?p.source==='USDOT NAD'&&p.lat===r.lat&&p.lon===r.lon:p.source==='Census TIGER/Line'))
   if(found)break
  }
  assert.ok(found,'No matching address from the national index for '+state)
 }
 console.log('Verified national address lookup in all 50 states and DC')
 const invalid=await call('/places',{q:'350 Fifth Avenue, New York, MA 10118'})
 assert.equal(invalid.length,0)
 for(const q of ['350 Fifth Avenue New York NY 10118','1600 Pennsylvania Ave NW Washington DC 20500']){
  const [r]=await call('/places',{q})
  assert.equal(r.kind,'address')
  console.log(q,'=>',r.name,r.source)
 }
 const region=[join(root,'Maps/region.json'),join(root,'Data/region.json'),join(core,'runtime/region.json')].find(existsSync)
 const example=region&&JSON.parse(readFileSync(region)).example
 if(example?.length===2){
  const route=await call('/trip',{points:example,mode:'auto'})
  assert.ok(route.km>0&&route.steps.length&&route.snaps.every(Number.isFinite))
  console.log('Example route',route.km,'km, endpoint snap',route.snaps.at(-1),'m')
 }
}finally{server.kill()}
