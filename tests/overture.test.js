import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,mkdirSync,rmSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {DatabaseSync} from 'node:sqlite'
import {overture} from '../overture.js'
import {mapDestination,businessResults,matchWaypoint,placeMatches,placeSuggestions} from '../business.js'

function pilot(t){
 const root=mkdtempSync(join(tmpdir(),'overture-'))
 t.after(()=>rmSync(root,{force:true,recursive:true}))
 assert.equal(overture(root),undefined)
 mkdirSync(join(root,'Overture'))
 const db=new DatabaseSync(join(root,'Overture','AZ.sqlite'))
 db.exec(`create table metadata(version);
 insert into metadata values(1);
 create table point(sid,num,lat,lon);
 create table street(street,city,zip,k);
 insert into street values('West Pine Street','Phoenix','85027','w pine st');
 insert into point values(1,'10',33682000,-112080100);
 create table place(name,address,city,zip,category,lat,lon,k,addr,cell);
 insert into place values('Station','501 W Deer Valley Rd','Phoenix','85027','automotive_service',33682000,-112080100,'station','501 w deer valley rd',336788791);
 insert into place values('Cafe','10 W Pine St','Phoenix','85027','coffee_shop',33682000,-112080100,'cafe','10 w pine st',336788791);
 insert into place values('Pizza','10 W Pine St','Phoenix','85027','restaurant',33682000,-112080100,'pizza','10 w pine st',336788791);`)
 db.close()
 const extra=overture(root)
 t.after(()=>extra.close())
 return extra
}

test('map markers match business aliases and retain separate addresses and departments',t=>{
 const extra=pilot(t),box=[-112.081,33.681,-112.079,33.683]
 const pin={name:'Cafe Coffee Company',osm:'n1',lat:33.682,lon:-112.0805,type:'coffee',state:'AZ'}
 const markers=[{...pin}]
 extra.markers(box,['coffee'],markers)
 assert.equal(markers.length,1)
 assert.equal(markers[0].name,pin.name)
 assert.equal(markers[0].osm,pin.osm)
 assert.equal(markers[0].lon,pin.lon)
 assert.equal(markers[0].address,'10 W Pine St')
 for(const other of [{name:'Cafe',address:'12 W Pine St'},{name:'Cafe Pharmacy'},{type:'food'}]){
  const separate=[{...pin,...other}]
  extra.markers(box,['coffee'],separate)
  assert.equal(separate.length,2)
 }
 const raw=[]
 extra.markers(box,['coffee'],raw)
 assert.equal(raw[0].name,'Cafe')
 assert.equal(raw[0].lon,-112.0801)
})

test('optional place index matches street aliases and retains the original address result',t=>{
 const extra=pilot(t),existing=[{kind:'address',label:'501 West Deer Valley Road',lat:33.683,lon:-112.081}]
 const q={street:'501 West Deer Valley Road',city:'Phoenix',zip:'85027'}
 const results=businessResults(extra.search(q,null,existing))
 assert.equal(results[0].business,'Station')
 assert.equal(results[0].source,'Overture')
 assert.equal(results[1],existing[0])
 for(const mismatch of [{zip:'85021'},{state:'UT'},{city:'Tucson'},{street:'50 West Deer Valley Road'}]){
  assert.deepEqual(extra.search({...q,...mismatch},null,existing),existing)
 }
 assert.equal(extra.search({street:'Station'},null,[])[0].business,'Station')
})
test('shared address, building lookup and overlay filters avoid picking an arbitrary tenant',t=>{
 const extra=pilot(t),box=[-112.081,33.681,-112.079,33.683]
 const rows=extra.search({street:'10 W Pine St'},null,[])
 assert.equal(rows[0].label,'10 West Pine Street')
 assert.equal(rows.length,3)
 assert.equal(extra.buildings(box)[0].label,rows[0].label)
 const markers=[]
 extra.markers(box,['coffee'],markers)
 extra.markers(box,['coffee'],markers)
 assert.deepEqual(markers.map(r=>r.name),['Cafe'])
 const p=[33.682,-112.0801]
 assert.equal(matchWaypoint(p,extra.landmarks(p)),undefined)
})

import {execFileSync} from 'node:child_process'
import {groceryStores} from '../business.js'

