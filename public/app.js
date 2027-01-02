import {listen,stopReading,selectionShortcut} from './read-aloud.js'
import {languages as speechLanguages} from './languages.js'
import {mountSpeechSettings} from './speech-settings.js'
import {mountSupplies} from './supplies.js'
import {answerInventory,inventoryIntent,readInventory} from './stock.js'
import {mountFieldTools,toolRequest} from './field-tools.js'
import {conversionQuery,fmt} from './field-math.js'
import {mountTools} from './tools.js'
import {mountDictation} from './dictation.js'
import {outdoorIntent} from './outdoor-map.js'
import {encyclopedia} from './wiki.js'
import {atlas,atmStatus} from './atlas.js'
const $=id=>document.getElementById(id)
if(window.fieldbookAppearance){
 const selector=$('appearance'),hint=$('appearanceHint'),help=hint.textContent
 $('appearanceSettings').hidden=false
 let saved
 async function applyTheme(value){
  selector.disabled=true
  try{
   saved=await window.fieldbookAppearance(value)
   selector.value=saved
   hint.textContent=saved==='system'?help:'Fieldbook will use this appearance wherever you connect the drive.'
  }catch{
   if(saved)selector.value=saved
   hint.textContent='Could not load or save the theme on this drive.'
  }finally{selector.disabled=!saved}
 }
 selector.onchange=()=>applyTheme(selector.value)
 applyTheme()
}
function add(parent,tag,text,cls=''){
 const el=document.createElement(tag)
 el.textContent=text;el.className=cls;parent.append(el);return el
}
async function api(url,data={}){
 const r=await fetch('/'+url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)})
 const v=await r.json();if(!r.ok)throw Error(v.error);return v
}
function tab(id){
 stopReading()
 if(id==='atlas')void api('warm-router').catch(()=>{})
 if(id!=='library')wiki.stop()
 document.querySelectorAll('section').forEach(e=>e.hidden=e.id!==id)
 document.querySelectorAll('[data-tab]').forEach(e=>e.classList.toggle('on',e.dataset.tab===id))
 window.scrollTo(0,0)
}
document.querySelectorAll('[data-tab]').forEach(e=>e.onclick=()=>tab(e.dataset.tab))
let guideReady
document.querySelector('[data-tab="help"]').onclick=()=>{
 tab('help')
 guideReady??=import('./help.js').then(m=>m.loadHelp()).catch(()=>{
  guideReady=null
  $('guideText').textContent='Could not open the guide. Check the drive and try Help again.'
 })
}
selectionShortcut()
const initial=await api('library'),{model}=initial
$('model').textContent=model
let restoring=true,opened,lastAsk,skyView,lastFix,previous='',saving=Promise.resolve(),clearing=false
const state=await api('activity').catch(()=>({}))
lastFix=state.lastFix
const wiki=encyclopedia(api,tab,record,selection=>tools.open(selection))
function unavailable(){
 $('sessionStatus').textContent='Unable to save activity. Check that your drive is writable.'
}
function record(value){
 if(restoring||clearing)return
 return api('activity',{action:'record',value}).catch(unavailable)
}
function pdfLink(parent,id,page,label,cls){
 const link=add(parent,'a',label,cls)
 link.href='/original/pdfjs/web/viewer.html?doc='+id+'#page='+page
 link.target='_blank';link.rel='noopener'
 return link
}
function pdfContents(el,id,toc){
 const panel=add(el,'details','','pdfContents')
 panel.open=true
 const heading=add(panel,'summary','Contents')
 add(heading,'span','PDF page ↗')
 const list=add(panel,'div','','pdfRows')
 for(const entry of toc.entries){
  const row=pdfLink(list,id,entry.page,'','pdfRow')
  row.style.paddingInlineStart=(12+16*Math.min(3,entry.level||0))+'px'
  const title=add(row,entry.level?'span':'strong',entry.title)
  add(row,'span',String(entry.page))
  row.setAttribute('aria-label',title.textContent+', open PDF page '+entry.page)
 }
 if(!toc.pages.length)return
 const front=add(el,'details','','pdfFront')
 add(front,'summary','Front matter and original contents text')
 return front
}
async function read(id,n){
 if(Array.isArray(id)&&id[0].endsWith('.zim')){
  clearTimeout(timer);seq++
  return wiki.start(id,n)
 }
 wiki.stop()
 const d=await api('doc',{id})
 // Indexed HTML articles can also arrive as SQLite IDs from Ask.
 const source=!d.original&&d.source?.match(/^([^ ]+\.zim) • (.+?) • /)
 if(source){
  const archive=initial.archives.find(a=>a.name===source[1])||
   (source[1].startsWith('wikipedia_en_100')&&initial.archives.find(a=>a.name.startsWith('wikipedia_en_all')&&a.name.endsWith('.zim')))
  if(archive){
   clearTimeout(timer);seq++
   return wiki.start([archive.name,source[2]],n)
  }
 }
 tab('library')
 opened={kind:'Reading',title:d.title,doc:id,para:n}
 record(opened)
 const el=$('reader');el.hidden=false;$('sourceNote').hidden=false;el.replaceChildren()
 add(el,'h2',d.title);add(el,'small',d.source)
 const start=Math.max(0,n||0)
 listen(el,()=>[n===-1?d.summary:'',...d.body.slice(start)].filter(Boolean).join('\n\n'),
  {label:start?'▶ Listen from here':'▶ Listen'})
 const selectionButton=add(el,'button','Translate selection')
 selectionButton.onmousedown=e=>e.preventDefault()
 selectionButton.onclick=translateSelection
 if(d.edition){
  add(el,'p','Historical reference. Use current guidance for safety, food preservation and health.','warning')
  const launch=add(el,'button','Open original HTML edition')
  launch.onclick=async()=>{
   try{
    const result=await api('books',{action:'read',id:d.edition,format:'html'})
    if(!result.url)throw Error()
    showBook({id:d.edition,title:d.title},result)
   }catch{openBooks(d.title.replace('Historical · ',''))}
  }
 }
 if(d.reference&&!d.edition){
  add(el,'button','Print guide').onclick=()=>{
   const sheet=add(document.body,'article','','printGuide')
   add(sheet,'h1',d.title)
   add(sheet,'small',d.source)
   for(const text of d.body)add(sheet,'p',text)
   try{window.print()}finally{sheet.remove()}
  }
 }
 let jump
 if(d.labelKey){
  $('sourceNote').hidden=true
  add(el,'p','Offline label text. Figures and packaging images are unavailable. Check the exact product, strength and current prescribing information.','warning')
  jump=add(el,'select','')
  jump.setAttribute('aria-label','Jump to a label section')
  add(jump,'option','Jump to section…')
  const quick=add(el,'nav','','drugTopics')
  quick.setAttribute('aria-label','Product label topics')
  for(const [topic,pattern] of [
   ['Ingredients',/active ingredient|composition/i],['Uses',/indications|^uses|purpose/i],
   ['Warnings',/warning|precaution/i],['Do not use',/contraindic|do not use/i],
   ['Interactions',/interaction/i],['Side effects',/adverse|side effect/i],
   ['Directions',/dosage|direction/i],['Storage / other',/storage|other (safety )?information/i]
  ]){
   const index=d.labels.findIndex(label=>pattern.test(label)&&!/^inactive/i.test(label))
   if(index>=0)add(quick,'button',topic).onclick=()=>{jump.selectedIndex=index+1;jump.onchange()}
  }
  const link=add(el,'a','Download original SPL XML')
  link.href='/spl/'+d.labelKey+'.xml'
  link.download=d.labelKey+'.xml'
  el.classList.add('drugLabel')
 }else el.classList.remove('drugLabel')
 let front
 if(d.original){
  pdfLink(el,id,Number(d.labels?.[n]?.match(/^Page (\d+)/)?.[1])||1,'Open PDF & annotate ↗','originalPdf')
  const clean=add(el,'a','View unmarked original ↗','originalPdf')
  clean.href='/original/'+id+'.pdf#page='+(Number(d.labels?.[n]?.match(/^Page (\d+)/)?.[1])||1)
  clean.target='_blank';clean.rel='noopener'
  if(d.toc)front=pdfContents(el,id,d.toc)
 }
 if(n===-1&&d.summary)add(el,'p',d.summary,'active')
 const paragraphs=d.body.map((p,i)=>{
  const label=d.labels?.[i]
  const range=front&&label?.match(/^Page (\d+)(?:–(\d+))?/)
  if(range&&Number(range[1])<=Math.max(...d.toc.pages)){
   // Sections can straddle the contents and the first page of real text.
   const mixed=Number(range[2])>Math.max(...d.toc.pages)
   const leaders=/(?:\.{4,}|_{4,}| … )\s*(?:\d+-)?\d+/g
   const last=mixed&&Array.from(p.matchAll(leaders)).at(-1)
   if(!mixed||last){
    const end=last?last.index+last[0].length:p.length
    const raw=p.slice(0,end).replace(/\.{4,}|_{4,}/g,' … ').replace(/(…\s*(?:\d+-)?\d+)\s+/g,'$1\n')
    const original=add(front,'div','',i===n?'active':'')
    add(original,'small',label)
    add(original,'p',raw)
    if(i===n)front.open=true
    p=p.slice(end).trim()
    if(!p)return original
   }
  }
  const e=add(el,'div','',i===n?'active':'')
  if(label) add(e,'small',range?label.split(' · ')[0]:label)
  if(jump){
   add(jump,'option',d.labels[i])
   if(d.blocks?.[i])e.append(splNode(d.blocks[i]))
   else add(e,'p',p)
  }else add(e,'p',p)
  return e
 })
 if(jump)jump.onchange=()=>paragraphs[jump.selectedIndex-1]?.scrollIntoView({block:'start'})
 el.scrollIntoView()
 if(n!==undefined)paragraphs[n]?.scrollIntoView({block:'center'})
}
function splNode(node){
 if(typeof node==='string')return document.createTextNode(node)
 const [tag,attributes,children]=node
 const allowed=['p','ul','ol','li','br','sup','sub','strong','em','span','table','thead','tbody','tr','th','td','tfoot','caption']
 const el=document.createElement(allowed.includes(tag)?tag:'span')
 for(const key of ['rowspan','colspan'])if(attributes[key])el.setAttribute(key,attributes[key])
 for(const part of children)el.append(splNode(part))
 return el
}
const topics=[
 ['Health & first aid','First aid, conditions, medical tests and genetics',/medicine/,['Burns','Heat illness','First aid','Health topics','Medical tests','Genetics']],
 ['Medications & pharmacology','DailyMed drug labels and WikiMed',/^DailyMed$/],
 ['Food & water','Growing food, canning and clean water',/food-preparation|gardening|water|^appropedia_/,['Food storage','Ceramic water filters','Home canning','Recipes','Solar cooker','Seasonal garden']],
 ['Shelter & repairs','Building, repairs and off-grid power',/diy\.|mechanics\.|ifixit|^(appropedia|energypedia)_/,['Biogas stoves','Solar panels','Batteries','Composting toilet']],
 ['Outdoor skills','Wildlife, hunting, fishing, foraging and fieldcraft',/outdoors\.|^field-wilderness|^ref-outdoors|knots|How GPS works|^appropedia_/,['Survival','Hunting','Fishing','Foraging','Knots','Rocket stove','Solar cooker']],
 ['Emergency planning','Disasters, communications and backup power',/post-disaster|ham\.|Before a flood|Field station|^(appropedia|energypedia)_/,['Emergency preparedness','Weather radio','Livestock','Storm watch','Backup power','Mini grids']],
 ['World Factbook','Explore a world map, compare countries and browse rankings',/^World Factbook$/],
 ['Project Gutenberg','Browse books by title or author and save them offline',/^gutenberg_/],
 ['General reference','Wikipedia and other reference works',/wikipedia/]
]
// An archive can cover several topics. Individual manuals have one home.
const inTopic=(name,topic)=>!topic||topic[2].test(name)&&(topic[0]!=='General reference'||!name.includes('medicine'))
const group=name=>topics.find(t=>t[2].test(name))||topics.at(-1)
function categorySources(topic,inventory,status={},personal=false){
 const names=new Set()
 const add=name=>names.add(name)
 const category=topic[0]
 const archives=[
  [/^wikipedia_en_medicine/,'WikiMed Medical Encyclopedia'],
  [/^wikipedia_en_/,'Wikipedia · English'],
  [/^appropedia_/,'Appropedia'],[/^energypedia_/,'Energypedia'],[/^ifixit_/,'iFixit repair guides'],
  [/^diy\./,'Home Improvement · Stack Exchange'],[/^mechanics\./,'Motor Vehicle Maintenance & Repair · Stack Exchange'],
  [/^gardening\./,'Gardening & Landscaping · Stack Exchange'],[/^outdoors\./,'The Great Outdoors · Stack Exchange'],
  [/^ham\./,'Amateur Radio · Stack Exchange']
 ]
 for(const {name} of inventory.archives){
  if(!name.endsWith('.zim')||!inTopic(name,topic)||name.startsWith('zimgit-'))continue
  add(archives.find(([re])=>re.test(name))?.[1]||name.split('_')[0])
 }
 for(const {name,docs} of inventory.collections){
  if(!docs)continue
  if(name==='ref-outdoors.regional'&&category==='Emergency planning')add('NOAA Weather Radio')
  if(group(name)!==topic)continue
  if(name.startsWith('ref-')){
   if(name.includes('.history-'))add('Project Gutenberg · historical books')
   else if(name.startsWith('ref-medicine.')||name.endsWith('.recipes'))add('MedlinePlus')
   else if(name==='ref-outdoors.regional')add('U.S. Fish & Wildlife Service · refuge guides')
   else if(name==='ref-knots.quick')add('National Park Service · Ten Essentials')
   else if(name==='ref-water.quick')add('CDC · water safety')
   else add('Fieldbook guides and worksheets')
  }else if(name.endsWith('.pdf')){
   const label=[
    [/CDC NIOSH/,'NIOSH · working in heat'],[/CDC/,'CDC · emergency guidance'],
    [/USDA Forest/,'USDA Forest Service · trail construction'],[/USDA/,'USDA · home canning guides'],
    [/FDA/,'FDA · food and water safety'],[/EPA/,'EPA · drinking water'],[/FEMA/,'FEMA · Are You Ready?'],
    [/US Army/,'U.S. Army · Survival Manual']
   ].find(([re])=>re.test(name))
   add(label?.[1]||name.replace(/^field-\S+ - /,'').replace(/\.pdf$/i,''))
  }
 }
 if(category==='Medications & pharmacology'){
  if(status.wikimed?.updated||inventory.archives.some(a=>/^wikipedia_en_medicine.*\.zim$/.test(a.name)))add('WikiMed Medical Encyclopedia')
  if(status.dailymed?.updated)add('DailyMed · drug labels')
  if(personal)add('MSF field guides · online only')
 }
 if(category==='World Factbook'&&status.factbook?.updated){
  add('CIA World Factbook · country profiles')
  add('World Bank · development indicators')
  add('Natural Earth · map boundaries')
 }
 if(category==='Project Gutenberg')add('Project Gutenberg · catalog and saved books')
 return [...names].sort((a,b)=>a.localeCompare(b))
}
function sourceHover(button,topic,index,status){
 const tip=add(button,'span','','categorySources')
 tip.id='categorySources'+index
 tip.setAttribute('role','tooltip')
 tip.setAttribute('popover','auto')
 button.setAttribute('aria-label',topic[0]+' · '+topic[1])
 button.setAttribute('aria-describedby',tip.id)
 let timer
 function hide(){
  clearTimeout(timer);timer=null
  if(tip.matches(':popover-open'))tip.hidePopover()
 }
 function show(){
  hide()
  const pending=timer=setTimeout(async()=>{
   const state=await status
   if(timer!==pending||!button.isConnected||!button.matches(':hover,:focus-visible')||!button.getClientRects().length)return
   const names=categorySources(topic,initial,state,!!window.personal)
   tip.replaceChildren()
   add(tip,'b','Sources')
   for(const name of names.length?names:['No sources found'])add(tip,'span',name)
   tip.showPopover()
   const rect=button.getBoundingClientRect()
   const right=rect.right+8,left=rect.left-tip.offsetWidth-8
   const x=right+tip.offsetWidth<innerWidth-8?right:left>=8?left:Math.min(rect.left+20,innerWidth-tip.offsetWidth-8)
   const y=left<8&&right+tip.offsetWidth>=innerWidth-8?
    (rect.bottom+tip.offsetHeight+8<innerHeight?rect.bottom+6:rect.top-tip.offsetHeight-6):rect.top
   tip.style.left=Math.max(8,x)+'px'
   tip.style.top=Math.max(8,Math.min(y,innerHeight-tip.offsetHeight-8))+'px'
  },220)
 }
 button.onpointerenter=e=>{if(e.pointerType!=='touch')show()}
 button.onfocus=()=>{if(button.matches(':focus-visible'))show()}
 button.onpointerleave=button.onblur=button.onpointerdown=hide
 button.onkeydown=e=>{if(e.key==='Escape'||e.key==='Enter'||e.key===' ')hide()}
}

