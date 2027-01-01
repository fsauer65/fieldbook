import {convert} from './field-math.js'
import {gtin,nutrients,packageSize,productNutrition,servingCount,shoppingText} from './stock.js'

// Unopened pantry quality ranges from Nebraska Extension, Home Food Storage.
// https://food.unl.edu/free-resource/food-storage/
export const pantryGroups={
 beans:['Canned beans','2–5 years',24],
 vegetables:['Canned vegetables','2–5 years',24],
 fish:['Canned fish','2–5 years',24],
 meat:['Canned meat','2–5 years',24],
 rice:['White rice','2 years',24],
 pasta:['Dry pasta','1–2 years',12],
 kernels:['Nuts & seeds','Check label',0],
 flour:['Almond flour','Check label',0],
 nuts:['Peanut butter','6–24 months',6],
 oil:['Cooking oil','6–12 months',6]
}
export const pantryCategories={
 'Canned & Bottled Beans':'beans','Canned beans':'beans','Canned Vegetables':'vegetables',
 'Canned Tuna':'fish','Canned Seafood':'fish','Canned Meat':'meat',
 Rice:'rice','White rices':'rice','Pasta by Shape & Type':'pasta','Dry pasta':'pasta',
 'Popcorn, Peanuts, Seeds & Related Snacks':'kernels','Other Grains & Seeds':'kernels',
 'Nuts/Seeds - Prepared/Processed':'kernels','Flours & Corn Meal':'flour',
 'Nut & Seed Butters':'nuts','Peanut butters':'nuts','Vegetable & Cooking Oils':'oil','Olive oils':'oil'
}
const matches={
 beans:/\b(?:black|pinto|kidney|navy|white|garbanzo|cannellini) beans?\b|\bchickpeas\b/i,
 vegetables:/\b(?:green beans|brussels? sprouts|corn|carrots|peas|potatoes)\b/i,
 fish:/\b(?:salmon|tuna|sardines|mackerel)\b/i,
 meat:/\b(?:chicken|beef|pork|ham)\b/i,
 rice:/\bwhite rice\b/i,pasta:/\b(?:spaghetti|penne|macaroni|fusilli|rotini|pasta)\b/i,
 kernels:/\b(?:almonds|walnuts|pecans|peanuts|cashews|pistachios|sunflower seeds|pumpkin seeds)\b/i,
 flour:/\balmond flour\b/i,
 nuts:/\bpeanut butter\b/i,oil:/\b(?:vegetable|olive) oil\b/i
}
const keys=Object.keys(nutrients)
const glutenFree=/\bgluten[ -]free\b/i
// Catalog ingredients may be missing or incomplete. Allow
// only plain descriptions in these groups. Unknown modifiers require a claim.
const plainWords={
 rice:'rice white long medium short extra grain enriched parboiled precooked boil in bag jasmine basmati premium thai fragrant california',
 beans:'black pinto kidney navy white garbanzo cannellini beans bean chickpeas red light dark small large in water',
 vegetables:'whole cut sliced diced sweet yellow white kernels kernel corn green beans peas carrots potatoes baby petite tender french style',
 fish:'tuna albacore yellowfin skipjack chunk chunks solid light white premium wild caught canned in spring water olive sunflower vegetable oil extra virgin',
 oil:'pure extra virgin olive oil vegetable light tasting refined cold pressed extracted organic italian spanish greek',
 kernels:'almonds peanuts pecans walnuts cashews sunflower pumpkin seeds roasted dry raw whole shelled halves unsalted salted lightly'
}
const descriptors=new Set('organic natural all 100 no added salt low sodium reduced canned can cans'.split(' '))
const plainGroups=Object.fromEntries(Object.entries(plainWords).map(([group,s])=>[group,new Set(s.split(' '))]))
function plainStaple(p,group){
 const words=plainGroups[group]
 if(!words)return false
 let name=p.name.toLowerCase()
 if(name.startsWith(p.brand.toLowerCase()))name=name.slice(p.brand.length)
 if(group==='fish'&&!/\btuna\b/.test(name))return false
 const tokens=name.split(/[\s,%.()-]+/).filter(Boolean)
 return tokens.length>0&&tokens.every(w=>words.has(w)||descriptors.has(w))
}
export function glutenLabel(item){
 return item.claim?'Gluten-free claim':'Plain staple · verify gluten on label'
}
export function pantryItem(p){
 const group=pantryCategories[p.category]
 if(!Object.hasOwn(matches,group)||!matches[group].test(p.name)||!p.code||!gtin(p.code)||!p.brand||!p.package)return
 if(/\b(?:fresh|frozen|refrigerated|prepared|cooked rice|drained|ready|instant|mix|pouch|sauce|pickled|tomato|vinegar|soup|salad|dessert|candy|powder|spray|baby|kit|dog|cat|pet|flavored|seasoned|smokehouse|dinner|multipack)\b/i.test(p.name+' '+p.household))return
 if(group==='kernels'&&/\b(?:popcorn|butter|bites?|flour|chocolate|bars?|cookies?|candied|clusters?|chips?|crackers?|in shell|shell on|unshelled)\b/i.test(p.name))return
 if(group==='nuts'&&/\b(?:cups?|chocolate|bites?|cookies?|bars?|chips?)\b/i.test(p.name))return
 if(group==='fish'&&!/\b(?:in (?:spring |olive |vegetable |extra virgin olive )?(?:oil|water)|canned|can|sardines)\b/i.test(p.name+' '+p.household))return
 if(group==='meat'&&!/\b(?:in (?:water|broth)|canned|can|corned beef|luncheon meat)\b/i.test(p.name+' '+p.household))return
 const size=packageSize(p.package), facts=productNutrition(p)
 if(!size||!facts||keys.some(k=>!Number.isFinite(facts[k])))return
 let mass
 try{mass=convert(size.size,size.unit,facts.unit)}catch{return}
 const servings=servingCount({...size,facts})
 const amount=servings*facts.serving
 if(!(amount>=70&&amount<=1100)||Math.abs(amount-mass)>mass*.05)return
 const {calories,protein,carbs,fat}=p
 if(!(calories>0&&calories<=910)||protein+carbs+fat>102||Math.abs(4*(protein+carbs)+9*fat-calories)>calories*.22)return
 if((group==='rice'||group==='pasta')&&carbs<60||group==='nuts'&&fat<35||group==='oil'&&fat<85)return
 if((group==='kernels'||group==='flour')&&fat<30)return
 if(['beans','vegetables','fish','meat'].includes(group)&&amount>600)return
 const variety=matches[group].exec(p.name)[0].toLowerCase().replace(/ beans?$/,' beans').replace('garbanzo beans','chickpeas')
 const name=(p.name.toLowerCase().includes(p.brand.toLowerCase())?'':p.brand+' ')+p.name
 const raw=p.ingredients?.trim()
 const ingredients=raw&&!/^(?:unknown|none|n\/?a|not available|not provided|unavailable|null|[-.]+)$/i.test(raw)?raw:''
 const {originalIngredients,ingredientTags}=p
 const signals=foodSignals(name,group,[ingredients,originalIngredients,ingredientTags,p.warnings].join(' '))
 return {code:p.code,name,group,variety,ingredients,originalIngredients,ingredientTags,signals,pack:size.size+' '+size.unit,claim:glutenFree.test(p.name),plain:plainStaple(p,group),
  values:Object.fromEntries(keys.map(k=>[k,servings*facts[k]]))}
}

