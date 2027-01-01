import test from 'node:test'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {mkdtempSync,rmSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {pantryCatalog} from '../pantry-catalog.js'
import {defaults,overview} from '../public/stock.js'
import {pantryItem,allowed,gaps,suggest,shoppingNote,alternatives,fillGaps,completeBasket} from '../public/shopping.js'

const example={code:'00027000500118',category:'Rice',brand:'Sample',name:'White rice',package:'500 g',
 household:'1/4 cup',serving:50,servingUnit:'g',calories:350,protein:7,carbs:80,fat:0}
const rice=pantryItem(example)
const nuts=pantryItem({...example,category:'Nut & Seed Butters',name:'Peanut butter',protein:25,carbs:20,fat:50,calories:600,code:'03017620422003'})

test('shopping checks package units and rejects incomplete or inconsistent nutrition',()=>{
 assert.deepEqual(rice.values,{calories:1750,protein:35,carbs:400,fat:0})
 for(const change of [{package:'500 ml'},{package:'3 x 500 g'},{household:'1 package'},{carbs:null},{calories:10},{name:'White rice mix'},{code:'0'}]){
  assert.equal(pantryItem({...example,...change}),undefined)
 }
})
test('filters combine selected groups, name exclusions and explicit gluten-free claims',()=>{
 assert(!allowed(rice,{noGluten:true,claimOnly:true}))
 assert(allowed(pantryItem({...example,name:'Gluten-free white rice'}),{noGluten:true,claimOnly:true}))
 assert(!allowed({...rice,name:'Ham and white rice'},{noPork:true}))
 assert(!allowed(nuts,{exclude:'Fish, PEANUT'}))
 assert(!allowed(nuts,{groups:['rice','fish']}))
 assert(allowed(rice,{groups:['rice','fish']}))
})
test('whole packages fill remaining gaps, show uncovered targets and retain nonfood purchases',()=>{
 const {nutrition,shortages}=overview(defaults())
 nutrition[1].missing=0
 nutrition[1].quantity=700
 const rows=suggest([rice,nuts],nutrition)
 assert(rows.every(r=>Number.isInteger(r.count)&&r.count>0))
 assert(gaps(nutrition,rows).every(c=>!c.remaining))
 const other=shortages.filter(c=>c.category==='Water')
 const full=shoppingNote(rows,nutrition,other)
 assert.match(full,/× 500 g · Sample White rice/)
 assert.match(full,/Drinking water/)
 assert.doesNotMatch(full,/Still needed/)
 rows.find(r=>r.group==='nuts').count=0
 const partial=shoppingNote(rows,nutrition,other)
 assert.match(partial,/Still needed.*- Fat/s)
 assert.doesNotMatch(partial,/Peanut butter/)
 assert.deepEqual(suggest([rice,nuts],nutrition,{noGluten:true,claimOnly:true}),[])
 assert.deepEqual(suggest([rice],nutrition.map(c=>({...c,daily:0}))),[])
})
test('longer pantry life wins for equivalent purchases',()=>{
 const shorter={...rice,group:'pasta'}
 const rows=suggest([shorter,rice],[{category:'Calories',daily:1750,quantity:0,missing:1750}])
 assert.equal(rows.length,1)
 assert.equal(rows[0].group,'rice')
})
test('catalog queries local SQLite and works without images or USDA',t=>{
 const dir=mkdtempSync(join(tmpdir(),'fieldbook-pantry-'))
 t.after(()=>rmSync(dir,{recursive:true,force:true}))
 assert.deepEqual(pantryCatalog(dir).items,[])
 const db=new DatabaseSync(join(dir,'OpenFoodFacts.sqlite'))
 db.exec('CREATE TABLE products('+Object.keys(example).join(',')+')')
 db.prepare('INSERT INTO products VALUES('+Object.keys(example).map(()=>'?').join(',')+')').run(...Object.values(example))
 db.close()
 const {items,source}=pantryCatalog(dir)
 assert.equal(source,'Open Food Facts')
 assert.deepEqual(items,[{...rice,candidate:true}])
})

const beans={...rice,code:'beans',group:'vegetables',name:'Green beans',variety:'green beans'}
const carrots={...beans,code:'carrots',name:'Carrots',variety:'carrots'}
const sprouts={...beans,code:'sprouts',name:'Brussels sprouts',variety:'brussels sprouts'}
const second={...beans,code:'more',name:'Other green beans'}
test('suggestions and swaps prefer distinct foods over different brands',()=>{
 const list=[beans,second,carrots,sprouts]
 const rows=suggest(list,[{category:'Calories',daily:2000,quantity:0,missing:5000}])
 assert.equal(new Set(rows.map(i=>i.variety)).size,3)
 const choices=alternatives(list,[sprouts],sprouts,{},'')
 assert.deepEqual(choices,[beans,carrots,second])
 assert.deepEqual(alternatives(list,[sprouts],sprouts,{exclude:'Other'},'green beans'),[beans])
 assert.deepEqual(alternatives(list,[sprouts],sprouts,{groups:['fish']},''),[])
})
test('filling gaps keeps hand-picked quantities and avoids discarded foods',()=>{
 const {nutrition}=overview(defaults())
 const chosen=[{...beans,count:2},{...carrots,count:1}]
 const extra=fillGaps([beans,carrots,second,sprouts,nuts,rice],nutrition,chosen,{},new Set([sprouts.variety]))
 assert.deepEqual(chosen.map(r=>r.count),[2,1])
 assert(extra.length)
 assert(extra.every(r=>r.group!=='vegetables'))
 const note=shoppingNote([...chosen,...extra],nutrition,[])
 assert.match(note,/2 × 500 g · Green beans/)
 assert.match(note,/1 × 500 g · Carrots/)
 assert.doesNotMatch(note,/sprouts|Other green beans/)
})
test('large plans can purchase more than 500 packages',()=>{
 const rows=suggest([rice],[{category:'Calories',quantity:0,missing:1750*900,daily:1750}])
 assert.equal(rows[0].count,900)
})
test('product names from ambiguous pantry categories require additional evidence',()=>{
 assert.equal(pantryItem({...example,category:'Canned Seafood',name:'Ahi tuna steaks'}),undefined)
 assert.equal(pantryItem({...example,category:'Nut & Seed Butters',name:'Peanut butter cups',fat:50,protein:25,carbs:20,calories:600}),undefined)
 assert.deepEqual(alternatives([{...beans,name:'Green Valley Black Beans'},beans],[],null,{},'green beans'),[beans])
})

test('gluten-free suggestions include verified name claims for nuts and almond flour',()=>{
 const flour=pantryItem({...example,category:'Flours & Corn Meal',name:'Gluten-free almond flour',package:'397 g',serving:13,calories:615,protein:23.08,carbs:15.38,fat:53.85})
 const almonds=pantryItem({...example,category:'Popcorn, Peanuts, Seeds & Related Snacks',name:'Gluten free tamari almonds',package:'113 g',serving:30,calories:600,protein:23.33,carbs:23.33,fat:50,code:nuts.code})
 assert.equal(flour.group,'flour')
 assert.equal(almonds.group,'kernels')
 const fat=[{category:'Fat',daily:156,quantity:103,missing:989}]
 const rows=suggest([rice,nuts,flour,almonds],fat,{noGluten:true,claimOnly:true})
 assert(rows.every(r=>r.claim))
 assert.equal(gaps(fat,rows)[0].remaining,0)
})
test('Fill gaps increases an automatic quantity, respects manual edits, and explains no matches',()=>{
 const fat=[{category:'Fat',daily:50,quantity:0,missing:470}]
 const row={...nuts,count:1,claim:true}
 const fill=(r,avoid=[])=>completeBasket([row,rice],fat,[r],{noGluten:true,claimOnly:true},new Set(avoid))
 const result=fill(row)
 assert.equal(result.rows.length,1)
 assert.equal(result.rows[0].count,2)
 assert.match(result.message,/All targets covered/)
 assert.equal(row.count,1)
 const edited=fill({...row,edited:true})
 assert.equal(edited.rows[0].count,1)
 assert.match(edited.message,/No more eligible products for fat/)
 assert.equal(fill(row,[row.variety]).rows[0].count,1)
 assert.match(fill(result.rows[0]).message,/already covered/)
})
test('repeating Fill gaps cannot reset the calorie limit',()=>{
 const n=[{category:'Calories',daily:1000,quantity:0,missing:1000},{category:'Fat',daily:10,quantity:0,missing:10}]
 const rows=[{...rice,count:1}]
 const result=completeBasket([nuts],n,rows,{},new Set())
 assert.deepEqual(result.rows,rows)
 assert.match(result.message,/excess calories/)
})

test('gluten-free includes plain staples and flags them in shopping notes unless claims are required',()=>{
 const products=[rice,...[
  ['Canned & Bottled Beans','Organic black beans',90,5,17,0],
  ['Canned Tuna','Solid white albacore tuna in water',100,23,0,1],
  ['Vegetable & Cooking Oils','Extra virgin olive oil',900,0,0,100]
 ].map(([category,name,calories,protein,carbs,fat])=>pantryItem({...example,category,name,calories,protein,carbs,fat}))]
 for(const item of products){
  assert(allowed(item,{noGluten:true}))
  assert(!allowed(item,{noGluten:true,claimOnly:true}))
  assert.match(shoppingNote([{...item,count:1}],[],[],{noGluten:true}),/Plain staple · verify gluten on label/)
 }
 const options={noGluten:true}
 assert.equal(alternatives(products,[],null,options,'').length,4)
 assert.equal(alternatives(products,[],null,{...options,claimOnly:true},'').length,0)
 assert(!allowed(rice,{...options,exclude:'rice'}))
})
test('unclaimed prepared foods and pasta stay out of gluten-free results',()=>{
 for(const name of ['White rice with gravy','Malted white rice','White rice pilaf','White rice with barley']){
  assert(!allowed(pantryItem({...example,name}),{noGluten:true}))
 }
 const pasta=pantryItem({...example,name:'Spaghetti pasta',category:'Pasta by Shape & Type'})
 assert(!allowed(pasta,{noGluten:true}))
 assert(allowed({...pasta,claim:true},{noGluten:true,claimOnly:true}))
})

test('vegetarian and vegan filters apply to ingredients as well as product categories',()=>{
 const riceWith=ingredients=>pantryItem({...example,ingredients})
 for(const ingredients of ['Rice, chicken broth','Rice, lard','rice, anchovies','Rice, shrimp powder']){
  for(const diet of ['vegetarian','vegan'])assert(!allowed(riceWith(ingredients),{diet}))
 }
 for(const ingredients of ['Rice, milk powder','Rice, egg whites','Rice, honey','Rice, whey protein']){
  assert(allowed(riceWith(ingredients),{diet:'vegetarian'}))
  assert(!allowed(riceWith(ingredients),{diet:'vegan'}))
 }
 assert(!allowed(riceWith('White rice, bacon bits'),{noPork:true}))
 assert(allowed(riceWith('Rice, olive oil'),{diet:'vegan'}))
})
test('allergy screening checks warnings, keeps fish separate and distinguishes wheat and gluten',()=>{
 const match=(ingredients,allergies)=>allowed(pantryItem({...example,ingredients}),{allergies})
 for(const [key,word] of Object.entries({milk:'casein',egg:'albumen',peanut:'groundnuts',treeNut:'almond',soy:'soybean oil',fish:'tuna',sesame:'tahini',wheat:'durum',shellfish:'crab'})){
  assert(!match('Rice. May contain '+word,[key]))
 }
 for(const food of ['shrimp','lobster','clams','scallops'])assert(!match('Rice with '+food,['shellfish']))
 assert(match('Rice with tuna',['shellfish']))
 assert(match('Rice with barley',['wheat']))
 for(const grain of ['wheat','barley','rye','triticale','malt extract'])assert(!match('Rice with '+grain,['gluten']))
 assert(!match('Rice, peanut oil',['milk','peanut']))
 assert(match('White rice',['gluten','shellfish','peanut']))
 assert(!allowed(pantryItem({...example,ingredients:'Rice',warnings:'Shellfish'}),{allergies:['shellfish']}))
})
test('allergy filters reject missing ingredients by default and apply to swaps, filling and notes',()=>{
 const options={diet:'vegan',allergies:['peanut','shellfish']}
 const hidden=pantryItem({...example,ingredients:'Rice, peanut oil'})
 const visible=pantryItem({...example,ingredients:'Rice'})
 const all=[hidden,visible,rice]
 assert(!allowed(rice,options))
 assert(allowed(rice,{...options,allowUnknown:true}))
 assert.deepEqual(alternatives(all,[],null,options,''),[visible])
 const n=[{category:'Calories',daily:1000,quantity:0,missing:1000}]
 const {rows}=completeBasket(all,n,[],options,new Set())
 assert.equal(rows.length,1)
 assert.equal(rows[0].ingredients,'Rice')
 assert.match(shoppingNote(rows,n,[],options),/Vegan\nAvoid Peanuts, Shellfish/)
})

test('unconfirmed labels and English tags can exclude products without clearing the unknown list filter',()=>{
 const item=pantryItem({...example,originalIngredients:'Riz, lait entier',ingredientTags:'rice, whole milk'})
 assert(!allowed(item,{allergies:['egg']}))
 assert(allowed(item,{allergies:['egg'],allowUnknown:true}))
 assert(!allowed(item,{allergies:['milk'],allowUnknown:true}))
 assert(!allowed(item,{diet:'vegan'}))
 assert(!allowed(item,{exclude:'lait'}))
 assert(!allowed(item,{exclude:'whole milk'}))
})
