import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {workspace} from '../vault.cjs'
import {moveStock,bottlesLeft,setBottlesLeft,servingLabel,setWaterLeft,remainingServings,setRemainingServings,setStockCount,sortStock,bulkFields,stockAmount,shoppingText,foodStatus,parseNutritionLabel,servingCount,productNutrition,readInventory,gallon,packageSize,filterStock,defaults,gtin,overview,labelSuggestions,answerInventory,inventoryIntent} from '../public/stock.js'
import {decodeBarcode} from '../public/barcode.js'

test('UPC, EAN and GTIN preserve leading zeros and reject damaged check digits',()=>{
 for(const code of ['027000612323','0027000612323','00027000612323','0 27000 61232 3'])assert.equal(gtin(code),'00027000612323')
 for(const code of ['','0','00000000','027000612322','02700061232x','123456789'])assert.equal(gtin(code),'')
 assert.equal(gtin('96385074'),'00000096385074')
})

test('bundled offline decoder reads UPC-A pixels in landscape and portrait',async()=>{
 const left=['0001101','0011001','0010011','0111101','0100011','0110001','0101111','0111011','0110111','0001011']
 const code='027000612323'
 const encode=s=>[...s].map(d=>left[d]).join('')
 const bits='0'.repeat(12)+'101'+encode(code.slice(0,6))+'01010'+encode(code.slice(6)).replace(/[01]/g,d=>1-d)+'101'+'0'.repeat(12)
 const width=bits.length*3,height=100
 for(const rotated of [false,true]){
  const data=new Uint8ClampedArray(width*height*4)
  for(let y=0;y<height;y++)for(let x=0;x<width;x++){
   const pos=(rotated?x*height+y:y*width+x)*4
   data.fill(bits[Math.floor(x/3)]==='1'?0:255,pos,pos+4)
  }
  const result=await decodeBarcode({width:rotated?height:width,height:rotated?width:height,data})
  assert.equal(gtin(result),gtin(code))
 }
})
function fixture(){
 const d=defaults()
 d.plans[0].waterUnit="L"
 d.plans[0].rates={Water:3,Food:3,Fuel:1}
 const lot={category:'Water',unit:'L',size:10,count:2,location:'Garage',name:'Jug',code:''}
 d.items=[lot,{...lot,size:500,unit:'mL',count:4,location:'Bag'},{...lot,expires:'2000-01-01'},
  {...lot,category:'Food',unit:'g',name:'Beans'},{...lot,category:'Fuel',unit:'US gal',size:1}]
 return d
}
test('coverage isolates locations, excludes expired stock and separates servings from weight',()=>{
 const d=fixture()
 const {coverage:[water,food,fuel]}=overview(d)
 assert.equal(water.quantity,22)
 assert.equal(water.missing,20)
 assert.equal(food.quantity,0)
 assert.equal(food.unmeasured,1)
 assert.equal(fuel.missing,5)
 d.plans[0].locations=['Bag']
 assert.equal(overview(d).coverage[0].quantity,2)
 assert.equal(overview(defaults()).coverage[0].days,0)
})
test('Ask uses current inventory and one-off people and days without changing the plan',()=>{
 const d=fixture()
 for(const q of ['How long will our supplies last?','How long will my water last for 4 people?','What is expiring next?','Show my inventory'])assert(inventoryIntent(q))
 for(const q of ['How do I store water?','What is a supply chain?'])assert(!inventoryIntent(q))
 assert.match(answerInventory('How long will my water last for 4 people for 3 days?',d),/short 14 L/)
 assert.match(answerInventory('What is expiring next?',d),/2000-01-01 · Jug/)
 assert.equal(d.plans[0].people,2)
 assert.equal(d.plans[0].days,7)
})
test('photo suggestions leave uncertain dates and quantities for review',()=>{
 assert.deepEqual(labelSuggestions('Spring Water','500 mL EXP 2031-05-03'),{name:'Spring Water',category:'Water',size:500,unit:'mL',expires:'2031-05-03'})
 assert.equal(labelSuggestions('Beans','EXP 02/03/28').expires,undefined)
 assert.equal(labelSuggestions('Beans','4 servings per container').size,4)
})
test('Personal inventory survives restart, rejects stale writes and leaves folder selection alone',t=>{
 const base=mkdtempSync(join(tmpdir(),'fb-stock-')),store=workspace(base)
 t.after(()=>{store.close();rmSync(base,{recursive:true,force:true})})
 const before=store.status()
 assert.equal(store.inventory().revision,0)
 assert.equal(store.inventory({revision:0,data:fixture()}).revision,1)
 assert(store.inventory({revision:0,data:defaults()}).conflict)
 assert.equal(store.status().id,before.id)
 store.close()
 assert.deepEqual(store.inventory().data,fixture())
 assert.equal(store.inventory({revision:1,data:defaults()}).revision,2)
 assert(store.inventory({revision:1,data:fixture()}).conflict)
})

