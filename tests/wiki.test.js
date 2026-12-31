import {test} from 'node:test'
import assert from 'node:assert/strict'
import {target} from '../public/wiki.js'
import {wikiArticle,inventory,browseArchives,candidates} from '../archives.js'

test('archive links resolve nested paths, Unicode, fragments and local assets',()=>{
 assert.deepEqual(target('../Caf%C3%A9#History','Topic/Index'),{path:'Café',fragment:'History'})
 assert.deepEqual(target('#Water','A/B'),{path:'A/B',fragment:'Water'})
 assert.equal(target('./_assets_/abc/Star.png','Polaris').path,'_assets_/abc/Star.png')
 assert.equal(target('https://en.wikipedia.org/wiki/Pain','Ibuprofen').path,'Pain')
})
test('reader ignores external URLs and invalid paths',()=>{
 for(const url of ['https://other.example/wiki/Test','//other.example/file','javascript:alert(1)','file:///tmp/test','%FF','?edit=1']){
  assert.equal(target(url,'Polaris'),undefined)
 }
})
for(const [prefix,path] of [['wikipedia_en_all','Polaris'],['wikipedia_en_medicine','Ibuprofen']]){
 const archive=inventory().find(a=>a.name.startsWith(prefix)&&a.name.endsWith('.zim'))
 test('offline article, links and illustrations in '+prefix,{skip:!archive&&'Missing ZIM archive for '+prefix},async()=>{
  const d=await wikiArticle([archive.name,path],0)
  assert.equal(d.title,path)
  assert.match(d.html,/<img\s/)
  assert.match(d.html,/<table\b/)
  assert.match(d.html,/<a [^>]*href=/)
  assert.ok(d.passage)
 })
}

const full=inventory().find(a=>a.name.startsWith('wikipedia_en_all')&&a.name.endsWith('.zim'))
test('exact Wikipedia title precedes related articles',{skip:!full&&'Missing full English Wikipedia ZIM'},async()=>{
 const rows=await browseArchives('nelson mandela',[full.name])
 assert.deepEqual(rows[0].id,[full.name,'Nelson_Mandela'])
 assert.equal(rows.filter(r=>r.id[1]==='Nelson_Mandela').length,1)
})

for(const prefix of ['ifixit_', 'diy.stackexchange.com_']){
 const archive=inventory().find(a=>a.name.startsWith(prefix)&&a.name.endsWith('.zim'))
 test('preserve original HTML and styles for '+prefix,{skip:!archive&&'Missing ZIM archive for '+prefix},async()=>{
  const rows=await browseArchives(prefix==='ifixit_'?'battery':'door',[archive.name])
  assert.ok(rows.length)
  const article=await wikiArticle(rows[0].id)
  assert.match(article.html,/<link[^>]*stylesheet/i)
  assert.match(article.html,/<a\s/i)
 })
}

const repairs=inventory().map(a=>a.name).filter(n=>/^(ifixit_|diy\.|mechanics\.)/.test(n)&&n.endsWith('.zim'))
test('repair guides rank above incidental mentions across collections',{skip:!repairs.some(n=>n.startsWith('ifixit_'))&&'Missing iFixit ZIM'},async()=>{
 for(const [q,pattern] of [
  ['replace battery in iphone',/iphone .*battery replacement/i],
  ['how do i replace the battery in my iphone 13',/^iphone 13 battery replacement$/i],
  ['replace screen on galaxy s10',/galaxy s10 screen replacement/i]
 ]){
  const rows=await browseArchives(q,repairs)
  assert.match(rows[0].title,pattern)
  assert.match(rows[0].id[1],/^Guide\//)
  assert.equal(rows.filter(r=>r.title===rows[0].title).length,1)
  assert.ok(rows.every(r=>!r.id[1].startsWith('questions/tagged/')))
 }
})

test('title results merge with keyword evidence and remove index pages',()=>{
 const guide={doc:['ifixit.zim','Guide/Screen/10'],title:'Screen replacement',body:'Open the device',para:3}
 const short={...guide,doc:['ifixit.zim','Guide/Screen/11']}
 const index={...guide,doc:['diy.stackexchange.com_en.zim','questions/tagged/repair_page=1']}
 const hits=candidates([index,short,guide],[],['screen'],[guide])
 assert.equal(hits.length,1)
 assert.deepEqual(hits[0].doc,guide.doc)
 assert.equal(hits[0].match,'Keyword + title')
})
