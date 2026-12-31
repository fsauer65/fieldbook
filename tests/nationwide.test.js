import {test} from 'node:test'
import assert from 'node:assert/strict'
import {tmpdir} from 'node:os'
import {existsSync,mkdtempSync,rmSync} from 'node:fs'
import {join} from 'node:path'
import {DatabaseSync} from 'node:sqlite'
import {similar,interpolate,nationwide} from '../nationwide.js'
import {matchesSample} from '../scripts/address-match.mjs'
import {geocoder} from '../geocode.js'
const dir=join(process.env.FIELD_ARCHIVES||'runtime/archives','US')
const available=existsSync(join(dir,'places.sqlite'))
const offline={skip:!available&&'Missing US/places.sqlite'}
const us=available?nationwide(dir):null
test('one edit and transposed letters, no fuzzy street numbers',()=>{
 assert.ok(similar('broadway','brodway')&&similar('broadway','braodway'))
 assert.ok(!similar('broadway','braway')&&!similar('12th','13th'))
})
test('TIGER distance interpolation follows vertices in either direction',()=>{
 const shape=Buffer.from(new Float64Array([0,0, .001,0, .001,.003]).buffer)
 for(const [a,b,n] of [[100,200,125],[200,100,175]]){
  const [lat,lon]=interpolate(shape,a,b,n)
  assert.ok(Math.abs(lat)<1e-7&&Math.abs(lon-.001)<1e-7)
 }
})
test('Clarkdale recorded point and alternate spelling',offline,()=>{
 const geo=geocoder()
 for(const q of ['300 North Broadway, Clarkdale, AZ 86324','300 N Broadway St Clarkdale AZ','300 Broadway 86324','300 North Broadway in Clarkdale, AZ 86324','300 N Broadway Clarkdale Arizona 86324-1234','300 N Brodway, Clarkdale AZ','300 N Broadway, Clakdale, AZ']){
  const r=geo.search(q)[0]
  assert.ok(r?.sources?.includes('USDOT NAD'),q)
  assert.ok(Math.abs(r.lat-34.77601755)<.0001&&Math.abs(r.lon+112.05673478)<.0001)
 }
 assert.match(geo.search('300 N Brodway 86324')[0].name,/Similar spelling/)
 assert.equal(geo.search('300 North Broadway, Clarkdale, UT 86324').length,0)
 assert.equal(geo.search('86324')[0].kind,'zip')
 assert.ok(!geo.search('300 S Broadway, Clarkdale, AZ 86324').some(r=>r.label?.includes('N BROADWAY')))
})
test('all 50 states and DC can find a numbered address using an indexed ZIP',offline,()=>{
 const db=new DatabaseSync(join(dir,'places.sqlite'),{readOnly:true})
 const states=db.prepare('select state from states').all()
 assert.equal(states.length,51)
 for(const {state} of states){
  const file=new DatabaseSync(join(dir,state+'.sqlite'),{readOnly:true})
  const rows=file.prepare("select zip,a,street from ranges where length(zip)=5 and a>0 and length(street)>4 limit 80").all()
  file.close()
  const hit=rows.some(r=>us.search(r.a+' '+r.street+' '+state+' '+r.zip).some(m=>m.state===state&&m.zip===r.zip&&Number.isFinite(m.lon)&&Number.isFinite(m.lat)))
  assert.ok(hit,state)
 }
 db.close()
})
test('geocoder handles US city and ZIP lookups outside detailed maps',offline,()=>{
 for(const query of ['350 Fifth Avenue New York NY 10118','1600 Pennsylvania Ave NW, Washington, DC 20500']){
  const r=us.search(query)[0]
  assert.ok(r&&['Address point','Estimated street location'].includes(r.accuracy),query)
 }
})
test('USDA retailer search uses the ZIP and returns a named business',{skip:!existsSync(join(dir,'stores.sqlite'))&&'Missing US/stores.sqlite'},()=>{
 const db=new DatabaseSync(join(dir,'stores.sqlite'),{readOnly:true})
 const sample=db.prepare("select k,zip from stores where length(k)>7 and zip='86324' limit 1").get()||db.prepare('select k,zip from stores where length(k)>7 limit 1').get()
 const rows=us.search(sample.k+' '+sample.zip)
 assert.ok(rows.some(r=>r.kind==='retailer'&&r.zip===sample.zip))
 db.close()
})
test('TIGER numeric range and parity reject a false house number',offline,()=>{
 const db=new DatabaseSync(join(dir,'AZ.sqlite'),{readOnly:true})
 const rows=db.prepare("select a,b,parity,street from ranges where zip='86324' and street='N Broadway'").all()
 assert.ok(rows.some(r=>r.a===300&&r.b===662&&r.parity==='E'))
 db.close()
 assert.ok(!us.search('99999 N Broadway 86324').some(r=>r.source==='Census TIGER/Line'))
})
test('DOT address points are queried independently of Census interpolation',{skip:!existsSync(join(dir,'points-MA.sqlite'))&&'Missing US/points-MA.sqlite'},()=>{
 const db=new DatabaseSync(join(dir,'points-MA.sqlite'),{readOnly:true})
 const rows=db.prepare("select * from points where num>0 and length(street)>4 limit 100").all()
 db.close()
 const match=rows.some(r=>us.search(r.num+' '+r.street+' MA '+r.zip).some(hit=>hit.source==='USDOT NAD'&&hit.lat===r.lat&&hit.lon===r.lon))
 assert.ok(match)
})
import {reconcile} from '../nationwide.js'
test('retain displaced points and combine nearby compatible records',()=>{
 const p={label:'300 N Broadway St',region:'AZ',zip:'86324',name:'Clarkdale',source:'Statewide',accuracy:'Address point',lat:34.776,lon:-112.056,score:0}
 const federal={...p,score:0.2,source:'USDOT NAD',label:'300 North Broadway Street'}
 const near=reconcile([{...federal,lat:34.7761},p])
 assert.deepEqual(near[0].sources,[p.source,federal.source])
 assert.equal(near.length,1)
 const far=reconcile([{...federal,lat:34.779},p])
 assert.equal(far.length,2)
 assert.ok(far.every(r=>r.conflictMeters>300))
 assert.equal(reconcile([p,{...federal,label:'300 S Broadway St'}]).length,2)
})