test('stock filters separate storage location from product words and barcode fragments',()=>{
 const oscar={name:'KING OSCAR MACKEREL',location:'Pantry',category:'Food',code:'034800600955'}
 const water={name:'Water jug',location:'Car',category:'Water'}
 const carrots={name:'Canned carrots',location:'Carport',category:'Food'}
 const items=[oscar,water,carrots]
 assert.deepEqual(filterStock(items,{query:'car'}),[carrots])
 assert.deepEqual(filterStock(items,{location:'Car'}),[water])
 assert.deepEqual(filterStock(items,{category:'Food',location:'Car'}),[])
 assert.deepEqual(filterStock(items,{query:'mack OSC',location:'Pantry',category:'Food'}),[oscar])
 assert.deepEqual(filterStock(items,{query:'600 955'}),[oscar])
 assert.deepEqual(filterStock(items,{query:'pantry'}),[])
 assert.deepEqual(filterStock(items,{}),items)
})

test('water defaults to US gallons and preserves the stored liter rate on older plans',()=>{
 const d=defaults()
 assert.equal(overview(d).coverage[0].unit,'US gal')
 assert.equal(overview(d).coverage[0].missing,7)
 const plan=d.plans[0]
 plan.waterUnit='L'
 assert.equal(overview(d).coverage[0].daily,gallon)
 delete plan.waterUnit
 plan.rates.Water=3
 assert.equal(overview(d).coverage[0].daily,6/gallon)
 plan.waterUnit='Imperial gal'
 assert.equal(overview(d).coverage[0].daily,6/4.54609)
})

test('USDA data fills existing lots, including net weight vs one drained can',async()=>{
 const d=defaults()
 const sauce={serving:125,servingUnit:'grm',household:'1/2 cup (125g)',package:'24 ONZ',protein:.8,carbs:5.6,fat:0,calories:28}
 const fish={serving:80,servingUnit:'grm',household:'1 can drained (80g)',package:'4.05 oz',protein:20,carbs:0,fat:23.75,calories:300}
 const food={name:'Sauce',category:'Food',count:1,unit:'packages',size:1,code:'027000500118'}
 d.items=[food,{...food,name:'Fish',code:'034800600955',unit:'oz',size:4.05}]
 await readInventory({inventory:async()=>({data:d}),product:async code=>({product:code.endsWith('118')?sauce:fish})})
 assert.deepEqual(packageSize(sauce.package),{size:24,unit:'oz'})
 assert.equal(servingCount(d.items[1]),1)
 assert.equal(servingCount(food),24*28.349523125/125)
 assert.equal(food.facts.protein,1)
 assert.equal(d.items[1].facts.protein,16)
 assert.equal(overview(d).nutrition[1].quantity,16+servingCount(food))
 assert(inventoryIntent('How much protein do we have?'))
 assert(inventoryIntent('How many calories do we have?'))
 assert.match(answerInventory('How much protein do we have?',d),/21.443 g/)
})
test('unknown or incompatible portions stay partial and zero overrides are respected',()=>{
 const d=defaults()
 const item={category:'Food',unit:'g',size:500,count:3,facts:productNutrition({serving:100,servingUnit:'ml',protein:20})}
 d.items.push(item)
 assert.equal(servingCount(item),undefined)
 assert.equal(overview(d).nutrition[1].unknown,1)
 item.unit='L';item.size=0.5
 assert.equal(servingCount(item),5)
 item.perServing={protein:0};item.override=4
 assert.equal(overview(d).nutrition[1].quantity,0)
 assert.equal(overview(d).nutrition[1].unknown,0)
 assert.equal(overview(d).nutrition[0].unknown,1)
 assert.equal(overview(d).coverage[1].quantity,12)
 d.plans[0].targets.protein=0
 assert.equal(overview(d).nutrition[1].days,null)
})
test('Nutrition Facts extraction accepts grams and does not use daily percentages or two columns',()=>{
 const text='About 5 servings per container\nCalories 45\nTotal Fat 1g 1%\nSaturated Fat 0g\nTotal Carbohydrate 8g 3%\nProtein 2g'
 assert.deepEqual(parseNutritionLabel(text),{servings:5,calories:45,fat:1,carbs:8,protein:2})
 assert.deepEqual(parseNutritionLabel('Total Fat 12%\nProtein <1g'),{})
 assert.deepEqual(parseNutritionLabel('Per serving   Per container\n'+text),{})
 assert.deepEqual(parseNutritionLabel('per 100ml\nProtein 4g'),{})
})