let current=null,seq=0,timer
let worldIds=[]
function openWorld(ids=[]){
 clearTimeout(timer)
 tab('library')
 worldIds=ids
 selectTopic(topics.find(t=>t[0]==='World Factbook'))
}
let savedBooks=false,bookTopic=null
function openBooks(q='',discover=false){
 tab('library')
 wiki.stop()
 current=topics.find(t=>t[0]==='Project Gutenberg')
 bookTopic=null
 savedBooks=false
 $('filter').value=q
 renderShelf(discover)
}
$('openBooks').onclick=()=>openBooks()

function showBook(b,result){
   stopReading()
   const language=Object.keys(speechLanguages).find(code=>code===b.language||speechLanguages[code]===b.language)||'en'
   const dialog=add(document.querySelector('main'),'dialog','','bookReader')
   dialog.setAttribute('aria-label',b.title)
   const bar=add(dialog,'div','')
   const close=add(bar,'button','','bookClose')
   close.type='button'
   close.title='Close book'
   close.setAttribute('aria-label','Close book')
   close.onclick=()=>dialog.close()
   add(bar,'strong',b.title)
   if(result.url){
    dialog.classList.add('bookHtml')
    if(result.missing)add(bar,'small','Some illustrations are missing from this edition.')
    const frame=add(dialog,'iframe','')
    frame.setAttribute('sandbox','allow-same-origin')
    frame.title=b.title
    listen(bar,()=>frame.contentDocument?.body?.innerText,{language,root:()=>frame.contentDocument?.body})
    frame.onload=()=>{
     const doc=frame.contentDocument
     if(!doc)return
     const style=doc.createElement('style')
     style.textContent='img{max-width:100%;height:auto}body{overflow-wrap:anywhere}'
     doc.head.append(style)
     for(const link of doc.querySelectorAll('a[href]')){
      if(!link.href.startsWith(location.origin+'/book/'+b.id+'/'))link.removeAttribute('href')
     }
    }
    frame.src=result.url
   }else{
    const root=add(dialog,'pre',result.text)
    listen(bar,result.text,{root,language})
   }
   dialog.onclose=()=>dialog.remove()
   dialog.showModal()
}
function bookRow(parent,b){
 const row=add(parent,'article','','bookRow')
 const info=add(row,'div','')
 add(info,'strong',b.title)
 add(info,'small',[b.author,b.language,'#'+b.id].filter(Boolean).join(' · '))
 if(b.related)add(info,'small','Related by summary or contents')
 if(b.summary||b.contents){
  const toggles=add(info,'div','','bookToggles')
  for(const [label,value] of [['summary',b.summary],['contents',b.contents]]){
   if(!value?.trim())continue
   const toggle=add(toggles,'button','Show '+label)
   toggle.type='button'
   const panel=add(info,'div','','bookDescription')
   panel.id='book-'+crypto.randomUUID()
   panel.hidden=true
   toggle.setAttribute('aria-controls',panel.id)
   toggle.setAttribute('aria-expanded','false')
   if(label==='summary')add(panel,'small','Project Gutenberg catalog summary · May be AI-generated')
   else add(panel,'strong','Table of contents')
   add(panel,'p',label==='contents'?value.replace(/ +-- +/g,'\n'):value)
   listen(panel,value)
   toggle.onclick=()=>{
    panel.hidden=!panel.hidden
    toggle.textContent=(panel.hidden?'Show ':'Hide ')+label
    toggle.setAttribute('aria-expanded',String(!panel.hidden))
   }
  }
 }
 const status=add(info,'small','')
 status.setAttribute('role','status')
 const actions=add(row,'div','','bookActions')
 const select=add(actions,'select','')
 select.setAttribute('aria-label','Format for '+b.title)
 const formats=new Set(b.formats)
 const labels={html:'HTML with images',text:'Plain text'}
 const options=new Set([...b.available,...b.formats])
 if(!options.size){
  select.remove()
  status.textContent='No supported download listed for this edition.'
  return
 }
 for(const f of options)add(select,'option',labels[f]).value=f
 select.value=b.formats[0]||b.available[0]
 const button=add(actions,'button','')
 const remove=add(actions,'button','')
 function icon(el,label,path){
  el.title=label
  el.setAttribute('aria-label',label+' · '+b.title)
  el.innerHTML='<svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" fill="none"><path d="'+path+'"/></svg>'
 }
 icon(remove,'Remove saved copy','M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7M14 10v7')
 function refresh(){
  for(const opt of select.options)opt.textContent=labels[opt.value]+(formats.has(opt.value)?' · Saved':'')
  remove.hidden=!formats.has(select.value)
  if(remove.hidden)icon(button,'Download','M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5')
  else{
   button.textContent='Read offline'
   button.removeAttribute('aria-label')
   button.title='Read offline'
  }
 }
 select.onchange=()=>{status.textContent='';refresh()}
 row.dataset.edition=b.id
 row.onformat=(format,saved)=>{
  if(saved)formats.add(format)
  else formats.delete(format)
  if(!saved&&!b.available.includes(format)){
   select.querySelector('option[value="'+format+'"]')?.remove()
   if(!select.options.length){
    actions.remove()
    status.textContent='No supported download listed for this edition.'
    return
   }
  }
  if(!saved&&formats.size&&select.value===format)select.value=[...formats][0]
  refresh()
 }
 refresh()
 button.onclick=()=>perform(formats.has(select.value)?'read':'download')
 remove.onclick=()=>{
  if(confirm('Remove the '+labels[select.value]+' copy of “'+b.title+'” from this drive?'))perform('remove')
 }
 async function perform(action){
  const format=select.value
  button.disabled=remove.disabled=select.disabled=true
  status.textContent={read:'Opening…',download:'Downloading to this drive…',remove:'Removing…'}[action]
  try{
   let progress,timer
   const bytes=n=>n<1048576?Math.ceil(n/1024)+' KB':(n/1048576).toFixed(1)+' MB'
   async function update(){
    try{
     const state=await api('books',{action:'progress',id:b.id,format})
     if(!progress.isConnected)return
     if(state.stage){
      const source=state.mirror?'Fallback mirror':'Project Gutenberg'
      progress.removeAttribute('value')
      if(state.stage==='preparing')status.textContent='Preparing for offline reading…'
      else if(state.stage==='connecting')status.textContent='Connecting to '+source+'…'
      else if(state.total){
       progress.max=state.total
       progress.value=state.received
       status.textContent=source+' · '+Math.floor(progress.position*100)+'% · '+bytes(state.received)+' of '+bytes(state.total)
      }else status.textContent=source+' · '+bytes(state.received)+' downloaded'
     }
    }catch{/* The download request reports the final outcome. */}
    if(progress.isConnected)timer=setTimeout(update,300)
   }
   if(action==='download'){
    progress=add(info,'progress','','bookProgress')
    progress.setAttribute('aria-label','Downloading '+b.title)
    timer=setTimeout(update,100)
   }
   const result=await api('books',{action,id:b.id,format}).finally(()=>{
    clearTimeout(timer)
    progress?.remove()
   })
   if(result.error||result.missing===true)throw Error(result.error||'Catalog unavailable')
   if(action!=='read'){
    for(const copy of document.querySelectorAll('[data-edition="'+b.id+'"]'))copy.onformat(format,result.saved)
    status.textContent=result.saved?'Saved on this drive':'Copy removed'
    if(!result.saved&&savedBooks&&$('shelf').contains(row))renderShelf()
    return
   }
   if(!row.isConnected)return
   status.textContent=''
   showBook(b,result)
  }catch(e){status.textContent=e.message||'Could not open this book.'}
  finally{button.disabled=remove.disabled=select.disabled=false}
 }
}
function bookMatches(parent,data,q){
 if(!data.items.length)return
 const block=add(parent,'div','')
 add(block,'h2','Project Gutenberg')
 for(const b of data.items.slice(0,3))bookRow(block,b)
 add(block,'button','Browse matching books').onclick=()=>{
  openBooks(q,data.items.some(b=>b.related))
 }
}
function selectTopic(topic){
 bookTopic=null
 savedBooks=false
 wiki.stop()
 current=topic
 $('filter').value=''
 renderShelf()
}
function medicineResults(shelf,items){
 const groups=new Map(),articles=items.filter(item=>item.topic)
 const normalize=name=>name.trim().toLowerCase()
 for(const item of items.filter(i=>i.ingredient)){
  const key=normalize(item.ingredient)
  if(!groups.has(key))groups.set(key,[])
  groups.get(key).push(item)
 }
 const used=new Set()
 for(const [key,labels] of groups){
  const card=add(shelf,'article','','medicineCard')
  add(card,'h3',labels[0].ingredient)
  const variants=field=>[...new Set(labels.map(i=>i[field]).filter(v=>v&&normalize(v)!==key))]
  const brands=variants('brand')
  if(brands.length)add(card,'small','Brands in matches · '+brands.slice(0,6).join(', '))
  add(card,'p',variants('form').join(' · '))
  const overview=articles.find(i=>normalize(i.topic)===key)
  if(overview){
   used.add(overview)
   add(card,'p',overview.lead)
   listen(card,overview.lead)
   titleButton(card,overview)
  }
  const details=add(card,'details','')
  add(details,'summary','Product labels · '+labels.length+' matches')
  add(details,'p','Choose the exact product to see its uses, warnings and directions where available.')
  for(const label of labels)titleButton(details,label)
 }
 const others=articles.filter(i=>!used.has(i))
 if(others.length){
  add(shelf,'h3','WikiMed articles')
  for(const item of others)titleButton(shelf,item)
 }
}
function titleButton(el,d){
 add(el,'button',d.title+'  ↗').onclick=()=>read(d.id)
}
async function renderShelf(byTopic=false){
 opened=null
 const request=++seq,q=$('filter').value.trim(),home=!current&&!q
 if(q)record({kind:'Library',title:q,topic:current?.[0]})
 const shelf=$('shelf'),results=$('onlineResults')
 results.replaceChildren();shelf.replaceChildren()
 $('reader').hidden=true;$('sourceNote').hidden=true
 $('categories').hidden=home
 $('topic').hidden=!current
 $('topic').textContent=current?.[0]||''
 $('filter').placeholder=current?'Search this category':'Search the library'
 shelf.classList.toggle('topics',home)
 $('inventory').textContent=home?'Browse by category':'Searching…'
 if(home){
  const status=api('updates').then(s=>s.data).catch(()=>({}))
  for(const [index,t] of topics.entries()){
   const b=add(shelf,'button','')
   add(b,'strong',t[0]);add(b,'span',t[1]);b.onclick=()=>selectTopic(t)
   sourceHover(b,t,index,status)
  }
  return
 }
 try{
  if(current?.[0]==='World Factbook'){
   $('inventory').textContent='Opening the offline atlas…'
   $('filter').placeholder='Find a country, capital or region'
   const {atlasView}=await import('./world.js')
   if(request!==seq)return
   const node=add(shelf,'div','','world')
   const ids=worldIds
   worldIds=[]
   await atlasView(node,api,add,q,ids)
   if(request===seq)$('inventory').textContent=''
   return
  }
  if(current?.[0]==='Project Gutenberg'){
   $('filter').placeholder='Search by title or author'
   $('inventory').textContent='Search offline. Download sends the book number to Project Gutenberg or its fallback mirror and saves your chosen format. Illustrations depend on the edition.'
   const bar=add(shelf,'div','','bookTabs')
   const browse='Browse by topic'
   const active=savedBooks?'Saved':bookTopic!==null?browse:'All titles'
   function changeBooks(topic,saved=false){
    clearTimeout(timer)
    if(bookTopic!==null||topic!==null)$('filter').value=''
    bookTopic=topic
    savedBooks=saved
    renderShelf()
   }
   for(const label of ['All titles',browse,'Saved']){
    const button=add(bar,'button',label)
    button.setAttribute('aria-pressed',String(active===label))
    button.onclick=()=>changeBooks(label===browse?'':null,label==='Saved')
   }
   if(!savedBooks&&!bookTopic){
    const discover=add(bar,'button','Search by topic')
    discover.onclick=()=>{
     clearTimeout(timer)
     if(!$('filter').value.trim()){
      changeBooks('')
      $('filter').focus()
      return
     }
     bookTopic=null
     renderShelf(true)
    }
   }
   if(bookTopic===''){
    $('filter').placeholder='Filter topics or enter a subject to search'
    const {topics=[]}=await api('books',{action:'topics'})
    if(request!==seq)return
    const grid=add(shelf,'div','','bookTopicGrid')
    for(const {name,total} of topics){
     if(!name.toLowerCase().includes(q.toLowerCase()))continue
     const b=add(grid,'button','')
     add(b,'span',name)
     add(b,'small',total.toLocaleString())
     b.onclick=()=>changeBooks(name)
    }
    if(!grid.children.length)add(shelf,'p','No matching categories. Choose Search by topic to search book summaries and contents.')
    return
   }
   if(bookTopic){
    $('filter').placeholder='Search by title or author in '+bookTopic
    add(bar,'button','‹ All topics').onclick=()=>changeBooks('')
    add(shelf,'h2',bookTopic)
   }
   async function page(offset,discover=false){
    const next=add(shelf,'button','Loading…')
    next.disabled=true
    try{
     const data=await api('books',{q,offset,saved:savedBooks,discover,topic:bookTopic})
     if(request!==seq)return
     next.remove()
     if(!data.items.length)add(shelf,'p',data.missing?'Book catalog missing on this drive.':savedBooks&&!q?'No books saved yet. Choose All titles to download a book.':'No matching books.')
     for(const b of data.items)bookRow(shelf,b)
     if(data.more)add(shelf,'button','Show more books').onclick=e=>{e.currentTarget.remove();page(offset+20)}
    }catch{next.replaceWith('Could not load the book catalog.')}
   }
   return page(0,byTopic===true)
  }
  const reference=current?.[0]==='General reference'
  if(reference){
   $('filter').placeholder='Search Wikipedia and reference guides'
   if(!q){
    $('inventory').textContent='Search by title or subject, or explore a topic.'
    const shortcuts=add(shelf,'div','','referenceTopics')
    for(const subject of ['Astronomy','Geography','History','Nature','Science','Technology']){
     add(shortcuts,'button',subject).onclick=()=>{
      $('filter').value=subject
      renderShelf()
     }
    }
    $('filter').focus({preventScroll:true})
    return
   }
  }
  const medications=current?.[0]==='Medications & pharmacology'
  if(medications){
   $('filter').placeholder='Search by brand, generic name or ingredient'
   if(!q){
    const state=await api('updates')
    if(request!==seq)return
    const stamp=state.data.dailymed
    $('inventory').textContent=stamp?.updated?'DailyMed saved '+new Date(stamp.date).toLocaleDateString()+' · WikiMed Medical Encyclopedia':'WikiMed Medical Encyclopedia · Install DailyMed in Settings.'
    add(shelf,'p','Search for the exact product and check its formulation, label date and warnings. Labels can change. This offline copy cannot check recalls or confirm a drug is appropriate for you.')
    if(window.personal){
     const guides=add(shelf,'details','','medicineCard')
     add(guides,'summary','MSF field guides · online')
     add(guides,'p','Open the publisher’s PDF in your browser. Use Personal Documents to save a permitted copy for offline search. These files are separate from Ask AI.')
     for(const [name,key] of [['Essential Drugs','drugs'],['Clinical Guidelines','clinical']]){
      add(guides,'button',name+' ↗').onclick=()=>window.personal.guide(key)
     }
     add(guides,'button','Import a local copy…').onclick=()=>{tab('personal');$('personalAdd').click()}
    }
    for(const name of ['Ibuprofen','Amoxicillin','Metformin','Acetaminophen'])add(shelf,'button',name+' ↗').onclick=()=>{$('filter').value=name;renderShelf()}
    return
   }
   const items=await api('medicines',{q})
   if(request!==seq)return
   $('inventory').textContent=items.length?'Closest matches · Check the exact product, manufacturer and label date.':'No matching medication. Try the generic name.'
   medicineResults(shelf,items)
   return
  }
  const data=await api('library',{q,browse:true})
  if(request!==seq)return
  // Keep a shared manual in one home category.
  const seen=new Set()
  const docs=data.docs.filter(d=>{
   const topic=group(d.title.startsWith('Weather radio ·')?'post-disaster':/^encyclopedia of knots$/i.test(d.title.trim())?'knots':d.collection||d.title)
   if(current&&topic!==current)return false
   if(d.collection?.startsWith('wikipedia_en_100')&&data.archives.some(a=>a.name.startsWith('wikipedia_en_all')&&a.name.endsWith('.zim')))return false
   if(!d.original)return true
   if(seen.has(d.original))return false
   seen.add(d.original)
   return true
  })
  const names=data.archives.map(a=>a.name).filter(n=>n.endsWith('.zim')&&!n.startsWith('zimgit-')&&inTopic(n,current))
  $('inventory').textContent=q?'Matching titles':names.length?'Search this category or browse below.':'Browse titles'
  if(!q&&current?.[3]){
   const shortcuts=add(shelf,'div','','referenceTopics')
   for(const subject of current[3]){
    add(shortcuts,'button',subject).onclick=()=>{
     $('filter').value=subject
     renderShelf()
    }
   }
  }
  if(!current&&q){
   const world=await api('factbook',{action:'lookup',q}).catch(()=>({}))
   if(request!==seq)return
   for(const place of world.matches||[])add(shelf,'button',place.name+' · World Factbook').onclick=()=>openWorld([place.id])
   const catalog=await api('books',{q}).catch(()=>({items:[]}))
   if(request!==seq)return
   bookMatches(shelf,catalog,q)
   const labels=await api('medicines',{q})
   if(request!==seq)return
   medicineResults(shelf,labels.filter(h=>h.ingredient))
  }
  function moreTitles(offset){
   for(const d of docs.slice(offset,offset+24))titleButton(shelf,d)
   if(docs.length>offset+24){
    const more=add(shelf,'button','Show more titles')
    more.onclick=()=>{more.remove();moreTitles(offset+24)}
   }
  }
  moreTitles(0)
  if(q&&names.length){
   results.textContent='Searching offline archives…'
   const rows=await api('browse',{q,names})
   if(request!==seq)return
   results.replaceChildren()
   if(!docs.length)$('inventory').textContent=''
   if(rows.length)$('inventory').textContent='Search results'
   let visible=0
   function showMore(){
    for(const d of rows.slice(visible,visible+8))titleButton(results,d)
    visible+=8
    if(visible<rows.length){
     const more=add(results,'button','Show more results')
     more.onclick=()=>{more.remove();showMore()}
    }
   }
   showMore()
   if(!shelf.children.length&&!rows.length)$('inventory').textContent='No matches. Try fewer words.'
  }else if(q&&!shelf.children.length)$('inventory').textContent='No matching titles.'
 }catch{if(request===seq)results.textContent='Could not search the library. Check the archive drive.'}
}
$('categories').onclick=()=>selectTopic(null)
$('filter').oninput=()=>{seq++;clearTimeout(timer);timer=setTimeout(renderShelf,300)}
document.querySelector('[data-tab="library"]').onclick=()=>{
 if(!$('library').hidden||!$('reader').hidden)selectTopic(null)
 tab('library')
}
renderShelf()

