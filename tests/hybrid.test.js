import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync,existsSync} from 'node:fs'
import {coverage,fuse,retrieve,article} from '../archives.js'
import {collections} from '../collections.js'
import {area} from '../data-paths.js'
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
test('active map pack supplies a routed example',{skip:!area&&'No active map pack'},async()=>{
 const region=area
 const requested=JSON.parse(readFileSync('fieldbook.json')).detailedMaps.map(s=>s.trim().toUpperCase())
 const mode=existsSync('runtime/.mode')?readFileSync('runtime/.mode','utf8').trim():'development'
 if(requested.length===1&&requested[0]==='US'){
  if(mode==='full'||region.nationwide){
   assert.equal(new Set(region.states).size,51)
   assert.ok(region.states.includes('DC')&&region.states.includes('AK')&&region.states.includes('HI'))
  }else if(mode==='--smoke')assert.deepEqual(region.states,['RI'])
  else assert.ok(region.states.length&&region.states.every(s=>/^[A-Z]{2}$/.test(s)))
 }else assert.deepEqual(region.states,requested)
 assert.ok(region.boxes.length===region.states.length&&region.span>0)
 if(region.states.length===1&&region.states[0]==='RI'){
  assert.ok(maps().places('Providence').length)
  const result=await plan({points:region.example,mode:'auto'})
  assert.ok(result.km>1)
 }
})
test('semantic hits resolve to original passages',{skip:!coverage().some(s=>s.name.includes('knots')&&s.count)&&'Missing knots semantic index'},async()=>{
 const lib=collections()
 const answer=await retrieve('bowline knot',lib)
 assert.match(answer.mode,/Hybrid/)
 const result=answer.hits.find(h=>h.match!=='Keyword'&&typeof h.doc==='string')
 assert.ok(result)
 const text=lib.document(result.doc).body[result.para]
 const fragment=result.heading&&result.body.startsWith(result.heading+' — ')?result.body.slice(result.heading.length+3):result.body
 assert.ok(text.includes(fragment))
})

test('summary index resolves back to the original Wikipedia article',{skip:!coverage().some(s=>/^wikipedia_en_(100|all)/.test(s.name)&&s.count)&&'Missing Wikipedia summary index'},async()=>{
 const result=await retrieve('African Americans',{search:()=>[],resolveVector:h=>h.collection?null:h})
 const h=result.hits.find(h=>Array.isArray(h.doc)&&h.match.includes('emantic')&&h.doc[0].startsWith('wikipedia_'))
 assert.ok(h)
 const d=await article(h.doc)
 assert.equal(d.title,h.title)
 assert.ok(d.summary.length>40)
})