export const allergyLabels={
 gluten:'Gluten',wheat:'Wheat',peanut:'Peanuts',treeNut:'Tree nuts',shellfish:'Shellfish',
 fish:'Fish',milk:'Milk',egg:'Eggs',soy:'Soy',sesame:'Sesame'
}

// These are exclusion signals, never evidence that a product is safe.
// Include precautionary text such as "may contain" when the catalog supplies it.
const allergenTerms={
 wheat:/\b(?:wheat\w*|durum|semolina|spelt|farro|einkorn|emmer|bulgur|kamut|triticale|seitan|couscous)\b/i,
 gluten:/\b(?:barley|rye|malt(?:ed)?|triticale|gluten)\b/i,
 peanut:/\b(?:peanuts?|groundnuts?|arachis|goobers?)\b/i,
 treeNut:/\b(?:tree nuts?|mixed nuts?|almonds?|cashews?|pistachios?|pecans?|walnuts?|hazelnuts?|filberts?|macadamias?|brazil nuts?|pine nuts?|pignoli|marzipan|praline)\b/i,
 shellfish:/\b(?:shellfish|crustaceans?|mollus[ck]s?|shrimps?|prawns?|lobsters?|crabs?|crabmeat|crayfish|crawfish|langoustines?|krill|oysters?|clams?|mussels?|scallops?|abalone|squid|calamari|octopus)\b/i,
 fish:/\b(?:fish|seafood|tuna|salmon|mackerel|sardines?|anchov(?:y|ies)|bonito|cod|haddock|pollock|tilapia|trout|halibut|herring|surimi)\b/i,
 milk:/\b(?:milk|milkfat|nonfat dry milk|buttermilk|dairy|whey|casein(?:ate)?s?|lactose|ghee|butter|cream|cheese|cheddar|parmesan|mozzarella|yogu?rt|curds?)\b/i,
 egg:/\b(?:eggs?|yolks?|album[ei]n|ovalbumin|mayonnaise|mayo|meringue)\b/i,
 soy:/\b(?:soy(?:bean|a|milk)?s?|tofu|tempeh|edamame|miso|tamari)\b/i,
 sesame:/\b(?:sesame|tahini|sesamum|benne)\b/i
}
const porkTerms=/\b(?:pork|ham|bacon|sausages?|lard|prosciutto|pepperoni|pig|swine|chorizo|gelatin|spam|pancetta|meat)\b/i
const meatTerms=/\b(?:beef|chicken|turkey|lamb|duck|veal|poultry|venison|tallow|gelatine?|rennet|collagen|animal fat|fish oil|worcestershire)\b/i
const animalTerms=/\b(?:honey|beeswax|carmine|shellac|royal jelly|milk solids)\b/i
export function foodSignals(name,group,ingredients=''){
 const text=(name+' '+ingredients).replace(/\bgluten[ -]free\b/gi,'')
 const signals=[]
 for(const [key,re] of Object.entries(allergenTerms)){
  const source=key==='milk'?text.replace(/\b(?:peanut|almond|cashew|sunflower|cocoa|seed) butter\b/gi,''):text
  if(re.test(source))signals.push(key)
 }
 if(group==='fish'&&!signals.includes('fish'))signals.push('fish')
 if(group==='nuts'&&!signals.includes('peanut'))signals.push('peanut')
 if(porkTerms.test(text))signals.push('pork')
 if(group==='meat'||meatTerms.test(text))signals.push('meat')
 if(animalTerms.test(text))signals.push('animal')
 return signals
}