function syncQueryButtons(){
 const empty=!$('q').value.trim()
 $('askAI').disabled=empty
 $('search').disabled=empty
}
function setQuestion(value){
 $('q').value=value
 syncQueryButtons()
}
$('q').addEventListener('input',syncQueryButtons)
syncQueryButtons()
mountDictation(window.dictation,$('q'))
for(const b of $('prompts').children)b.onclick=()=>{setQuestion(b.textContent);$('query').requestSubmit()}
async function routeQuestion(intent,token,q){
 const r=$('results'),card=add(r,'article','')
 const active=()=>turn===token&&$('q').value.trim()===q&&!$('ask').hidden
 const explicitMode=/\b(drive|driving|car|walk|walking|on foot|bike|biking|cycle|cycling|bicycle)\b/i.test(q)
 const mode=explicitMode?intent.mode||'auto':showVoice.searchOptions().mode,via=intent.via||[]
 const names=[intent.from,...via,intent.to]
 const heading={auto:'Drive',pedestrian:'Walk',bicycle:'Bike'}[mode]
 add(card,'strong',heading+' · '+names.map(s=>s||'My location').join(' → '))
 const panel=add(card,'div','','routeChoices')
 const saved=await api('favorites')
 const rows=[]
 const key=s=>s.trim().toLowerCase()
 const option=(text,fn)=>{
  const b=add(panel,'button',text)
  b.onclick=()=>{if(active())fn().catch(e=>{panel.textContent=e.message})}
 }
 async function resolveNext(){
  if(!active())return
  panel.replaceChildren()
  const i=rows.length
  if(i===names.length){
   const plan=async()=>{
    panel.textContent='Opening Navigation…'
    await showVoice.planRequest(mode,rows,()=>tab('atlas'))
    panel.textContent=''
    option('Plan route',plan)
   }
   if(intent.review){
    add(panel,'p','Check the stops interpreted by offline AI before planning.')
    for(const row of rows)add(panel,'p',row.name)
    option('Plan route',plan)
    return
   }
   return plan()
  }
  const term=names[i]||'',role=i===0?'starting point':i===names.length-1?'destination':'stop'
  const pick=async row=>{rows.push(row);await resolveNext()}
  const bookmark=p=>({...p,business:p.name,streetLine:p.address})
  const matches=saved.filter(p=>key(p.name)===key(term))
  if(matches.length===1)return pick(bookmark(matches[0]))
  if(!term){
   const fix=showVoice.livePoint()
   if(fix)return pick({name:'My Location',live:true,lat:fix[0],lon:fix[1]})
   add(panel,'p','No live GPS fix. Choose a saved starting point or enter one below.')
   for(const p of saved)option([p.name,p.address].filter(Boolean).join(' · '),()=>pick(bookmark(p)))
  }else{
   panel.textContent='Looking up '+term+' offline…'
   const previous=rows.at(-1)
   const origin=previous?[previous.lat,previous.lon]:showVoice.livePoint()
   const nearest=/^(?:the )?(?:nearest|closest) /i.test(term)
   let list=matches.map(bookmark)
   if(!list.length&&!nearest){
    list=await api('places',{q:term,origin})
    const exact=list.filter(p=>[p.name,p.label,p.business,p.kind==='Town'?p.name.split(' · ')[0]:null].some(s=>s&&key(s)===key(term)))
    if(exact.length)list=exact
    else if(origin&&!/^\d/.test(term)&&!term.includes(',')&&!list.some(p=>p.kind==='Town'))list=[]
   }
   let nearby=false
   if(origin&&(!list.length||nearest)&&!/^\d/.test(term)){
    const data=await api('nearby',{q:term,origin,...showVoice.searchOptions(mode)})
    list=data.results
    nearby=true
    const named=list.filter(p=>key(p.business||p.name).startsWith(key(term)))
    if(named.length&&list[0]?.atmConfirmed==null)list=named
   }
   if(!active())return
   panel.replaceChildren()
   if(list.length===1&&!nearby)return pick(list[0])
   add(panel,'p',list.length?'Choose the '+role+' for “'+term+'”.':'No offline match for “'+term+'”. Try another name or address.')
   if(nearby)add(panel,'small','Possible matches by estimated '+showVoice.timeLabel(mode)+' time. Services are unverified.')
   for(const p of list){
    const detail=p.travelSeconds!=null?Math.ceil(p.travelSeconds/60)+' min · '+showVoice.distance(p.travelMeters):[p.lat,p.lon].map(v=>v.toFixed(5)).join(', ')
    option([p.name,atmStatus(p),p.region,detail].filter(Boolean).join(' · '),()=>pick(p))
   }
  }
  const input=add(panel,'input','')
  input.placeholder='Enter another '+role
  input.setAttribute('aria-label',input.placeholder)
  const retry=async()=>{if(input.value.trim()){names[i]=input.value.trim();card.firstChild.textContent=heading+' · '+names.join(' → ');await resolveNext()}}
  input.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();if(active())retry().catch(err=>{panel.textContent=err.message})}}
  option('Find '+role,retry)
 }
 await resolveNext()
}
let turn=0
async function ask(generate,mapOnly=false){
 const q=$('q').value.trim(),r=$('results')
 if(!q)return
 if(!mapOnly&&/^open (?:the |my )?(?:supply )?inventory[.!?]?$/i.test(q)&&!inventoryTab.hidden){
  ++turn
  openInventory()
  return
 }
 const requested=!mapOnly&&toolRequest(q)
 if(requested){++turn;r.replaceChildren();tab('tools');showTool(requested);return}
 if(!mapOnly&&inventoryIntent(q)){
  const token=++turn
  lastAsk=null
  r.replaceChildren()
  const card=add(r,'article')
  add(card,'h2','Supply inventory')
  const answer=add(card,'p','Checking stock…','supplyAnswer')
  try{
   const {data}=await readInventory(window.personal)
   if(token!==turn)return
   answer.textContent=answerInventory(q,data)
  }catch{answer.textContent='Could not read inventory. Check Personal storage.'}
  if(!inventoryTab.hidden)add(card,'button','Open inventory').onclick=openInventory
  return
 }
 const conversion=!mapOnly&&conversionQuery(q)
 if(conversion){
  ++turn
  lastAsk={kind:'Search',title:q}
  record(lastAsk)
  r.replaceChildren()
  const card=add(r,'article'),{value,from,result,to}=conversion
  add(card,'h2',value+' '+from+' = '+fmt(result)+' '+to)
  add(card,'button','Open unit converter').onclick=()=>{tab('tools');showTool('Unit converter',conversion)}
  return
 }
 let outdoors
 {
  const token=++turn
  r.textContent='Checking your request offline…'
  outdoors=await outdoorIntent(q,api,generate||mapOnly)
  if(token!==turn||$('q').value.trim()!==q)return
  if(outdoors&&mapOnly){
   lastAsk={kind:'Nearby',title:q}
   record(lastAsk)
   r.replaceChildren()
   tab('atlas')
   showVoice.findNearby(outdoors.target)
   return
  }
 }
 if(!outdoors&&!mapOnly&&!/\b(books?|novels?|stories)\b/i.test(q)){
  const token=++turn
  lastAsk=null
  r.textContent='Searching offline…'
  const facts=await api('factbook',{action:'question',q,generate}).catch(()=>({}))
  if(token!==turn||$('q').value.trim()!==q)return
  if(facts.results?.length){
   lastAsk={kind:generate?'Question':'Search',title:q}
   record(lastAsk)
   r.replaceChildren()
   const card=add(r,'article','','worldAnswer')
   add(card,'h2',facts.heading)
   add(card,'small',facts.source)
   if(facts.draft){
    add(card,'p',facts.draft)
    listen(card,facts.draft,{root:card.lastChild})
    add(card,'small','AI draft · Check the profile excerpts below.')
   }
   if(facts.results.length===2)add(card,'button','Compare side by side').onclick=()=>openWorld(facts.results.map(d=>d.id))
   for(const d of facts.results){
    add(card,'button',d.title+' ↗').onclick=()=>openWorld([d.id])
    add(card,'p',d.body)
    listen(card,d.body,{root:card.lastChild})
   }
   return
  }
 }
 const subject=q.match(/^(?:.*?\b)?(?:books?|novels?|titles?|stories|works)\s+(?:about|on|related to)\s+(.+?)[?.!]*$/i)?.[1]
 const title=subject||q.replace(/^(?:(?:can|could) (?:i|you) |please )?(?:do you have|who wrote|show me|find|read|open|list|download|where can i (?:find|read))\s+/i,'').replace(/^(?:the )?(?:project gutenberg |gutenberg )?(?:books?|works|novels|titles)(?: (?:written )?by| called| titled)?\s+/i,'').replace(/\s+by\s+/i,' ').replace(/[?.!]+$/,'').trim()
 const bookRequest=!!subject||/^(?:(?:can|could) (?:i|you) |please )?(?:do you have|who wrote|read|open|download|where can i (?:find|read)|(?:show me |list |find )?(?:project gutenberg|books? by|novels by|works by|the book ))\b/i.test(q)
 let catalog
 if(!outdoors&&!mapOnly&&title){
  const token=++turn
  r.textContent='Searching…'
  catalog=await api('books',{q:title,discover:!!subject}).catch(()=>({items:[]}))
  if(token!==turn||$('q').value.trim()!==q)return
  if(catalog.items.length&&(bookRequest||catalog.items.some(b=>b.title.toLowerCase()===title.toLowerCase()))){
   lastAsk={kind:generate?'Question':'Search',title:q}
   record(lastAsk)
   r.replaceChildren()
   bookMatches(r,catalog,title)
   return
  }
 }
 if(!outdoors&&(generate||mapOnly)){
  const token=++turn
  lastAsk=null
  r.textContent='Checking your request offline…'
  try{
   const intent=await api('navigation',{q})
   if(token!==turn||$('q').value.trim()!==q||$('ask').hidden)return
   if(intent||mapOnly){
    r.replaceChildren()
    lastAsk={kind:'Directions',title:q}
    record(lastAsk)
    if(intent?.kind==='route'||intent?.from){
     await routeQuestion(intent,token,q)
    }else{
     tab('atlas')
     showVoice.findNearby(intent?.to||q)
    }
    return
   }
  }catch(e){
   if(token===turn)r.textContent=e.message
   return
  }
 }
 lastAsk={kind:generate?'Question':'Search',title:q}
 record(lastAsk)
 const id=++turn;r.replaceChildren()
 const language=outdoors?'en':tools.language(q)
 let topic=outdoors?.topic||q
 if(outdoors)add(r,'p','Use Find on map for nearby public land and historical wildlife ranges. Check local access and hunting rules separately.')
 const pending=add(r,'p','Searching…')
 try{
  if(language!=='en'){
   pending.textContent='Translating your question offline…'
   try{
    const translated=await api('translate',{text:q,from:language,to:'en'})
    if(id!==turn)return
    if(translated.text.length>350)throw Error('Translation exceeds the search limit.')
    topic=translated.text
    add(r,'p','Searching for “'+topic+'”')
   }catch{
    if(id!==turn)return
    add(r,'p','Could not translate this question. Searching the original text.')
   }
   pending.textContent='Searching…'
  }
  const {hits,mode}=await api('search',{q:topic})
  if(id!==turn)return
  pending.remove()
  if(catalog?.items.length)bookMatches(r,catalog,title)
  if(!hits.length&&catalog?.items.length)return
  if(!hits.length){add(r,'p','No close matches found. Try fewer terms or split your question.');return}
  const box=add(r,'div','')
  add(r,'div','MATCHING PASSAGES · '+mode.toUpperCase(),'eyebrow')
  let more
  for(const [idx,h] of hits.entries()){
   if(generate&&idx===3){
    more=add(r,'details','')
    add(more,'summary','More search results ('+(hits.length-3)+')')
   }
   const a=add(more||r,'article','')
   add(a,'button',h.title+' · '+(h.section||h.heading||(h.page?'p. '+h.page+' · '+h.kind:h.para===-1?'Summary':'§'+(h.para+1)))+' ↗').onclick=()=>read(h.doc,h.para)
   if(generate&&idx>=3)add(a,'small',' · Additional search result')
   if(h.page){const pdf=add(a,'a',' Open PDF');pdf.href='/original/pdfjs/web/viewer.html?doc='+h.doc+'#page='+h.page;pdf.target='_blank';pdf.rel='noopener'}
   add(a,'small',h.match);add(a,'p',h.body)
   listen(a,h.body)
   const link=add(a,'button','Translate')
   link.onmousedown=e=>e.preventDefault()
   link.onclick=()=>{
    const selection=window.getSelection()
    const excerpt=a.contains(selection.anchorNode)?selection.toString().trim():''
    tools.open(excerpt||h.body,'en',language==='en'?'':language)
   }
  }
  if(!generate)return
  box.textContent='Generating locally… You can read the passages now.'
  const result=await api('ask',{q:topic})
  if(id!==turn)return
  let original
  if(language!=='en'&&result.text){
   box.textContent='Translating the answer offline…'
   try{
    const translated=await api('translate',{from:'en',to:language,text:result.text})
    original=result.text
    result.text=translated.text
   }catch{result.untranslated=true}
   if(id!==turn)return
  }
  const item={kind:'AI answer',title:q,language:original?language:'en',text:result.text||result.note,model:result.model,
   sources:hits.slice(0,3).map(h=>({title:h.title,doc:h.doc,para:h.para}))}
  record(item)
  if(id!==turn)return
  lastAsk=item
  box.replaceChildren()
  if(!result.text){add(box,'p',result.note);return}
  const a=add(box,'article','')
  add(a,'small',result.model+' · '+result.backend)
  if(result.untranslated)add(a,'small',' · Translation unavailable, showing original')
  const answer=add(a,'p',result.text)
  answer.lang=item.language
  listen(a,result.text,{root:answer,language:item.language})
  add(a,'button','Translate').onclick=()=>tools.open(result.text,original?language:'en')
  if(original){
   const details=add(a,'details','')
   add(details,'summary','English original')
   add(details,'p',original)
   listen(details,original)
  }
  add(a,'div','AI draft · Check the original passages before relying on this answer.','warning')
 }catch(e){add(r,'p',e.message)}
}
$('query').onsubmit=e=>{e.preventDefault();ask(true)}
$('search').onclick=()=>ask(false)
let gps,sky
document.querySelector('[data-tab="sky"]').onclick=async()=>{
 tab('sky')
 try{
  sky??=import('./sky.js').then(m=>m.setupSky(api,()=>gps,state.sky))
  skyView=await sky;skyView()
 }catch{
  sky=null
  $('skyStatus').textContent='Sky chart unavailable. Check the drive and reopen Sky.'
 }
}
async function poll(data={}){
 try{
  const next=await api('gps',{...data,...showVoice.translationCursor()}),select=$('devices')
  if(next.devices.join()!==[...select.options].map(o=>o.value).join()){
   const selected=select.value
   select.replaceChildren();for(const d of next.devices)add(select,'option',d)
   if(next.devices.includes(selected))select.value=selected
  }
  if(next.port&&!next.message&&(next.port!==gps?.port||gps?.message)){select.value=next.port;if(next.baud)$('baud').value=next.baud}
  $('connect').disabled=!select.value
  $('stop').disabled=next.paused||(!next.port&&!next.remembered&&!select.value)
  $('status').textContent=next.message||next.error||(next.live?'Live position':next.port?'Waiting for a valid fix':select.value?'Ready to connect':'No USB serial receiver detected')
  $('fix').textContent=next.fix?(next.live?'':'Stale · ')+next.fix.lat.toFixed(6)+', '+next.fix.lon.toFixed(6)+' · '+new Date(next.fix.time).toLocaleTimeString():''
  if(next.live&&next.fix&&(!lastFix||next.fix.time-lastFix.time>30000)){
   const {lat,lon,time}=next.fix
   lastFix={lat,lon,time}
  }
  if(!next.live&&lastFix)$('fix').textContent='Last known position · '+lastFix.lat.toFixed(5)+', '+lastFix.lon.toFixed(5)+' · '+new Date(lastFix.time).toLocaleString()+' · Not live'
  gps=next;showVoice(next.voice,next.live?next.fix:null)
 }catch(e){$('status').textContent=e.message;gps=null;showVoice({},null)}
}
$('connect').onclick=()=>poll({device:$('devices').value,baud:$('baud').value})
$('stop').onclick=()=>poll({device:''})
$('verify').onclick=async()=>{
 const r=await api('sample')
 $('sim').textContent='Simulation only · '+r.lat.toFixed(5)+', '+r.lon.toFixed(5)+' · live fix unchanged'
}
const speechSettings=mountSpeechSettings(api,initial.routeLanguage,initial.routeLanguages)
const showVoice=atlas(api,initial.regional,initial.area,initial.units,record,pin=>{
 tab('tools')
 showTool('Morse code',{pin})
},{...initial,speechSettings})
$('mapSearch').onclick=()=>{
 if($('q').value.trim())return ask(false,true)
 tab('atlas');showVoice.findNearby('')
}
poll();setInterval(()=>poll(),2000)

