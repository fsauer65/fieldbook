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