test('a single stick serving does not imply a bag count or multiply a confirmed count twice',async()=>{
 const {packageFields}=await import('../public/stock.js')
 const item={category:'Food',count:1,size:1,unit:'packages',facts:{unit:'g',serving:14,household:'1 stick (14 g)',package:'1 stick 14g',calories:45}}
 assert.equal(servingCount(item),undefined)
 item.size=28
 assert.equal(servingCount(item),28)
 assert.equal(packageFields(item).size,1)
 assert.equal(servingCount({...item,override:30}),30)
 assert.equal(overview({...defaults(),items:[item]}).nutrition[0].quantity,1260)
})

test('Food days follow the lowest nutrition coverage even on a legacy servings plan',()=>{
 const d=defaults()
 d.plans[0].rates.Food=2
 d.items=[{name:'Stock',category:'Food',count:1,size:34.44,unit:'servings',location:'Pantry',
  perServing:{calories:1691/34.44,protein:133.4/34.44,carbs:38.1/34.44,fat:103/34.44}}]
 const food=overview(d).coverage[1]
 assert.equal(food.days.toFixed(2),'0.07')
 assert.equal(food.met,0)
 assert.deepEqual(food.limiting,['Carbs'])
 assert.match(answerInventory('How long will our food last?',d),/Food · 0.07 days · 0 of 4 targets met/)
 d.items[0].perServing.protein=21
 const {coverage,shortages}=overview(d)
 assert.equal(coverage[1].met,1)
 assert.deepEqual(shortages.map(c=>c.category),['Water','Calories','Carbs','Fat'])
 assert.doesNotMatch(shoppingText(shortages),/servings|Protein/)
 assert.match(shoppingText(shortages),/Carbs · 3811.9 g/)
 assert.doesNotMatch(answerInventory('How long will our food last?',d).split('\n')[1],/goal met/i)
})

test('Only active targets determine Food status and Ask recomputes for a different household',()=>{
 const d=defaults()
 d.items=[{name:'Stock',category:'Food',count:14,size:1,unit:'servings',perServing:{protein:50}}]
 const plan=d.plans[0]
 plan.targets={calories:0,protein:50,carbs:0,fat:0}
 const food=overview(d).coverage[1]
 assert.equal(food.days,7)
 assert.equal(food.partial,false)
 assert.match(foodStatus(food),/Goal met/)
 assert.match(answerInventory('How long will our food last for 4 people?',d),/Food · 3.5 days · 0 of 1/)
 plan.targets.protein=0
 const off=overview(d).coverage[1]
 assert.equal(off.days,null)
 assert.match(foodStatus(off),/No nutrition targets/)
 assert.deepEqual(overview(d).shortages.map(c=>c.category),['Water'])
})

