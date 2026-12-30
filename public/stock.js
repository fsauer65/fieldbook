import {convert} from './field-math.js'
export function parseNutritionLabel(raw){
 const text=raw.replace(/[*_]/g,'').replace(/\r/g,'')
 if(/\bcalories\s+\d+\s+(?:\|\s*)?\d+\b|\b(?:protein|total fat|total carb\w*)\s+\d+(?:\.\d+)?\s*g[^\n]*\d+\s*g\b/i.test(text))return {}
 if(/per\s+(?:container|package|100\s*(?:g|ml))\b/i.test(text.replace(/\d+(?:\.\d+)?\s+servings?\s+per (?:container|package)/gi,''))||/as prepared|per column/i.test(text))return {}
 const values={}
 for(const [key,regex] of Object.entries({
  servings:/\b(\d+(?:\.\d+)?)\s+servings?\s+per\s+(?:container|package)\b/i,
  calories:/\bcalories[ \t:\n]+(\d{1,4})\b(?![.,]\d|\s*%)/i,
  protein:/\bprotein[ \t:]+(\d+(?:\.\d+)?)\s*g\b/i,
  carbs:/\btotal carb(?:ohydrate)?s?\.?[ \t:]+(\d+(?:\.\d+)?)\s*g\b/i,
  fat:/\btotal fat[ \t:]+(\d+(?:\.\d+)?)\s*g\b/i
 })){
  const hits=[...text.matchAll(new RegExp(regex,'ig'))]
  if(hits.length===1)values[key]=Number(hits[0][1])
 }
 return values
}


export const reference={calories:2000,protein:50,carbs:275,fat:78}
export const nutrients={calories:'Calories',protein:'Protein',carbs:'Carbs',fat:'Fat'}
export const gallon=convert(1,'US gal','L')
export const waterUnits=['US gal','L','Imperial gal']
export const waterUnit=plan=>plan.waterUnit||'US gal'
export const waterAmount=(liters,unit)=>convert(liters,'L',unit)