const updateButtons=[...document.querySelectorAll('[data-update]')]
const scope=$('businessScope'),elevationScope=$('elevationScope')
let elevationInfo
function fillElevation(select,info){
 const current=elevationScope.value
 const options=[new Option('Choose an area','')]
 for(const [code,area] of Object.entries(info.areas)){
  const saved=info.ready||info.saved.includes(code)
  const pending=code==='US'?info.pending:info.paused.includes(code)
  const option=new Option(area.name+(saved?' · installed':pending?' · resume':' · ≈ '+area.gb+' GB'),code)
  option.disabled=saved
  options.push(option)
 }
 select.replaceChildren(...options)
 select.value=info.building||current
 select.disabled=!!info.building||info.ready
}
function chooseElevation(code){
 elevationScope.value=code
 const other=$('optionalElevation')
 if(other)other.value=code
 void showUpdates()
}
elevationScope.onchange=()=>chooseElevation(elevationScope.value)
scope.onchange=()=>showUpdates()
api('updates').then(async({active,data})=>{
 if(data.elevation){elevationInfo=data.elevation;fillElevation(elevationScope,elevationInfo)}
 const job=data.business
 if(active||!job?.confirmResume||!confirm('Resume the unfinished business update for '+job.pending+' on this computer? You can also resume later in Settings.'))return
 await showUpdates()
 if(scope.value===job.pending)await showUpdates('business')
}).catch(()=>{})
let updateTimer,updating=false
async function showUpdates(dataset,pause=false){
 if(updating)return
 updating=true
 clearTimeout(updateTimer)
 for(const button of updateButtons)button.disabled=true
 try{
  const {active,message,data}=await api(dataset?'update':'updates',{dataset,scope:pause?'pause':dataset==='elevation'?elevationScope.value:scope.value})
  for(const button of updateButtons){
   const name=button.dataset.update,info=data[name]
   button.disabled=!!active||!info
   if(['usda','world-foods','food-images'].includes(name)){
    $(name+'Date').textContent=active===name?message:info?.updated?'Saved '+new Date(info.date).toLocaleString():'Not installed'
    continue
   }
   if(name==='elevation'){
    if(info){
     elevationInfo=info
     fillElevation(elevationScope,info)
     if($('optionalElevation'))fillElevation($('optionalElevation'),info)
    }
    const code=elevationScope.value,area=info?.areas[code]
    const saved=info?.ready||info?.saved.includes(code)
    const pending=code==='US'?info?.pending:info?.paused.includes(code)
    button.disabled=active!==name&&(!!active||!area||saved)
    button.dataset.pause=String(active===name)
    button.textContent=active===name?'Pause build':saved?'Installed':pending?'Resume build':'Download and build'
    $('elevationEstimate').textContent=area&&!saved?'About '+area.gb+' GB transfer · allow '+area.space+' GiB free':''
    $('elevationDate').textContent=!info?'Requires installed US maps':active===name?message:
     info.ready?'Nationwide coverage installed':pending?'Completed files saved · select Resume build to continue':
     info.saved.length?'Installed · '+info.saved.join(', ')+'. Original terrain remains available elsewhere.':'Optional · original terrain remains available during the build'
    continue
   }
   if(name==='overture'){
    $('overtureDate').textContent=!info?'Requires the US business and retailer archives':active===name?message:
     info.count?info.count+' of 51 areas installed · Last saved '+new Date(info.date).toLocaleString():'Not installed'
    button.textContent=active===name?'Updating…':'Update Overture'
    continue
   }
   if(name==='ifixit'&&info){
    button.disabled=!!active||info.ready
    button.textContent=active===name?'Installing…':info.ready?'Downloaded':info.present?'Finish indexing':'Download iFixit'
    $('ifixitDate').textContent=info.ready?'Available offline':info.present?'Downloaded · search setup incomplete':'Not downloaded'
    continue
   }
   if(name==='business'&&info){
    if(scope.options.length===2)for(const code of info.states)scope.add(new Option(code,code))
    if(info.pending)scope.value=info.pending
    scope.disabled=!!active||!!info.pending
    button.disabled=!!active||!scope.value
    button.textContent=active==='business'?'Updating…':info.pending?'Resume update':'Update businesses'
    const date=info.dates[scope.value]
    $('businessDate').textContent=scope.value==='US'?Object.keys(info.dates).length+' of 51 areas updated since setup':date?'Last updated '+new Date(date).toLocaleString():scope.value?'Original copy':''
    continue
   }
   $(name+'Date').textContent=['dailymed','wikimed','factbook','outdoors'].includes(name)&&!info?.date?'Not installed':info?(info.updated?'Last updated ':'Original copy saved ')+new Date(info.date).toLocaleString():'Requires the full US archive'
  }
  $('updateStatus').textContent=message
  if(active)updateTimer=setTimeout(()=>showUpdates(),1500)
 }catch(e){$('updateStatus').textContent=e.message+' Reopen Settings to retry.'}
 finally{updating=false}
}
document.querySelector('[data-tab="settings"]').onclick=()=>{tab('settings');showUpdates();showStartup()}
function confirmElevation(){
 const code=elevationScope.value,area=elevationInfo?.areas[code]
 if(!area||elevationInfo.ready||elevationInfo.saved.includes(code)){
  alert('Choose an elevation area that is not already installed.')
  return false
 }
 return confirm('Build '+area.name+' elevation on this computer? A first download transfers about '+area.gb+
  ' GB. Allow '+area.space+' GiB free. Completed files are reused. '+
  (code==='US'?'After validation, the new map replaces the old elevation tiles.':'Original terrain remains available outside downloaded areas.'))
}
for(const button of updateButtons)button.onclick=()=>{
 const name=button.dataset.update
 if(name==='elevation'&&button.dataset.pause==='true')return showUpdates(name,true)
 if(name==='elevation'&&!confirmElevation())return
 if(name==='food-images'&&!confirm('Check worldwide product photos and labels? A first download can use about 80 GB plus 25 GiB of working space. Updates reuse existing photos. Keep the drive connected.'))return
 showUpdates(name)
}