test('Missing labels, expired food and other locations cannot fill nutrition gaps',()=>{
 const d=defaults()
 d.plans[0].locations=['Pantry']
 const lot={name:'Stock',category:'Food',location:'Pantry',count:20,size:1,unit:'servings',perServing:{...d.plans[0].targets}}
 d.items=[{...lot,expires:'2001-01-01'},{...lot,location:'Car'},{...lot,perServing:{protein:50}}]
 const {coverage,shortages}=overview(d)
 assert.equal(coverage[1].partial,true)
 assert.equal(coverage[1].met,1)
 assert.equal(coverage[1].days,0)
 assert.match(shoppingText(shortages),/check incomplete labels/)
 d.items.push(lot)
 assert.equal(overview(d).coverage[1].met,4)
})

test('empty and partly filled containers separate capacity from water available to the plan',()=>{
 const d=defaults(),plan=d.plans[0]
 plan.rates.Water=gallon
 const tank={name:'Tank',category:'Water',waterType:'drinking',location:'Garage',unit:'US gal',...bulkFields(0,'US gal',100)}
 d.items=[tank]
 let water=overview(d).coverage[0]
 assert.equal(water.quantity,0)
 assert.equal(water.room,100)
 assert.equal(water.missing,14)
 assert.match(answerInventory('Show my inventory',d),/Tank · 0 of 100 US gal on hand/)
 Object.assign(tank,bulkFields(5.5,'US gal',100))
 d.items.push({category:'Water',name:'Bottles',location:'Garage',count:2,size:gallon,unit:'L'})
 water=overview(d).coverage[0]
 assert.equal(water.quantity,7.5)
 assert.equal(water.days,3.75)
 assert.equal(water.missing,6.5)
 assert.match(answerInventory('How long will our water last?',d),/94.5 US gal unused capacity/)
 plan.waterUnit='L'
 assert.ok(Math.abs(overview(d).coverage[0].room-94.5*gallon)<1e-8)
 plan.locations=['Car']
 assert.equal(overview(d).coverage[0].room,0)
})

test('direct quantities work without a capacity and reject overfilling and fractional pieces',()=>{
 assert.equal(stockAmount({...bulkFields(2.5,'kg'),unit:'kg'}),'2.5 kg on hand')
 assert.throws(()=>bulkFields(2.5,'pieces'))
 assert.throws(()=>bulkFields(101,'L',100))
 assert.throws(()=>bulkFields(-1,'L'))
 const d=defaults()
 d.items=[{category:'Fuel',unit:'US gal',...bulkFields(10,'US gal',10)},
  {category:'Food',unit:'servings',...bulkFields(4,'servings'),perServing:{calories:120}}]
 assert.equal(overview(d).coverage[2].room,0)
 assert.equal(overview(d).nutrition[0].quantity,480)
})

test('pool, unknown water and filtration equipment never inflate drinking water coverage',()=>{
 const d=defaults()
 d.plans[0].rates.Water=gallon
 const pool={category:'Water',name:'Pool',location:'Yard',unit:'US gal',waterType:'utility',...bulkFields(12000,'US gal')}
 d.items=[pool,{...pool,name:'Rain',waterType:'unknown',...bulkFields(2,'US gal')},
  {name:'Straw',category:'Equipment',count:3,size:1,unit:'pieces'},
  {category:'Water',name:'Bottled',unit:'US gal',count:2,size:1}]
 const {coverage:[water],shortages}=overview(d)
 assert.equal(water.days,1)
 assert.equal(water.utility,12000)
 assert.equal(water.untreated,2)
 assert.equal(shortages[0].missing,12)
 assert.match(answerInventory('How long will our water last?',d),/12000 US gal utility water/)
 assert.match(answerInventory('Show my inventory',d),/Pool · 12000 US gal on hand · Utility water/)
})