// Branded foods use a 100 g or 100 mL basis. Never infer density.
export function packageSize(text=''){
 const normalized=text.trim().replace(/\s+[e℮]$/i,'').replace(/(\d),(\d{1,2})(?=\s*[a-z])/gi,'$1.$2')
  .replace(/millilit(?:re|er)s?$/i,'mL').replace(/lit(?:re|er)s?$/i,'L').replace(/^(\d+(?:\.\d+)?)\s*cl$/i,(_,n)=>Number(n)*10+' mL')
 const parts=normalized.split('/').map(s=>s.trim().match(/^(\d+(?:\.\d+)?)\s*(oz|onz|g|grm|kg|kgm|lb|lbr|ml|mlt|l|ltr|fl oz|flo|gll)\.?$/i))
 if(parts.some(m=>!m||+m[1]<=0))return
 const sizes=parts.map(([,size,u])=>({size:+size,unit:({onz:'oz',grm:'g',kgm:'kg',lbr:'lb',ml:'mL',mlt:'mL',l:'L',ltr:'L',flo:'US fl oz','fl oz':'US fl oz',gll:'US gal'})[u.toLowerCase()]||u.toLowerCase()}))
 return sizes.find(s=>['g','mL'].includes(s.unit))||sizes[0]
}
export function productNutrition(product){
 if(!(product?.serving>0))return
 const unit=({g:'g',gm:'g',grm:'g',ml:'mL',mlt:'mL'})[product.servingUnit?.toLowerCase()]
 if(!unit)return
 const result={source:product.source||'USDA FoodData Central',serving:product.serving,unit,household:product.household||'',package:product.package}
 for(const key of Object.keys(nutrients)){
  const amount=product[key]
  if(Number.isFinite(amount)&&amount>=0)result[key]=amount*product.serving/100
 }
 const label=product.label
 if(label?.serving===result.serving&&label.unit===unit.toLowerCase()&&
    Number.isFinite(label.count)&&label.count>0&&label.count<=10000){
  const expected=servingCount({unit:'packages',size:1,facts:result})
  if(expected&&Math.abs(expected-label.count)>Math.max(.5,expected*.1))return result
  result.labelCount=label.count
  // Prefer catalog nutrients unless the macro totals cannot explain the listed energy.
  const energy=4*(result.protein+result.carbs)+9*result.fat
  const inconsistent=result.source==='Open Food Facts'&&result.calories>0&&energy<result.calories*.5
  for(const key of ['protein','carbs','fat']){
   if((result[key]==null||inconsistent)&&Number.isFinite(label[key])&&label[key]>=0&&label[key]<=result.serving)result[key]=label[key]
  }
 }
 return result
}
// Some catalogs describe one inner unit but give no outer pack count.
// Preserve a previously entered inner count when it matches one serving.
export function packageFields(item){
 const f=item.facts
 if(item.unit==='packages'&&f?.unit==='g'&&/^1 stick\b/i.test(f.household)){
  const single=f.package?.match(/^1 stick\s*\(?(\d+(?:\.\d+)?)\s*g\)?$/i)
  if(single&&+single[1]===f.serving)return {...item,size:1,override:item.override||(item.size>1?item.size:undefined)}
 }
 return item
}
export function servingCount(item){
 item=packageFields(item)
 if(item.unit==='servings')return item.size
 if(item.override>0)return item.override
 const facts=item.facts
 if(!facts?.serving)return
 if(facts.labelCount>0){
  const original=packageSize(facts.package)
  if(item.unit==='packages')return facts.labelCount*item.size
  if(original?.unit===item.unit&&original.size===item.size)return facts.labelCount
 }
 const perContainer=facts.household.match(/^\s*(?:1|one)\s+(?:can|package|bottle|container|pouch|bag)\b(?!\s+of)/i)
 if(perContainer)return item.unit==='packages'?item.size:1
 if(/drained|prepared|reconstituted|dry mix|as consumed/i.test(facts.household))return
 const pack=item.unit==='packages'?packageSize(facts.package):item
 if(!pack)return
 try{return convert(pack.size,pack.unit,facts.unit)/facts.serving*(item.unit==='packages'?item.size:1)}
 catch{return}
}
// A lot is full packages plus at most one partially used package.
export const roundServings=n=>Number(n.toFixed(1))
export const servingLabel=n=>n>0&&roundServings(n)===0?'<0.1':String(roundServings(n))
export function remainingServings(item){
 const perPack=servingCount(item)
 if(!perPack)return
 return Math.max(0,perPack*item.count-(item.usedServings||0))
}
export function setRemainingServings(item,left){
 const perPack=servingCount(item)
 if(item.category!=='Food'||item.bulk||!perPack)throw Error('Set servings per package first.')
 const total=perPack*item.count
 if(!Number.isFinite(left)||left<0||left>total+1e-9)throw Error('Enter a quantity between 0 and '+servingLabel(total)+'.')
 // Finished packages fall out of stock. Avoid an extra package from decimal roundoff.
 const count=left>0?Math.max(1,Math.ceil(left/perPack-1e-10)):0
 const used=perPack*count-left
 item.count=count
 if(used>1e-9)item.usedServings=used
 else delete item.usedServings
}
export async function readInventory(api){
 const result=await api.inventory()
 const products=new Map()
 for(const item of result.data?.items||[]){
  if(item.category!=='Food'||item.facts?.labelCount)continue
  const code=gtin(item.code||'')
  if(!code)continue
  if(!products.has(code)){
   try{products.set(code,productNutrition((await api.product(code)).product))}
   catch{continue}
  }
  const fresh=products.get(code)
  if(fresh&&(!item.facts||(fresh.labelCount&&fresh.source===item.facts.source&&fresh.unit===item.facts.unit&&fresh.serving===item.facts.serving)))item.facts=fresh
 }
 return result
}
function nutritionCoverage(food,plan){
 return Object.entries(nutrients).map(([key,category])=>{
  const daily=plan.people*(plan.targets?.[key]??reference[key])
  let quantity=0,unknown=0
  for(const item of food){
   const servings=remainingServings(item)
   const value=item.perServing?.[key]??item.facts?.[key]
   if(!servings||!Number.isFinite(value)){unknown++;continue}
   quantity+=servings*value
  }
  return {category,unit:key==='calories'?'kcal':'g',daily,quantity,unknown,days:daily?quantity/daily:null,missing:Math.max(0,plan.days*daily-quantity)}
 })
}