test('retired supplemental files cannot change national results',t=>{
 const root=mkdtempSync(join(tmpdir(),'fieldbook-addresses-'))
 t.after(()=>rmSync(root,{recursive:true,force:true}))
 function create(name,sql){
  const db=new DatabaseSync(join(root,name+'.sqlite'))
  try{db.exec(sql)}finally{db.close()}
 }
 create('places',`create table states(state,name);
  insert into states values ('OR','oregon');
  create table zip(zip,k,city,state);
  insert into zip values ('97201','portland','Portland','OR')`)
 create('points-OR',`create table points(zip,num,street,lat,lon);
  insert into points values ('97201',123,'Main St',45.5,-122.7)`)
 create('detail-OR',`create table points(zip,num,street,lat,lon);
  insert into points values ('97201',123,'Main St',45.6,-122.8)`)
 const index=nationwide(root)
 try{
  const hits=index.search('123 Main St OR 97201')
  assert.deepEqual(hits.map(r=>[r.source,r.lat,r.lon]),[['USDOT NAD',45.5,-122.7]])
 }finally{index.close()}
})

test('national validation accepts corroborated local points only for the same nearby address',()=>{
 const r={num:304,street:'EAST Street',zip:'88026',lat:32.780098,lon:-108.149529}
 const source='NM 911 · Grant'
 const hit={label:'304 EAST ST',state:'NM',zip:r.zip,kind:'address',accuracy:'Address point',
  lat:32.780093,lon:-108.149519,source,sources:[source,'USDOT NAD']}
 const valid=changes=>matchesSample({...hit,...changes},r,'NM',true)
 assert.ok(valid({}))
 assert.ok(valid({source:'USDOT NAD',sources:['USDOT NAD'],lat:r.lat,lon:r.lon}))
 for(const changes of [{label:'306 EAST ST'},{label:'304 WEST ST'},{lat:32.79},
  {sources:[source]},{sources:undefined},{state:'AZ'},{zip:'88027'},{accuracy:'Estimated street location'}]){
  assert.ok(!valid(changes))
 }
})