export function allowed(item,{groups=[],noPork=false,diet='',allergies=[],noGluten=false,claimOnly=false,exclude='',allowUnknown=false}={}){
 if(groups.length&&!groups.includes(item.group))return false
 const signals=item.signals||foodSignals(item.name,item.group,item.ingredients)
 const gluten=noGluten||allergies.includes('gluten')
 if(noPork&&(signals.includes('pork')||porkTerms.test(item.name)))return false
 if(diet==='vegetarian'||diet==='vegan'){
  if(['pork','meat','fish','shellfish'].some(k=>signals.includes(k)))return false
  if(diet==='vegan'&&['milk','egg','animal'].some(k=>signals.includes(k)))return false
 }
 if(gluten&&((!item.claim&&(claimOnly||!item.plain))||signals.includes('wheat')||signals.includes('gluten')))return false
 if(allergies.some(k=>signals.includes(k)))return false
 if(allergies.length&&!item.ingredients&&!allowUnknown)return false
 if(!exclude.trim())return true
 const text=[item.name,item.ingredients,item.originalIngredients,item.ingredientTags].join(' ').toLowerCase()
 return !exclude.toLowerCase().split(',').some(s=>s.trim()&&text.includes(s.trim()))
}
export function gaps(nutrition,rows){
 return nutrition.filter(c=>c.daily).map(c=>{
  const key=keys.find(k=>nutrients[k]===c.category)
  const added=rows.reduce((n,r)=>n+r.count*r.values[key],0)
  return {...c,added,remaining:Math.max(0,c.missing-added)}
 })
}