export const categories={
 Water:['US gal','L','mL','US fl oz','Imperial gal'],
 Food:['servings','g','kg','oz','lb','packages','mL','L','US fl oz','US gal'],
 Fuel:['US gal','L','mL','Imperial gal'],
 Batteries:['pieces'],Equipment:['pieces'],Other:['pieces','packages','L','kg']
}
export const defaults=()=>({items:[],plans:[{name:'Household',people:2,days:7,locations:[],waterUnit:'US gal',targets:{...reference},rates:{Water:gallon/2,Hygiene:0,Fuel:0}}],active:0})
export const day=(date=new Date())=>new Date(+date-date.getTimezoneOffset()*60000).toISOString().slice(0,10)
export const format=n=>Number(n.toFixed(3)).toString()
export function gtin(raw){
 const digits=raw.trim().replace(/[ -]/g,'')
 if(!/^(?:\d{8}|\d{12,14})$/.test(digits)||/^0+$/.test(digits))return ''
 const sum=[...digits].reverse().reduce((n,c,i)=>n+Number(c)*(i%2?3:1),0)
 return sum%10?'':digits.padStart(14,'0')
}
export function labelSuggestions(name,text){
 const info={name:name.trim().slice(0,160)}
 const size=text.match(/\b(\d+(?:\.\d+)?)\s*(mL|L|fl oz|gal|g|kg|lb|oz|servings? per container)\b/i)
 const unit=size?.[2].toLowerCase()
 const water=/\bwater\b/i.test(name)&&!/(coconut|vitamin|sparkling|flavored|tonic|micellar|distilled water for)/i.test(name)
 if(water)info.category='Water'
 if(size&&Number(size[1])>0){
  const u=({'ml':'mL',l:'L','fl oz':'US fl oz',gal:'US gal'})[unit]
  if(water&&u)Object.assign(info,{unit:u,size:Number(size[1])})
  if(!water&&!u)Object.assign(info,{category:'Food',unit:unit.startsWith('serving')?'servings':unit,size:Number(size[1])})
 }
 const exp=text.match(/\b(?:exp(?:ires|iry|iration)?|use by|best (?:before|by))[:.\s-]*(20\d\d-\d\d-\d\d)\b/i)
 if(exp)info.expires=exp[1]
 return info
}

function words(text){
 return text.toLowerCase().normalize('NFD').replace(/\p{M}/gu,'').match(/[\p{L}\p{N}]+/gu)||[]
}
export function filterStock(items,{query='',location='',locations=location?[location]:[],category=''}={}){
 const terms=words(query)
 const digits=/^[\d -]+$/.test(query)?query.replace(/[ -]/g,''):''
 return items.filter(item=>{
  if(locations.length&&!locations.includes(item.location))return false
  if(category&&item.category!==category)return false
  if(!query.trim())return true
  if(digits&&item.code?.replace(/[ -]/g,'').includes(digits))return true
  const product=words(item.name)
  return terms.length>0&&terms.every(term=>product.some(word=>word.startsWith(term)))
 })
}

export function stockDate(item){
 const review=item.category==='Food'&&item.review?.date
 return review&&(!item.expires||review<item.expires)?review:item.expires||''
}
export function datedLabel(item){
 const date=stockDate(item)
 return date&&date!==item.expires?date+' (estimated review)':date
}
export function sortStock(items,key,descending=false){
 if(!key)return items
 return [...items].sort((a,b)=>{
  if(key==='expires'){
   const x=stockDate(a),y=stockDate(b)
   if(!!x!==!!y)return x?-1:1
   return descending?y.localeCompare(x):x.localeCompare(y)
  }
  const compare=String(a[key]||'').localeCompare(String(b[key]||''),undefined,{numeric:true,sensitivity:'base'})
  return descending?-compare:compare
 })
}