async function showStartup(action='status'){
 const toggle=$('autoLaunch'),note=$('startupStatus'),remove=$('removeLaunch')
 toggle.disabled=remove.disabled=true
 try{
  const {available,enabled,installed}=await api('startup',{action})
  toggle.setAttribute('aria-checked',String(enabled))
  toggle.classList.toggle('primary',enabled)
  toggle.textContent=enabled?'On':'Off'
  toggle.disabled=!available
  remove.hidden=!installed||enabled
  remove.disabled=false
  note.textContent=!available?'Open Fieldbook from the USB to enable this option.':
   enabled?'Enabled on this computer. You can still quit while connected.':
   installed?'Helper inactive or app changed. Turn on to register this copy.':'Open manually on this computer.'
  toggle.onclick=()=>showStartup(enabled?'disable':'enable')
  remove.onclick=()=>showStartup('disable')
 }catch(e){
  note.textContent='Could not change startup. Check startup permissions and reopen Settings to retry.'
 }
}

import {mountVision} from './vision.js'
import {mountNotebook} from './notebook.js'
const flushPersonal=typeof window.personal?.savePhoto==='function'?mountNotebook(tab,window.personal,read):null
const showTool=mountFieldTools({gps:()=>gps,mapCenter:()=>showVoice.mapCenter()})
const inventoryTab=document.querySelector('[data-tab="ftSupplies"]')
inventoryTab.hidden=typeof window.personal?.inventory!=='function'
let inventoryLoad
function openInventory(){
 tab('ftSupplies')
 inventoryLoad??=mountSupplies($('ftSupplies'),{
  storeOrigin:mode=>mode==='map'?showVoice.mapCenter():showVoice.livePoint(),
  groceryStores:(origin,miles)=>api('grocery-stores',{origin,miles,...showVoice.searchOptions()}),
  shoppingTrip:(rows,leaving)=>showVoice.planRequest(showVoice.searchOptions().mode,rows,()=>{leaving();tab('atlas')}),
  foodGuides:()=>api('library',{q:'Food Safety - '}),
  save:flushPersonal?.savePhoto,
  ask:q=>{tab('ask');setQuestion(q);ask(true)},
  nearby:q=>{tab('atlas');showVoice.findNearby(q)}
 })
 return inventoryLoad()
}
inventoryTab.onclick=openInventory
document.querySelector('[data-tab="tools"]').onclick=()=>{tab('tools');showTool()}
const tools=mountTools({tab,showTool,api,setQuestion,save:flushPersonal?.savePhoto})
function translateSelection(){
 const selected=window.getSelection().toString().trim()
 if(selected)tools.open(selected)
 else alert('Select a passage first.')
}
mountVision({api,read,save:flushPersonal?.savePhoto,begin:()=>{turn++}})

