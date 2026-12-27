import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {DatabaseSync} from 'node:sqlite'
import {values,ranking,matching} from '../public/world-data.js'
import {factbook} from '../factbook.js'
const sample=[
 {id:'us',name:'United States',capital:'Washington',series:{population:{2023:100,2024:103},energy:{2023:-9}}},
 {id:'ca',name:'Canada',capital:'Ottawa',series:{population:{2023:12},energy:{2024:0}}},
 {id:'cs',name:'Costa Rica',capital:'San José',series:{}},
 {id:'xx',name:'World',series:{population:{2023:112}}}
]
test('country comparison uses common years and distinguishes zero from missing',()=>{
 assert.deepEqual(values(sample.slice(0,2),'population').map(r=>r.value),[100,12])
 assert.deepEqual(values(sample,'energy').map(r=>r.label),['-9% (2023)','0% (2024)','—','—'])
 assert.equal(matching(sample,'san jose')[0].id,'cs')
})
test('ranking uses a single year and omits world aggregates',()=>{
 assert.deepEqual(ranking(sample,'population').rows.map(r=>r.id),['us','ca'])
 assert.deepEqual(ranking(sample,'population','2023',true).rows.map(r=>r.id),['ca','us'])
})
test('Ask resolves country names and directs narrative questions to their sources',async t=>{
 const root=mkdtempSync(join(tmpdir(),'world-test-'))
 t.after(()=>rmSync(root,{recursive:true,force:true}))
 const db=new DatabaseSync(join(root,'Factbook.sqlite'))
 db.exec('CREATE TABLE profiles(id TEXT,info TEXT,sections TEXT)')
 for(const p of sample)db.prepare('INSERT INTO profiles VALUES(?,?,?)').run(p.id,JSON.stringify(p),JSON.stringify({Geography:{'Natural hazards':'Floods'}}))
 db.close()
 const ask=q=>factbook({action:'question',q},root)
 assert.equal((await ask('Compare Canada and the United States')).results.length,2)
 assert.equal((await ask('What natural hazards affect Costa Rica?')).results[0].body,'Floods')
 assert.deepEqual(await ask('How do I get directions to Canada?'),{})
 assert.deepEqual(await ask('What is the population density of Canada?'),{})
})

import {countryBounds,mapPoint} from '../public/world-data.js'
test('map focus keeps nearby islands but excludes remote outliers',()=>{
 assert.deepEqual(countryBounds('M0,0 1,1ZM530,20 540,30ZM543,20 544,21Z'),[530,20,544,30])
 assert.deepEqual(mapPoint('12 30 S, 96 50 E'),[830.5,307.5])
 assert.equal(mapPoint(''),undefined)
})
