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
test('general web lookup sends just the query and returns distinct public HTTPS results',async()=>{
 const topic='Canon EOS R50'
 const {results}=await findSources({topic,kind:'manual',image:'private',note:'private'},async(url,options)=>{
  assert.equal(url,'https://api.firecrawl.dev/v2/search')
  assert.deepEqual(JSON.parse(options.body),{query:topic+' user manual filetype:pdf',limit:5})
  return Response.json({data:{web:[
   {title:topic+' manual',url:'https://support.canon.com/guide'},
   {title:topic+' copy',url:'https://support.canon.com/guide#section'},
   {title:topic+' instructions',url:'https://elsewhere.example/download?id=1'},
   {title:'private',url:'https://127.0.0.1/a'},
   {title:'invalid',url:'file:///tmp/test'}
  ]}})
 })
 assert.equal(results.length,2)
 assert.equal(rankSources(topic,'manual',results)[0].exact,false)
 const download=async()=>({bytes:Buffer.from('%PDF-1.7 test %%EOF'),mime:'application/pdf'})
 assert.equal((await downloadSources([results[1]],download))[0].ext,'pdf')
 await assert.rejects(downloadSources([{title:'invalid',url:'https://192.168.1.1/test'}],download))
 await assert.rejects(downloadSources([results[0]],async()=>({bytes:Buffer.from('error'),mime:'application/pdf'})))
})
test('web search distinguishes a service limit, offline and no matches',async()=>{
 const input={topic:'cactus',kind:'info'}
 assert.equal((await findSources(input,async()=>new Response('',{status:429}))).limited,true)
 assert.equal((await findSources(input,async()=>{throw Error('offline')})).unavailable,true)
 assert.deepEqual(await findSources(input,async()=>Response.json({data:{web:[]}})),{results:[]})
})

import {photoTitle} from '../public/notebook.js'
test('photo titles use the recognized subject and avoid existing names and aliases',()=>{
 const taken=new Set(['Canon EOS R50','Canon EOS R50 (2)'])
 const suggest=subject=>photoTitle(subject,title=>taken.has(title))
 assert.equal(suggest('Jackery HomePower 3600 Plus'),'Jackery HomePower 3600 Plus')
 assert.equal(suggest(' [Canon]\nEOS R50 '),'Canon EOS R50 (3)')
 assert.equal(suggest('Unknown'),'')
 assert.equal(suggest(''),'')
})
test('manual search prefers direct PDFs and never treats a publisher page as the manual',async()=>{
 const page={title:'Example 3600 Plus User Manual',url:'https://www.example.com/product',web:true}
 const pdf={title:'Example 3600 Plus User Manual',url:'https://cdn.example.com/doc.pdf?v=1',web:false}
 const ranked=rankSources('Example 3600 Plus','manual',[page,pdf])
 assert.equal(ranked[0].url,pdf.url)
 assert.equal(ranked[0].exact,true)
 assert.equal(ranked[1].exact,false)
 await assert.rejects(downloadSources([pdf],async()=>({bytes:Buffer.from('<html>Unavailable</html>'),mime:'text/html'})),/Unsupported/)
})

import {parseOCR} from '../vision.js'
import {appendOCR} from '../public/notebook.js'

test('attachment OCR preserves field labels and line breaks without adding an identification',()=>{
 assert.equal(parseOCR('TEXT: Model AB-1234\nCHECK: 12 V\nSEARCH: 08'), 'Model AB-1234\nCHECK: 12 V\nSEARCH: 08')
 assert.equal(parseOCR('**TEXT:** NONE'),'')
 assert.equal(parseOCR('Unformatted label'),'Unformatted label')
})
test('adding OCR keeps existing edits and prevents unintended page links',()=>{
 assert.equal(appendOCR('Notes','   '),'Notes')
 assert.equal(appendOCR('Notes','  [[code]]\nAB-1234  '),'Notes\n\n［［code]]\nAB-1234')
 assert.equal(appendOCR('',' Label '),'Label')
})
test('Ask and Translate expose microphone icons and Personal uses attachments',()=>{
 const html=readFileSync('public/index.html','utf8')
 assert.match(html,/id="addPhoto"[^>]*><svg.*?<\/button><button[^>]*id="askMic"[^>]*><svg.*?<\/button><input id="q"/)
 assert.match(html,/id="traskMic"[^>]*><svg/)
 assert.doesNotMatch(html,/id="nbPhoto/)
})