function showAnswer(entry){
 const r=$('results')
 r.replaceChildren()
 const box=add(r,'article','')
 add(box,'small','Saved AI answer · '+(entry.model||'Fieldbook'))
 add(box,'p',entry.text).lang=entry.language||'en'
 listen(box,entry.text,{language:entry.language||'en'})
 add(box,'div','AI draft · Check the original passages.','warning')
 for(const source of entry.sources||[])add(box,'button',source.title+' ↗').onclick=()=>read(source.doc,source.para)
}
function revisit(entry){
 $('recent').open=false
 turn++
 if(entry.kind==='Directions'){setQuestion(entry.title);return ask(true)}
 if(entry.kind==='Reading')return read(entry.doc,entry.para)
 if(entry.kind==='Library'){
  tab('library');wiki.stop()
  current=topics.find(t=>t[0]===entry.topic)||null
  $('filter').value=entry.title
  return renderShelf()
 }
 if(entry.kind==='Nearby'){tab('atlas');showVoice.findNearby(entry.title);return}
 if(entry.kind==='Location'){tab('atlas');showVoice.visit(entry);return}
 setQuestion(entry.title)
 if(entry.text){turn++;lastAsk=entry;showAnswer(entry)}
 else if(entry.kind==='Search')ask(false)
 else{$('results').replaceChildren();lastAsk=null;$('q').focus()}
}
async function historyPage(before){
 const list=$('historyList')
 if(!before)list.replaceChildren()
 try{
  const items=await api('activity',{action:'list',before})
  if(!items.length&&!before)list.textContent='No history yet.'
  for(const item of items){
   const row=add(list,'button','')
   add(row,'small',item.kind+' · '+new Date(item.at).toLocaleString())
   add(row,'strong',item.title)
   row.onclick=()=>revisit(item)
  }
  if(items.length===25){
   const more=add(list,'button','Earlier activity')
   more.onclick=()=>{more.remove();historyPage(items.at(-1).id)}
  }
 }catch{list.textContent='Could not read history.'}
}
$('recent').ontoggle=()=>{if($('recent').open)historyPage()}
function snapshot(){
 return {tab:document.querySelector('[data-tab].on')?.dataset.tab,y:scrollY,
  q:$('q').value,lastAsk,lastFix,topic:current?.[0],filter:$('filter').value,
  doc:opened,wiki:wiki.snapshot(),route:showVoice.snapshot(),
  sky:skyView?.snapshot()||state.sky}
}
function persist(){
 if(restoring||clearing)return saving
 const value=snapshot(),json=JSON.stringify(value)
 if(previous===json)return saving
 previous=json
 saving=saving.then(()=>api('activity',{action:'save',value})).catch(()=>{previous='';unavailable()})
 return saving
}
$('clearActivity').onclick=async()=>{
 if(!confirm('Clear history and the last session? Fieldbook will reload. Named trips, saved places, settings and Personal will stay.'))return
 clearing=true
 try{
  await flushPersonal?.()
  await saving
  await api('activity',{action:'clear'})
  location.reload()
 }catch{clearing=false;unavailable()}
}
async function resume(){
 if(!state.tab)return
 setQuestion(state.q||'')
 lastAsk=state.lastAsk
 if(lastAsk?.text)showAnswer(lastAsk)
 else if(state.tab==='ask'&&lastAsk?.kind==='Search'&&state.q===lastAsk.title)ask(false)
 current=topics.find(t=>t[0]===state.topic)||null
 $('filter').value=state.filter||''
 const nav=Array.from(document.querySelectorAll('[data-tab]')).find(b=>b.dataset.tab===state.tab&&!b.hidden)
 if(state.tab==='library')tab('library')
 else if(nav===inventoryTab)await openInventory()
 else nav?.click()
 if(state.route)await showVoice.restore(state.route).catch(unavailable)
 if(state.tab!=='library'&&(current||state.filter))await renderShelf()
 if(state.tab==='library'){
  await renderShelf()
  if(state.wiki)await wiki.restore(state.wiki)
  else if(state.doc)await read(state.doc.doc,state.doc.para)
 }
 if(guideReady)await guideReady
 if(sky)await sky
 window.scrollTo(0,state.y||0)
}
await resume().catch(unavailable)
restoring=false
window.flushFieldbook=async()=>{
 // A missing or replaced route shouldn't prevent saving other work.
 await showVoice.checkArrival().catch(()=>{})
 await persist()
 await flushPersonal?.()
}
setInterval(persist,1500)
window.addEventListener('pagehide',()=>{
 if(!restoring&&!clearing){
  const value=snapshot()
  if(JSON.stringify(value)!==previous)fetch('/activity',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'save',value}),keepalive:true}).catch(()=>{})
 }
})