test('two bladders track container count independently of combined water volume',()=>{
 const d=defaults()
 const lot={name:'Bladders',unit:'US gal',category:'Water',waterType:'drinking',...bulkFields(0,'US gal',100,2)}
 d.items=[lot]
 assert.equal(overview(d).coverage[0].room,200)
 assert.equal(overview(d).coverage[0].days,0)
 Object.assign(lot,bulkFields(200,'US gal',100,2))
 assert.equal(lot.containers,2)
 assert.equal(overview(d).coverage[0].quantity,200)
 assert.equal(overview(d).coverage[0].days,200)
 assert.match(stockAmount(lot),/2 × 100 US gal/)
 assert.throws(()=>bulkFields(201,'US gal',100,2))
 assert.throws(()=>bulkFields(1,'US gal',100,1.5))
})
test('drinking coverage and hygiene are independent for pool water and what-if questions',()=>{
 const d=defaults()
 d.plans[0].rates.Hygiene=gallon/4
 d.items=[{category:'Water',name:'Pool',unit:'US gal',waterType:'utility',...bulkFields(12000,'US gal')},
  {category:'Water',name:'Jug',unit:'US gal',waterType:'drinking',...bulkFields(5,'US gal')}]
 const {coverage:[water],shortages}=overview(d)
 assert.equal(water.days,5)
 assert.equal(water.missing,2)
 assert.equal(water.hygieneGoal,3.5)
 assert.doesNotMatch(shoppingText(shortages),/Hygiene/)
 const q='How long will our drinking water last for 4 people?'
 assert(inventoryIntent(q))
 assert.match(answerInventory(q,d),/2.5 days at 0.5 US gal per person per day/)
 d.items.shift()
 assert.equal(overview(d).coverage[0].days,5)
 assert.match(shoppingText(overview(d).shortages),/Hygiene water · 3.5 US gal/)
})

test('Household includes future locations after saving and stock filters never limit the plan',()=>{
 const d=JSON.parse(JSON.stringify(defaults()))
 const jug={name:'Jug',category:'Water',location:'Pantry',size:1,unit:'US gal',count:1}
 d.items.push(jug)
 assert.equal(overview(d).coverage[0].quantity,1)
 d.items.push({...jug,location:'Bathrooms',size:5})
 assert.equal(filterStock(d.items,{location:'Pantry'}).length,1)
 assert.equal(overview(d).coverage[0].quantity,6)
 assert.match(answerInventory('How long will our water last?',d),/6 days/)
 const pantry={...d.plans[0],locations:['Pantry']}
 assert.equal(overview(d,pantry).coverage[0].quantity,1)
 assert.deepEqual(d.plans[0].locations,[])
})

test('expiry sorting keeps undated lots last and preserves inventory order',()=>{
 const lots=[{name:'Tank 2',expires:''},{name:'Tank 10',expires:'2030-01-01'},{name:'First',expires:'2029-12-31'}]
 assert.deepEqual(sortStock(lots,'expires'),[lots[2],lots[1],lots[0]])
 assert.deepEqual(sortStock(lots,'expires',true),[lots[1],lots[2],lots[0]])
 assert.deepEqual(sortStock(lots,'name').map(i=>i.name),['First','Tank 2','Tank 10'])
 assert.equal(lots[0].name,'Tank 2')
})

test('full container increments preserve the existing partial fill and never go negative',()=>{
 const d=defaults()
 const i={category:'Water',waterType:'drinking',unit:'US gal',bulk:true,containers:2,capacity:200,size:200,count:1}
 d.items=[i]
 setStockCount(i,3)
 assert.equal(i.capacity,300)
 assert.equal(overview(d).coverage[0].quantity,300)
 Object.assign(i,bulkFields(60,'US gal',100,2))
 setStockCount(i,3)
 assert.equal(overview(d).coverage[0].quantity,160)
 assert.equal(overview(d).coverage[0].room,140)
 setStockCount(i,2)
 assert.equal(i.size,60)
 setStockCount(i,1)
 assert.equal(i.size,0)
 setStockCount(i,0)
 assert.equal(i.capacity,0)
 setStockCount(i,1)
 assert.equal(i.capacity,100)
 assert.equal(overview(d).coverage[0].quantity,100)
 assert.throws(()=>setStockCount(i,1.2))
 const pack={count:3,size:2}
 setStockCount(pack,5)
 assert.deepEqual(pack,{count:5,size:2})
})

