import {test} from 'node:test'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {mkdtempSync,mkdirSync,renameSync,writeFileSync,rmSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {incrementalMaps} from '../regional.js'

test('state display switches on readiness and retains neighboring regional coverage',t=>{
 const root=mkdtempSync(join(tmpdir(),'state-display-'))
 const build=join(root,'Maps.building'),dir=join(build,'AZ')
 mkdirSync(dir,{recursive:true})
 const box=[-112,33,-111.99,33.01],next=[-111.99,33,-111.98,33.01]
 const regional={states:['AZ','NM'],boxes:[box,next]}
 const old=[0,'old',[[0,0],[1,1]]]
 const base={draw:()=>({roads:[old],labels:[],limited:false}),places:()=>['regional'],close(){}}
 let clock=1
 const view=incrementalMaps(base,root,regional,()=>clock)
 t.after(()=>{view.close();rmSync(root,{recursive:true,force:true})})
 const names=(bounds=[-112,33,-111.995,33.01])=>view.draw({box:bounds}).roads.map(r=>r[1])
 writeFileSync(join(dir,'region.json'),JSON.stringify({states:['AZ'],boxes:[box]}))
 const db=new DatabaseSync(join(dir,'map.sqlite'))
 db.exec(`create table bounds(id,minX,minY,maxX,maxY);
 create table roads(id,level,name,path);
 create table places(name,lat,lon,level);
 insert into bounds values(1,-112,33,-111.99,33.01);
 insert into roads values(1,0,'ramp','[[-112,33],[-111.99,33.01]]')`)
 db.close()
 new DatabaseSync(join(dir,'overview.sqlite')).close()
 assert.deepEqual(names(),['old'])
 writeFileSync(join(dir,'ready'),'')
 clock+=4000
 assert.deepEqual(names(),['ramp'])
 assert.deepEqual(names([-112,33,-111.98,33.01]),['ramp','old'])
 assert.deepEqual(view.places('example'),['regional'])
 writeFileSync(join(build,'ready'),'')
 renameSync(build,join(root,'Maps'))
 clock+=4000
 assert.deepEqual(names(),['ramp'])
 rmSync(join(root,'Maps/AZ/map.sqlite'))
 clock+=4000
 assert.deepEqual(names(),['old'])
 writeFileSync(join(root,'Maps/AZ/map.sqlite'),'damaged')
 clock+=4000
 assert.deepEqual(names(),['old'])
})

test('detailed map packs return lane and ramp tags and only visible park and water polygons',t=>{
 const root=mkdtempSync(join(tmpdir(),'map-features-'))
 const dir=join(root,'Maps.building','AZ')
 mkdirSync(dir,{recursive:true})
 writeFileSync(join(dir,'region.json'),JSON.stringify({states:['AZ'],boxes:[[-113,32,-111,34]]}))
 writeFileSync(join(dir,'ready'),'')
 const db=new DatabaseSync(join(dir,'map.sqlite'))
 db.exec(`create table bounds(id,minX,minY,maxX,maxY);
 create table roads(id,level,name,path,lanes,kind);
 create table places(name,lat,lon,level);
 create table area_bounds(id,minX,minY,maxX,maxY);
 create table areas(id,kind,rings);
 insert into bounds values(1,-112,33,-111.99,33.01);
 insert into roads values(1,0,'Exit','[[-112,33],[-111.99,33.01]]',2,'ramp');
 insert into area_bounds values(1,-112,33,-111.99,33.01),(2,-112,33,-111.99,33.01),(3,-111.5,33,-111.4,33.01);
 insert into areas values(1,'water','[]'),(2,'park','[]'),(3,'park','[]')`)
 db.close()
 new DatabaseSync(join(dir,'overview.sqlite')).close()
 const view=incrementalMaps(null,root,null,()=>5000)
 t.after(()=>{view.close();rmSync(root,{recursive:true,force:true})})
 const result=view.draw({box:[-112,33,-111.99,33.01]})
 assert.deepEqual(result.roads[0].slice(4),[2,'ramp'])
 assert.deepEqual(result.areas.map(([kind])=>kind),['park','water'])
})

test('expanded map packs return building geometry, optional landmarks and road styling',t=>{
 const root=mkdtempSync(join(tmpdir(),'map-details-'))
 const dir=join(root,'Maps.building','AZ')
 mkdirSync(dir,{recursive:true})
 writeFileSync(join(dir,'region.json'),JSON.stringify({states:['AZ'],boxes:[[-113,32,-111,34]]}))
 writeFileSync(join(dir,'ready'),'')
 const db=new DatabaseSync(join(dir,'map.sqlite'))
 db.exec(`create table bounds(id,minX,minY,maxX,maxY);
 create table roads(id,level,name,path,lanes,kind,style);
 create table places(name,lat,lon,level);
 create table area_bounds(id,minX,minY,maxX,maxY);
 create table areas(id,kind,rings);
 create table feature_bounds(id,minX,minY,maxX,maxY);
 create table features(id,kind,name,path);
 create table building_bounds(id,minX,minY,maxX,maxY);
 create table buildings(id,rings);
 insert into bounds values(1,-112,33,-111.99,33.01);
 insert into roads values(1,1,'Main','[[-112,33],[-111.99,33.01]]',2,null,'{"bridge":1}');
 insert into feature_bounds select * from bounds;
 insert into features values(1,'obstacles','Gate','[[-112,33]]');
 insert into building_bounds select * from bounds;
 insert into buildings values(1,'[[[-112,33],[-111.99,33],[-112,33.01],[-112,33]]]')`)
 db.close()
 new DatabaseSync(join(dir,'overview.sqlite')).close()
 const view=incrementalMaps(null,root,null,()=>5000)
 t.after(()=>{view.close();rmSync(root,{recursive:true,force:true})})
 const data=view.draw({box:[-112,33,-111.99,33.01]})
 assert.deepEqual(data.features,[['obstacles','Gate',[[-112,33]]]])
 assert.equal(data.areas[0][0],'building')
 assert.equal(data.roads[0][6].bridge,1)
 assert.equal(view.draw({box:[-112,33,-111.96,33.04]}).areas.length,0)
})
