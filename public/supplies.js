import {renderNote,noteSource} from './markdown.js'
import {storeProducts,chains,shoppingStops,tripParts,branchFor,effectiveStores} from './stores.js'
import {allergyLabels,glutenLabel,pantryGroups,gaps,shoppingNote,alternatives,fillGaps,completeBasket,allowed} from './shopping.js'
import {storageGuide,storageMatch,storageFoods,storageTypes,reviewDate} from './food-storage.js'
import {convert} from './field-math.js'
import {stockDate,datedLabel,moveCount,moveStock,bottlesLeft,setBottlesLeft,gallon,waterUnits,waterAmount,waterUnit,reference,nutrients,productNutrition,readInventory,packageFields,servingCount,remainingServings,setRemainingServings,roundServings,servingLabel,setWaterLeft,parseNutritionLabel,packageSize,categories,defaults,day,format,gtin,labelSuggestions,overview,filterStock,sortStock,capacityEach,setStockCount,bulkFields,stockAmount,waterType,waterTypes,reserves,foodStatus} from './stock.js'
import {decodeBarcode} from './barcode.js'
import {normalize,readImageText} from './vision.js'

function add(parent,tag,text='',cls=''){
 const el=document.createElement(tag)
 el.textContent=text;el.className=cls;parent.append(el)
 return el
}
function button(parent,text,fn,cls=''){
 const b=add(parent,'button',text,cls)
 b.type='button';b.onclick=fn
 return b
}
function field(parent,text,value='',type='text',options=[]){
 const label=add(parent,'label',text)
 const el=add(label,type==='select'?'select':'input')
 if(type==='select')for(const v of options)el.add(new Option(v,v))
 else el.type=type
 if(type==='number'){el.min=0;el.step='any';el.max=10000000}
 el.maxLength=160;el.value=value;el.required=true
 return el
}
const row=parent=>add(parent,'div','','supplyRow')
const grid=parent=>add(parent,'div','','supplyGrid')
const clean=el=>el.value.trim()
const displayAmount=(n,digits=1)=>n>0&&n<10**-digits?'<'+10**-digits:n.toLocaleString(undefined,{maximumFractionDigits:digits})
const portions=n=>displayAmount(n)+(n===1?' serving':' servings')+' per package'
function describe(item){
 if(item.bulk||item.usedServings||item.bottlesPerCase)return stockAmount(item)+' · '+item.location
 const i=packageFields(item)
 return i.count+(i.unit==='packages'&&i.size===1?(i.count===1?' package':' packages'):' × '+i.size+' '+i.unit)+' · '+i.location
}
function stockAction(parent,item,label,path,handler,cls=''){
 const el=button(parent,'',handler,cls)
 el.title=label
 el.setAttribute('aria-label',label+' '+item.name+' · '+describe(item))
 el.innerHTML='<svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" fill="none"><path d="'+path+'"/></svg>'
}
function productPhoto(parent,detail=false){
 const img=add(parent,'img','','stockPhoto')
 img.draggable=false
 img.alt=detail?'Product packaging':''
 img.hidden=true
 img.decoding='async'
 if(!detail)img.loading='lazy'
 img.title='Open Food Facts contributors · CC BY-SA 3.0'
 img.onload=()=>{img.hidden=false}
 img.onerror=()=>{img.hidden=true}
 return raw=>{
  img.hidden=true
  const key=gtin(raw||'')
  if(key){
   if(!detail)img.hidden=false
   img.src='/food-image/'+key
  }
  else img.removeAttribute('src')
 }
}

