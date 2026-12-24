import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync,existsSync} from 'node:fs'
import {coverage,fuse,retrieve,article} from '../archives.js'
import {collections} from '../collections.js'
import {maps,plan} from '../regional.js'

test('two independent rankings promote agreement and retain different passages',()=>{
 const a={doc:'0:2',para:3},b={doc:'1:2',para:5},c={doc:'0:2',para:4}
 const hits=fuse([a,b],[c,b])
 assert.equal(hits[0].match,'Keyword + semantic')
 assert.equal(hits[0].doc,b.doc)
 assert.equal(hits.length,3)
 assert.equal(fuse([a],[])[0].match,'Keyword')
})
test('app omits build controls and the old map',()=>{
 const html=readFileSync('public/index.html','utf8')
 assert.doesNotMatch(html,/data-tab="map"|Index coverage|Street demo/)
 assert.match(html,/data-tab="atlas"/)
})
test('configured region supplies a routed example',{skip:!existsSync('runtime/region.json')},async()=>{
 const region=JSON.parse(readFileSync('runtime/region.json'))
 assert.deepEqual(region.states,JSON.parse(readFileSync('fieldbook.json')).detailedMaps.map(s=>s.trim().toUpperCase()))
 assert.ok(region.boxes.length===region.states.length&&region.span>0)
 if(region.states.length===1&&region.states[0]==='RI'){
  assert.ok(maps().places('Providence').length)
  const result=await plan({points:region.example,mode:'auto'})
  assert.ok(result.km>1)
 }
})
test('semantic hits resolve to original passages',{skip:!coverage().some(s=>s.name.includes('knots')&&s.count)},async()=>{
 const lib=collections()
 const answer=await retrieve('bowline knot',lib)
 assert.match(answer.mode,/Hybrid/)
 const result=answer.hits.find(h=>h.match!=='Keyword'&&typeof h.doc==='string')
 assert.ok(result)
 assert.equal(lib.document(result.doc).body[result.para],result.body)
})

test('summary index resolves back to the original Wikipedia article',{skip:!coverage().some(s=>s.name.startsWith('wikipedia_en_100')&&s.count)},async()=>{
 const result=await retrieve('African Americans',{search:()=>[],resolveVector:h=>h.collection?null:h})
 const h=result.hits.find(h=>Array.isArray(h.doc)&&h.match.includes('emantic')&&h.doc[0].startsWith('wikipedia_'))
 assert.ok(h)
 const d=await article(h.doc)
 assert.equal(d.title,h.title)
 assert.ok(d.summary.length>40)
})