test('Arizona build joins independent sources without merging tenants or losing branch keys',t=>{
 const root=mkdtempSync(join(tmpdir(),'unified-'))
 t.after(()=>rmSync(root,{force:true,recursive:true}))
 for(const dir of ['Businesses','US','Overture'])mkdirSync(join(root,dir))
 function create(file,sql){
  const db=new DatabaseSync(join(root,file))
  db.exec(sql)
  db.close()
 }
 create('pilot.sqlite',`
  create table metadata(version);insert into metadata values(1);
  create table point(sid,num,lat,lon);
  create table street(street,city,zip,k);
  create table place(id,name,address,city,zip,category,confidence,lat,lon);
  insert into place values
   ('00000000-0000-0000-0000-000000000001','Costco','2450 E Beardsley Rd','Phoenix','85050','wholesaler',98,33671165,-112028580),
   ('00000000-0000-0000-0000-000000000002','ATM Costco','2450 E Beardsley Rd','Phoenix','85050','atm',90,33671165,-112028580);`)
 create('Businesses/AZ.sqlite',`create table business(osm,lat,lon,name,address,city,zip,category,details);
  insert into business values ('w1',33.671388,-112.028833,'Costco','2450 East Beardsley Road','Phoenix','85050','shop=wholesale','{"hours":"Mo-Fr"}'),
   ('w2',33.671388,-112.028833,'Costco','2450 East Beacon Rd','Phoenix','85050','shop=wholesale','{}')`)
 create('US/stores.sqlite',`create table stores(name,address,city,state,zip,lat,lon);
  insert into stores values ('Costco Wholesale 0738','2450 E Beardsley Rd','Phoenix','AZ','85050',33.669586,-112.029710)`)
 execFileSync('python3',['-B','scripts/unify-places.py',join(root,'pilot.sqlite'),root,join(root,'Overture/AZ.sqlite')])
 const extra=overture(root)
 t.after(()=>extra.close())
 const rows=extra.search({street:'2450 East Beardsley Road'},null,[])
 assert.deepEqual(rows.map(r=>r.business).sort(),['ATM Costco','Costco'])
 const store=rows.find(r=>r.business==='Costco')
 assert.equal(store.osm,'w1')
 assert.equal(businessResults([store],{extra},root)[0].info.hours,'Mo-Fr')
 assert.equal(extra.search({street:'2450 E Beacon Rd'},null,[])[0].osm,'w2')
 const markers=[]
 extra.markers([-112.03,33.67,-112.02,33.68],['atm'],markers)
 assert.deepEqual(markers.map(r=>r.name),['ATM Costco'])
 const branch=groceryStores([33.67,-112.03],5,root,extra).results[0]
 assert.equal(branch.key,groceryStores([33.67,-112.03],5,root).results[0].key)
 assert.equal(branch.osm,store.osm)
})

import {liveDirectory} from '../overture.js'
import {writeFileSync} from 'node:fs'
test('directory reload discovers new states and searches across a state line',t=>{
 const root=mkdtempSync(join(tmpdir(),'states-'))
 t.after(()=>rmSync(root,{force:true,recursive:true}))
 const dir=liveDirectory(root)
 t.after(()=>dir.release())
 const box=[-77.01,38.89,-76.99,38.91]
 assert.deepEqual(dir.landmarks([38.9,-77]),[])
 mkdirSync(join(root,'Maps'))
 mkdirSync(join(root,'Overture'))
 writeFileSync(join(root,'Maps','region.json'),JSON.stringify({states:['DC','MD'],boxes:[[-77.2,38.7,-77,39],[-77,38.8,-76,39.3]]}))
 for(const [state,lon] of [['DC',-77001000],['MD',-76999000]]){
  const db=new DatabaseSync(join(root,'Overture',state+'.sqlite'))
  db.exec(`create table metadata(version); insert into metadata values(1);
   create table place(name,address,city,zip,category,lat,lon,k,addr,cell);
   insert into place values ('Bank ${state}','','','','atm',38900000,${lon},'bank ${state.toLowerCase()}','',${3890*100000+Math.floor(lon/10000)});`)
  db.close()
 }
 dir.reload()
 const rows=[]
 dir.markers(box,['atm'],rows)
 assert.deepEqual(rows.map(r=>r.state).sort(),['DC','MD'])
 assert.deepEqual(dir.search({street:'bank',state:'MD'},[38.9,-77],[]).map(r=>r.business),['Bank MD'])
 assert.equal(dir.search({street:'bank'},[38.9,-77],[]).length,2)
 assert.equal(dir.search({street:'bank'},[33,-112],[]).length,0)
})

test('place search merges nearby branch pins but keeps different branches and departments',t=>{
 const dir=pilot(t)
 const osm={kind:'landmark',source:'OpenStreetMap',label:'Cafe',osm:'n12',state:'AZ',lat:33.68285,lon:-112.0801}
 const results=dir.search({street:'Cafe'},null,[osm])
 assert.equal(results.length,1)
 assert.equal(results[0].osm,osm.osm)
 assert.equal(results[0].address,'10 W Pine St')
 const store={kind:'landmark',business:'Albertsons',address:'18411 North Cave Creek Road',lat:33.65,lon:-112.03,state:'AZ',source:'Overture'}
 const mapped={...store,business:"Albertson’s",address:'18411 N Cave Creek Rd',lat:33.6515,source:'OpenStreetMap',osm:'w123'}
 const rows=businessResults([store,mapped,{...store,business:'Albertsons Pharmacy'},
  {...store,address:'18417 N Cave Creek Rd'},{...store,lat:33.7}],null,tmpdir())
 assert.equal(rows.length,4)
 assert.equal(rows[0].osm,'w123')
 assert.equal(rows[1].business,'Albertsons Pharmacy')
 assert.equal(rows[2].address,'18417 N Cave Creek Rd')
 assert.equal(rows[3].lat,33.7)
 const numbered={...store,source:'USDA',business:'Albertsons 0025',lat:33.6525}
 const suite={...store,address:store.address+' #76'}
 assert.equal(businessResults([numbered,suite]).length,1)
 assert.equal(businessResults([suite,{...store,address:store.address+' Suite 77'}]).length,2)
 const branch={...store,lat:33.65008}
 const department=rows[1]
 const other={...department,address:'18417 N Cave Creek Rd'}
 assert.deepEqual(placeMatches([department,branch,other],'Albertsons'),[branch,other])
 assert.deepEqual(placeMatches([department,branch],'Albertsons Ph'),[department,branch])
 assert.deepEqual(placeMatches([department,branch],'18411 N Cave Creek Rd'),[department,branch])
})

