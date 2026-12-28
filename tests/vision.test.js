import test from 'node:test'
import assert from 'node:assert/strict'
import {parseVision,selectTier,decodePhoto,weights,args} from '../vision.js'
import {readFileSync} from 'node:fs'
import {basename,join} from 'node:path'
import fs from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {randomUUID} from 'node:crypto'
import {vault} from '../vault.cjs'
import {notebook} from '../notebook.cjs'
import {exactReference,localReference} from '../public/vision.js'

test('automatic vision selection, manual override and missing pairs',()=>{
 assert.equal(selectTier('Automatic',8,[2,4]).n,2)
 assert.equal(selectTier('Automatic',16,[2,4]).n,4)
 assert.equal(selectTier('Detailed',8,[2,4]).n,4)
 assert.deepEqual(selectTier('Detailed',16,[2]),{n:2,requested:4})
 assert.equal(selectTier('Fast',16,[]).n,undefined)
 assert.equal(selectTier('Detailed',4,[4]).n,undefined)
})
test('vision output keeps uncertain text separate and abstains on unclear subjects',()=>{
 assert.deepEqual(parseVision('SEARCH: owl\nANSWER: possibly an owl\nTEXT: A[?]\n20'),{answer:'possibly an owl',search:'owl',text:'A[?]\n20'})
 assert.equal(parseVision('SEARCH: plant\nANSWER: Cannot identify plant\nTEXT: NONE').search,'')
 assert.equal(parseVision('SEARCH: NONE\nANSWER: NONE\nTEXT: NONE').text,'')
 assert.equal(parseVision('Free form response').search,'')
})
test('rejects malformed, oversized and metadata bearing images',()=>{
 for(const data of ['!','AAAA',null,'A'.repeat(6300000),Buffer.from([255,216,255,225,0,5,0,1,0,0,255,217]).toString('base64')])
  assert.throws(()=>decodePhoto(data))
})
test('each tier has a pinned model and matching projector, prompt stays outside argv',()=>{
 const manifest=JSON.parse(readFileSync('scripts/models.json'))
 for(const n of [2,4]){
  for(const path of weights(n)){
   const entry=manifest['models/'+basename(path)]
   assert.match(entry.sha256,/^[a-f0-9]{64}$/)
   assert.match(entry.url,/resolve\/[a-f0-9]{40}\//)
   assert.ok(entry.url.endsWith(basename(path)))
  }
  assert.ok(args(n,'private').includes('-f'))
 }
})

test('saving a photo with a Personal page preserves bytes and references across lock',async t=>{
 const root=await fs.mkdtemp(join(tmpdir(),'vault-photo-')),key=randomUUID()
 const store=vault(root)
 t.after(async()=>{store.lock();await fs.rm(root,{recursive:true})})
 await store.enable(key)
 const book=notebook(store.documents())
 const photo={ext:'jpg',bytes:Buffer.from('private fixture'.repeat(22000))}
 const references=[{title:'Owl',doc:['reference.zim','Owl'],para:2}]
 const {page}=await book.save({title:'Birds',body:'field notes',files:[],references},photo)
 assert.equal(page.files.length,1)
 assert.ok((await book.save({...page,revision:'stale'},photo)).error)
 assert.equal((await store.documents().search('')).results.length,1)
 store.lock()
 assert.equal((await fs.readFile(join(root,'Personal.sqlite'))).includes('private fixture'),false)
 await store.unlock(key)
 const reopened=notebook(store.documents())
 assert.deepEqual((await reopened.pages())[0].references,references)
 assert.deepEqual((await reopened.media(page.files[0])).bytes,photo.bytes)
})

test('reference images must resolve inside the requested local archive',()=>{
 const source=raw=>localReference('/zim/wiki.zim/A/Owl',raw,'wiki.zim','http://127.0.0.1:4185')
 assert.equal(source('../I/Owl.jpg'),'http://127.0.0.1:4185/zim/wiki.zim/I/Owl.jpg')
 for(const raw of ['//example.org/track.jpg','data:text/plain,hello','../../other.zim/file','/guide/a.png'])
  assert.equal(source(raw),undefined)
})
test('Chromium JPEG with ICC profile is accepted, oversized dimensions are rejected',()=>{
 const bytes=Buffer.from([255,216,255,226,0,13,...Buffer.from('ICC_PROFILE'),255,192,0,11,8,1,0,2,0,1,1,17,0,255,217])
 assert.deepEqual(decodePhoto(bytes.toString('base64')),bytes)
 bytes[22]=12
 assert.throws(()=>decodePhoto(bytes.toString('base64')))
})

test('identification preserves visible evidence and uses the species for lookup',()=>{
 const result=parseVision('CLUES: Thick trunk and arching fronds.\nMATCH: Possibly a date palm (*Phoenix canariensis*).\nCHECK: Photograph leaflets.\nSEARCH: Phoenix canariensis\nTEXT: NONE')
 assert.equal(result.search,'Phoenix canariensis')
 assert.equal(result.answer,'Possibly a date palm (Phoenix canariensis).\n\nThick trunk and arching fronds.\n\nPhotograph leaflets.')
 assert.equal(parseVision('MATCH: Cannot identify this plant.\nSEARCH: Tree').search,'')
})
test('palm tree never selects Tree for a side-by-side photo',()=>{
 const tree={title:'Tree',doc:['wiki.zim','Tree']}
 const palm={title:'Palm tree',doc:['wiki.zim','Palm_tree']}
 assert.equal(exactReference([tree],'palm tree'),undefined)
 assert.equal(exactReference([tree,palm],'palm tree'),palm)
 assert.equal(exactReference([tree,palm],'Canary Island date palm'),undefined)
})

import {rankSources,sourceIntent} from '../public/vision.js'
import {findSources,downloadSources} from '../notebook.cjs'

test('Personal online lookup requires an explicit source request and respects offline instructions',()=>{
 assert.equal(sourceIntent('find and attach any manuals you can find'),'manual')
 assert.equal(sourceIntent('look up a guide'),'guide')
 assert.equal(sourceIntent('find general information from a web page'),'info')
 for(const q of ['','identify this','extract the model','find a manual offline','do not search online'])assert.equal(sourceIntent(q),'')
})
test('ranked sources reject other models and keep matching guides distinct',()=>{
 const items=[{title:'Brand 7200 guide',local:'wrong'},{title:'Brand 3600 overview',local:'second'},{title:'Brand 3600 guide',local:'first'}]
 assert.deepEqual(rankSources('Brand 3600','guide',items).map(i=>i.local),['first','second'])
})
test('catalog resolves the manufacturer PDF and ignores unrelated accessories',async()=>{
 const topic='Jackery Explorer 1000'
 const get=async url=>{
  if(url.includes('suggest.json'))return JSON.stringify({resources:{results:{products:[{title:topic,url:'/products/example'}]}}})
  if(url.endsWith('/products/example'))return 'https://r.jackery.net/productGuide/Jackery Explorer 1000 User Manual.pdf https://r.jackery.net/productGuide/Solar User Manual.pdf'
  throw Error('offline')
 }
 const {results}=await findSources({topic,kind:'manual'},get)
 assert.equal(results.length,1)
 assert.equal(results[0].exact,true)
 assert.equal((await downloadSources(results,async()=>Buffer.from('%PDF-1.7 test %%EOF')))[0].ext,'pdf')
 await assert.rejects(downloadSources(results,async()=>Buffer.from('<html>error</html>')))
 await assert.rejects(downloadSources([{url:'https://example.org/a.pdf',title:'test'}],get))
 assert.equal((await findSources({topic,kind:'guide'},async()=>{throw Error('offline')})).unavailable,true)
})
