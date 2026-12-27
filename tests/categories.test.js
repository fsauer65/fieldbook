import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'
import {collections} from '../collections.js'

test('the duplicated knots encyclopedia appears once, in Outdoor skills',async()=>{
 const js=readFileSync(new URL('../public/app.js',import.meta.url),'utf8')
 const title='Encyclopedia of Knots'
 const records=collections().catalog(title,true).docs
 const docs=records.length?records:['medicine','knots'].map(name=>({title,collection:'zimgit-'+name,original:'same.pdf'}))
 const shelf=[]
 const field={replaceChildren(){shelf.length=0},classList:{toggle(){}},value:''}
 const browse=runInNewContext(js.slice(js.indexOf('const topics='),js.indexOf("$('categories').onclick"))+
  'async name=>{current=topics.find(t=>t[0]===name);await renderShelf()}',{
  $:()=>field,api:async()=>({docs,archives:[]}),add:(el,tag,text)=>{shelf.push(text);return {}}
 })
 for(const [name,count] of [['Health & first aid',0],['Outdoor skills',1]]){
  await browse(name)
  assert.equal(shelf.filter(text=>text.startsWith(title)).length,count)
 }
})

test('practical collections share existing topics without source cards',async()=>{
 const js=readFileSync(new URL('../public/app.js',import.meta.url),'utf8')
 const shelf=[],field={replaceChildren(){shelf.length=0},classList:{toggle(){}},value:''}
 const archives=['appropedia_en.zim','energypedia_en.zim','wikipedia_en_all.zim','ifixit_en.zim'].map(name=>({name}))
 const ui=runInNewContext(js.slice(js.indexOf('const topics='),js.indexOf("$('categories').onclick"))+
  '({topics,inTopic,browse:async t=>{current=t;await renderShelf()}})',{
   $:()=>field,api:async()=>({docs:[],archives}),add:(el,tag,text)=>{shelf.push(text);return {}}
  })
 assert.equal(ui.topics.length,9)
 for(const [name,label,count] of [['Food & water','Ceramic water filters',1],['Shelter & repairs','Solar panels',3],['Emergency planning','Backup power',2]]){
  const topic=ui.topics.find(t=>t[0]===name)
  await ui.browse(topic)
  assert.ok(shelf.includes(label))
  assert.ok(!shelf.some(s=>/appropedia|energypedia|ifixit/i.test(s)))
  assert.equal(archives.filter(a=>ui.inTopic(a.name,topic)).length,count)
 }
})

test('the pinned Army manual is in Outdoor skills',()=>{
 const js=readFileSync(new URL('../public/app.js',import.meta.url),'utf8')
 const manifest=JSON.parse(readFileSync(new URL('../scripts/manuals.json',import.meta.url),'utf8'))
 const manuals=manifest.filter(m=>m.file.includes('ATP 3-50.21'))
 assert.equal(manuals.length,1)
 assert.equal(new URL(manuals[0].url).hostname,'armypubs.army.mil')
 const category=runInNewContext(js.slice(js.indexOf('const topics='),js.indexOf('let current=null'))+'group(name)[0]',{name:manuals[0].file})
 assert.equal(category,'Outdoor skills')
})

test('category tooltips group manuals, filter unfinished archives and respect optional sources',()=>{
 const js=readFileSync(new URL('../public/app.js',import.meta.url),'utf8')
 const list=runInNewContext(js.slice(js.indexOf('const topics='),js.indexOf('function sourceHover'))+
  '(name,data,state)=>categorySources(topics.find(t=>t[0]===name),data,state)')
 const data={archives:['wikipedia_en_medicine.zim','wikipedia_en_all.zim','ifixit_en.zim.part','energypedia_en.zim'].map(name=>({name})),
  collections:['field-food-preparation - USDA Guide 1.pdf','field-food-preparation - USDA Guide 2.pdf'].map(name=>({name,docs:1}))}
 assert.deepEqual([...list('General reference',data)],['Wikipedia · English'])
 assert.deepEqual([...list('Shelter & repairs',data)],['Energypedia'])
 assert.equal(list('Food & water',data).length,1)
 assert.equal(list('Medications & pharmacology',data).length,1)
 assert.equal(list('Medications & pharmacology',data,{dailymed:{updated:true}}).length,2)
})
