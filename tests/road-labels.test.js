import {test} from 'node:test'
import assert from 'node:assert/strict'
import {combined,numberedWays} from '../road-labels.js'

test('numbered roads keep the reference and a distinct local name',()=>{
 assert.equal(combined('US 50',['US 50','Main Street']),'Main Street (US 50)')
 assert.equal(combined('SR 584',['SR-584']),'SR 584')
 assert.equal(combined('I 70 BUS;US 40',['Colfax Avenue','US 40']),'Colfax Avenue (I 70 BUS / US 40)')
 assert.equal(combined('CR 667',[]),'CR 667')
})
test('only look up references with way IDs',()=>{
 const ref=[2,'FL 50',[],55]
 assert.deepEqual(numberedWays([ref,[1,'Tampa Road (SR 584)',[],44],[4,'56th Street',[],66],[2,'US 60',[]]]),[ref])
})
