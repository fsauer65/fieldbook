import test from 'node:test'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {nationalView} from '../regional.js'

test('wide view includes late states and shares the label budget',()=>{
 const db=new DatabaseSync(':memory:')
 try{
  db.exec(`create table roads(minx,maxx,miny,maxy,level,name,path);
   create table cities(name,region,lat,lon,level);
   insert into cities values('El Paso','TX',31.76,-106.49,0);
   insert into roads values(-106,-105,31,32,0,'I-10','[[-106,31],[-105,32]]');
   insert into roads values(-109,-108,45,46,0,'I-90','[[-109,45],[-108,46]]')`)
  // Simulate an early state exhausting both historical query budgets.
  const query=db.prepare.bind(db)
  const fixture={prepare(sql){
   assert.doesNotMatch(sql,/from roads.*limit/i)
   return query(sql)
  }}
  db.exec(`with recursive x(i) as (select 1 union all select i+1 from x where i<201)
   insert into cities(rowid,name,region,lat,lon,level) select i-202,'Town'||i,'AL',33,-86,0 from x`)
  const view=nationalView(fixture,[-125,25,-67,50])
  assert.deepEqual(view.roads.map(r=>r[1]),['I-10','I-90'])
  assert.equal(view.limited,false)
  assert.ok(view.labels.some(r=>r.name==='El Paso'))
  assert.equal(nationalView(db,[-110,43,-107,47]).roads.length,1)
 }finally{db.close()}
})