test('partial bags affect the stock table, Ask, nutrition and shopping until finished',()=>{
 const data=defaults()
 const bag={name:'Beef sticks',location:'Pantry',category:'Food',count:1,size:1,unit:'packages',
  facts:{unit:'g',serving:14,household:'1 stick (14g)',package:'1 stick 14g',labelCount:28,calories:45,protein:4,fat:3,carbs:0}}
 data.items.push(bag)
 setRemainingServings(bag,26)
 assert.equal(bag.count,1)
 assert.equal(servingCount(bag),28)
 assert.equal(remainingServings(bag),26)
 const {nutrition,coverage,shortages}=overview(JSON.parse(JSON.stringify(data)))
 assert.deepEqual(nutrition.map(c=>c.quantity),[1170,104,0,78])
 assert.equal(coverage[1].quantity,26)
 assert.equal(shortages.find(c=>c.category==='Protein').missing,596)
 assert.match(answerInventory('Show my inventory',data),/26 servings left/)
 setStockCount(bag,2)
 assert.equal(remainingServings(bag),54)
 setRemainingServings(bag,28)
 assert.equal(bag.count,1)
 assert.equal(remainingServings(bag),28)
 setRemainingServings(bag,0)
 assert.equal(bag.count,0)
 setStockCount(bag,1)
 assert.equal(remainingServings(bag),28)
})

test('serving corrections respect fractions, full package limits and cleared lots',()=>{
 const box={category:'Food',count:2,size:5.5,unit:'servings'}
 setRemainingServings(box,7.25)
 assert.equal(remainingServings(box),7.25)
 setRemainingServings(box,8.25)
 assert.equal(remainingServings(box),8.25)
 for(const invalid of [12,-1,NaN,Infinity])assert.throws(()=>setRemainingServings(box,invalid))
 assert.equal(remainingServings(box),8.25)
 setStockCount(box,1)
 assert.equal(remainingServings(box),2.75)
 setStockCount(box,0)
 setStockCount(box,1)
 assert.equal(remainingServings(box),5.5)
 assert.throws(()=>setRemainingServings({category:'Food',unit:'packages',count:1},1))
})

test('rounded serving labels leave precise nutrition and partial deductions intact',()=>{
 const d=defaults()
 const item={name:'Sauce',category:'Food',count:1,unit:'packages',size:1,override:5.443108,perServing:{calories:100}}
 d.items=[item]
 assert.equal(servingLabel(remainingServings(item)),'5.4')
 assert.equal(servingLabel(28),'28')
 assert.equal(servingLabel(0.02),'<0.1')
 assert.equal(overview(d).nutrition[0].quantity,5.443108*100)
 setRemainingServings(item,remainingServings(item)-1)
 assert.equal(remainingServings(item),4.443108)
 assert.match(answerInventory('Show my inventory',d),/4.4 servings left/)
})
test('volume counter keeps the container count through partial draws, emptying and refilling',()=>{
 const d=defaults()
 const tank={category:'Water',unit:'US gal',waterType:'drinking',...bulkFields(200,'US gal',100,2)}
 d.items=[tank]
 for(const value of [199,26.5,0,200]){
  setWaterLeft(tank,value)
  assert.equal(tank.containers,2)
  const water=overview(d).coverage[0]
  assert.equal(water.quantity,value)
  assert.equal(water.room,200-value)
  assert.equal(water.days,value)
 }
 for(const bad of [201,-1,NaN])assert.throws(()=>setWaterLeft(tank,bad))
 const pool={category:'Water',unit:'L',waterType:'utility',...bulkFields(1000,'L')}
 setWaterLeft(pool,999)
 assert.equal(pool.size,999)
})