// Wait until the library and session have opened before confirming a trial launch.
function setupRuntimeUpdates(){
 const panel=$('runtimePanel'),banner=$('runtimeBanner'),badge=$('updateBadge')
 const schedule=$('runtimeSchedule'),channel=$('runtimeChannel'),check=$('runtimeCheck')
 const plan=$('runtimePlan'),options=$('runtimeOptions'),install=$('runtimeInstall')
 const message=$('runtimeMessage'),restart=$('runtimeRestart')
 const labels={elevation:'US elevation · build locally',overture:'Overture places',usda:'USDA branded foods',dailymed:'DailyMed',wikimed:'WikiMed',
  'food-images':'Product photos','world-foods':'Open Food Facts',ifixit:'iFixit'}
 const platforms={mac:'macOS · Apple silicon and Intel','win-x64':'Windows · Intel/AMD','win-arm64':'Windows · ARM64',
  'linux-x64':'Linux · Intel/AMD','linux-arm64':'Linux · ARM64'}
 const size=n=>n<1e9?Math.ceil(n/1e6)+' MB':(n/1e9).toFixed(2)+' GB'
 let choice,choiceKey,removed=[]
 const selected=()=>Array.from(options.querySelectorAll('input:checked'),input=>input.value)
 let timer,busy=false,deferred=false,offer='',lastOptions=''
 $('reviewRuntime').onclick=()=>{
  document.querySelector('[data-tab="settings"]').click()
  panel.scrollIntoView()
 }
 const save=()=>update({action:'save',schedule:schedule.value,channel:channel.value})
 schedule.onchange=channel.onchange=save
 check.onclick=()=>update({action:'check'})
 install.onclick=()=>{
  if(selected().includes('elevation')&&!confirmElevation())return
  if(offer&&removed.length&&!confirm('Remove '+removed.map(k=>platforms[k]).join(', ')+' from this drive after the update? These computers will no longer open Fieldbook. You can add them again from a supported computer.'))return
  return update({action:'install',version:offer,elevationScope:elevationScope.value,selected:selected(),platforms:choice,confirmRemoval:!!removed.length})
 }
 $('restartNow').onclick=()=>update({action:'restart'})
 $('restartLater').onclick=()=>{
  deferred=true
  banner.hidden=true
  $('restartLater').hidden=true
  message.textContent='The update will finish the next time you open Fieldbook.'
 }
 async function update(body={}){
  if(busy)return
  busy=true
  clearTimeout(timer)
  let interval=15000
  try{
   const s=await api('runtime-updates',body)
   if(!s.enabled){interval=0;return}
   panel.hidden=false
   schedule.value=s.schedule
   channel.value=s.channel
   $('runtimeVersion').textContent=(s.localBuild?'Local build '+s.localBuild+' · based on ':'Installed · ')+s.installed.replace('runtime-v','')
   $('runtimeLast').textContent=s.last?'Last release check '+new Date(s.last).toLocaleString():'No completed release check yet'
   check.disabled=schedule.disabled=channel.disabled=!!s.task||s.ready||s.deferred
   const available=Object.keys(s.data||{}).filter(n=>s.data[n]==='available'&&!s.required?.[n])
   badge.hidden=!available.length
   badge.textContent=String(available.length)
   badge.title=available.length+' optional data updates'
   banner.hidden=!s.version||deferred||s.deferred||(s.sameVersion&&!s.ready)
   $('runtimeNotice').textContent=s.ready?'Fieldbook is ready to restart':s.task==='preparing'?'Preparing Fieldbook update':'Fieldbook '+s.version?.replace('runtime-v','')+' available'
   if(s.task||s.queued)interval=1200
   plan.replaceChildren()
   offer=s.blocked||s.deferred?'':s.version
   removed=[]
   if(s.version&&!s.ready&&!s.deferred){
    const title=add(plan,'strong',s.sameVersion?'Add platforms to this drive':'Fieldbook '+s.version.replace('runtime-v',''))
    if(s.parts&&s.shared){
     const id=JSON.stringify([s.version,s.host,s.installedPlatforms])
     if(choiceKey!==id){choiceKey=id;choice=[...s.installedPlatforms]}
     const box=add(plan,'fieldset','')
     box.disabled=!!s.task
     add(box,'legend','Platforms to install')
     const inputs=[]
     for(const [key,part] of Object.entries(s.parts)){
      const label=add(box,'label',platforms[key]+(key===s.host?' (this computer)':'')+' · '+size(part.size))
      const input=document.createElement('input')
      input.type='checkbox'
      input.value=key
      input.disabled=key===s.host||(s.sameVersion&&s.installedPlatforms.includes(key))
      input.checked=input.disabled||choice.includes(key)
      label.prepend(input)
      inputs.push(input)
     }
     if(!s.sameVersion)add(box,'button','This computer only').onclick=()=>choose(false)
     add(box,'button','All platforms').onclick=()=>choose(true)
     add(box,'small','Shared preparation tools · '+size(s.shared.size)+' included')
     const total=add(plan,'p',''),warning=add(plan,'p','')
     function choose(all){
      for(const input of inputs)input.checked=all||input.disabled
      box.onchange()
     }
     box.onchange=()=>{
      choice=inputs.filter(i=>i.checked).map(i=>i.value)
      removed=s.installedPlatforms.filter(k=>!choice.includes(k))
      const omitted=Object.entries(s.parts).filter(([k])=>!choice.includes(k)).map(([,v])=>v)
      const reused=s.sameVersion?s.installedPlatforms.reduce((sum,k)=>sum+s.parts[k].size,0):0
      const bytes=s.bytes-reused-omitted.reduce((sum,a)=>sum+a.size,0)
      const space=s.space-reused-omitted.reduce((sum,a)=>sum+a.size+a.expanded,0)
      const changed=!s.sameVersion||choice.some(k=>!s.installedPlatforms.includes(k))
      offer=changed&&!s.blocked?s.version:''
      total.textContent=changed?size(bytes)+' runtime download.'+(s.space?' Allow '+size(space)+' free for preparation.':''):'Choose a platform to add. Installed runtimes will be reused.'
      warning.textContent=removed.length?'After validation, Fieldbook will remove '+removed.map(k=>platforms[k]).join(', ')+'.':''
      updateButton()
     }
     box.onchange()
    }else{
     title.textContent+=' · '+size(s.bytes)+' runtime download'
     if(s.space)add(plan,'p','Allow '+size(s.space)+' of free space for preparation.')
    }
    for(const [name,action] of Object.entries(s.required||{}))
     add(plan,'p','Required · '+labels[name]+(action==='reindex'?' · rebuild locally':' · additional download, size unknown'))
    if(s.blocked)add(plan,'p',s.blocked)
   }
   if(!s.task&&!s.incomplete&&s.data&&!s.version)add(plan,'strong','No newer runtime for this channel.')
   const unknown=Object.keys(s.data||{}).filter(n=>s.data[n]==='unknown')
   if(unknown.length)add(plan,'p','Could not verify freshness for '+unknown.map(n=>labels[n]).join(', ')+'.')
   const key=JSON.stringify([s.version,available,s.ready,s.queued])
   if(key!==lastOptions){
    lastOptions=key
    options.replaceChildren()
    if(available.length&&!s.ready&&!s.queued){
     add(options,'strong','Optional downloads')
     for(const name of available){
      const label=add(options,'label',labels[name])
      const input=document.createElement('input')
      input.type='checkbox'
      input.value=name
      label.prepend(input)
      if(name==='elevation'){
       const picker=document.createElement('select')
       picker.id='optionalElevation'
       picker.setAttribute('aria-label','Optional elevation area')
       picker.onchange=()=>chooseElevation(picker.value)
       options.append(picker)
       if(elevationInfo)fillElevation(picker,elevationInfo)
      }
     }
    }
   }
   restart.hidden=!s.ready
   options.hidden=!!s.task||s.deferred
   function updateButton(){
    install.hidden=!!s.task||s.ready||s.deferred||!!s.queued||(!offer&&!available.length)
    install.textContent=offer?'Download and prepare':'Download selected data'
    install.disabled=!offer&&!selected().length
   }
   options.onchange=updateButton
   updateButton()
   message.textContent=deferred?'The update will finish the next time you open Fieldbook.':
    s.task==='checking'?'Checking for updates…':s.task==='validating'?'Checking installed data…':
    s.queued&&!s.task&&!s.ready?'Updating selected data. See progress below.':s.message
   if(s.queued&&!s.task&&!s.ready&&!$('settings').hidden)void showUpdates()
  }catch(error){message.textContent=error.message}
  finally{busy=false;if(interval)timer=setTimeout(update,interval)}
 }
 void update()
}
setupRuntimeUpdates()
