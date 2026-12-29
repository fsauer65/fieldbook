const {DatabaseSync}=require('node:sqlite')
const {existsSync}=require('node:fs')
const {join}=require('node:path')

function readLabel(archives,code){
 const path=join(archives,'FoodImages.sqlite')
 if(!existsSync(path))return
 let db
 try{
  db=new DatabaseSync(path,{readOnly:true,allowExtension:false})
  db.exec('PRAGMA trusted_schema=OFF')
  const row=db.prepare('SELECT label FROM thumbnails WHERE code=? AND length(label)<1024').get(code)
  if(row)return JSON.parse(row.label)
 }catch{/* Labels are optional. */}
 finally{db?.close()}
}

// Choose the primary catalog first. Serving and package checks happen in productNutrition.
function lookupProduct(archives,code){
 if(typeof code!=='string'||!/^\d{14}$/.test(code))throw Error('Invalid product code')
 let installed=false,failed=false
 for(const [filename,source] of [['BrandedFoods.sqlite','USDA FoodData Central'],['OpenFoodFacts.sqlite','Open Food Facts']]){
  const path=join(archives,filename)
  if(!existsSync(path))continue
  let db
  try{
   db=new DatabaseSync(path,{readOnly:true,allowExtension:false})
   db.exec('PRAGMA trusted_schema=OFF')
   const row=db.prepare('SELECT * FROM products WHERE code=?').get(code)
   installed=true
   if(row?.name){
    row.label=readLabel(archives,code)
    return {installed,product:{...row,source}}
   }
  }catch{failed=true}
  finally{db?.close()}
 }
 if(failed)throw Error('Product catalog unavailable')
 return {installed}
}
module.exports={lookupProduct}