export function bulkFields(size,unit,each,containers=1){
 if(!Number.isSafeInteger(containers)||containers<0||(containers!==1&&each==null))throw Error('Enter a whole number of containers.')
 const capacity=each==null?undefined:containers*each
 if(!Number.isFinite(size)||size<0||unit==='pieces'&&!Number.isInteger(size))throw Error('Enter a valid amount on hand.')
 if(capacity!=null&&(!Number.isFinite(capacity)||each<=0||capacity<size||unit==='pieces'&&!Number.isInteger(each)))throw Error('Check capacity and amount on hand.')
 return {bulk:true,size,count:size>0?1:0,...(capacity!=null?{capacity,containers,each}:{})}
}
export function capacityEach(item){
 return item.each??(item.capacity?item.capacity/(item.containers||1):undefined)
}
export function setWaterLeft(item,value){
 if(!item.bulk||item.category!=='Water'||!Number.isFinite(value)||value<0||value>(item.capacity??10000000)){
  throw Error('Enter a water volume between 0 and '+format(item.capacity??10000000)+' '+item.unit+'.')
 }
 item.size=value
 item.count=value>0?1:0
}
export function bottlesLeft(item){
 return item.count*(item.bottlesPerCase||1)-(item.usedBottles||0)
}
export function setBottlesLeft(item,left){
 const n=item.bottlesPerCase
 if(item.bulk||item.category!=='Water'||!Number.isSafeInteger(n)||n<1||!Number.isSafeInteger(left)||left<0||left>item.count*n)
  throw Error('Enter a whole number of bottles within the current cases.')
 item.count=Math.ceil(left/n)
 const used=item.count*n-left
 if(used)item.usedBottles=used
 else delete item.usedBottles
}
export function moveCount(item){
 return item.bulk?(item.category==='Water'?item.containers??1:1):item.count
}
// Move full packages first. The opened package stays behind until the whole lot moves.
export function moveStock(items,id,destination,count,newId){
 const lot=items.find(i=>i.id===id)
 const location=destination.trim()
 if(!lot||!location||location.toLowerCase()===lot.location.toLowerCase())throw Error('Choose a different location.')
 const total=moveCount(lot)
 if(!Number.isSafeInteger(count)||count<1||count>total)throw Error('Check the quantity to move.')
 if(count===total){lot.location=location;return}
 if(!newId||items.some(i=>i.id===newId))throw Error('Check the quantity to move.')
 if(lot.bulk){
  const each=capacityEach(lot)
  const amount=Math.min(lot.size,each*count)
  const moved={...lot,id:newId,location,...bulkFields(amount,lot.unit,each,count)}
  Object.assign(lot,bulkFields(Math.min(lot.size-amount,(total-count)*each),lot.unit,each,total-count))
  items.push(moved)
  return
 }
 const moved={...lot,id:newId,location,count}
 delete moved.usedServings
 delete moved.usedBottles
 lot.count-=count
 items.push(moved)
}
export function setStockCount(item,value){
 if(!Number.isSafeInteger(value)||value<0||value>10000000)throw Error('Enter a whole number from 0 to 10,000,000.')
 if(!item.bulk){
  item.count=value
  if(!value){delete item.usedServings;delete item.usedBottles}
  return
 }
 const each=capacityEach(item)
 if(!each)throw Error('Enter the capacity per container first.')
 const change=value-(item.containers??1)
 const stored=Math.max(0,Math.min(value*each,item.size+change*each))
 Object.assign(item,bulkFields(stored,item.unit,each,value))
}
export const waterTypes={drinking:'Drinking water',utility:'Utility water',unknown:'Untreated or unknown'}
export function waterType(item){
 return item.waterType??(item.bulk?'unknown':'drinking')
}
export function stockAmount(item){
 if(!item.bulk){
  if(item.bottlesPerCase)return item.count+' × '+item.bottlesPerCase+' bottles · '+bottlesLeft(item)+' bottles left · '+item.size+' '+item.unit+' each'
  const left=item.category==='Food'?remainingServings(item):undefined
  return item.count+' × '+item.size+' '+item.unit+(left==null?'':' · '+servingLabel(left)+' servings left')
 }
 return format(item.size)+(item.capacity?' of '+format(item.capacity):'')+' '+item.unit+' on hand'+(item.containers>1?' · '+item.containers+' × '+format(item.capacity/item.containers)+' '+item.unit:'')
}