test('opened water cases count only remaining bottles in each plan and Ask',()=>{
 const d=defaults()
 const home=d.plans[0]
 home.waterUnit='L'
 home.locations=['Pantry']
 const away={...home,name:'Bug Out',locations:['Car']}
 d.plans.push(away)
 const water={id:'a',name:'Spring water',location:'Pantry',category:'Water',size:500,unit:'mL',count:4,bottlesPerCase:24,expires:'2099-01-01'}
 d.items.push(water)
 const liters=plan=>overview(d,plan).coverage[0].quantity
 assert.equal(liters(home),48)
 for(const n of [-1,97,1.5,NaN])assert.throws(()=>setBottlesLeft(water,n))
 setBottlesLeft(water,95)
 assert.equal(water.count,4)
 assert.equal(liters(home),47.5)
 assert.match(answerInventory('show inventory',d),/95 bottles left/)
 moveStock(d.items,'a','Car',1,'b')
 assert.equal(bottlesLeft(water),71)
 assert.equal(liters(home),35.5)
 assert.equal(liters(away),12)
 assert.equal(liters({...home,locations:[]}),47.5)
 assert.equal(d.items[1].expires,water.expires)
 setBottlesLeft(water,48)
 assert.equal(water.count,2)
 setStockCount(water,3)
 assert.equal(bottlesLeft(water),72)
 setBottlesLeft(water,0)
 assert.equal(water.count,0)
 assert.equal(liters(home),0)
})
test('moving food preserves nutrition and a partial package without duplicating stock',()=>{
 const d=defaults()
 const bag={id:'bag',name:'Sticks',location:'Pantry',category:'Food',size:28,unit:'servings',count:2,usedServings:2,perServing:{protein:4}}
 d.items.push(bag)
 for(const n of [-1,0,3,1.5])assert.throws(()=>moveStock(d.items,'bag','Car',n,'b'))
 assert.throws(()=>moveStock(d.items,'bag','pantry',1,'b'))
 moveStock(d.items,'bag','Car',1,'b')
 assert.deepEqual(d.items.map(remainingServings),[26,28])
 assert.equal(overview(d).nutrition.find(c=>c.category==='Protein').quantity,216)
 moveStock(d.items,'bag','Car',1,'c')
 assert.equal(d.items.length,2)
 assert.equal(bag.location,'Car')
 assert.equal(remainingServings(bag),26)
})

test('table combines exact locations with other filters independently of coverage',()=>{
 const data=defaults()
 data.items=['Pantry','Bathroom','Car','Carport'].map(location=>({name:'Water bottle',category:'Water',location,count:1,size:1,unit:'US gal'}))
 data.plans[0].locations=['Pantry','Bathroom']
 const {items}=overview(data)
 assert.deepEqual(filterStock(data.items,{locations:['Bathroom','Pantry'],query:'bott',category:'Water'}),items)
 assert.deepEqual(filterStock(data.items,{locations:['Car']}),[data.items[2]])
 assert.deepEqual(filterStock(items,{locations:[]}),items)
 assert.deepEqual(filterStock(items,{locations:['Car']}),[])
 assert.equal(overview(data).coverage[0].quantity,2)
})
test('water container moves preserve capacity and remaining water, fullest first',()=>{
 const lot={id:'tank',location:'Bathroom',category:'Water',unit:'US gal',...bulkFields(125,'US gal',100,2)}
 const items=[lot]
 for(const n of [0,1.5,3])assert.throws(()=>moveStock(items,'tank','Car',n,'new'))
 moveStock(items,'tank','Car',1,'new')
 assert.deepEqual(items.map(i=>[i.location,i.containers,i.size,i.capacity]),[['Bathroom',1,25,100],['Car',1,100,100]])
 moveStock(items,'tank','Garage',1,'unused')
 assert.equal(items.length,2)
 assert.equal(lot.location,'Garage')
})
