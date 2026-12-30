import {test} from 'node:test'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {mkdirSync,mkdtempSync,rmSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {mapPlaces} from '../business.js'

test('place layers combine exact offline categories and respect map bounds and updates',t=>{
 const root=mkdtempSync(join(tmpdir(),'place-layers-'))
 t.after(()=>rmSync(root,{recursive:true,force:true}))
 const area={nationwide:true,states:['AZ'],boxes:[[-115,31,-109,37]]}
 const box=[-112.05,32.95,-111.95,33.05]
 assert.equal(mapPlaces(box,['food'],area,root).partial,true)
 mkdirSync(join(root,'Updates'))
 const db=new DatabaseSync(join(root,'Updates','business-AZ.sqlite'))
 db.exec(`CREATE TABLE poi(name,address,city,state,lat,lon,kind,cell);
 INSERT INTO poi VALUES ('Gas','','','AZ',33,-112,'amenity=fuel brand=Example',3298880),
 ('Cafe','','','AZ',33.01,-112,'amenity=restaurant cuisine=pizza',3298880),
 ('Wrong','','','AZ',33.02,-112,'amenity=fuel_storage',3298880),
 ('Outside','','','AZ',33.09,-112,'amenity=fuel',3298880)`)
 db.close()
 const get=types=>mapPlaces(box,types,area,root).results.map(r=>r.name).sort()
 assert.deepEqual(get(['food','fuel']),['Cafe','Gas'])
 assert.deepEqual(get(['fuel']),['Gas'])
 assert.deepEqual(get([]),[])
 assert.throws(()=>get(['unknown']))
 assert.throws(()=>mapPlaces([-180,-90,180,90],['fuel'],area,root))
})
