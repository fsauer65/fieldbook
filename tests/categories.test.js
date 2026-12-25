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