test('nationwide street prefixes work without a city and respect explicit states',async t=>{
 const {mkdirSync,writeFileSync}=await import('node:fs')
 const {execFileSync}=await import('node:child_process')
 const root=mkdtempSync(join(tmpdir(),'fieldbook-prefix-'))
 t.after(()=>rmSync(root,{recursive:true,force:true}))
 mkdirSync(join(root,'Maps','WA'),{recursive:true})
 mkdirSync(join(root,'US'))
 writeFileSync(join(root,'Maps','ready'),'ready')
 writeFileSync(join(root,'Maps','region.json'),JSON.stringify({nationwide:true,states:['OR','WA']}))
 const places=new DatabaseSync(join(root,'US','places.sqlite'))
 places.exec(`create table states(state,name);
 insert into states values ('OR','oregon'),('WA','washington');
 create table zip(zip,k,city,state);
 insert into zip values ('97201','portland','Portland','OR'),('98101','seattle','Seattle','WA')`)
 places.close()
 const db=new DatabaseSync(join(root,'Maps','WA','addresses.sqlite'))
 db.exec(`create table points(label,city,state,kind,lat,lon);
 create table aliases(k,id);
 create table nearby(id,a,b,c,d);
 insert into points values ('123 East Portland Street','Seattle','WA','address',47,-122);
 insert into aliases values ('123 e portland st',1),('123 portland st',1)`)
 db.close()
 // Load the map configuration in a separate process, independent of installed data.
 execFileSync(process.execPath,['--input-type=module','-e',`
  import {geocoder} from './geocode.js'
  import assert from 'node:assert/strict'
  const geo=geocoder()
  for(const q of ['123 E Portland','123 Portland','123 E Port','123 E Protland','123 E Portland str Seattle WA']){
   assert.equal(geo.search(q)[0]?.label,'123 East Portland Street',q)
  }
  for(const q of ['123 E Portland St OR','124 E Portland','124 E Protland','123 W Protland','123 E Portland St WA 97201']){
   assert.deepEqual(geo.search(q),[],q)
  }
 `],{env:{...process.env,FIELD_ARCHIVES:root}})
})

test('retailer and regional landmark searches include nearby branches beyond the old limits',t=>{
 const root=mkdtempSync(join(tmpdir(),'retail-distance-'))
 t.after(()=>rmSync(root,{recursive:true,force:true}))
 function create(name,sql){
  const db=new DatabaseSync(join(root,name+'.sqlite'))
  try{db.exec(sql)}finally{db.close()}
 }
 create('places',`create table states(state,name);create table zip(zip,k,city,state);
  create table places(k,name,state,lat,lon,kind)`)
 create('stores',`create table stores(k,name,address,city,state,zip,lat,lon);
  with recursive seq(i) as (select 1 union all select i+1 from seq where i<30)
  insert into stores select 'market','Market',i||' Main St','Town','AZ','85032',33+i*.01,-112 from seq`)
 create('local',`create table aliases(k,id);create table nearby(id,a,b,c,d);
  create table points(label,city,state,kind,lat,lon);
  with recursive seq(i) as (select 1 union all select i+1 from seq where i<600)
  insert into points select 'Market','Town','AZ','landmark',33+i*.001,-112 from seq;
  insert into aliases select 'market',rowid from points`)
 const usIndex=nationwide(root),local=geocoder(join(root,'local.sqlite'),null)
 try{
  assert.equal(usIndex.search('market',undefined,true,[33.3,-112])[0].address,'30 Main St')
  assert.equal(local.search('market',[],[33.6,-112])[0].rowid,600)
 }finally{usIndex.close();local.close()}
})