test('business name searches rank the entire prefix before limiting and merging branches',t=>{
 const root=mkdtempSync(join(tmpdir(),'branch-ranking-'))
 t.after(()=>rmSync(root,{force:true,recursive:true}))
 mkdirSync(join(root,'Overture'))
 const db=new DatabaseSync(join(root,'Overture','AZ.sqlite'))
 db.exec(`create table metadata(version);insert into metadata values(2);
  create table place(pid integer primary key,id,name,address,city,zip,category,lat,lon,k,addr);
  create table feature(pid integer primary key,osm,category,details);
  with recursive seq(i) as (select 1 union all select i+1 from seq where i<850)
  insert into place select i,i,'Example Coffee Company',i||' Main St','Phoenix','85032','coffee_shop',33000000+i*300,-112000000,'example','' from seq;
  insert into place values
   (851,851,'Example Coffee Company','42 Park St','Phoenix','85032','coffee_shop',33688000,-112032000,'example',''),
   (852,null,'Example','','','','amenity=cafe',33688010,-112032010,'example',''),
   (853,853,'Example Motors','2 Park St','Phoenix','85032','auto',33688100,-112032000,'example','');
  insert into feature values(852,'n1','amenity=cafe','{}')`)
 db.close()
 const index=overture(root)
 t.after(()=>index.close())
 const origin=[33.6881,-112.032]
 const rows=index.search({street:'Example'},origin,[])
 assert.equal(rows[0].business,'Example Motors')
 assert.equal(rows[1].osm,'n1')
 assert.equal(rows[1].address,'42 Park St')
 assert.equal(rows.filter(r=>r.lat>33.6).length,2)
 assert.equal(index.search({street:'Example Coffee',city:'Phoenix'},origin,[])[0].address,'42 Park St')
 assert.equal(index.search({street:'Example'},[33.0003,-112],[])[0].address,'1 Main St')
})

test('autocomplete ranks local businesses ahead of distant towns and retains explicit town searches',()=>{
 const origin=[33.69,-112.03]
 const cafe={business:'Starbucks',address:'2350 E Deer Valley Dr',lat:33.688,lon:-112.032}
 const towns=[{name:'Starbuck',region:'MN',lat:45.61445,lon:-95.53111},
  {name:'Starbuck',region:'WA',lat:46.51959,lon:-118.12884}]
 const region={places:()=>towns}
 const geo={search:()=>[cafe,...towns.map(t=>({...t,kind:'Town',k:'starbuck'}))]}
 for(const prefix of ['starbu','starbuck']){
  const rows=placeSuggestions(prefix,origin,geo,region)
  assert.equal(rows[0].address,cafe.address)
  assert.deepEqual(rows.slice(1).map(t=>t.region).sort(),['MN','WA'])
 }
 assert.equal(placeSuggestions('Starbuck, MN',origin,geo,region)[0].region,'MN')
 assert.equal(placeSuggestions('Starbuck',[45.61,-95.53],geo,region)[0].region,'MN')
})

test('nearest voice destination requires a local business name, ignores towns and resolves branch duplicates',async()=>{
 const origin=[33,-112]
 const store={business:'Example Coffee',lat:33.01,lon:-112,address:'1 Main St'}
 const rows=[
  {...store,lat:33.04,address:'2 Main St'},
  {...store,business:'Example Coffee Supplies',lat:33.001},
  {kind:'Town',name:'Example Coffee',lat:33.0001,lon:-112},
  {...store,lat:33.011},store
 ]
 const geo={search:()=>rows}
 const resolve=(q,point,nearest)=>mapDestination(q,point,nearest,geo,null,null,async(_,rows)=>rows)
 const nearest=await resolve('example coffee',origin,true)
 assert.deepEqual(nearest.destination,{name:store.business,address:store.address,lat:33.011,lon:store.lon})
 assert.match((await resolve('example coffee',origin,false)).message,/Several/)
 rows.shift()
 assert.deepEqual(await resolve('example coffee',origin,false),nearest)
 assert.match((await resolve('example',origin,true)).message,/No nearby/)
 assert.match((await resolve('example coffee',[34,-112],true)).message,/No nearby/)
})
