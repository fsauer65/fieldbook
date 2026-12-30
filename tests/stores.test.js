import test from 'node:test'
import {parseNote,noteSource} from '../public/markdown.js'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {mkdtempSync,mkdirSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {groceryStores} from '../business.js'
import {effectiveStores,branchFor,branchKey,chainFor,storeHints,storeProducts,shoppingStops,tripParts} from '../public/stores.js'
import {shoppingNote} from '../public/shopping.js'

test('directory honors decimal radii, chooses nearest branches and does not truncate chains',t=>{
 const dir=mkdtempSync(join(tmpdir(),'retailers-'))
 t.after(()=>rmSync(dir,{recursive:true,force:true}))
 assert.equal(groceryStores([0,0],25,dir).installed,false)
 for(const miles of [0,-2,NaN,Infinity,'5'])assert.throws(()=>groceryStores([0,0],miles,dir))
 mkdirSync(join(dir,'US'))
 const db=new DatabaseSync(join(dir,'US','stores.sqlite'))
 db.exec('CREATE TABLE stores(name,address,city,state,lat,lon)')
 const insert=db.prepare("INSERT INTO stores VALUES (?,?,'Town','AZ',0,?)")
 const add=(name,lon)=>insert.run(name,name,lon)
 add('Walmart 01',.1)
 add('Wal-Mart 02',.08)
 for(const name of ['Target','Wegmans','Costco Wholesale','Sam’s Club','Fry’s 12','Whole Foods Market','Food Lion','Safeway','Publix'])add(name,.36)
 db.close()
 assert.equal(groceryStores([0,0],5.5,dir).results.length,0)
 assert.equal(groceryStores([0,0],5.6,dir).results[0].name,'Wal-Mart 02')
 const {results}=groceryStores([0,0],25,dir)
 assert.equal(results.length,10)
 assert.deepEqual(results[0].locations.map(b=>b.name),['Wal-Mart 02','Walmart 01'])
 assert.equal(groceryStores([0,0],6,dir).results[0].locations.length,1)
})
test('recognized store labels are constrained by range and favorites; unknown brands stay unassigned',()=>{
 assert.equal(chainFor("FRY'S 007"),"Fry's")
 assert.equal(chainFor('Walmartish'),undefined)
 assert.deepEqual(storeHints({brand:'Brand',name:'Brussels sprouts'}).stores,[])
 const items=['365 WHOLE FOODS MARKET','Kirkland Signature','Great Value','Simple Truth','Other'].map(brand=>({brand,...storeHints({brand})}))
 const nearby=['Whole Foods','Walmart',"Fry's"].map(chain=>({chain}))
 const any=storeProducts(items,{mode:'nearby'},nearby)
 assert.deepEqual(any.map(i=>i.store),['Whole Foods','Walmart',"Fry's",''])
 assert.deepEqual(storeProducts(items,{mode:'favorites',favorites:['Costco','Walmart']},nearby).map(i=>i.store),['Walmart',''])
 assert.equal(storeProducts(items,{}).length,1)
 assert.equal(storeProducts(items,{mode:'all'}).length,5)
 assert.deepEqual(storeHints({brand:'Other',stores:'Target,WALMART,Unknown'}).reported,['Target','Walmart'])
 assert.deepEqual(storeHints({brand:'Other',owner:'Whole Foods Market, Inc.'}).stores,['Whole Foods'])
})
test('shopping route visits each chain once, with an optional return and contiguous ten-point parts',()=>{
 const start={lat:33,lon:-112,live:true}
 const shops=Array.from({length:21},(_,i)=>({lat:33,lon:-111-i*.04,chain:'Shop '+i}))
 const one=shoppingStops(start,[shops[0],shops[1],shops[0]],false)
 assert.deepEqual(one,[start,shops[1],shops[0]])
 const route=shoppingStops(start,shops,true)
 assert.equal(route.length,23)
 assert.equal(route.at(-1).lon,start.lon)
 assert.equal(route.at(-1).live,false)
 const parts=tripParts(route)
 assert.deepEqual(parts.map(p=>p.length),[10,10,5])
 assert.deepEqual(parts.flatMap((p,i)=>i?p.slice(1):p),route)
 assert.equal(new Set(route.slice(1,-1).map(s=>s.chain)).size,21)
})
test('saved shopping notes group package counts by chain and keep unassigned supplies',()=>{
 const item={group:'rice',count:1,pack:'500 g',name:'White rice',store:'Costco'}
 const note=shoppingNote([item,{...item,store:'',name:'Pasta'},{...item,name:'More rice'}],[],[{category:'Water',missing:2,unit:'L'}])
 const doc=parseNote(noteSource(note))
 const headings=[],items=[]
 doc.descendants(node=>{
  if(node.marks.some(mark=>mark.type.name==='strong'))headings.push(node.textContent)
  if(node.type.name==='list_item')items.push(node.textContent)
 })
 assert.deepEqual(headings,['Costco','Any store','Other supplies'])
 assert.equal(items.length,4)
 assert.equal(note.match(/Costco/g).length,1)
 assert.match(note,/Costco.*More rice.*Any store.*Pasta.*Other supplies.*Drinking water/s)
})
test('an in-range branch override wins for this trip and leaves the saved preference intact',()=>{
 const locations=['33rd Ave','Oak St','Beardsley Rd'].map((address,i)=>{
  const b={chain:'Costco',city:'Phoenix',state:'AZ',address,lat:33.45+i/10,lon:-112}
  return {...b,key:branchKey(b)}
 })
 const group={chain:'Costco',locations}
 const preferred={Costco:{key:locations[2].key}}
 const override={Costco:locations[1].key}
 assert.equal(branchFor(group),locations[0])
 assert.equal(branchFor(group,preferred,null),locations[2])
 assert.equal(branchFor(group,preferred),locations[2])
 assert.equal(branchFor(group,preferred,override),locations[1])
 assert.equal(branchFor({...group,locations:locations.slice(0,1)},preferred),locations[0])
 assert.equal(branchFor(group,preferred),locations[2])
 assert.equal(branchKey({...locations[2],lat:0,address:'BEARDSLEY RD.'}),locations[2].key)
})
test('older nearby selections activate favorites while a deliberate new any-chain choice is honored',()=>{
 const prefs={mode:'nearby',favorites:['Costco','Albertsons','WinCo'],miles:10,origin:'gps'}
 const nearby=[...prefs.favorites,'Whole Foods'].map(chain=>({chain}))
 const products=['365 WHOLE FOODS MARKET','Kirkland Signature','Signature Select','WinCo'].map(brand=>({brand,...storeHints({brand})}))
 const filtered=storeProducts(products,effectiveStores(prefs),nearby)
 assert.deepEqual(filtered.map(p=>p.store),prefs.favorites)
 assert.equal(storeProducts(products,effectiveStores({...prefs,preferred:{}}),nearby).length,4)
 assert.equal(effectiveStores({...prefs,favorites:[]}).mode,'nearby')
})
test('US Ahold labels are excluded from unrelated nearby favorites',()=>{
 const items=['AHOLD',"Nature’s Promise",'Foodhold','Good Graces',"Nature's Basket",'Open Nature'].map(brand=>({brand,...storeHints({brand})}))
 const favorites=['Costco','Albertsons','WinCo']
 const nearby=[...favorites,'Stop & Shop','Food Lion','Giant Eagle'].map(chain=>({chain}))
 assert.deepEqual(storeProducts(items,{mode:'favorites',favorites},nearby).map(i=>i.brand),['Open Nature'])
 assert.equal(storeProducts(items,{mode:'nearby'},nearby)[0].store,'Stop & Shop')
 assert.deepEqual(storeHints({brand:'Giant Eagle'}).stores,['Giant Eagle'])
 assert(!storeHints({owner:'Ahold USA, Inc.'}).stores.includes('Albertsons'))
})
