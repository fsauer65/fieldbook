import test from 'node:test'
import assert from 'node:assert/strict'
import {storageGuide,storageMatch,reviewDate,storageFoods} from '../public/food-storage.js'
import {stockDate,datedLabel,answerInventory,sortStock,overview,defaults,moveStock} from '../public/stock.js'

test('only specific products suggest a storage category and no unsupported pair produces a date',()=>{
 assert.equal(storageMatch("Hunt's Tomato Sauce 24 oz Can"),'acid')
 assert.equal(storageMatch('Canned green beans'),'low')
 assert.equal(storageMatch('Raw ground beef'),'ground')
 for(const name of ['Home-canned tomatoes','Tomato soup','Infant formula','Ground beef seasoning','Beef sticks','Rice','Chicken broth'])assert.equal(storageMatch(name),'')
 for(const [food,storage,start] of [['eggs','freezer','2026-06-01'],['bacon','fridge','2026-02-30'],['low','pantry',''],['unknown','pantry','2026-01-01']])assert.equal(reviewDate(food,storage,start),'')
})

test('guide uses the short end of each range and clamps calendar months without timezone drift',()=>{
 assert.equal(reviewDate('low','pantry','2024-02-29'),'2026-02-28')
 assert.equal(reviewDate('acid','pantry','2026-06-30'),'2027-06-30')
 assert.equal(reviewDate('bacon','freezer','2024-01-31'),'2024-02-29')
 assert.equal(reviewDate('eggs','fridge','2026-03-01'),'2026-03-22')
 assert.equal(reviewDate('ground','fridge','2026-12-31'),'2027-01-01')
 assert.equal(reviewDate('ground','freezer','2026-11-30'),'2027-02-28')
 assert.equal(storageGuide('openLunch','fridge').event,'Opened')
 assert.equal(storageGuide('soup','freezer').event,'Frozen')
 for(const food of Object.keys(storageFoods))assert.ok(['fridge','freezer','pantry'].some(s=>reviewDate(food,s,'2026-04-01')))
})

test('review dates remain distinct from package dates through moves, planning, sorting and Ask',()=>{
 const data=defaults()
 const a={id:'a',category:'Food',name:'Green beans',unit:'servings',size:3,count:2,location:'Pantry',expires:'2029-05-06',review:{date:'2028-04-01',food:'low',storage:'pantry',start:'2026-04-01'}}
 const b={...a,id:'b',expires:'2027-01-01'}
 assert.equal(stockDate(b),b.expires)
 assert.equal(datedLabel(b),b.expires)
 assert.equal(stockDate({...a,expires:''}),a.review.date)
 assert.deepEqual(sortStock([a,b],'expires'),[b,a])
 data.items=[a]
 moveStock(data.items,'a','Kitchen',1,'c')
 assert.equal(data.items[1].expires,'2029-05-06')
 assert.match(answerInventory('What is expiring next?',data),/2028-04-01 \(estimated review\)/)
 assert.equal(overview(data,data.plans[0],'2028-04-01').coverage[1].quantity,6)
 assert.equal(overview(data,data.plans[0],'2028-04-02').coverage[1].quantity,0)
})