// Score whole packs by the fractions of the plan they cover. Penalize
// oversupply and repeated staples, then remove any redundant packs.
export function suggest(items,nutrition,filters={}){
 const pool=items.filter(i=>allowed(i,filters))
 const goals=nutrition.filter(c=>c.daily).map(c=>({
  key:keys.find(k=>nutrients[k]===c.category),need:c.missing-(c.surplus||0),scale:Math.max(c.target||c.quantity+c.missing,1)
 }))
 const basket=new Map(),groupCounts=new Map()
 // Use batches for large plans, then trim individual packs at the end.
 const energy=goals.find(g=>g.key==='calories')?.scale
 for(let step=0;step<500;step++){
  if(goals.every(g=>g.need<=1e-7))break
  let best,high=0
  if(goals.some(g=>g.key==='calories'&&g.need<-.35*g.scale))break
  for(const item of pool){
   const prior=basket.get(item.variety)
   if(prior&&(prior.code!==item.code||prior.count>=99999))continue
   let gain=0,excess=0
   for(const {need,scale,key} of goals){
    const value=item.values[key]/scale
    const useful=Math.min(Math.max(0,need)/scale,value)
    gain+=useful
    excess+=value-useful
   }
   // Spread large calorie needs across staples, even when one big pack is efficient.
   const share=energy?item.values.calories*((prior?.count||0)+1)/energy:0
   const score=gain**.65*(1+pantryGroups[item.group][2]/32)*(item.photo?1.12:1)*(item.store?1.22:1)/
    (1+Math.max(0,share-.24)*6+excess*12+(prior?.count||0)*.38+(groupCounts.get(item.group)||0)*.16)
   if(score>high){best=item;high=score}
  }
  if(!best)break
  const previous=basket.get(best.variety)?.count||0
  const needed=Math.min(...goals.filter(g=>g.need>1e-7&&best.values[g.key]>0).map(g=>g.need/best.values[g.key]))
  const batch=Math.min(99999-previous,Math.max(1,Math.floor(needed/50)))
  const count=previous+batch
  basket.set(best.variety,{...best,count})
  groupCounts.set(best.group,(groupCounts.get(best.group)||0)+batch)
  for(const g of goals)g.need-=batch*best.values[g.key]
 }
 const rows=[...basket.values()].sort((a,b)=>pantryGroups[b.group][2]-pantryGroups[a.group][2])
 for(const r of [...rows].reverse()){
  while(r.count&&goals.every(g=>r.values[g.key]===0||g.need+r.values[g.key]<=1e-7)){
   r.count--
   for(const g of goals)g.need+=r.values[g.key]
  }
 }
 return rows.filter(r=>r.count)
}

// Preserve the user's choices and quantities. Only propose additional foods.
export function fillGaps(items,nutrition,rows,options,avoid){
 const used=new Set([...avoid,...rows.map(r=>r.variety)])
 const remaining=remainingNeeds(nutrition,rows)
 return suggest(items.filter(i=>!used.has(i.variety)),remaining,options)
}

function remainingNeeds(nutrition,rows){
 return gaps(nutrition,rows).map(c=>({...c,target:c.quantity+c.missing,
  surplus:Math.max(0,c.added-c.missing),quantity:c.quantity+c.added,missing:c.remaining}))
}

