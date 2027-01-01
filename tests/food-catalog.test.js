import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,rmSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {DatabaseSync} from 'node:sqlite'
import {gzipSync} from 'node:zlib'
import {execFileSync} from 'node:child_process'
import {lookupProduct} from '../food-catalog.cjs'
import {productNutrition,readInventory} from '../public/stock.js'

test('world catalog builds offline, USDA wins overlaps and missing catalogs remain optional',async t=>{
 const dir=mkdtempSync(join(tmpdir(),'fb-catalog-'))
 t.after(()=>rmSync(dir,{recursive:true,force:true}))
 const shared='00027000500118',extra='03017620422003'
 const lookup=code=>lookupProduct(dir,code)
 assert.deepEqual(lookup(shared),{installed:false})
 assert.throws(()=>lookup('not a barcode'))
 const header='code product_name brands quantity main_category_en serving_quantity serving_size energy-kcal_100g proteins_100g carbohydrates_100g fat_100g image_url image_ingredients_url image_nutrition_url'.split(' ')
 const rows=[header,...['027000500118','3017620422003','3017620422009'].map(code=>[code,'Crème','Marque','500 g','Spreads','20','1 portion (20 g)','500','5','60','25','front','','nutrition']),
 ['96385074','Tea','','','Tea','','','0','','0','0','','','']]
 const source=join(dir,'test.gz')
 writeFileSync(source,gzipSync(rows.map(r=>r.join('\t')).join('\n')))
 execFileSync('python3',['scripts/open-food-facts.py',source,join(dir,'OpenFoodFacts.sqlite')])
 assert.equal(lookup(shared).product.source,'Open Food Facts')
 const db=new DatabaseSync(join(dir,'BrandedFoods.sqlite'))
 db.exec('CREATE TABLE products (code TEXT PRIMARY KEY, name TEXT)')
 db.prepare('INSERT INTO products VALUES (?,?)').run(shared,'USDA name')
 db.close()
 assert.equal(lookup(shared).product.source,'USDA FoodData Central')
 assert.equal(lookup(shared).product.name,'USDA name')
 assert.equal(lookup('03017620422009').product,undefined)
 const product=lookup(extra).product
 assert.equal(product.name,'Crème')
 assert.equal(product.imageFlags,5)
 assert.equal(productNutrition(product).calories,100)
 assert.equal(productNutrition(lookup('00000096385074').product),undefined)
 const {data}=await readInventory({inventory:()=>({data:{items:[{category:'Food',code:extra}]}}),product:lookup})
 assert.equal(data.items[0].facts.source,'Open Food Facts')
 assert.equal(data.items[0].facts.protein,1)
 writeFileSync(join(dir,'BrandedFoods.sqlite'),'broken')
 assert.equal(lookup(extra).product.source,'Open Food Facts')
})

test('worldwide package labels use metric markings without guessing multipacks',async()=>{
 const {packageSize}=await import('../public/stock.js')
 assert.deepEqual(packageSize('400 g e'),{unit:'g',size:400})
 assert.deepEqual(packageSize('1,5 litre'),{unit:'L',size:1.5})
 assert.deepEqual(packageSize('33 cl'),{unit:'mL',size:330})
 assert.equal(packageSize('6 x 33 cl'),undefined)
})

test('offline label counts require a matching serving and keep user overrides',async t=>{
 const {servingCount}=await import('../public/stock.js')
 const dir=mkdtempSync(join(tmpdir(),'fb-label-'))
 t.after(()=>rmSync(dir,{recursive:true,force:true}))
 const code='00854837006151'
 const db=new DatabaseSync(join(dir,'OpenFoodFacts.sqlite'))
 db.exec("CREATE TABLE products AS SELECT '00854837006151' code,'Minis' name,14 serving,'g' servingUnit,'1 stick (14 g)' household,'1 stick 14g' package,4 protein,3 fat,0 carbs,321.43 calories")
 db.close()
 const cache=new DatabaseSync(join(dir,'FoodImages.sqlite'))
 cache.exec('CREATE TABLE thumbnails(code TEXT PRIMARY KEY,label TEXT)')
 cache.prepare('INSERT INTO thumbnails VALUES(?,?)').run(code,JSON.stringify({count:28,serving:14,unit:'g',protein:4}))
 cache.close()
 const product=lookupProduct(dir,code).product
 const facts=productNutrition(product)
 assert.equal(facts.protein,4)
 assert.equal(servingCount({size:1,unit:'packages',facts}),28)
 assert.equal(servingCount({size:1,unit:'packages',facts,override:24}),24)
 assert.equal(productNutrition({...product,serving:12}).labelCount,undefined)
 const usda=productNutrition({...product,source:'USDA FoodData Central',protein:null})
 assert.equal(usda.labelCount,28)
 assert.equal(usda.protein,4)
 assert.equal(usda.fat,.42)
 assert.equal(productNutrition({...product,package:'140 g'}).labelCount,undefined)
 assert.equal(servingCount({size:140,unit:'g',facts}),10)
})

