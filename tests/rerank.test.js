import {data} from '../data-paths.js'
import {join} from 'node:path'
import {test} from 'node:test'
import {existsSync} from 'node:fs'
import assert from 'node:assert/strict'
import {fuse,diversify,candidates,retrieve} from '../archives.js'
import {score,order,closeReranker} from '../rerank.js'

test('top eight are the old hybrid results, with up to sixteen available to rerank',()=>{
 const examples=Array.from({length:22},(_,i)=>({doc:i,para:0,title:'Test',body:'Passage '+i}))
 const extended=diversify(candidates(examples,[]),16)
 assert.equal(extended.length,16)
 assert.deepEqual(fuse(examples,[]),extended.slice(0,8))
})
test('sorting preserves citations, does not mutate hybrid order, and breaks ties stably',()=>{
 const a={doc:'0:3',page:6},b={doc:['book.zim','a'],para:2}
 const pool=[a,b]
 assert.deepEqual(order(pool,[0,0]),pool)
 assert.equal(order(pool,[0,2],'neural')[0],b)
 assert.equal(pool[0],a)
})
test('local cross encoder loads once, ranks a match higher, and restarts cleanly',
 {skip:!existsSync(join(data,'rerank','model_quantized.onnx'))&&'Missing reranker model_quantized.onnx'},async()=>{
 const a={title:'Maintenance',body:'Changing an oil filter in an engine.'}
 const b={title:'Ropework',body:'The bowline creates a fixed loop in a rope.'}
 const q='Which knot forms a fixed loop?'
 try{
  const first=await score(q,[a,b])
  assert.ok(first.load>0)
  assert.ok(first.scores[1]>first.scores[0])
  const next=await score(q,[b,a])
  assert.equal(next.load,0)
  assert.ok(next.scores[0]>next.scores[1])
  closeReranker()
  assert.ok((await score(q,[a])).load>0)
 }finally{closeReranker()}
})
test('search applies the model, respects the fallback and preserves source references',
 {skip:!existsSync(join(data,'rerank','model_quantized.onnx'))&&'Missing reranker model_quantized.onnx'},async()=>{
 const old=process.env.FIELD_RERANK
 const {collections}=await import('../collections.js')
 const lib=collections()
 try{
  process.env.FIELD_RERANK='1'
  const answer=await retrieve('how does GPS work?',lib)
  assert.match(answer.mode,/MiniLM/)
  assert.ok(answer.hits.length>=2&&answer.hits.length<=8)
  const again=await retrieve('how does GPS work?',lib)
  assert.deepEqual(again,answer)
  process.env.FIELD_RERANK='0'
  const plain=await retrieve('how does GPS work?',collections())
  assert.doesNotMatch(plain.mode,/MiniLM/)
 }finally{
  closeReranker()
  if(old===undefined)delete process.env.FIELD_RERANK
  else process.env.FIELD_RERANK=old
 }
})