// Explicit Fill gaps can increase automatic quantities. Never overwrite edits
// or reintroduce removed foods. Search the whole filtered catalog, not the sample.
export function completeBasket(items,nutrition,rows,options,avoid){
 const pending=remainingNeeds(nutrition,rows)
 if(pending.every(c=>c.missing<=1e-7))return {rows,message:'All nutrition targets are already covered.'}
 const byCode=new Map(rows.map(r=>[r.code,r]))
 const pool=items.filter(i=>!avoid.has(i.variety)&&!byCode.get(i.code)?.edited&&allowed(i,options))
 const extra=suggest(pool,pending,options)
 const next=rows.map(r=>({...r}))
 for(const item of extra){
  const existing=next.find(r=>r.code===item.code)
  if(existing)existing.count=Math.min(99999,existing.count+item.count)
  else next.push(item)
 }
 const left=gaps(nutrition,next).filter(c=>c.remaining>1e-7)
 const added=extra.reduce((n,r)=>n+r.count,0)
 const change=added?'Added '+added+(added===1?' package.':' packages.'):''
 if(!left.length)return {rows:next,message:change+' All targets covered.'}
 const names=left.map(c=>c.category.toLowerCase()).join(', ')
 const reason=left.some(c=>!pool.some(i=>i.values[keys.find(k=>nutrients[k]===c.category)]>0))
  ?'No more eligible products for '+names+'. Check filters or edited quantities.'
  :'Still short on '+names+'. Stopped to limit excess calories. Try a different food group.'
 return {rows:next,message:[change,reason].filter(Boolean).join(' ')}
}

export function alternatives(items,rows,original,options,query){
 const existing=new Set(rows.map(r=>r.code))
 const phrase=query.toLowerCase().trim().replace(/\s+/g,' ')
 const seen=new Set()
 const results=[]
 for(const item of items){
  if(existing.has(item.code)||!allowed(item,options))continue
  const text=(item.name+' '+item.code).toLowerCase()
  if(!text.includes(phrase))continue
  const rank=(item.group===original?.group?8:0)+(item.variety!==original?.variety?4:0)+(item.photo?1:0)+(item.store?2:0)
  results.push({item,rank})
 }
 // Show distinct foods before additional brands of the same food.
 const first=[],more=[]
 for(const {item} of results.sort((a,b)=>b.rank-a.rank)){
  if(seen.has(item.variety))more.push(item)
  else{first.push(item);seen.add(item.variety)}
 }
 return first.concat(more)
}

export function shoppingNote(rows,nutrition,other,options={}){
 const lines=[]
 const avoid=(options.allergies||[]).map(k=>allergyLabels[k])
 if(options.noPork)avoid.push('Pork')
 if(options.diet)lines.push(options.diet==='vegan'?'Vegan':'Vegetarian')
 if(avoid.length)lines.push('Avoid '+avoid.join(', ')+'. Verify ingredients and cross-contact on each package.')
 const active=rows.filter(r=>r.count)
 const shops=new Set(active.map(r=>r.store||''))
 for(const shop of shops){
  if(shop||shops.size>1)lines.push('\n**'+(shop||'Any store')+'**')
  for(const r of active.filter(r=>(r.store||'')===shop))lines.push('- '+r.count+' × '+r.pack+' · '+r.name.replace(/[\r\n]/g,' ').replace(/[\\*_`[\]<>]/g,'\\$&')+' · '+pantryGroups[r.group][1]+(options.noGluten?' · '+glutenLabel(r):'')+(options.allergies?.length&&!r.ingredients?' · English ingredients unavailable':''))
 }
 if(other.length&&active.some(r=>r.store))lines.push('\n**Other supplies**')
 if(other.length)lines.push(shoppingText(other))
 const missing=gaps(nutrition,rows).filter(c=>c.remaining>1e-7).map(c=>({...c,missing:Math.ceil(c.remaining*10)/10}))
 if(missing.length)lines.push('\nStill needed',shoppingText(missing))
 if(nutrition.some(c=>c.unknown&&c.daily))lines.push('Some stock has incomplete nutrition labels.')
 if(rows.some(r=>r.count))lines.push('\nEstimated unopened pantry life. Check package dates, ingredients and allergens.')
 return lines.join('\n').trim()
}
