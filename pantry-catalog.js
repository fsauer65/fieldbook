import {parentPort,workerData} from 'node:worker_threads'
import {DatabaseSync} from 'node:sqlite'
import {existsSync} from 'node:fs'
import {join} from 'node:path'
import {storeHints} from './public/stores.js'
import {pantryCategories,pantryItem} from './public/shopping.js'

function read(archives,file,fn){
 const path=join(archives,file)
 if(!existsSync(path))return
 const db=new DatabaseSync(path,{readOnly:true,allowExtension:false})
 try{
  db.exec('PRAGMA trusted_schema=OFF')
  fn(db)
 }finally{db.close()}
}

export function pantryCatalog(archives){
 const groups=new Map(),categories=Object.keys(pantryCategories)
 let source
 for(const [file,label] of [['BrandedFoods.sqlite','USDA FoodData Central'],['OpenFoodFacts.sqlite','Open Food Facts']]){
  try{
   read(archives,file,db=>{
    const query=db.prepare('SELECT * FROM products WHERE category IN ('+categories.map(()=>'?').join(',')+') AND package <> \'\' AND calories > 0 AND serving > 0')
    for(const p of query.iterate(...categories)){
     const item=pantryItem(p)
     if(!item)continue
     const hints=storeHints(p)
     if(hints.stores.length)item.stores=hints.stores
     if(hints.reported.length)item.reported=hints.reported
     const key=item.variety+(item.claim?'-gf':'')
     if(!groups.has(key))groups.set(key,[])
     groups.get(key).push(item)
    }
    source=label
   })
  }catch{groups.clear();continue}
  if(groups.size)break
 }
 // Keep a mix of pack sizes, with a bounded number of image index reads.
 const items=[],sample=[]
 for(const group of groups.values()){
  group.sort((a,b)=>a.values.calories-b.values.calories)
  const count=Math.min(group.length,12)
  for(let i=0;i<count;i++){
   const item=group[Math.floor(i*group.length/count)]
   item.candidate=true
   sample.push(item)
  }
  for(const item of group)items.push(item)
 }
 try{
  read(archives,'FoodImages.sqlite',db=>{
   const photo=db.prepare('SELECT 1 FROM thumbnails WHERE code=? AND length(image) BETWEEN 1 AND 1000000')
   for(const item of sample.sort((a,b)=>a.code.localeCompare(b.code)))item.photo=!!photo.get(item.code)
  })
 }catch{/* Product photos are optional. */}
 return {items,source}
}
if(parentPort&&workerData?.archives)parentPort.postMessage(pantryCatalog(workerData.archives))
