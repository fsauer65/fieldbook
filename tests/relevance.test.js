import test from 'node:test'
import assert from 'node:assert/strict'
import {analyze,select,excerpt,expressions} from '../relevance.js'
const rows=(...bodies)=>bodies.map(body=>({title:'Manual',body}))
test('prefer nearby topic terms and retain distinct parts of a request',()=>{
 const plan=analyze('i have a deep cut, show me how to treat and what medications to use')
 const inputs=rows('Take a deep breath. '+ 'filler '.repeat(24)+'Cut a tube for treatment.', 'Medication records','Deep wound treatment','Antibiotics and deep wounds')
 assert.deepEqual(select(inputs,plan),inputs.slice(2))
 assert.ok(expressions(plan).includes('"deep cut"'))
})
test('water handling spans multiple questions and avoids unrelated supplies',()=>{
 const plan=analyze('How should I purify and store water?')
 const inputs=rows('Battery storage','safe water storage','water disinfection','water storage')
 assert.deepEqual(select(inputs,plan,2),inputs.slice(1,3))
})
test('do not match the action alone or substrings',()=>{
 const plan=analyze('repair a leaking roof')
 assert.deepEqual(select(rows('DNA repair','waterproof adhesive','repair leaking batteries'),plan),[])
})
test('use context near the relevant text late in a document',()=>{
 const [hit]=rows('Introduction '.repeat(120)+'Food preservation and storage.')
 assert.match(excerpt(hit,analyze('how should I store food')),/Food preservation/)
})
import {orphanWarning,subqueries} from '../relevance.js'
test('avoid reading a prohibited list item as a positive instruction',()=>{
 assert.ok(orphanWarning('Do not— • One item', '31 • Another item'))
 assert.ok(!orphanWarning('Supplies:', '31 • Another item'))
})
test('generate additional embeddings for different parts without a topic-specific rule',()=>{
 assert.deepEqual(subqueries(analyze('purify and store water')),['water purify','water store'])
 assert.deepEqual(subqueries(analyze('how to navigate by stars and calculate magnetic declination')),['navigate by stars','calculate magnetic declination'])
})
import {withContext} from '../relevance.js'
test('recover a warning even if a model window starts in the middle of a list',()=>{
 const hit={heading:'Safety',body:'Safety — • remove the cover'}
 const whole='Safety Do not— • touch wires • remove the cover'
 const restored=withContext(hit,whole)
 assert.match(restored.body,/Do not—/)
 assert.doesNotMatch(excerpt(restored,analyze('remove cover'),18),/remove the cover/)
})
