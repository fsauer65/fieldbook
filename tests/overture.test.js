import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,mkdirSync,rmSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {DatabaseSync} from 'node:sqlite'
import {overture} from '../overture.js'
import {businessResults,matchWaypoint} from '../business.js'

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
