/* Verify through the same local HTTP service used by the desktop window.
   Usage: node scripts/check-addresses.mjs /Volumes/Fieldbook/Fieldbook.app */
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
 let point
 for(const q of ['300 North Broadway, Clarkdale, AZ 86324','300 N Broadway Clarkdale Arizona 86324','300 N Brodway 86324']){
  const [r]=await call('/places',{q})
  assert.ok(r?.sources?.includes('USDOT NAD'),q)
  assert.ok(Math.abs(r.lat-34.77601755)<.0001&&Math.abs(r.lon+112.05673478)<.0001)
  if(existsSync(join(root,'US','detail-AZ.sqlite'))&&r.kind==='address'){
   assert.ok(r.sources.some(s=>s.startsWith('AZ 911')))
   assert.ok(r.sources.includes('USDOT NAD'))
  }
  console.log(q,'=>',r.name,r.source,r.lat,r.lon)
  point=[r.lat,r.lon]
 }
 for(const [st,q] of [['AZ','200 W Washington St, Phoenix, AZ'],['UT','451 S State St, Salt Lake City, UT 84111'],['NM','1 Civic Plaza NW, Albuquerque, NM 87102']]){
  if(!existsSync(join(root,'US','detail-'+st+'.sqlite')))continue
  const [r]=await call('/places',{q})
  assert.ok(r?.source.startsWith(st+' ')&&r.sources.includes('USDOT NAD'),q)
  console.log(q,'=>',r.name,r.source)
 }
 const invalid=await call('/places',{q:'300 North Broadway, Clarkdale, UT 86324'})
 assert.equal(invalid.length,0)
 for(const q of ['350 Fifth Avenue New York NY 10118','1600 Pennsylvania Ave NW Washington DC 20500']){
  const [r]=await call('/places',{q})
  assert.equal(r.kind,'address')
  console.log(q,'=>',r.name,r.source)
 }
 const region=[join(root,'Maps/region.json'),join(root,'Data/region.json'),join(core,'runtime/region.json')].find(existsSync)
 if(region&&JSON.parse(readFileSync(region)).states.includes('AZ')){
  const route=await call('/trip',{points:[[34.77165,-112.05419],point],mode:'auto'})
  assert.ok(route.km>0&&route.snaps.at(-1)<100&&route.steps.length)
  console.log('Clarkdale route',route.km,'km, endpoint snap',route.snaps.at(-1),'m')
 }
}finally{server.kill()}