test('offline food imports preserve store reports and brand owners',t=>{
 const dir=mkdtempSync(join(tmpdir(),'fb-retail-'))
 t.after(()=>rmSync(dir,{recursive:true,force:true}))
 const code='00027000500118'
 const header='code product_name brands quantity main_category_en serving_quantity serving_size energy-kcal_100g proteins_100g carbohydrates_100g fat_100g image_url image_ingredients_url image_nutrition_url stores lang ingredients_text allergens_en traces_en'.split(' ')
 const fields=[code,'Rice','Test','500 g','Rice','50','50 g','350','7','80','0','','','','Walmart,Target','en','Rice, sesame','Sesame','Milk']
 const source=join(dir,'test.gz')
 writeFileSync(source,gzipSync([header,fields].map(row=>row.join('\t')).join('\n')))
 execFileSync('python3',['scripts/open-food-facts.py',source,join(dir,'OpenFoodFacts.sqlite')])
 assert.equal(lookupProduct(dir,code).product.stores,'Walmart,Target')
 assert.equal(lookupProduct(dir,code).product.ingredients,'Rice, sesame')
 assert.equal(lookupProduct(dir,code).product.warnings,'Sesame Milk')
 const usda=join(dir,'branded.zip')
 execFileSync('python3',['-c',`
import sys,zipfile
with zipfile.ZipFile(sys.argv[1],'w') as z:
 z.writestr('food.csv','fdc_id,description\\n1,Rice')
 z.writestr('branded_food.csv','fdc_id,gtin_upc,brand_name,brand_owner,package_weight,branded_food_category,modified_date,serving_size,serving_size_unit,household_serving_fulltext,ingredients\\n1,00027000500118,Test,Whole Foods Market,500 g,Rice,2026-01-01,50,g,50 g,White rice')
 z.writestr('food_nutrient.csv','fdc_id,nutrient_id,amount\\n1,1008,350')
`,usda])
 execFileSync('python3',['scripts/food-catalog.py',usda,join(dir,'BrandedFoods.sqlite')])
 const {product}=lookupProduct(dir,code)
 assert.equal(product.owner,'Whole Foods Market')
 assert.equal(product.ingredients,'White rice')
 assert.equal(product.calories,350)
})

test('worldwide TSV without lang preserves labels and keeps English tags separate',t=>{
 const dir=mkdtempSync(join(tmpdir(),'fb-labels-'))
 t.after(()=>rmSync(dir,{recursive:true,force:true}))
 const header='code product_name brands quantity main_category_en serving_quantity serving_size energy-kcal_100g proteins_100g carbohydrates_100g fat_100g image_url image_ingredients_url image_nutrition_url ingredients_text ingredients_tags ingredients_text_en'.split(' ')
 const rows=[header,...[['027000500118',''],['3017620422003','Rice, whole milk']].map(([code,en])=>
  [code,'Rice','Test','500 g','Rice','50','50 g','350','7','80','0','','ingredients_en.1.jpg','','Riz, lait entier','en:rice,fr:lait-entier,en:whole-milk',en])]
 const source=join(dir,'test.gz')
 writeFileSync(source,gzipSync(rows.map(r=>r.join('\t')).join('\n')))
 execFileSync('python3',['scripts/open-food-facts.py',source,join(dir,'OpenFoodFacts.sqlite')])
 const {product}=lookupProduct(dir,'00027000500118')
 assert.equal(product.ingredients,null)
 assert.equal(product.originalIngredients,'Riz, lait entier')
 assert.equal(product.ingredientTags,'rice, whole milk')
 assert.equal(lookupProduct(dir,'03017620422003').product.ingredients,'Rice, whole milk')
})