export function mountSupplies(root,context){
 const api=window.personal
 const tableLocations=new Map()
 let dietary={}
 let sortKey,descending=false,resumeShopping=false
 let data,revision,busy=false,filters={},dispose=()=>{}
 const dialog=add(root,'dialog')
 const panel=add(root,'div')
 const status=add(root,'p')
 status.role='status'
 const observer=new MutationObserver(()=>{if(root.hidden)dialog.close()})
 observer.observe(root,{attributeFilter:['hidden']})
 dialog.onclose=()=>{if(!dialog.open){dispose();dispose=()=>{}}}
 function editor(title){
  dialog.replaceChildren()
  const head=row(dialog)
  add(head,'h2',title)
  button(head,'Cancel',()=>dialog.close())
  const form=add(dialog,'form')
  dialog.showModal()
  return form
 }
 async function load(){
  if(busy)return
  busy=true
  try{
   const result=await readInventory(api)
   if(resumeShopping){
    resumeShopping=false
    if(revision===result.revision&&dialog.querySelector('.shopping')){
     dialog.showModal()
     return
    }
   }
   revision=result.revision
   data=result.data??defaults()
   render()
  }catch{panel.replaceChildren();status.textContent='Inventory unavailable. Check Personal storage in the desktop app.'}
  finally{busy=false}
 }
 async function commit(change){
  if(busy)return
  busy=true
  const next=structuredClone(data)
  try{
   change(next)
   const result=await api.inventory({revision,data:next})
   if(result.conflict){alert('Inventory changed. Reopen Supply inventory to reload it before editing.');return}
   revision=result.revision;data=next
   dialog.close();render()
  }catch{alert('Could not save inventory. Check drive access and available space.')}
  finally{busy=false}
 }
 const locations=()=>[...new Set([...data.items.map(i=>i.location),...data.plans.flatMap(p=>p.locations)])]
 const placeName=value=>locations().find(p=>p.toLowerCase()===value.toLowerCase())||value
 function moveItem(item,destination=''){
  const total=moveCount(item)
  if(!total)return alert('There is no stock to move.')

  const form=editor('Move stock')
  add(form,'p',item.name+' · '+describe(item))
  const fields=grid(form)
  const label=item.bulk?'Containers to move':item.bottlesPerCase?'Cases to move':'Packages to move'
  const quantity=total>1?field(fields,label,destination?1:total,'number'):null
  if(quantity){
   quantity.min=1;quantity.max=total;quantity.step=1
   const summary=add(form,'small')
   quantity.oninput=()=>{
    const n=quantity.valueAsNumber
    summary.textContent=quantity.validity.valid?(total-n)+' of '+total+' stay in '+item.location+(item.bulk?' · Moving '+format(Math.min(item.size,capacityEach(item)*n))+' '+item.unit+' (fullest first)':''):'Enter a whole number from 1 to '+total+'.'
   }
   quantity.oninput()
   if(item.usedServings||item.usedBottles)add(form,'small','Full packages move first. Move the whole lot to include the opened package.')
  }
  const target=field(fields,'Move to',destination)
  target.placeholder='Select or type a location'
  const choices=add(form,'datalist')
  choices.id='movePlaces';target.setAttribute('list',choices.id)
  for(const p of locations())if(p!==item.location)choices.append(new Option(p,p))
  const preview=add(form,'p')
  target.oninput=()=>{
   const name=placeName(clean(target))
   const plans=data.plans.filter(p=>!p.locations.length||p.locations.includes(name))
   preview.textContent=name?'Counted after moving in '+(plans.map(p=>p.name).join(', ')||'no current plans')+'.':''
  }
  target.oninput()
  if(destination&&quantity){quantity.focus();quantity.select()}
  add(row(form),'button','Move stock','primary').type='submit'
  form.onsubmit=e=>{
   e.preventDefault()
   const name=placeName(clean(target))
   if(!name||name===item.location)return alert('Choose a different location.')
   commit(d=>{moveStock(d.items,item.id,name,quantity?+quantity.value:total,crypto.randomUUID());filters={}})
  }
 }
 function editPlan(existing){
  const plan=existing||{...data.plans[data.active],name:'',locations:[],rates:{...data.plans[data.active].rates,Water:gallon/2,Hygiene:0}}
  const form=editor(existing?'Edit plan':'New plan')
  const fields=grid(form)
  const name=field(fields,'Plan name',plan.name)
  const people=field(fields,'People',plan.people,'number')
  const days=field(fields,'Goal in days',plan.days,'number')
  for(const el of [people,days]){el.min=1;el.step=1;el.max=9999}
  add(form,'h3','Daily water per person')
  const waterGrid=grid(form)
  let liters=plan.rates.Water,utilityLiters=plan.rates.Hygiene||0
  const water=field(waterGrid,'Drinking water',format(waterAmount(liters,waterUnit(plan))),'number')
  const hygiene=field(waterGrid,'Hygiene (optional)',format(waterAmount(utilityLiters,waterUnit(plan))),'number')
  hygiene.required=false
  const measure=field(waterGrid,'Water unit',waterUnit(plan),'select',waterUnits)
  const waterSummary=add(form,'p')
  if(plan.rates.Hygiene==null)add(form,'small','Your previous combined water rate is shown above. Review it for drinking alone.')
  add(form,'small','FEMA uses at least ½ US gal for drinking for a normally active person. Heat and activity can increase needs. Plan separately for cooking and hygiene. CDC recommends storing at least 1 US gal of safe water per person daily for all uses.')
  add(form,'small','Only utility water counts toward the separate hygiene goal. Zero turns it off.')
  button(form,'Set drinking to ½ US gal',()=>{liters=gallon/2;updateWater()})
  function updateWater(){
   water.value=format(waterAmount(liters,measure.value))
   hygiene.value=format(waterAmount(utilityLiters,measure.value))
   totals()
  }
  measure.onchange=updateWater
  hygiene.oninput=()=>{utilityLiters=convert(+hygiene.value,measure.value,'L')}
  water.oninput=()=>{liters=convert(+water.value,measure.value,'L')}
  add(form,'h3','Daily nutrition per person')
  add(form,'small','FDA label reference values are a starting point. Adjust for individual needs and activity. Zero turns off a target.')
  const macros=grid(form)
  const targets=Object.entries(nutrients).map(([key,label])=>[key,field(macros,label+(key==='calories'?' (kcal)':' (g)'),plan.targets?.[key]??reference[key],'number')])
  button(form,'Use FDA reference values',()=>{for(const [k,el] of targets)el.value=reference[k];totals()})
  const targetSummary=add(form,'p')
  function totals(){
   const n=people.value*days.value
   waterSummary.textContent='Plan total · '+format(waterAmount(liters*n,measure.value))+' '+measure.value+' drinking'+(utilityLiters?' · '+format(waterAmount(utilityLiters*n,measure.value))+' '+measure.value+' hygiene':'')
   targetSummary.textContent='Plan total · '+targets.map(([k,el])=>nutrients[k]+' '+format(el.value*n)+(k==='calories'?' kcal':' g')).join(' · ')
  }
  form.oninput=totals
  totals()
  add(form,'small','Food coverage uses the lowest number of days across enabled nutrition targets. Servings are shown for reference.')
  const fuel=field(grid(form),'Fuel · US gal per household / day',plan.rates.Fuel,'number')

  add(form,'h3','Storage locations')
  const all='All locations, including new ones'
  const subset='Selected locations only'
  const scope=field(grid(form),'Include',plan.locations.length?subset:all,'select',[all,subset])
  add(form,'small','Plans share one inventory. Select separate locations to keep supplies apart. A location included in two plans counts in both.')
  const checks=row(form)
  const boxes=locations().map(place=>{
   const box=field(checks,place,place,'checkbox')
   box.required=false;box.checked=plan.locations.includes(place)
   return box
  })
  const extra=field(checks,'New location (optional)')
  extra.required=false;extra.placeholder='e.g. Car'
  scope.onchange=()=>{checks.hidden=scope.value===all}
  scope.onchange()
  const actions=row(form)
  add(actions,'button','Save plan','primary').type='submit'
  if(existing&&data.plans.length>1)button(actions,'Delete plan',()=>{
   if(confirm('Remove this plan? All supplies will stay in inventory.'))commit(d=>{tableLocations.delete(existing.name);d.plans.splice(d.active,1);d.active=0;filters={}})
  })
  form.onsubmit=e=>{
   e.preventDefault()
   const locations=scope.value===all?[]:boxes.filter(b=>b.checked).map(b=>b.value)
   if(scope.value===subset&&clean(extra)&&!locations.includes(placeName(clean(extra))))locations.push(placeName(clean(extra)))
   if(scope.value===subset&&!locations.length)return alert('Select at least one location or choose All locations.')
   if(!clean(name)||data.plans.some(p=>p!==existing&&p.name.toLowerCase()===clean(name).toLowerCase()))return alert('Choose a unique plan name.')
   commit(d=>{
    const value={name:clean(name),people:+people.value,days:+days.value,waterUnit:measure.value,rates:{Water:liters,Hygiene:utilityLiters,Fuel:+fuel.value},
     targets:Object.fromEntries(targets.map(([k,el])=>[k,+el.value])),locations}
    if(!existing)d.active=d.plans.length
    if(existing)tableLocations.delete(existing.name)
    d.plans[d.active]=value
    filters={}
   })
  }
 }
 function removeLot(item){
  const details=[item.name,describe(item),item.expires&&'Expires '+item.expires,item.code].filter(Boolean)
  if(confirm(['Remove this lot from inventory?',...details].join('\n'))){
   commit(d=>{d.items=d.items.filter(i=>i.id!==item.id)})
  }
 }
 function itemEditor(item,mode){
  const form=editor(item?'Edit supply':'Add supply')
  if(item)item=packageFields(item)
  const entry=field(grid(form),'Track by',item?.bulk?'Amount on hand':'Packages','select',['Packages','Amount on hand'])
  const bulk=()=>entry.value==='Amount on hand'
  const showProduct=productPhoto(form,true)
  const capture=row(form)
  showProduct(item?.code)
  const photo=add(form,'input')
  photo.type='file';photo.accept='image/jpeg,image/png,image/webp';photo.hidden=true
  const video=add(form,'video')
  video.muted=true;video.playsInline=true;video.hidden=true
  const preview=add(form,'img')
  preview.alt='Label to review';preview.hidden=true
  const notice=add(form,'p')
  notice.role='status'
  const scan=row(form)
  const code=field(scan,'UPC / EAN / GTIN',item?.code||'')
  code.required=false;code.inputMode='numeric'
  const fields=grid(form)
  const name=field(fields,'Product',item?.name||'')
  const category=field(fields,'Category',item?.category||'Food','select',Object.keys(categories))
  const water=field(fields,'Water use','','select')
  for(const [key,label] of Object.entries(waterTypes))water.add(new Option(label,key))
  water.value=item?.category==='Water'?waterType(item):'drinking'
  const waterHint=add(form,'small')
  const count=field(fields,'Packages on hand',item?.count??1,'number')
  count.step=1
  const bottles=field(fields,'Bottles per case',item?.bottlesPerCase??1,'number')
  bottles.min=1;bottles.step=1
  const bottleSummary=add(form,'small')
  const override=field(fields,'Servings per package','','number')
  override.min=.000001;override.required=false
  const size=field(fields,'Amount per package',item?.size??1,'number')
  size.min=.000001
  const unit=field(fields,'Unit','','select')
  const containers=field(fields,'Number of containers',item?.containers??1,'number')
  containers.min=0;containers.step=1
  const capacity=field(fields,'Capacity per container',item?capacityEach(item)??'':'','number')
  capacity.placeholder='Optional for a single supply'
  fields.append(unit.parentElement,containers.parentElement,capacity.parentElement,size.parentElement)
  const totalCapacity=()=>+containers.value*+capacity.value
  capacity.required=false
  const level=row(form)
  let autoFill=!item
  size.addEventListener('input',()=>{autoFill=false})
  for(const el of [capacity,containers])el.addEventListener('input',()=>{
   if(autoFill&&bulk()&&category.value==='Water'&&capacity.value)size.value=totalCapacity()
  })
  const full=button(level,'Fill all',()=>{autoFill=true;size.value=totalCapacity();updateFacts()})
  const empty=button(level,'Empty all',()=>{autoFill=false;size.value=0;updateFacts()})
  const hint=add(level,'small')
  function units(value){
   unit.replaceChildren()
   for(const u of categories[category.value])if(!bulk()||u!=='packages')unit.add(new Option(category.value==='Food'&&u==='packages'?'Count only':u,u))
   unit.value=value||unit.options[0].value
  }
  units(item?.unit||'packages')
  let previousUnit=unit.value
  entry.onchange=()=>{
   const current=unit.value
   if(!item&&category.value==='Water'&&bulk()&&water.value==='drinking')water.value='unknown'
   units(current==='packages'&&bulk()?undefined:current)
   previousUnit=unit.value
   if(bulk()){
    cancel()
    size.value=current==='packages'||size.value===''?'':+size.value*(category.value==='Water'?Math.max(0,+count.value*+bottles.value-(item?.usedBottles||0)):+count.value)
    count.value=1
   }else{count.value=1;if(+size.value===0)size.value=''}
   updateFacts()
  }
  category.onchange=()=>{
   units(category.value==='Water'?waterUnit(data.plans[data.active]):undefined)
   water.value=bulk()?'unknown':'drinking'
   previousUnit=unit.value
   capacity.value=''
   containers.value=1
   size.value=bulk()&&category.value==='Water'?0:bulk()||['Water','Fuel'].includes(category.value)?'':1
  }
  const location=field(fields,'Stored in',item?.location||data.plans[data.active].locations[0]||'Pantry')
  const places=add(form,'datalist')
  places.id='supplyPlaces';location.setAttribute('list',places.id)
  for(const p of locations())places.append(new Option(p,p))
  const expires=field(fields,'Expiration (optional)',item?.expires||'','date')
  expires.required=false
  const notes=field(fields,'Package details (optional)',item?.notes||'')
  notes.required=false
  const purchased=field(fields,'Purchased at (optional)',item?.purchasedAt||'','select',['',...chains.slice().sort()])
  purchased.required=false
  const guide=add(form,'details','','storageGuide')
  const summary=add(guide,'summary')
  const storageFields=grid(guide)
  const kind=field(storageFields,'Food and condition','','select')
  const storage=field(storageFields,'Storage conditions','','select')
  const start=field(storageFields,'Start date',item?.review?.start||'','date')
  for(const el of [kind,storage,start])el.required=false
  start.max=day()
  kind.add(new Option('Choose a food',''))
  for(const [key,f] of Object.entries(storageFoods))kind.add(new Option(f.label,key))
  const range=add(guide,'small')
  const guideActions=row(guide)
  const todayButton=button(guideActions,'Today',()=>{start.value=day();refreshGuide()})
  const use=button(guideActions,'Use estimate',()=>{
   review={food:kind.value,storage:storage.value,start:start.value,date:estimate()}
   refreshGuide()
  })
  const clearReview=button(guideActions,'Remove estimate',()=>{review=null;start.value='';refreshGuide()})
  const advice=add(guide,'small')
  const sources=add(guide,'div','','supplyRow')
  let review=item?.review,requested=false
  function estimate(){return reviewDate(kind.value,storage.value,start.value)}
  function refreshGuide(){
   const rule=storageGuide(kind.value,storage.value)
   const candidate=estimate()
   const saved=review&&storageGuide(review.food,review.storage)
   summary.textContent=saved?'Estimated review · '+review.date:
    'Suggest a date from storage guidelines'+(kind.value?' · '+storageFoods[kind.value].label:'')
   start.parentElement.firstChild.nodeValue=rule?rule.event+' on':'Start date'
   todayButton.hidden=!rule||storage.value==='pantry'
   start.disabled=!rule
   range.textContent=rule?storageTypes[storage.value]+'. '+rule.source+' · '+rule.duration+' from the date '+rule.event.toLowerCase()+'. '+
    (storage.value==='freezer'?'Frozen storage times describe quality only. ':storage.value==='pantry'?'Use the original pack date. Excludes home-canned, damaged or refrigerated cans. ':'')+
    'Confirm continuous proper storage. Follow the label. Leave blank if unsure.':
    'Choose the matching food and storage conditions. If neither fits, use the package date.'
   const unchanged=review&&candidate===review.date&&review.food===kind.value&&review.storage===storage.value&&review.start===start.value
   use.disabled=!candidate||!start.validity.valid||!!unchanged
   use.textContent=candidate?'Use estimate · '+candidate:'Use estimate'
   clearReview.hidden=!saved
   advice.textContent=(saved?'Selected · '+storageFoods[review.food].label+' · '+storageTypes[review.storage]+' · '+saved.event+' '+review.start+'. ':'')+
    'A review date uses the short end of the range. It cannot guarantee safety. Planning excludes this lot after the earlier date.'
  }
  function options(preferred){
   storage.replaceChildren(new Option('Choose storage',''))
   for(const [key,label] of Object.entries(storageTypes))if(storageGuide(kind.value,key))storage.add(new Option(label.split(' · ')[0],key))
   storage.value=preferred|| (storage.options.length===2?storage.options[1].value:'')
   refreshGuide()
  }
  function matchFood(){
   review=null;start.value=''
   kind.value=storageMatch(clean(name))
   options()
  }
  kind.onchange=()=>{start.value='';options()}
  storage.onchange=()=>{start.value='';refreshGuide()}
  start.oninput=refreshGuide
  name.addEventListener('input',()=>{
   if(!review)matchFood()
  })
  kind.value=review?.food||storageMatch(clean(name))
  options(review?.storage)
  guide.ontoggle=async()=>{
   if(!guide.open||requested)return
   requested=true
   try{
    const {docs}=await context.foodGuides()
    for(const doc of docs.filter(d=>d.original&&d.title.startsWith('Food Safety - '))){
     const link=add(sources,'a',doc.title.slice(14))
     link.href='/original/pdfjs/web/viewer.html?doc='+doc.id
     link.target='_blank';link.rel='noopener'
    }
   }catch{requested=false}
   if(!sources.children.length)add(sources,'small','Find FDA and USDA guides in Library → Food & water when installed.')
  }
  const photoHint=add(form,'small','Photos are processed locally and discarded. Verify suggested amounts before saving.')
  const nutrition=add(form,'div')
  add(nutrition,'h3','Nutrition per serving')
  const factsSummary=add(nutrition,'p')
  const used=field(nutrition,'Servings already used from this lot',item?.usedServings?roundServings(item.usedServings):'','number')
  const initialUsed=used.value
  used.placeholder='0'
  used.required=false
  const labelActions=row(nutrition)
  const labelFile=add(nutrition,'input')
  labelFile.type='file';labelFile.accept=photo.accept;labelFile.hidden=true
  button(labelActions,'Nutrition Facts photo',()=>labelFile.click())
  button(labelActions,'Scan Nutrition Facts',()=>camera(undefined,true))
  labelFile.onchange=()=>{readLabel(labelFile.files[0]);labelFile.value=''}
  const fieldsN=grid(nutrition)
  const inputs=Object.entries(nutrients).map(([k,label])=>{
   const el=field(fieldsN,label+(k==='calories'?' (kcal)':' (g)'),'','number')
   el.required=false
   return [k,el]
  })
  let facts,catalogSource
  function setFacts(source={}){
   facts=source.facts
   catalogSource=source.catalogSource||facts?.source
   override.value=source.override??''
   for(const [k,el] of inputs){
    el.value=source.perServing?.[k]??''
    el.placeholder=facts?.[k]!=null?format(facts[k]):'Unknown'
   }
   updateFacts()
  }
  function updateFacts(){
   const direct=bulk()
   water.parentElement.hidden=water.disabled=waterHint.hidden=category.value!=='Water'
   waterHint.textContent=water.value==='drinking'?'Only known potable water counts toward drinking days.':
    water.value==='utility'?'Pool water can count toward the hygiene goal. A filter straw alone does not make it safe to drink.':'Unknown water is excluded from both goals.'
   name.parentElement.firstChild.nodeValue=direct?'Supply name':'Product'
   notes.parentElement.firstChild.nodeValue=direct?'Notes (optional)':'Package details (optional)'
   count.parentElement.hidden=count.disabled=direct
   capture.hidden=scan.hidden=photoHint.hidden=direct
   containers.parentElement.hidden=containers.disabled=!direct
   capacity.parentElement.hidden=capacity.disabled=level.hidden=!direct
   capacity.required=direct&&+containers.value!==1
   capacity.parentElement.firstChild.nodeValue='Capacity each ('+unit.value+')'
   capacity.placeholder=capacity.required?'Required':'Optional'
   size.step=capacity.step=direct&&unit.value==='pieces'?'1':'any'
   size.min=direct?0:.000001
   capacity.min=unit.value==='pieces'?1:.000001
   const max=totalCapacity()
   size.max=direct&&+capacity.value>0?max:10000000
   full.hidden=empty.hidden=!(max>0)
   full.textContent='Fill all ('+displayAmount(max,2)+' '+unit.value+')'
   hint.textContent='Enter the total currently stored. For a single source with no known capacity, leave capacity blank.'
   if(+containers.value===0)hint.textContent='No containers on hand. Stored amount must be zero.'
   if(max>0){
    hint.textContent=containers.value+' × '+capacity.value+' '+unit.value+' = '+displayAmount(max,2)+' '+unit.value+' capacity'
    if(size.value!=='')hint.textContent+=+size.value>max?' · Over capacity':' · '+displayAmount(100*size.value/max)+'% full'
   }
   override.parentElement.firstChild.nodeValue=direct?'Total servings':'Servings per package'
   purchased.parentElement.hidden=nutrition.hidden=guide.hidden=category.value!=='Food'
   expires.parentElement.firstChild.nodeValue=guide.hidden?'Expiration (optional)':'Package date (optional)'
   start.disabled=guide.hidden||!storageGuide(kind.value,storage.value)
   for(const [,el] of inputs)el.disabled=nutrition.hidden
   const servings=servingCount({unit:unit.value,size:+size.value,facts})
   override.disabled=nutrition.hidden||unit.value==='servings'
   override.parentElement.hidden=override.disabled
   const countOnly=!nutrition.hidden&&unit.value==='packages'
   size.parentElement.hidden=countOnly&&+size.value===1
   size.disabled=size.parentElement.hidden
   size.parentElement.firstChild.nodeValue=direct?'Total stored now ('+unit.value+')':unit.value==='servings'?'Servings per package':countOnly?'Inner packs per package':'Amount per package'
   const packagedWater=!direct&&category.value==='Water'
   bottles.parentElement.hidden=bottles.disabled=bottleSummary.hidden=!packagedWater
   count.parentElement.firstChild.nodeValue=packagedWater?(+bottles.value>1?'Cases on hand':'Bottles on hand'):'Packages on hand'
   if(packagedWater){
    size.parentElement.firstChild.nodeValue='Volume per bottle'
    const left=Math.max(0,+count.value*+bottles.value-(item?.usedBottles||0))
    bottleSummary.textContent=left+' bottles left · '+displayAmount(left*size.value,3)+' '+unit.value+' total. Use 1 bottle per case for singles.'
   }
   override.placeholder=servings?servingLabel(servings):'Check label'
   const amount=override.disabled?servings:+override.value||servings
   used.disabled=used.parentElement.hidden=direct||nutrition.hidden||!+count.value||(!amount&&!used.value)
   used.max=amount?Math.max(+count.value*amount,roundServings(+count.value*amount)):0
   factsSummary.textContent=(facts?(facts.source||'USDA FoodData Central')+(facts.labelCount?' · Label OCR':'')+' · '+(facts.household||facts.serving+' '+facts.unit)+' · ':'')+(amount?'About '+(direct?displayAmount(amount)+' servings':portions(amount)):'Enter servings from the label')+'. Verify the package. Blank fields use catalog values when shown.'
  }
  setFacts(item||{})
  for(const el of [unit,size,override,category,capacity,containers,water,count,bottles])el.addEventListener('input',updateFacts)
  category.addEventListener('change',updateFacts)
  code.addEventListener('input',()=>{showProduct('');setFacts()})
  unit.addEventListener('change',()=>{
   if(bulk()&&previousUnit!==unit.value){
    for(const el of [size,capacity])if(el.value!==''){
     try{el.value=Number(convert(+el.value,previousUnit,unit.value).toPrecision(12))}
     catch{el.value=''}
    }
   }else if(unit.value==='packages')size.value=1
   else if(unit.value==='servings')size.value=override.value||facts?.labelCount||''
   previousUnit=unit.value
   updateFacts()
  })
  function applyLabel(values){
   if(!bulk()&&values.servings>0){
    if(unit.value==='servings')size.value=values.servings
    else override.value=values.servings
   }
   for(const [k,el] of inputs)if(values[k]!=null)el.value=values[k]
   updateFacts()
  }
  async function readLabel(file){
   if(!file)return
   const signal=begin()
   notice.textContent='Reading Nutrition Facts offline…'
   try{
    preview.src=previewURL=URL.createObjectURL(file);preview.hidden=false
    const text=await readImageText(file,signal)
    if(signal.aborted)return
    const values=parseNutritionLabel(text)
    if(!Object.keys(values).length){
     notice.textContent='Could not isolate one serving column. Crop to the per-serving values or enter them manually. '+text.slice(0,400)
     return
    }
    applyLabel(values)
    notice.textContent='Review the filled values before saving. '+text.slice(0,450)
    nutrition.scrollIntoView({block:'nearest'})
   }catch(e){if(!signal.aborted)notice.textContent=e.message+' Type the label values manually.'}
  }
  form.append(photoHint)
  const actions=row(form)
  const save=add(actions,'button',item?'Save changes':'Add to inventory','primary')
  save.type='submit'
  if(item)button(actions,'Remove',()=>removeLot(item),'removeLot')
  let stream,interval,operation,previewURL,reading=false
  function stop(){
   clearInterval(interval)
   stream?.getTracks().forEach(t=>t.stop());stream=null
   navigator.mediaDevices?.removeEventListener('devicechange',listCameras)
   cameras.hidden=true
   video.srcObject=null;video.hidden=true
   stopButton.hidden=snap.hidden=true
  }
  function cancel(){
   operation?.abort();stop()
   if(previewURL)URL.revokeObjectURL(previewURL)
   previewURL=null;preview.hidden=true
  }
  dispose=cancel
  function begin(){
   cancel()
   operation=new AbortController()
   return operation.signal
  }
  form.addEventListener('input',e=>{
   if((nutrition.contains(e.target)&&e.target!==labelFile)||e.target===override||e.target===code||e.target===name||e.target===size||e.target===unit||e.target===category)cancel()
  })
  function suggest(info){
   entry.value='Packages'
   capacity.value=''
   if(info.name)name.value=info.name.slice(0,160)
   if(info.category){
    category.value=info.category
    bottles.value=info.bottlesPerCase||1
    units(info.unit||(info.category==='Food'?'packages':undefined))
    if(!info.size&&info.category==='Water')size.value=''
   }
   previousUnit=unit.value
   if(info.size)size.value=info.size
   if(info.notes!==undefined)notes.value=info.notes.slice(0,160)
   if(info.name&&(!item||item.name!==clean(name)))matchFood()
   if(info.expires&&!expires.value)expires.value=info.expires
   updateFacts()
  }
  async function lookup(signal){
   const key=gtin(code.value)
   if(!key){notice.textContent='Check the barcode number and its final check digit.';return false}
   setFacts()
   showProduct(key)
   const known=data.items.findLast(i=>!i.bulk&&i.code&&gtin(i.code)===key)
   if(known){
    const {name,category,size,unit,notes}=packageFields(known)
    if(category==='Water')water.value=waterType(known)
    suggest({name,category,size,unit,notes,bottlesPerCase:known.bottlesPerCase})
    setFacts(packageFields(known))
    notice.textContent='Matched your inventory. Verify this package and its date.'
    return true
   }
   try{
    const {installed,product}=await api.product(key)
    if(signal.aborted)return false
    if(product){
     const label=(product.brand&&!product.name.toLowerCase().includes(product.brand.toLowerCase())?product.brand+' ':'')+product.name
     const info=labelSuggestions(label,'')
     const parsed=packageSize(product.package)
     if(parsed&&info.category==='Water'&&categories.Water.includes(parsed.unit))Object.assign(info,parsed)
     else if(parsed&&info.category!=='Water')Object.assign(info,parsed,{category:'Food'})
     if(!info.category)Object.assign(info,{category:'Food',unit:'packages',size:1})
     suggest({...info,notes:product.package})
     setFacts({facts:productNutrition(product),catalogSource:product.source})
     notice.textContent=[product.source,product.category,product.package||'Package size unavailable'].filter(Boolean).join(' · ')+'. Verify against the label.'
     return true
    }
    notice.textContent=(installed?'No matching product.':'No product catalog installed.')+' Add a label photo or enter the product to remember this code.'
   }catch{notice.textContent='Catalog unavailable. Enter the product manually.'}
   return false
  }
  button(scan,'Look up',()=>lookup(begin()))
  code.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();lookup(begin())}}
  function frame(source){
   const canvas=document.createElement('canvas')
   const w=source.videoWidth||source.width,h=source.videoHeight||source.height
   const scale=Math.min(1,1600/Math.max(w,h))
   canvas.width=Math.round(w*scale);canvas.height=Math.round(h*scale)
   const ctx=canvas.getContext('2d')
   ctx.drawImage(source,0,0,canvas.width,canvas.height)
   return {canvas,pixels:ctx.getImageData(0,0,canvas.width,canvas.height)}
  }
  async function read(file){
   if(!file)return
   const signal=begin()
   notice.textContent='Checking barcode…'
   try{
    const image=await normalize(file)
    if(signal.aborted)return
    preview.src=previewURL=URL.createObjectURL(file);preview.hidden=false
    const bitmap=await createImageBitmap(file)
    let digits
    try{digits=await decodeBarcode(frame(bitmap).pixels)}finally{bitmap.close()}
    if(signal.aborted)return
    if(digits&&gtin(digits)){
     code.value=digits
     if(await lookup(signal)||signal.aborted)return
    }
    notice.textContent='Reading label offline…'
    const res=await fetch('/vision',{method:'POST',signal,headers:{'Content-Type':'application/json'},body:JSON.stringify({image,detailed:true,q:'Identify this packaged product. Put only its brand and product name in SEARCH. Transcribe package size, servings per container and expiration if visible in TEXT.'})})
    const result=await res.json()
    if(signal.aborted)return
    if(!res.ok)throw Error(result.error)
    suggest(labelSuggestions(result.search||'',result.text||''))
    if(/nutrition facts/i.test(result.text))applyLabel(parseNutritionLabel(result.text))
    notice.textContent='Verify suggested details · '+(result.text||result.answer||'No readable label.').slice(0,400)
   }catch(e){if(!signal.aborted)notice.textContent=e.message+' Enter details manually or try another photo.'}
  }
  const cameras=add(form,'select')
  cameras.setAttribute('aria-label','Camera')
  video.before(cameras)
  cameras.hidden=true
  async function listCameras(){
   const current=stream
   if(!current)return
   const devices=await navigator.mediaDevices.enumerateDevices()
   if(current!==stream)return
   cameras.replaceChildren()
   for(const d of devices.filter(d=>d.kind==='videoinput'))cameras.add(new Option(d.label||'Camera '+(cameras.length+1),d.deviceId))
   cameras.value=current.getVideoTracks()[0].getSettings().deviceId
   cameras.hidden=!cameras.length
  }
  let labelMode=false
  cameras.onchange=()=>camera(cameras.value,labelMode)
  async function camera(deviceId,nutritionOnly=false){
   labelMode=nutritionOnly
   snap.textContent=labelMode?'Capture Nutrition Facts':'Capture label'
   capture.scrollIntoView({block:'start'})
   const signal=begin()
   notice.textContent='Starting camera…'
   try{
    const feed=await navigator.mediaDevices.getUserMedia({video:{...(deviceId?{deviceId:{exact:deviceId}}:{facingMode:{ideal:'environment'}}),width:{ideal:1280}},audio:false})
    if(signal.aborted){feed.getTracks().forEach(t=>t.stop());return}
    video.srcObject=stream=feed
    feed.getVideoTracks()[0].onended=()=>{
     if(stream===feed){stop();notice.textContent='Camera disconnected. Choose Scan barcode to reconnect.'}
    }
    navigator.mediaDevices.addEventListener('devicechange',listCameras)
    listCameras().catch(()=>{})
    video.hidden=stopButton.hidden=snap.hidden=false
    await video.play()
    if(signal.aborted)return
    if(labelMode){notice.textContent='Fill the frame with the per-serving column and capture it.';return}
    notice.textContent='Center one barcode in the frame, or capture a label.'
    interval=setInterval(async()=>{
     if(reading||!video.videoWidth||signal.aborted)return
     reading=true
     try{
      const digits=await decodeBarcode(frame(video).pixels)
      if(!signal.aborted&&digits&&gtin(digits)){stop();code.value=digits;await lookup(signal)}
     }catch{if(!signal.aborted)notice.textContent='Could not scan. Try a photo or type the code.'}
     finally{reading=false}
    },400)
   }catch{if(!signal.aborted){stop();notice.textContent='Camera unavailable. Check camera permission or use a photo or typed barcode.'}}
  }
  button(capture,'Choose photo',()=>photo.click())
  button(capture,'Scan barcode',()=>camera())
  const snap=button(capture,'Capture label',()=>{
   if(!video.videoWidth)return
   const {canvas}=frame(video),signal=operation.signal
   stop();canvas.toBlob(blob=>{if(!signal.aborted&&blob)(labelMode?readLabel:read)(blob)},'image/jpeg',.95)
  })
  const stopButton=button(capture,'Stop camera',()=>{cancel();notice.textContent='Camera stopped.'})
  snap.hidden=stopButton.hidden=true
  photo.onchange=()=>{read(photo.files[0]);photo.value=''}
  form.onsubmit=e=>{
   e.preventDefault()
   if(!bulk()&&clean(code)&&!gtin(code.value)){notice.textContent='Invalid barcode. Correct it or clear the field.';code.focus();return}
   if(!clean(name)||!clean(location))return alert('Enter a supply name and storage location.')
   if(!guide.hidden&&!use.disabled){
    guide.open=true
    use.focus()
    return alert('Choose Use estimate to include the suggested review date, or clear the start date to skip it.')
   }
   const lot={id:item?.id||crypto.randomUUID(),name:clean(name),category:category.value,code:bulk()?item?.code||'':clean(code),count:+count.value,size:+size.value,unit:unit.value,location:placeName(clean(location)),expires:expires.value,notes:clean(notes)}
   if(lot.category==='Food'&&purchased.value)lot.purchasedAt=purchased.value
   if(lot.category==='Food'&&review)lot.review=review
   if(bulk())Object.assign(lot,bulkFields(lot.size,lot.unit,capacity.value===''?undefined:+capacity.value,+containers.value))
   if(lot.category==='Water')lot.waterType=water.value
   if(!bottles.disabled){
    const n=+bottles.value
    if(n>1)lot.bottlesPerCase=n
    if(item?.usedBottles&&lot.count){
     if(n!==item.bottlesPerCase)return alert('Restore the used bottles before changing the case size, or add a separate lot.')
     setBottlesLeft(lot,lot.count*n-item.usedBottles)
    }
   }
   if(catalogSource)lot.catalogSource=catalogSource
   if(lot.category==='Food'){
    if(facts)lot.facts=facts
    if(!override.disabled&&+override.value>0)lot.override=+override.value
    const consumed=used.value===initialUsed?item?.usedServings:+used.value
    if(!used.disabled&&consumed>0){
     const total=servingCount(lot)*lot.count
     setRemainingServings(lot,Math.max(0,total-consumed))
    }
    lot.perServing=Object.fromEntries(inputs.filter(([,el])=>el.value!=='').map(([k,el])=>[k,+el.value]))
   }
   commit(d=>{
    if(item)d.items[d.items.findIndex(i=>i.id===item.id)]=lot
    else d.items.push(lot)
    filters={}
   })
  }
  if(mode==='bottles'){
   category.value='Water'
   category.dispatchEvent(new Event('change'))
   name.placeholder='Bottled water'
   name.focus()
  }else if(mode==='water'){
   entry.value='Amount on hand'
   category.value='Water'
   category.dispatchEvent(new Event('change'))
   name.placeholder='Tank, pool, jug…'
   name.focus()
  }else if(mode==='photo')photo.click()
  else if(mode==='scan')camera()
  else name.focus()
 }
 async function shoppingList(plan,nutrition,shortages){
  const form=editor(plan.name+' shopping list')
  form.className='shopping'
  form.onsubmit=e=>e.preventDefault()
  const other=shortages.filter(c=>!Object.values(nutrients).includes(c.category))
  const needsFood=nutrition.some(c=>c.daily&&c.missing>1e-7)
  const pending=add(form,'p','Checking offline pantry products…')
  let items=[],source
  if(needsFood){
   try{
    const response=await fetch('/pantry-products')
    if(response.ok)({items,source}=await response.json())
   }catch{/* Keep nonfood purchases and unresolved shortfalls available. */}
   if(!dialog.open||!form.isConnected)return
  }
  pending.remove()
  let rows=[],options={}
  const catalog=items
  const modes={avoid:'Skip known store brands',nearby:'Any nearby chain',favorites:'Nearby favorites',all:'All brands'}
  let prefs=data.shoppingStores?effectiveStores(data.shoppingStores):{mode:'avoid',miles:10,origin:context.storeOrigin('gps')?'gps':'map',favorites:[]}
  const avoid=new Set()
  let candidates=[],branches=[],start,storeProblem='',tripDraft
  const storeBar=row(form)
  storeBar.classList.add('shoppingStores')
  const storeLabel=add(storeBar,'small')
  button(storeBar,'Store preferences',()=>settings())
  const tripButton=button(storeBar,'Plan shopping route',()=>routeReview())
  function applyStores(){
   const purchases=new Map(data.items.filter(i=>i.code&&i.purchasedAt).map(i=>[gtin(i.code),i.purchasedAt]))
   items=storeProducts(catalog.map(i=>purchases.has(i.code)?{...i,reported:[purchases.get(i.code),...(i.reported||[])]}:i),prefs,branches)
   candidates=items.filter(i=>i.candidate||i.store)
   const active=new Map(items.map(i=>[i.code,i]))
   rows=rows.filter(r=>active.has(r.code)).map(r=>({...active.get(r.code),count:r.count,edited:r.edited}))
   const scoped=['favorites','nearby'].includes(prefs.mode)
   const count=eligible().length
   const scope=prefs.mode==='favorites'?eligible().map(b=>b.chain).join(', '):''
   storeLabel.textContent=[modes[prefs.mode],scope,prefs.miles+' mi from '+(prefs.origin==='gps'?'GPS':'map center'),
    storeProblem||(scoped?(count?count+(count===1?' chain in range':' chains in range'):'No matches · unassigned products only'):'')].filter(Boolean).join(' · ')
  }
  function eligible(){
   return branches.filter(b=>prefs.mode!=='favorites'||prefs.favorites.includes(b.chain))
  }
  async function locate(choice){
   const point=context.storeOrigin(choice.origin)
   if(!point)return {problem:'No GPS fix. Choose map center.',stores:[]}
   try{
    const {results,installed}=await context.groceryStores(point,choice.miles)
    return {point,stores:results,problem:installed?'':'Offline US store directory missing.'}
   }catch{return {point,stores:[],problem:'Store directory unavailable.'}}
  }
  function useLocation(result){
   branches=result.stores
   start=result.point
   storeProblem=result.problem
   applyStores()
  }
  function subdialog(label){
   const box=add(root,'dialog','','storeDialog')
   const header=row(box)
   add(header,'h2',label)
   button(header,'Cancel',()=>box.close())
   const close=()=>box.close()
   dialog.addEventListener('close',close,{once:true})
   box.onclose=()=>{dialog.removeEventListener('close',close);box.remove()}
   return box
  }
  function branchAddress(b){
   return [b.address||b.name,b.city,b.state].filter(Boolean).join(', ')
  }
  function branchPicker(card,group,preferred,overrides,onchange){
   const name=group.chain
   const saved=preferred[name]
   const select=add(card,'select')
   select.setAttribute('aria-label',(overrides?'Visit':'Preferred branch for')+' '+name)
   if(!overrides)select.add(new Option('Fastest trip in range',''))
   for(const b of group.locations){
    const tag=overrides&&saved?.key===b.key?'Preferred · ':''
    select.add(new Option(tag+Math.ceil(b.travelSeconds/60)+' min · '+branchAddress(b),b.key))
   }
   const detail=add(card,'small')
   function display(){
    const current=branchFor(group,preferred,overrides)
    const unavailable=preferred[name]&&!group.locations.some(b=>b.key===preferred[name].key)
    select.value=overrides?current.key:unavailable?'saved':preferred[name]?.key||''
    detail.textContent=(unavailable?'Preferred branch unavailable in range. ':'')+
     (unavailable||!select.value?'Using '+Math.ceil(current.travelSeconds/60)+' min · ':'')+branchAddress(current)
   }
   if(!overrides&&saved&&!group.locations.some(b=>b.key===saved.key)){
    const option=new Option('Saved · '+saved.address,'saved')
    option.disabled=true
    select.add(option)
   }
   select.onchange=()=>{
    const chosen=group.locations.find(b=>b.key===select.value)
    if(overrides)overrides[name]=chosen.key
    else if(chosen)preferred[name]={key:chosen.key,address:branchAddress(chosen)}
    else delete preferred[name]
    display();onchange(chosen)
   }
   display()
  }
  function settings(){
   const box=subdialog('Store preferences')
   const fields=grid(box)
   const mode=field(fields,'Include',modes[prefs.mode],'select',Object.values(modes))
   const origin=field(fields,'Measure from',prefs.origin==='gps'?'GPS':'Map center','select',['GPS','Map center'])
   const miles=field(fields,'Radius in miles',prefs.miles,'number')
   miles.removeAttribute('max')
   const presets=row(box)
   for(const n of [5,10,15,25])button(presets,n+' mi',()=>{miles.value=n;scan()})
   const note=add(box,'small')
   note.role='status'
   const list=add(box,'div','','storeChoices')
   const favorites=new Set(prefs.favorites)
   const preferred={...prefs.preferred}
   const message=add(box,'small')
   let id=0,found,timer
   function choice(){
    return {mode:Object.keys(modes)[mode.selectedIndex],miles:+miles.value,origin:origin.selectedIndex?'map':'gps',favorites:[...favorites],preferred}
   }
   function update(){
    const selected=choice()
    const favorite=selected.mode==='favorites'
    const inRange=found?.stores.filter(s=>favorites.has(s.chain)).map(s=>s.chain)||[]
    const scope=favorite?(!favorites.size?'Check at least one chain.':inRange.length?'Using '+inRange.join(', ')+'.':'No favorites in range. Only unassigned products will appear.'):
     favorites.size?'Favorites are saved but inactive. '+modes[selected.mode]+' applies.':modes[selected.mode]+'.'
    message.textContent=scope+' Products without a known chain stay eligible. Stock is unverified.'
    apply.disabled=!found||favorite&&!favorites.size
   }
   async function scan(){
    const token=++id
    clearTimeout(timer)
    found=null;list.replaceChildren();update()
    if(!Number.isFinite(+miles.value)||+miles.value<=0){note.textContent='Enter a positive number of miles.';return}
    note.textContent='Looking up stores offline…'
    timer=setTimeout(async()=>{
     const result=await locate(choice())
     if(token!==id||!box.open)return
     found=result
     const nearby=new Map(found.stores.map(b=>[b.chain,b]))
     note.textContent=found.problem||nearby.size+(nearby.size===1?' recognized chain':' recognized chains')+' · estimated travel times from '+found.point.map(n=>n.toFixed(4)).join(', ')+'. Choosing a preferred branch also checks the chain as a favorite.'
     for(const name of new Set([...nearby.keys(),...favorites,...chains.slice().sort()])){
      const b=nearby.get(name)
      const card=add(list,'div')
      const label=add(card,'label')
      const check=add(label,'input')
      check.type='checkbox';check.checked=favorites.has(name)
      label.append(' '+name+(b?' · '+b.locations.length+(b.locations.length===1?' branch':' branches'):''))
      check.onchange=()=>{
       if(check.checked)favorites.add(name)
       else favorites.delete(name)
       mode.value=modes.favorites
       update()
      }
      if(b)branchPicker(card,b,preferred,null,chosen=>{
       if(chosen){check.checked=true;check.onchange()}
      })
      else{
       add(card,'small',found.problem?'Distance unavailable':'No match in range')
       if(preferred[name]){
        const saved=add(card,'small','Saved · '+preferred[name].address)
        const clear=button(card,'Forget branch',()=>{delete preferred[name];saved.remove();clear.remove()})
       }
      }
     }
     update()
    },180)
   }
   const apply=button(box,'Save preferences',async()=>{
    const selected=choice(),result=found
    if(!result||busy)return
    busy=true
    const next={...data,shoppingStores:selected}
    const controls=box.querySelectorAll('input,select,button')
    controls.forEach(el=>el.disabled=true)
    try{
     const saved=await api.inventory({revision,data:next})
     if(saved.conflict){message.textContent='Inventory changed. Reopen Inventory before saving.';return}
     revision=saved.revision;data=next;prefs=selected
     tripDraft=null;useLocation(result);box.close();build()
    }catch{message.textContent='Could not save preferences.'}
    finally{busy=false;controls.forEach(el=>el.disabled=false)}
   },'primary')
   miles.oninput=origin.onchange=scan
   mode.onchange=update
   box.showModal()
   scan()
  }
  function routeReview(){
   const box=subdialog('Plan shopping route')
   const visits=eligible()
   if(!start||!visits.length){
    add(box,'p',storeProblem||'No matching stores in range. Change the radius, favorites or starting point.')
    button(box,'Store preferences',()=>{box.close();settings()})
    box.showModal()
    return
   }
   const active=rows.filter(r=>r.count)
   const required=new Set(active.map(r=>r.store).filter(Boolean))
   const missing=[...required].filter(name=>!visits.some(s=>s.chain===name))
   const free=active.filter(r=>!r.store)
   add(box,'small','From '+(prefs.origin==='gps'?'GPS':'map center')+' · '+start.map(n=>n.toFixed(4)).join(', ')+' · '+prefs.miles+' mi radius. Verify stock before going.')
   if(missing.length)add(box,'p','Outside this search · '+missing.join(', ')+'. Adjust store preferences to include these stops.')
   const choices=add(box,'div','','storeChoices')
   const selected=new Set([...required,...(tripDraft?.optional||[])])
   const extras=free.length+other.filter(c=>c.category!=='Fuel').length
   const firstShop=visits.find(s=>s.chain===tripDraft?.assign)||visits.find(s=>selected.has(s.chain))||visits[0]
   if(other.some(c=>c.category==='Fuel'))add(box,'small','Fuel is separate. Use Find gas station in Inventory.')
   const assign=extras?field(box,'Shop for '+extras+' unassigned items at',firstShop.chain,'select',visits.map(s=>s.chain)):null
   const back=field(box,'Return to start','yes','checkbox')
   back.required=false;back.checked=tripDraft?.roundTrip??true
   const plan=add(box,'div')
   const notice=add(box,'small')
   const checks=new Map(),overrides={...tripDraft?.overrides}
   add(box,'small','Branch changes apply to this trip only.')
   for(const b of [...visits].sort((a,b)=>Number(required.has(b.chain))-Number(required.has(a.chain)))){
    const card=add(choices,'div')
    const label=add(card,'label')
    const check=add(label,'input')
    check.type='checkbox';checks.set(b.chain,check)
    label.append(' '+b.chain)
    branchPicker(card,b,prefs.preferred||{},overrides,()=>{
     if(!check.checked)selected.add(b.chain)
     review()
    })
    const count=active.filter(r=>r.store===b.chain).length
    if(count)add(label,'small',count+(count===1?' listed product':' listed products'))
    check.onchange=()=>{if(check.checked)selected.add(b.chain);else selected.delete(b.chain);review()}
   }
   function review(){
    plan.replaceChildren()
    tripDraft={overrides,optional:[...selected].filter(name=>!required.has(name)),assign:assign?.value,roundTrip:back.checked}
    const stops=visits.filter(s=>selected.has(s.chain)||s.chain===assign?.value).map(s=>branchFor(s,prefs.preferred,overrides))
    for(const [name,check] of checks){
     check.checked=selected.has(name)||name===assign?.value
     check.disabled=required.has(name)||name===assign?.value
    }
    const first={lat:start[0],lon:start[1],live:prefs.origin==='gps',name:prefs.origin==='gps'?'My location':'Map center'}
    const order=shoppingStops(first,stops.map(s=>({...s,business:s.chain,name:s.chain+' · '+s.address,streetLine:s.address+', '+s.city})),back.checked)
    add(plan,'p',order.map(s=>s.chain||s.name).join(' → '))
    const parts=tripParts(order)
    if(parts.length>1)add(plan,'small','A route can have up to ten points. Open the parts in order, returning to Inventory between parts.')
    for(const [i,part] of parts.entries()){
     const go=button(plan,parts.length>1?'Open part '+(i+1):'Open in Navigation',async()=>{
      go.disabled=true
      try{await context.shoppingTrip(part,()=>{resumeShopping=true;box.close();dialog.close()})}
      catch(e){notice.textContent=e.message||'Could not open Navigation.'}
      finally{go.disabled=false}
     },'primary')
     go.disabled=!!missing.length
    }
    if(!parts.length)add(plan,'small','Select at least one store.')
   }
   back.onchange=review
   if(assign)assign.onchange=review
   review()
   box.showModal()
  }
  let initializeFilters=build
  useLocation(await locate(prefs))
  if(!form.isConnected||!dialog.open)return
  if(catalog.length){
   const filters=row(form)
   filters.classList.add('shoppingFilters')
   const diet=field(filters,'Diet',dietary.diet==='vegan'?'Vegan':dietary.diet==='vegetarian'?'Vegetarian':'Any','select',['Any','Vegetarian','Vegan'])
   const choice=(label,parent=filters)=>{
    const wrap=add(parent,'label')
    const box=add(wrap,'input')
    box.type='checkbox'
    wrap.append(' '+label)
    return box
   }
   const pork=choice('No pork')
   pork.checked=!!dietary.noPork
   const exclude=field(filters,'Exclude words',dietary.exclude||'')
   exclude.required=false
   exclude.placeholder='e.g. tuna, peanut'
   const allergyPanel=add(form,'details','','allergyPanel')
   const heading=add(allergyPanel,'summary')
   const boxes=add(allergyPanel,'div','','allergyChoices')
   const checks=Object.entries(allergyLabels).map(([key,label])=>{
    const box=choice(label,boxes)
    box.checked=!!dietary.allergies?.includes(key)
    box.onchange=refresh
    return [key,box]
   })
   const strict=choice('Require explicit gluten-free claim',allergyPanel)
   strict.checked=!!dietary.claimOnly
   const unknown=choice('Include products without a confirmed English ingredient list',allergyPanel)
   add(allergyPanel,'small','Shellfish includes crustaceans and mollusks. Fish and shellfish are separate exclusions.')
   const groups=add(form,'div','','stockPlaces')
   const choices=[]
   function refresh(){
    const allergies=checks.filter(([,box])=>box.checked).map(([key])=>key)
    const noGluten=allergies.includes('gluten')
    strict.parentElement.hidden=!noGluten
    unknown.parentElement.hidden=!allergies.length
    if(!allergies.length)unknown.checked=false
    heading.textContent='Allergies & intolerances'+(allergies.length?' · Avoid '+allergies.map(k=>allergyLabels[k]).join(', '):'')
    dietary={diet:['','vegetarian','vegan'][diet.selectedIndex],noPork:pork.checked,noGluten,allergies,claimOnly:strict.checked,exclude:exclude.value}
    options={...dietary,allowUnknown:unknown.checked,groups:choices.filter(b=>b.ariaPressed==='true').map(b=>b.value)}
    const missing=items.filter(item=>!item.ingredients).length
    const coverage=allergies.length&&missing?(unknown.checked?'Products without a confirmed English ingredient list included. ':missing.toLocaleString()+' products without a confirmed English ingredient list excluded. '):''
    guidance.textContent=coverage+(allergies.length?'Catalog screening cannot confirm allergy safety. Check package ingredients and cross-contact warnings.':'Filters use names and available ingredients. Check package labels before buying.')
    all.ariaPressed=String(!options.groups.length)
    build()
   }
   const all=button(groups,'All foods',()=>{
    for(const b of choices)b.ariaPressed='false'
    refresh()
   })
   all.ariaPressed='true'
   for(const [id,[label]] of Object.entries(pantryGroups)){
    if(!catalog.some(i=>i.group===id))continue
    const b=button(groups,label,()=>{b.ariaPressed=String(b.ariaPressed!=='true');refresh()})
    b.value=id;b.ariaPressed='false';choices.push(b)
   }
   diet.onchange=pork.onchange=strict.onchange=unknown.onchange=exclude.oninput=refresh
   const guidance=add(form,'small')
   initializeFilters=refresh
  }
  if(nutrition.some(c=>c.daily&&c.unknown))add(form,'small','Incomplete stock labels may overstate what you need.')
  const summary=add(form,'div','','supplyCards')
  summary.setAttribute('aria-live','polite')
  const results=add(form,'div','','basket')
  if(other.length){
   const supplies=add(form,'div','','supplyRow')
   for(const c of other)add(supplies,'b',(c.category==='Water'?'Drinking water':c.category)+' · '+displayAmount(Math.ceil(c.missing*100)/100,2)+' '+c.unit)
  }
  if(catalog.length)add(form,'small',source+' · Unopened pantry estimates by food type from Nebraska Extension. Photos where available.')
  const actions=row(form)
  if(catalog.length){
   button(actions,'Add foods',()=>choose())
   button(actions,'Fill gaps',()=>{
    if(!form.reportValidity())return
    const result=completeBasket(items,nutrition,rows,options,avoid)
    rows=result.rows
    renderBasket()
    feedback.textContent=result.message
   })
   button(actions,'Start over',()=>{avoid.clear();rows=[];build()})
  }
  const feedback=add(actions,'small')
  feedback.role='status'
  const subject=plan.name+' shopping list'
  const listSource=()=>shoppingNote(rows,nutrition,other,options)
  const printList=button(actions,'Print',()=>{
   const sheet=add(document.body,'article','','printGuide printShopping')
   try{
    add(sheet,'h1',subject)
    renderNote(sheet,noteSource(listSource()))
    window.print()
   }finally{sheet.remove()}
  })
  const save=button(actions,'Save to Personal',()=>{
   const answer=listSource()
   dialog.close()
   context.save({shopping:true,subject,sources:[],answer})
  },'primary')
  function totals(){
   summary.replaceChildren()
   for(const c of needsFood?gaps(nutrition,rows):[]){
    const card=add(summary,'div')
    add(card,'b',c.category)
    const amount=n=>displayAmount(n,c.unit==='g'?1:0)+' '+c.unit
    add(card,'small','Need '+amount(c.missing))
    add(card,'span','Buy '+amount(c.added))
    const bar=add(card,'progress')
    bar.max=c.missing||1;bar.value=c.missing?Math.min(c.added,c.missing):1
    bar.setAttribute('aria-label',c.category+' shortfall covered')
    add(card,'small',c.remaining>1e-7?'Still short '+amount(c.remaining):
     c.added-c.missing>1e-7?'Covered · '+amount(c.added-c.missing)+' extra':'Covered')
   }
   tripButton.disabled=!form.checkValidity()||(!rows.some(r=>r.count)&&!other.some(c=>c.category!=='Fuel'))
   printList.disabled=save.disabled=!other.length&&!rows.some(r=>r.count)||!form.checkValidity()
  }
  function showScreening(parent,item){
   if(options.noGluten)add(parent,'small',glutenLabel(item))
   if(!options.allergies?.length&&!options.diet&&!options.noPork)return
   if(!item.ingredients&&!item.originalIngredients){add(parent,'small','Ingredients unavailable');return}
   const info=add(parent,'details')
   add(info,'summary',item.ingredients?'Ingredients':'Original ingredients · English unconfirmed')
   add(info,'small',item.ingredients||item.originalIngredients)
  }
  function choose(original){
   const picker=add(root,'dialog','','swap')
   const selected=new Map()
   const header=row(picker)
   add(header,'h2',original?'Replace item':'Add foods')
   button(header,'Cancel',()=>picker.close())
   if(original)add(picker,'b',original.count+' × '+original.pack+' · '+original.name)
   add(picker,'small','Choose one or more products. Amounts are whole packages. Your filters still apply.')
   const search=field(picker,'Search pantry products')
   search.type='search';search.required=false;search.placeholder='Try green beans or a brand'
   const picked=row(picker)
   const changes=add(picker,'div','','swapTotals')
   changes.setAttribute('aria-live','polite')
   const list=add(picker,'div','','basket')
   const footer=row(picker)
   const status=add(footer,'small')
   const apply=button(footer,original?'Replace item':'Add to list',()=>{
    if(original)avoid.add(original.variety)
    rows.splice(original?rows.indexOf(original):rows.length,original?1:0,...selected.values())
    picker.close()
    renderBasket()
   },'primary')
   function preview(){
    picked.replaceChildren()
    for(const r of selected.values()){
     const remove=button(picked,r.count+' × '+r.variety+' ✕',()=>{
      selected.delete(r.code);renderOptions();preview()
     })
     remove.title='Remove '+r.name
    }
    const next=rows.filter(r=>r!==original).concat([...selected.values()])
    changes.replaceChildren()
    for(const c of gaps(nutrition,next)){
     const text=c.remaining>1e-7?displayAmount(c.remaining)+' '+c.unit+' short':'Covered'
     add(changes,'span',c.category+' · '+text)
    }
    apply.disabled=!selected.size||!!list.querySelector(':invalid')
   }
   function renderOptions(){
    const matches=alternatives(items,rows,original,options,search.value)
    list.replaceChildren()
    list.scrollTop=0
    status.textContent=matches.length.toLocaleString()+' matches'
    if(!matches.length){add(list,'p','No matches. Try a different search or change the list filters.');return}
    const table=add(list,'table')
    const head=add(add(table,'thead'),'tr')
    for(const label of ['Item','Package','Buy','Pantry life','kcal / pack','Protein','Carbs','Fat'])add(head,'th',label)
    const body=add(table,'tbody')
    let shown=0
    function more(){
     const page=matches.slice(shown,shown+20)
     for(const item of page){
      const tr=add(body,'tr')
      const identity=add(add(tr,'td'),'div','','stockIdentity')
      productPhoto(identity)(item.code)
      const label=add(identity,'div')
      add(label,'b',item.name)
      if(item.store)add(label,'small',item.store)
      showScreening(label,item)
      add(tr,'td',item.pack)
      const quantity=add(tr,'td')
      const count=add(quantity,'input')
      count.type='number';count.min=0;count.max=99999;count.required=true
      count.value=selected.get(item.code)?.count||0
      count.setAttribute('aria-label','Choose packages of '+item.name)
      add(tr,'td',pantryGroups[item.group][1])
      for(const [key,value] of Object.entries(item.values))add(tr,'td',displayAmount(value)+(key==='calories'?'':' g'))
      const toggle=button(quantity,'',()=>{count.value=+count.value?0:1;count.oninput()})
      function mark(){
       toggle.textContent=+count.value?'Remove':'Select'
       tr.classList.toggle('chosen',+count.value>0)
      }
      count.oninput=()=>{
       if(count.validity.valid&&+count.value)selected.set(item.code,{...item,count:+count.value,edited:true})
       else selected.delete(item.code)
       mark();preview()
      }
      mark()
     }
     shown+=page.length
     loadMore.hidden=shown>=matches.length
    }
    const loadMore=button(list,'Show more',more)
    more()
   }
   search.oninput=()=>{renderOptions();preview()}
   const close=()=>picker.close()
   dialog.addEventListener('close',close,{once:true})
   picker.onclose=()=>{dialog.removeEventListener('close',close);picker.remove()}
   renderOptions();preview()
   picker.showModal();search.focus()
  }
  function build(){
   const kept=rows.filter(r=>r.edited&&allowed(r,options))
   const pool=options.allergies?.length||options.diet?items:candidates
   rows=[...kept,...fillGaps(pool,nutrition,kept,options,avoid)]
   renderBasket()
  }
  function renderBasket(){
   feedback.textContent=''
   results.replaceChildren()
   results.scrollTop=0
   if(rows.length){
    const table=add(results,'table')
    const head=add(add(table,'thead'),'tr')
    for(const label of ['Item','Package','Buy','Pantry life','Calories','Protein','Carbs','Fat','Edit'])add(head,'th',label)
    const body=add(table,'tbody')
    for(const r of rows){
     const tr=add(body,'tr')
     const identity=add(add(tr,'td'),'div','','stockIdentity')
     productPhoto(identity)(r.code)
     const detail=add(identity,'div')
     add(detail,'b',r.name)
     add(detail,'small',[pantryGroups[r.group][0],r.store].filter(Boolean).join(' · '))
     showScreening(detail,r)
     add(tr,'td',r.pack)
     const count=add(add(tr,'td'),'input')
     count.type='number';count.value=r.count;count.min=0;count.max=99999;count.required=true
     count.setAttribute('aria-label','Packages of '+r.name)
     add(tr,'td',pantryGroups[r.group][1])
     const cells=Object.keys(nutrients).map(k=>[k,add(tr,'td')])
     const edit=add(tr,'td')
     button(edit,'Replace',()=>choose(r)).setAttribute('aria-label','Replace '+r.name)
     button(edit,'Remove',()=>{
      avoid.add(r.variety)
      rows.splice(rows.indexOf(r),1)
      renderBasket()
     }).setAttribute('aria-label','Remove '+r.name)
     function update(){
      r.count=count.validity.valid?Number(count.value):0
      for(const [k,cell] of cells)cell.textContent=displayAmount(r.count*r.values[k],k==='calories'?0:1)+(k==='calories'?'':' g')
     }
     count.oninput=()=>{feedback.textContent='';r.edited=true;update();totals()}
     update()
    }
   }else if(needsFood)add(results,'p',catalog.length?'No matching products cover these gaps. Try widening your filters.':'No usable pantry catalog found. Check the food archives.')
   totals()
  }
  initializeFilters()
 }
 function render(){
  panel.replaceChildren();status.textContent=''
  const selected=data.plans[data.active]
  const {items:planned,coverage,dated,nutrition,shortages:short}=overview(data)
  const saved=tableLocations.get(selected.name)
  const showAll=!!selected.locations.length&&(filters.showAll??saved?.showAll??false)
  const items=showAll?data.items:planned
  const header=row(panel)
  add(header,'h1','Supply inventory')
  button(header,'+ Add item',()=>itemEditor(),'primary')
  button(header,'From photo',()=>itemEditor(null,'photo'))
  button(header,'Scan barcode',()=>itemEditor(null,'scan'))
  add(panel,'small','Stored in Personal · Shared across folders · Unprotected · Offline')
  const plans=add(panel,'article')
  const actions=row(plans)
  const select=field(actions,'Plan',selected.name,'select',data.plans.map(p=>p.name))
  select.onchange=()=>commit(d=>{d.active=select.selectedIndex;filters={}})
  button(actions,'Edit plan',()=>editPlan(selected))
  button(actions,'+ New plan',()=>editPlan())
  add(plans,'p',selected.people+' people · '+selected.days+'-day goal · '+(selected.locations.length?'Only '+selected.locations.join(', '):'All locations'))
  const cards=add(plans,'div','','supplyCards')
  for(const c of coverage){
   const card=add(cards,'div')
   add(card,'b',c.category==='Water'?'Drinking water':c.category)
   const food=c.category==='Food'
   if(food){
    if(c.days===null){
     add(card,'small',foodStatus(c))
     button(card,'Set nutrition targets',()=>editPlan(selected))
    }else add(card,'strong',displayAmount(c.days,2)+' days')
   }else add(card,'strong',displayAmount(c.quantity,2)+' '+c.unit)
   if(c.category==='Water'&&c.daily){
    add(card,'small',displayAmount(c.perPerson,3)+' '+c.unit+' per person per day')
    if(selected.rates.Hygiene==null)button(card,'Review previous water rate',()=>editPlan(selected))
    if(selected.rates.Water<gallon/2-1e-7)add(card,'small','Below FEMA’s drinking estimate')
   }
   if(c.days!==null){
    const meter=add(card,'progress')
    meter.max=selected.days;meter.value=Math.min(c.days,selected.days)
    meter.setAttribute('aria-label',c.category+' coverage in days')
    if(food){
     add(card,'div',foodStatus(c))
     if(c.partial)add(card,'small','Partial nutrition data')
    }else{
     add(card,'div',displayAmount(c.days,2)+(c.category==='Water'?' drinking days':' days'))
     add(card,'small',c.missing>1e-7?'Short '+displayAmount(c.missing,2)+' '+c.unit:'Goal met')
    }
   }else if(!food)button(card,'Set daily use',()=>editPlan(selected))
   for(const reserve of reserves(c))add(card,'small',reserve)
   if(c.category==='Water'){
    if(c.utility&&!c.hygiene&&selected.rates.Hygiene!=null)button(card,'Set hygiene goal',()=>editPlan(selected))
    button(card,'+ Add water',()=>itemEditor(null,'water'))
    button(card,'+ Bottled water',()=>itemEditor(null,'bottles'))
   }
   if(food)add(card,'small',displayAmount(c.quantity)+' servings recorded')
   if(c.unmeasured)add(card,'small',c.unmeasured+(c.unmeasured===1?' lot needs serving counts.':' lots need serving counts.'))
  }
  add(plans,'small','Based on current quantities. Past dates are excluded. Future dates may fall inside your planning period.')
  add(plans,'h3','Nutrition · '+selected.days+'-day goal')
  const summary=add(plans,'div','','nutritionSummary')
  for(const c of nutrition){
   const entry=add(summary,'div')
   add(entry,'b',c.category)
   add(entry,'span',displayAmount(c.quantity,c.unit==='kcal'?0:1)+' '+c.unit+(c.unknown?' known':''))
   if(c.daily){
    const bar=add(entry,'progress')
    bar.max=selected.days;bar.value=Math.min(c.days,selected.days)
    bar.setAttribute('aria-label',c.category+' coverage in days')
    add(entry,'small',displayAmount(c.days,2)+' days · '+displayAmount(c.daily*selected.days)+' '+c.unit+' goal')
    add(entry,'small',c.missing<=1e-7?'Goal met':(c.unknown?'Known shortfall up to ':'Short ')+displayAmount(c.missing)+' '+c.unit)
   }else add(entry,'small','Target off')
  }
  if(nutrition.some(c=>c.unknown))add(plans,'small','Partial totals. Edit items with missing values to scan a Nutrition Facts label.')
  add(plans,'small','Edit plan to adjust nutrition targets. Label servings vary by product.')
  const links=row(plans)
  button(links,'Ask about stock',()=>context.ask('How long will our supplies last?'))
  if(short.length){
   if(context.save)button(links,'Shopping list',()=>shoppingList(selected,nutrition,short))
   for(const place of new Set(short.map(c=>c.category==='Fuel'?'gas station':'grocery store')))button(links,'Find '+place,()=>context.nearby(place))
  }
  const until=new Date()
  until.setDate(until.getDate()+30)
  const soon=dated.filter(i=>stockDate(i)<=day(until))
  if(soon.length){
   const alerts=add(panel,'article')
   add(alerts,'h2','Past date or due within 30 days')
   for(const i of soon)button(alerts,datedLabel(i)+' · '+i.name+' · '+i.location,()=>itemEditor(i))
  }
  const inventory=add(panel,'article')
  const heading=row(inventory)
  const title=add(heading,'h2')
  title.setAttribute('aria-live','polite')
  if(selected.locations.length){
   const show=field(heading,'Show stock outside this plan', '', 'checkbox')
   show.required=false;show.checked=showAll
   show.onchange=()=>{tableLocations.delete(selected.name);filters={showAll:show.checked};render()}
  }
  const clear=button(heading,'Clear filters',()=>{
   search.value=category.value=''
   picked.clear()
   display();search.focus()
  })
  const bar=add(inventory,'div','','stockFilters')
  const search=add(bar,'input')
  search.type='search'
  search.placeholder='Search product or barcode'
  search.setAttribute('aria-label',search.placeholder)
  search.value=filters.query||''
  const category=add(bar,'select')
  category.setAttribute('aria-label','categories')
  category.add(new Option('All categories',''))
  for(const value of [...new Set(items.map(i=>i.category))].sort())category.add(new Option(value,value))
  category.value=filters.category||''
  if(category.selectedIndex<0)category.selectedIndex=0
  category.onchange=display

  const places=add(inventory,'div','','stockPlaces')
  places.setAttribute('role','group')
  places.setAttribute('aria-label','Filter stock by location')
  const scoped=selected.locations.length&&!showAll
  const available=[...(scoped?selected.locations:locations())].sort((a,b)=>a.localeCompare(b))
  const picked=new Set((saved?.chosen||[]).filter(p=>available.includes(p)))
  const reset=button(places,scoped?'All in plan':'All locations',()=>{picked.clear();display()})
  const toggles=available.map(place=>{
   const toggle=button(places,place,()=>{
    if(picked.has(place))picked.delete(place)
    else picked.add(place)
    display()
   })
   return {place,toggle}
  })
  // Expose destinations outside the current plan only while a stock row is in transit.
  const destinations=[...toggles]
  if(scoped)for(const place of locations()){
   if(available.includes(place))continue
   const toggle=add(places,'span',place,'outsideDrop')
   toggle.title='Outside this plan'
   destinations.push({place,toggle})
  }
  let dragging
  const dragType='application/x-fieldbook-stock'
  function endDrag(){
   dragging=null
   places.classList.remove('movingStock')
   for(const {toggle} of destinations)toggle.classList.remove('canDrop','dropHere')
  }
  for(const {place,toggle} of destinations){
   const accepts=e=>dragging&&!busy&&dragging.location!==place&&e.dataTransfer.types.includes(dragType)
   toggle.ondragover=e=>{
    if(!accepts(e))return
    e.preventDefault()
    e.dataTransfer.dropEffect='move'
    toggle.classList.add('dropHere')
   }
   toggle.ondragleave=()=>toggle.classList.remove('dropHere')
   toggle.ondrop=e=>{
    if(!accepts(e)||e.dataTransfer.getData(dragType)!==dragging.id)return
    e.preventDefault()
    const source=dragging
    endDrag()
    moveItem(source,place)
   }
  }
  const apply=button(places,'Use for '+selected.name,()=>{
   const chosen=[...picked]
   if(!chosen.length||!confirm('Count only '+chosen.join(', ')+' toward '+selected.name+'? This updates plan totals and Ask. Stock stays in place.'))return
   commit(d=>{
    d.plans[d.active].locations=chosen
    tableLocations.delete(selected.name)
    filters={}
   })
  },'applyPlaces')
  places.hidden=!available.length
  const list=add(inventory,'div','','stockList')
  function display(){
   list.replaceChildren()
   const chosen=[...picked]
   tableLocations.set(selected.name,{chosen,showAll})
   reset.setAttribute('aria-pressed',String(!picked.size))
   for(const {place,toggle} of toggles)toggle.setAttribute('aria-pressed',String(picked.has(place)))
   apply.hidden=!picked.size||(picked.size===selected.locations.length&&selected.locations.every(p=>picked.has(p)))
   filters={showAll,query:search.value,locations:chosen,category:category.value}
   const shown=sortStock(filterStock(items,filters),sortKey,descending)
   clear.hidden=!(filters.query.trim()||filters.locations.length||filters.category)
   title.textContent='Stock · '+(clear.hidden?'':shown.length+' of ')+items.length+(items.length===1?' lot':' lots')
   if(!shown.length){
    add(list,'p',!clear.hidden?'No matches. Try another product or clear the filters.':data.items.length?'No items at the selected locations. Edit the plan to change locations.':'Start with a package from your pantry. Take a photo, scan the barcode or enter it by hand.')
    return
   }
   const table=add(list,'table')
   table.setAttribute('aria-label','Stock')
   const head=add(add(table,'thead'),'tr')
   for(const [label,key] of [['Item','name'],['Category','category'],['Quantity'],['Location','location'],['Expiration / review','expires'],['Actions']]){
    const th=add(head,'th')
    th.scope='col'
    if(!key){th.textContent=label;continue}
    const active=sortKey===key
    if(active)th.setAttribute('aria-sort',descending?'descending':'ascending')
    const sort=button(th,label,()=>{
     descending=active&&!descending
     sortKey=key
     display()
     list.querySelector('[aria-sort] button').focus({preventScroll:true})
    })
    add(sort,'span',active?(descending?' ↓':' ↑'):' ↕').setAttribute('aria-hidden','true')
   }
   const body=add(table,'tbody')
   const today=day(),cutoff=day(until)
   for(const i of shown){
    const item=add(body,'tr')
    if(moveCount(i)>0&&destinations.some(d=>d.place!==i.location)){
     item.draggable=true
     item.ondragstart=e=>{
      if(busy||e.target!==item){e.preventDefault();return}
      dragging=i
      e.dataTransfer.effectAllowed='move'
      e.dataTransfer.setData(dragType,i.id)
      places.classList.add('movingStock')
      for(const {place,toggle} of destinations)toggle.classList.toggle('canDrop',place!==i.location)
     }
     item.ondragend=endDrag
    }
    const identity=add(add(item,'td'),'div','','stockIdentity')
    if(item.draggable)identity.title='Drag to a location to move stock'
    if(i.code)productPhoto(identity)(i.code)
    const info=add(identity,'div')
    add(info,'b',i.name)
    add(item,'td',i.category==='Water'?waterTypes[waterType(i)]:i.category)
    const quantity=add(item,'td')
    const amount=add(quantity,'div','','stockQuantity')
    const detail=add(info,'details')
    add(detail,'summary','Details')
    if(i.category==='Food'){
     const servings=servingCount(i)
     if(servings)add(detail,'small','≈ '+(i.bulk?displayAmount(servings)+' servings':portions(servings))+(i.facts?.household?' · '+(i.facts.labelCount?'Label OCR':i.facts.source||'USDA')+' serving '+i.facts.household:''))
     if(Object.keys(nutrients).some(k=>(i.perServing?.[k]??i.facts?.[k])==null))add(detail,'small','Nutrition incomplete · Edit to scan the label')
    }
    if(i.purchasedAt)add(detail,'small','Purchased at '+i.purchasedAt)
    if(i.notes||i.code)add(detail,'small',[i.notes,i.code,i.facts?.household&&servingCount(i)?'':i.catalogSource].filter(Boolean).join(' · '))
    if(detail.childElementCount===1)detail.remove()
    const each=i.category==='Water'?capacityEach(i):undefined
    function counter(parent,current,max,kind='count'){
     const bottles=kind==='bottles',servings=kind==='servings',water=kind==='water',amountMode=servings||water
     const displayValue=servings?roundServings:water?n=>Number(n.toFixed(3)):n=>n
     const displayed=displayValue(current)
     const input=add(parent,'input')
     input.type='number';input.min=0;input.max=Math.max(max,displayValue(max));input.step=amountMode?'any':1
     input.value=displayed
     if(current>0&&!displayed){input.value='';input.placeholder=servings?'<0.1':'<0.001'}
     const what=bottles?'Bottles left':i.bottlesPerCase?'Cases':water?i.unit+' left':servings?'Servings left':i.bulk?'Containers':'Packages'
     input.setAttribute('aria-label',what+' · '+i.name+' · '+i.location)
     function change(value){
      if(value===current)return
      const updated={...i}
      try{
       if(bottles)setBottlesLeft(updated,value)
       else if(water)setWaterLeft(updated,value)
       else if(servings)setRemainingServings(updated,value)
       else setStockCount(updated,value)
      }catch(e){input.value=displayed;input.setCustomValidity(e.message);input.reportValidity();return}
      if(!amountMode&&i.bulk&&updated.size<i.size&&!confirm(i.name+' · '+i.location+'\nReduce stored water from '+format(i.size)+' to '+format(updated.size)+' '+i.unit+'? Use Edit for a different amount.')){
       input.value=current
       return
      }
      commit(d=>{d.items[d.items.findIndex(x=>x.id===i.id)]=updated})
     }
     input.oninput=()=>input.setCustomValidity('')
     input.onchange=()=>{
      const value=input.valueAsNumber
      if(value===displayed&&current>0&&displayed>0)return
      change(value===displayValue(max)&&value>0?max:value)
     }
     input.onkeydown=e=>{
      if(e.key==='Escape'){input.value=displayed;input.setCustomValidity('');input.blur()}
      if(e.key==='Enter'){e.preventDefault();input.blur()}
     }
     function adjust(label,delta){
      const b=button(parent,label,()=>{
       const next=(input.valueAsNumber===displayed||!input.value?current:input.valueAsNumber)+delta
       change(Math.max(0,Math.min(max,next)))
      })
      b.onmousedown=e=>e.preventDefault()
      b.disabled=delta<0?current===0:current>=max
      const action=bottles?(delta<0?'Use one bottle':'Restore one bottle'):i.bottlesPerCase?(delta<0?'Remove one case':'Add one case'):water?(delta<0?'Use 1 ':'Add 1 ')+i.unit:servings?(delta<0?'Use one serving':'Restore one serving'):i.bulk?(delta<0?'Remove one container':'Add one full container'):(delta<0?'Use one package':'Add one package')
      b.title=action
      b.setAttribute('aria-label',action+' · '+i.name+' · '+i.location)
      return b
     }
     parent.prepend(adjust('−',-1))
     adjust('+',1)
    }
    if(!i.bulk||each)counter(amount,i.bulk?i.containers??1:i.count,10000000)
    if(i.bulk){
     if(i.category==='Water'){
      if(each)add(quantity,'small','Containers × '+displayAmount(each,3)+' '+i.unit)
      const level=each?add(quantity,'div','','stockQuantity waterQuantity'):amount
      counter(level,i.size,i.capacity??10000000,'water')
      add(quantity,'small',i.unit+' left'+(each?' of '+displayAmount(i.capacity,3):''))
     }else{
      add(amount,'b',displayAmount(i.size,3)+' '+i.unit)
      if(i.capacity)add(quantity,'small',displayAmount(i.capacity,3)+' '+i.unit+' capacity')
     }
    }else{
     const pack=packageFields(i)
     const perPack=i.category==='Food'?servingCount(i):undefined
     if(i.bottlesPerCase){
      add(quantity,'small',(i.count===1?'case':'cases')+' × '+i.bottlesPerCase+' bottles')
      const left=add(quantity,'div','','stockQuantity waterQuantity')
      counter(left,bottlesLeft(i),i.count*i.bottlesPerCase,'bottles')
      add(quantity,'small','bottles left · '+i.size+' '+i.unit+' each')
     }else if(perPack&&i.count&&(perPack>1||i.usedServings)){
      add(quantity,'small',i.count===1?'package':'packages')
      const left=add(quantity,'div','','stockQuantity servingQuantity')
      counter(left,remainingServings(i),perPack*i.count,'servings')
      add(quantity,'small','servings left of '+servingLabel(perPack*i.count))
      if(pack.unit!=='packages'&&pack.unit!=='servings')add(detail,'small',format(pack.size)+' '+pack.unit+' each')
     }else add(quantity,'small',pack.unit==='packages'&&pack.size===1?(i.count===1?'package':'packages'):displayAmount(pack.size,3)+' '+pack.unit+' each')
    }
    const placeCell=add(item,'td',i.location)
    if(selected.locations.length&&!selected.locations.includes(i.location))add(placeCell,'small','Outside plan')
    const date=stockDate(i)
    const expiry=add(item,'td',date||'—')
    if(date&&date!==i.expires)add(expiry,'small','Estimated review')
    if(i.expires&&date!==i.expires)add(expiry,'small','Package · '+i.expires)
    if(i.review&&date===i.expires)add(expiry,'small','Estimated review · '+i.review.date)
    if(date&&date<=cutoff)add(expiry,'small',date<today?'Past date':date===today?'Today':'Due soon','stockDue')
    const actions=add(add(item,'td'),'div','','stockActions')
    stockAction(actions,i,'Move','M3 8h18l-5-5M21 16H3l5 5',()=>moveItem(i))
    stockAction(actions,i,'Edit','M15 5l4 4M3 21l5-1L21 7a2.83 2.83 0 0 0-4-4L4 16z',()=>itemEditor(i))
    stockAction(actions,i,'Remove','M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7M14 10v7',()=>removeLot(i),'removeLot')
   }
  }
  search.oninput=display
  display()
 }
 return load
}