export function overview(data,plan=data.plans[data.active],today=day()){
 const items=data.items.filter(i=>!plan.locations.length||plan.locations.includes(i.location))
 const eligible=items.filter(i=>i.count>0&&(!stockDate(i)||stockDate(i)>=today))
 const food=eligible.filter(i=>i.category==='Food')
 const nutrition=nutritionCoverage(food,plan)
 const active=nutrition.filter(c=>c.daily>0)
 const limiting=active.reduce((least,c)=>!least||c.days<least.days?c:least,null)
 const servings=food.map(i=>remainingServings(i)||0)
 const coverage=['Water','Food','Fuel'].map(category=>{
  if(category==='Food'){
   return {category,quantity:servings.reduce((sum,n)=>sum+n,0),unit:'servings',
    unmeasured:servings.filter(n=>!n).length,partial:active.some(c=>c.unknown),
    days:limiting?.days??null,limiting:active.filter(c=>c.days===limiting.days).map(c=>c.category),
    met:active.filter(c=>c.missing<=1e-7).length,total:active.length}
  }
  const unit=category==='Water'?waterUnit(plan):categories.Fuel[0]
  const daily=category==='Water'?waterAmount(plan.rates.Water,unit)*plan.people:plan.rates.Fuel
  let quantity=0,utility=0,untreated=0
  for(const i of eligible.filter(i=>i.category===category)){
   const amount=i.size*(i.bottlesPerCase?bottlesLeft(i):i.count)*(i.unit===unit?1:convert(1,i.unit,unit))
   if(category!=='Water'||waterType(i)==='drinking')quantity+=amount
   else if(waterType(i)==='utility')utility+=amount
   else untreated+=amount
  }
  let room=0
  for(const i of items.filter(i=>i.category===category&&i.bulk&&i.capacity)){
   room+=convert(i.capacity-i.size,i.unit,unit)
  }
  const hygiene=category==='Water'?waterAmount(plan.rates.Hygiene||0,unit)*plan.people:0
  const hygieneGoal=hygiene*plan.days
  const missing=Math.max(0,daily*plan.days-quantity)
  return {category,unit,quantity,room,utility,untreated,hygiene,hygieneGoal,perPerson:daily/plan.people,daily,days:daily?quantity/daily:null,missing}
 })
 const shortages=[...coverage.filter(c=>c.category!=='Food'),...active].filter(c=>c.missing>1e-7)
 const water=coverage[0]
 if(water.hygieneGoal>water.utility+1e-7)shortages.push({category:'Hygiene water',unit:water.unit,missing:water.hygieneGoal-water.utility})
 const dated=items.filter(i=>stockDate(i)&&i.count>0).sort((a,b)=>stockDate(a).localeCompare(stockDate(b)))
 return {items,coverage,dated,nutrition,shortages}
}
export function foodStatus(c){
 if(!c.total)return 'No nutrition targets set'
 if(c.met===c.total)return 'Goal met · '+c.total+' of '+c.total+' nutrition '+(c.total===1?'target':'targets')
 return c.met+' of '+c.total+(c.total===1?' target met':' targets met')+(c.limiting.length<c.total?' · Lowest coverage in '+c.limiting.join(', ').toLowerCase():'')
}
export function shoppingText(shortages){
 return shortages.map(c=>'- '+(c.category==='Water'?'Drinking water':c.category)+' · '+format(c.missing)+' '+c.unit+(c.unknown?' (check incomplete labels)':'')).join('\n')
}
export function reserves(c){
 const rows=[]
 if(c.utility)rows.push(format(c.utility)+' '+c.unit+' utility water')
 if(c.hygiene)rows.push('Hygiene · '+format(Math.min(c.utility,c.hygieneGoal))+' of '+format(c.hygieneGoal)+' '+c.unit+' · '+format(c.utility/c.hygiene)+' days')
 if(c.untreated)rows.push(format(c.untreated)+' '+c.unit+' untreated or unknown')
 if(c.room)rows.push(format(c.room)+' '+c.unit+' unused capacity')
 return rows
}
export function coverageText(c){
 if(c.category==='Food'){
  const days=c.days===null?'':(c.partial?'known coverage · ':'')+Number(c.days.toFixed(2))+' days · '
  return 'Food · '+days+foodStatus(c)+' · '+servingLabel(c.quantity)+' servings recorded'
 }
 return (c.category==='Water'?'Drinking water':c.category)+' · '+(c.unknown?'partial · ':'')+format(c.quantity)+' '+c.unit+(c.daily?' · '+format(c.days)+' days at '+format(c.category==='Water'?c.perPerson:c.daily)+' '+c.unit+(c.category==='Water'?' per person per day':'/day')+(c.missing>1e-7?' · short '+format(c.missing)+' '+c.unit:' · goal met'):' · daily use not set')+reserves(c).map(row=>' · '+row).join('')
}
export function inventoryIntent(q){
 return /\b(?:my|our|the|in|check|show|open|supply) inventory\b|^inventory\b|\b(?:my|our) (?:stored |remaining )?(?:supplies|stockpile)\b|\bhow (?:long (?:will|would|can) (?:our|my) (?:stored )?(?:(?:drinking )?water|food|fuel|protein|carbs?|carbohydrates?|fat|calories)|(?:much|many) (?:(?:drinking )?water|food|fuel|protein|carbs?|carbohydrates?|fat|calories) (?:do|have) (?:we|i))\b|\bwhat(?:'s| is) expiring (?:soon|next)\b/i.test(q)
}
export function answerInventory(q,data){
 if(!data?.items.length)return 'No supplies recorded yet. Add an item to start tracking stock.'
 const plan={...data.plans[data.active]}
 if(/\b(guests?|parents?|visitors?|friends?|extra|additional)\b/i.test(q)&&!/[0-9]+ (people|persons|adults)/i.test(q))return 'Include the total number of people. Try “How long will our water last for 4 people?”'
 const people=q.match(/\b(\d{1,4})\s+(?:people|persons|adults)\b/i)
 const days=q.match(/\b(\d{1,4})\s+days?\b/i)
 if(+people?.[1])plan.people=+people[1]
 if(+days?.[1])plan.days=+days[1]
 const {items,coverage,dated,nutrition}=overview(data,plan)
 const heading=plan.name+' · '+plan.people+' people · '+plan.days+'-day goal'
 if(/expir|best before|use by/i.test(q))return heading+'\n'+(dated.map(i=>datedLabel(i)+' · '+i.name+' · '+i.location).join('\n')||'No expiration dates on stocked items.')
 const query=q.toLowerCase().replace(/\b(my|our|the|inventory|in|check|where|is|do|we|have|how|much|many|show|me|of|supplies|are|i|stock|and|any)\b/g,' ').match(/[a-z0-9]{3,}/g)||[]
 const matches=items.filter(i=>query.length&&query.every(w=>(i.name+' '+i.location+' '+i.code).toLowerCase().includes(w)))
 const topic=q.toLowerCase().replace(/\b(?:carb|carbohydrates?)\b/g,'carbs')
 const specific=[...coverage,...nutrition].filter(c=>topic.includes(c.category.toLowerCase()))
 const rows=specific.length&&!topic.includes('food')?specific:[...(specific.length?coverage.filter(c=>specific.includes(c)):coverage),...nutrition.filter(c=>c.daily||specific.includes(c))]
 const stock=matches.length?matches:!specific.length&&/list|show|where|what do|how many/i.test(q)?items:[]
 return [heading,...rows.map(coverageText),...(rows.some(c=>c.unknown)?['Partial totals omit food with missing data.']:[]),'Past dates excluded. Estimates use current stock and your daily rates.',
  ...stock.map(i=>i.name+' · '+stockAmount(i)+(i.category==='Water'?' · '+waterTypes[waterType(i)]:'')+' · '+i.location+(stockDate(i)?' · '+datedLabel(i):''))].join('\n')
}
