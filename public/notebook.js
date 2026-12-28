import {photoSession} from './vision.js'
const $=id=>document.getElementById(id)
const fold=s=>s.trim().normalize('NFC').toLowerCase()
const links=/\[\[([^\[\]\n]{1,160})\]\]/g
const date=t=>new Date(t).toLocaleDateString(undefined,{month:'short',day:'numeric',year:'numeric'})
function add(parent,tag,text='',cls=''){
 const node=document.createElement(tag)
 node.textContent=text
 node.className=cls
 parent.append(node)
 return node
}
function button(parent,text,fn,cls){
 const b=add(parent,'button',text,cls)
 b.type='button'
 b.onclick=fn
 return b
}
export function mountNotebook(tab,api,read){
 let pendingPhoto,disposePhoto
 const nav=document.querySelector('[data-tab="personal"]')
 const main=$('nbMain'),list=$('personalList'),status=$('personalStatus'),query=$('personalQuery')
 const dialog=$('nbDialog'),options=$('nbOptions')
 let security={},lastSession='',fileView=null,writing=Promise.resolve()
 function snapshot(){
  return {page:current?.id,draft,dirty,mode,fileView,query:query.value,history,scroll:$('nbPane').scrollTop}
 }
 function persist(){
  if(!loaded||security.locked||busy)return writing
  const json=JSON.stringify(snapshot())
  if(json===lastSession)return writing
  lastSession=json
  writing=writing.catch(()=>{}).then(()=>api.session(JSON.parse(json)))
  return writing
 }
 setInterval(()=>persist().catch(()=>{lastSession='';status.textContent='Could not save your draft. Check the drive.'}),1500)
 let pages=[],files=[],results=[],mode='Pages',current,draft,busy=false,dirty=false,loaded=false,urls=[],history=[]
 nav.hidden=false
 const find=t=>pages.find(p=>[p.title,...p.aliases].some(a=>fold(a)===fold(t)))
 const reset=()=>{
  urls.forEach(url=>URL.revokeObjectURL(url));urls=[]
  main.replaceChildren()
  $('nbPane').scrollTop=0
 }
 async function run(action){
  if(busy)return
  busy=true
  status.textContent=''
  $('personal').setAttribute('aria-busy','true')
  try{await action()}catch(e){
   status.textContent='Could not complete that action. Check the drive, file or connection. '+(draft?'Your edits are still here.':'')
  }finally{busy=false;$('personal').removeAttribute('aria-busy')}
 }
 const preview=file=>run(async()=>{
  picker(file)
  await inline(file,options)
  if(!options.childElementCount)add(options,'pre',await api.preview(file)||'No preview available. Export a copy to open it in another app.')
 })
 async function refresh(){
  pages=await api.pages()
  files=(await api.search('')).results
  results=files;loaded=true
  query.value=''
  sidebar()
 }
 function sidebar(){
  list.replaceChildren()
  for(const key of ['Pages','Files','Archived'])$('nb'+(key==='Archived'?'Archive':key)).setAttribute('aria-pressed',String(mode===key))
  const terms=fold(query.value).split(/\s+/)
  const matches=pages.filter(p=>terms.every(t=>fold([p.title,p.body,...p.files,...p.aliases].join(' ')).includes(t)))
  const showPages=mode!=='Files'||query.value
  const showFiles=mode==='Files'||query.value
  if(showPages){
   for(const p of matches.filter(p=>p.archived===(mode==='Archived'))){
    const b=button(list,'',()=>open(p),current?.id===p.id?'chosen':'')
    add(b,'strong',p.title)
    add(b,'small',date(p.modified)+'  ·  '+(p.body.replace(/[\[\]#]/g,'').trim()||'No text yet'))
   }
  }
  if(showFiles){
   if(query.value&&results.length)add(list,'h3','Files')
   for(const f of results){
    const b=button(list,'',()=>draft?attach(f.name):showFile(f.name))
    add(b,'strong',f.name)
    add(b,'small',(draft?'＋ Attach  ·  ':'')+date(f.modified)+(f.content?'  ·  Text match':''))
   }
  }
  if(!list.childElementCount)add(list,'p',query.value?'No matches':mode==='Pages'?'No pages yet':mode==='Files'?'No files yet':'No archived pages')
 }
 function welcome(){
  reset()
  const box=add(main,'div','','nbWelcome')
  add(box,'div','PERSONAL WIKI','nbKicker')
  add(box,'h1','Your field notes')
  add(box,'p','Keep records, notes and media together. Link pages by typing [[Page name]] anywhere in a note.')
  button(box,'Create a page',()=>edit(),'primary')
  button(box,'Browse files',()=>switchMode('Files'))
  add(box,'small',(security.protected?'Encrypted when locked.':'Saved without encryption.')+' Personal content stays out of Ask AI.')
 }
 function switchMode(key){
  if(busy)return
  mode=key;query.value='';results=files;sidebar()
  if(!draft&&key==='Files'){
   current=null;fileView=null;reset()
   add(main,'h1','Files')
   add(main,'p','Choose a file to preview it or see where it’s attached. Import copies files from this computer. Originals stay in place.')
   add(main,'small','Search includes supported document text. Scans and unsupported formats match by name. Files stay on this drive.')
  }else if(!draft)open(pages.find(p=>p.archived===(key==='Archived')),false)
 }
 function leave(){
  if(busy)return false
  if(dirty&&!confirm('Discard unsaved page changes?'))return false
  dirty=false;draft=null;return true
 }
 function showFile(name){
  if(!leave())return
  current=null;reset();fileView=name
  add(main,'h1',name)
  button(main,'Preview',()=>preview(name),'primary')
  button(main,'Export unencrypted copy…',()=>run(()=>api.exportFile(name)))
  button(main,'New page with file',()=>edit(null,'',[name]))
  backlinks(pages.filter(p=>p.files.includes(name)),'Attached to')
  run(()=>inline(name,main))
 }
 async function inline(name,where){
  const media=await api.media(name)
  if(!media)return
  const url=URL.createObjectURL(new Blob([media.bytes],{type:media.type}))
  urls.push(url)
  const el=add(where,media.type.startsWith('image')?'img':media.type.split('/')[0])
  el.controls=true;el.alt=name;el.src=url
  el.onerror=()=>el.remove()
 }
 function backlinks(items,label='Linked from'){
  if(!items.length)return
  add(main,'h3',label)
  for(const p of items)button(main,p.title,()=>open(p))
 }
 function open(p,remember=true){
  if(!leave())return
  if(remember&&current&&current.id!==p?.id)history.push(current.id)
  current=p;fileView=null
  if(p)mode=p.archived?'Archived':'Pages'
  sidebar()
  if(!p)return welcome()
  reset()
  const top=add(main,'div','','nbRow')
  if(history.length)button(top,'‹ Back',()=>open(pages.find(x=>x.id===history.pop()),false))
  add(top,'small',(p.archived?'Archived':'Updated')+' · '+date(p.modified))
  button(top,p.archived?'Restore':'Archive',()=>save({...p,archived:!p.archived}))
  button(top,'Edit',()=>edit(p),'primary')
  add(main,'h1',p.title)
  const text=add(main,'div','','nbBody')
  for(const line of p.body.split('\n')){
   const h=line.match(/^(#{1,3})\s+/)
   const block=add(text,h?'h'+(h[1].length+1):'div')
   const str=line.slice(h?.[0].length||0)
   let pos=0
   for(const m of str.matchAll(links)){
    block.append(str.slice(pos,m.index))
    const target=find(m[1])
    const b=button(block,target?.title||m[1],()=>target?open(target):edit(null,m[1]),target?'':'missing')
    b.title=target?'Open page':'Create linked page'
    pos=m.index+m[0].length
   }
   block.append(str.slice(pos)||(!str?'\u00a0':''))
  }
  for(const ref of p.references||[])button(main,ref.title+' ↗',()=>read(ref.doc,ref.para).catch(()=>{status.textContent='Reference unavailable.'}))
  if(p.files.length)add(main,'h3','Attachments')
  for(const name of p.files){
   const row=add(main,'div','','nbFile')
   button(row,name+' ↗',()=>preview(name))
   if(/\.(png|jpe?g|webp)$/i.test(name))button(row,'Analyze image',()=>analyzeAttachment(name))
   if(/\.(pdf|docx|rtf|txt|md)$/i.test(name))button(row,'Summarize',()=>summary(name))
   if(/\.(png|jpe?g|gif|webp|avif|mp3|wav|ogg|m4a|mp4|webm|mov)$/i.test(name)){
    button(row,'Show media',e=>run(async()=>{
     const existing=row.querySelector('img,audio,video')
     if(existing){
      URL.revokeObjectURL(existing.src)
      existing.remove();e.target.textContent='Show media';return
     }
     await inline(name,row)
     if(!row.querySelector('img,audio,video'))status.textContent='Preview unavailable.'
     else e.target.textContent='Hide media'
    }))
   }
  }
  backlinks(pages.filter(x=>x.id!==p.id&&[...x.body.matchAll(links)].some(m=>find(m[1])?.id===p.id)))
 }
 function save(page){
  return run(async()=>{
   status.textContent='Saving…'
   const fields=main.querySelectorAll('input,textarea')
   fields.forEach(f=>f.readOnly=true)
   const result=await api.save(page).finally(()=>fields.forEach(f=>f.readOnly=false))
   if(result.error){status.textContent=result.error;return}
   pages=[result.page,...pages.filter(x=>x.id!==result.page.id)]
   dirty=false;draft=null;query.value='';results=files
   status.textContent=''
   busy=false;open(result.page)
  })
 }
 function picker(title){
  options.replaceChildren()
  $('nbHeading').textContent=title
  dialog.showModal()
 }
 function insertLink(title){
  const body=$('nbBody')
  body.setRangeText('[['+title+']]',body.selectionStart,body.selectionEnd,'end')
  body.dispatchEvent(new Event('input'));body.focus()
 }
 function attach(name){
  if(!draft.files.includes(name)){draft.files.push(name);dirty=true}
  attachments()
 }
 function attachments(){
  const wrap=$('nbAttached')
  wrap.replaceChildren()
  for(const name of draft.files){
   const row=add(wrap,'div','','nbRow')
   button(row,name,()=>preview(name))
   button(row,'Remove',()=>{dirty=true;draft.files=draft.files.filter(n=>n!==name);attachments()})
  }
 }
 function edit(p=null,title='',attached=[]){
  if(!leave())return
  draft=p?{...p,files:[...p.files]}:{title,body:'',files:attached}
  dirty=!!attached.length
  reset()
  const row=add(main,'div','','nbRow')
  add(row,'small',p?'Edit page':'New page')
  button(row,'Cancel',()=>open(current,false))
  button(row,'Save page',()=>save(draft),'primary').id='nbSave'
  const name=add(main,'input')
  name.id='nbTitle';name.placeholder='Page name';name.maxLength=160;name.value=draft.title
  name.setAttribute('aria-label','Page name')
  name.oninput=()=>{dirty=true;draft.title=name.value}
  const tools=add(main,'div','','nbTools')
  button(tools,'Link page',()=>{
   picker('Link a page')
   const input=add(options,'input')
   input.placeholder='Page name';input.maxLength=160
   button(options,'Insert link',()=>{if(input.value.trim()){dialog.close();insertLink(input.value.trim())}},'primary')
   for(const page of pages)if(page.id!==draft.id)button(options,page.title,()=>{dialog.close();insertLink(page.title)})
   input.focus()
  })
  button(tools,'Attach file',()=>{
   picker('Attach a file')
   button(options,'Import from computer…',()=>{dialog.close();$('personalAdd').click()})
   for(const f of files)button(options,f.name,()=>{dialog.close();attach(f.name)})
  })
  button(tools,'From URL',web)
  const body=add(main,'textarea')
  body.id='nbBody';body.placeholder='Write a note…';body.value=draft.body;body.maxLength=500000
  body.setAttribute('aria-label','Page text')
  body.oninput=()=>{dirty=true;draft.body=body.value}
  add(main,'small','[[Page name]] links to a page  ·  # creates a heading  ·  ⌘S saves')
  add(main,'div').id='nbAttached'
  attachments()
  if(title||p)body.focus();else name.focus()
 }
 async function imported(names){
  files=(await api.search('')).results;results=files;query.value=''
  if(draft)names.forEach(attach)
  else mode='Files'
  sidebar()
 }
 function web(){
  if(busy)return
  picker('Save from URL')
  const input=add(options,'input')
  input.type='url';input.placeholder='https://…'
  add(options,'p','Use a direct HTTPS file link. Download contacts the host and saves a local copy up to 2 GB. Only save files you trust and have permission to copy.')
  button(options,'Download',()=>run(async()=>{
   dialog.close()
   status.textContent='Downloading to this drive…'
   try{
    const name=await api.download(input.value.trim())
    await imported([name])
    status.textContent='Saved '+name
   }catch{status.textContent='Download failed. Check the direct HTTPS file link, connection and available space.'}
  }),'primary')
  input.focus()
 }
 $('webImport').onclick=web
 $('personalAdd').onclick=()=>run(async()=>{
  if(!loaded){await start();if(security.locked)return;busy=true}
  const {names,skipped,failed}=await api.add()
  await imported(names)
  status.textContent=names.length+' copied · '+skipped+' skipped · '+failed+' failed'
 })
 $('personalSearch').onsubmit=e=>{
  e.preventDefault()
  run(async()=>{
   status.textContent='Searching…'
   const q=query.value
   const search=await api.search(q)
   if(query.value!==q){status.textContent='';return}
   results=search.results;sidebar()
   status.textContent=search.limited?search.limited+(search.limited===1?' file':' files')+' checked by name only':''
  })
 }
 query.oninput=()=>{if(!query.value){status.textContent='';results=files;sidebar()}}
 $('newPage').onclick=()=>edit()
 $('nbPages').onclick=()=>switchMode('Pages')
 $('nbFiles').onclick=()=>switchMode('Files')
 $('nbArchive').onclick=()=>switchMode('Archived')
 function analyzeAttachment(name){
  run(async()=>{
   const media=await api.media(name)
   if(!media){status.textContent='Choose an image up to 32 MB.';return}
   picker(name)
   disposePhoto=photoSession(options,new Blob([media.bytes],{type:media.type}),{
    privatePage:true,close:()=>dialog.close(),
    save:({answer,text})=>{
     dialog.close()
     edit(current)
     const body=$('nbBody')
     const note=['# Photo · '+name,answer,text].filter(Boolean).join('\n')
     body.value=[body.value.trimEnd(),note.replaceAll('[[','［［')].filter(Boolean).join('\n\n')
     body.dispatchEvent(new Event('input'))
    }
   })
   button(options,'Lock Personal',()=>{dialog.close();$('nbSecurity').click()})
  })
 }
 function chooseDestination(){
  if(!pendingPhoto||security.locked)return
  const data=pendingPhoto
  pendingPhoto=null
  if(draft){status.textContent='Save or cancel your draft, then choose Save to Personal again in Ask.';return}
  picker('Save to Personal')
  const panel=add(options,'div','','visionSave')
  const select=add(panel,'select')
  select.setAttribute('aria-label','Destination page')
  add(select,'option','New page').value=''
  for(const p of pages.filter(p=>!p.archived))add(select,'option',p.title).value=p.id
  const title=add(panel,'input')
  title.placeholder='New page title';title.maxLength=160
  title.setAttribute('aria-label',title.placeholder)
  select.onchange=()=>{title.hidden=!!select.value}
  function check(label){
   const row=add(panel,'label'),box=add(row,'input')
   box.type='checkbox';box.checked=true;row.append(label)
   return box
  }
  const photo=check('Original photo, including its metadata')
  const analysis=check('Analysis')
  const ocr=data.text&&check('Recognized text')
  const refs=data.sources.length>0&&check('Library links')
  const message=add(panel,'p')
  button(panel,'Save',()=>run(async()=>{
   const old=pages.find(p=>p.id===select.value)
   const page=old?{...old}:{title:title.value.trim(),files:[],body:''}
   if(!page.title){message.textContent='Enter a page title.';return}
   const note=[analysis.checked&&data.answer,ocr?.checked&&data.text].filter(Boolean).join('\n\n')
   if(!note&&!photo.checked&&!refs?.checked){message.textContent='Select something to save.';return}
   if(note)page.body=[page.body,note.replaceAll('[[','［［')].filter(Boolean).join('\n\n')
   if(refs?.checked)page.references=[...(page.references||[]),...data.sources]
   const controls=dialog.querySelectorAll('button,input,select')
   controls.forEach(el=>el.disabled=true)
   message.textContent='Saving…'
   try{
    const attachment=photo.checked?{ext:data.ext,bytes:new Uint8Array(await data.file.arrayBuffer())}:null
    const result=await api.savePhoto({page,photo:attachment})
    if(result.error){message.textContent=result.error;return}
    dialog.close()
    pages=[result.page,...pages.filter(p=>p.id!==result.page.id)]
    busy=false;open(result.page)
    busy=true
    try{await refresh()}catch{status.textContent='Saved. Reopen Personal to refresh the file list.'}
   }catch{message.textContent='Could not save. Check free space. Your result remains in Ask.'}
   finally{controls.forEach(el=>el.disabled=false)}
  }),'primary')
  button(panel,'Cancel',()=>{dialog.close();tab('ask')})
 }
 persist.savePhoto=data=>{
  if(busy)return
  tab('personal')
  pendingPhoto=data
  run(async()=>{await start();chooseDestination()})
 }
 function summary(name){
  picker('Summarize attachment')
  add(options,'p',name)
  add(options,'p','The offline AI will select key sentences from this document. No text goes online or into the shared search index.')
  const pdf=/\.pdf$/i.test(name)
  let first,last
  if(pdf){
   add(options,'small','For long PDFs, choose a section. Leave both fields blank for the entire document.')
   const row=add(options,'div','','nbRange')
   function page(label){
    const input=add(add(row,'label',label),'input')
    input.type='number';input.min='1';input.placeholder='Optional'
    return input
   }
   first=page('First page');last=page('Last page')
  }
  const message=add(options,'p')
  message.setAttribute('role','alert')
  button(options,'Create summary',()=>run(async()=>{
   let range
   if(pdf&&(first.value||last.value||!first.validity.valid||!last.validity.valid)){
    range=[first.valueAsNumber,last.valueAsNumber]
    if(!range.every(n=>Number.isSafeInteger(n)&&n>0)||range[0]>range[1]){
     message.textContent='Enter both page numbers, starting with the lower one.'
     return
    }
   }
   const bar=add(options,'progress')
   bar.style.width='100%'
   bar.setAttribute('aria-label','Summary progress')
   let stage='Reading the document'
   const started=Date.now()
   const tick=()=>{
    const seconds=Math.floor((Date.now()-started)/1000)
    message.textContent=stage+'… '+Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0')
   }
   tick()
   const timer=setInterval(tick,1000)
   function update({current,total,combining}){
    if(total===1){
     stage='Writing the final paragraph'
     bar.removeAttribute('value')
    }else{
     stage=(combining?'Combining drafts':'Summarizing sections')+' · '+current+' of '+total
     bar.max=total
     bar.value=current-1
    }
    tick()
   }
   const cancel=button(options,'Cancel summary',()=>{cancel.disabled=true;api.cancelSummary()},'nbCancel')
   let result
   try{result=await api.summary({name,range},update)}catch{result={error:'Summary unavailable. Check the file and local AI model.'}}
   clearInterval(timer)
   bar.remove()
   cancel.remove()
   if(!dialog.open)return
   if(!result.paragraph){
    message.textContent=result.error||'No useful summary found.'
    if(pdf&&/long|shorter|unavailable/i.test(message.textContent)){
     message.textContent='Try a smaller page range, such as the first 3 pages.'
     first.focus()
    }
    return
   }
   options.replaceChildren()
   const source=name+(range?(range[0]===range[1]?' · p. '+range[0]:' · pp. '+range.join('–')):'')
   add(options,'strong',source)
   add(options,'p',result.paragraph)
   add(options,'small',result.sections>1?'AI draft combining '+result.sections+' sections. Check details against the original.':'AI draft · Check details against the original.')
   button(options,'Add to page draft',()=>{
    dialog.close()
    edit(current)
    if(!draft)return
    const input=$('nbBody')
    const section=['# Summary · '+source,result.paragraph].join('\n')
    input.value=[input.value.trimEnd(),section.replaceAll('[[','［［')].filter(Boolean).join('\n\n')
    input.dispatchEvent(new Event('input'))
    input.scrollTop=input.scrollHeight
   },'primary')
  }),'primary')
 }
 function setSecurity(state){
  security=state
  $('personal').classList.toggle('nbLocked',state.locked)
  $('nbSecurity').hidden=state.locked
  $('nbSecurity').textContent=state.protected?'Lock Personal':'Password protection'
  if(state.locked){
   disposePhoto?.();disposePhoto=null
   reset()
   pages=[];files=[];results=[];history=[]
   current=draft=null;dirty=loaded=false
   query.value=''
   list.replaceChildren();options.replaceChildren()
   status.textContent=''
   const box=add(main,'div','','nbWelcome')
   add(box,'div','PERSONAL WIKI','nbKicker')
   if(dialog.open)dialog.close()
   lastSession='';fileView=null;$('nbHeading').textContent=''
   add(box,'h1',state.setup?'Set up Personal':'Personal is locked')
   add(box,'p',state.setup?'Choose a password for this drive. There is no password recovery.':'Unlock your pages and files on this computer.')
   passwordForm(box,state.setup)
  }

 }
 async function start(){
  setSecurity(await api.status())
  if(security.locked)return
  if(loaded)return
  const state=await api.session()
  await refresh()
  busy=false
  current=pages.find(p=>p.id===state.page)
  if(state.draft){
   edit(state.draft)
   dirty=!!state.dirty
  }else if(state.fileView&&files.some(f=>f.name===state.fileView))showFile(state.fileView)
  else if(state.mode==='Files')switchMode('Files')
  else open(current||pages.find(p=>!p.archived),false)
  history=state.history||[]
  if(state.query){query.value=state.query;$('personalSearch').requestSubmit()}
  $('nbPane').scrollTop=state.scroll||0
 }
 function passwordForm(box,setup){
  function field(label){
   const input=add(box,'input')
   input.type='password';input.placeholder=label;input.maxLength=256
   input.autocomplete=setup?'new-password':'current-password'
   input.setAttribute('aria-label',label)
   return input
  }
  const pass=field(setup?'Password · 12 or more characters':'Password')
  const repeat=setup?field('Confirm password'):null
  const note=add(box,'p')
  note.setAttribute('role','alert')
  const submit=button(box,setup?'Encrypt Personal':'Unlock',()=>run(async()=>{
   if(setup&&(pass.value.length<12||pass.value!==repeat.value)){
    note.textContent='Use at least 12 characters and match both entries.';return
   }
   if(!pass.value){note.textContent='Enter your password.';return}
   const operation=setup?api.enable(pass.value):api.unlock(pass.value)
   pass.value='';if(repeat)repeat.value=''
   note.textContent=setup?'Creating encrypted storage. Keep the drive connected…':'Unlocking…'
   try{
    await operation
    if(dialog.open)dialog.close()
    await start()
    chooseDestination()
   }catch{
    if(setup){
     if(dialog.open)dialog.close()
     setSecurity(await api.status())
     status.textContent='Setup failed. Check available space, permissions and files before trying again.'
    }else note.textContent='Could not unlock. Check your password and the drive.'
   }
  }),'primary')
  for(const input of [pass,repeat].filter(Boolean))input.onkeydown=e=>{
   if(e.key==='Enter'){e.preventDefault();if(setup&&input===pass)repeat.focus();else submit.click()}
  }
  pass.focus()
 }
 $('nbSecurity').onclick=()=>{
  if(draft){status.textContent='Save or cancel your edits first.';return}
  if(security.protected)return run(async()=>{
   try{busy=false;await persist();busy=true;setSecurity(await api.lock())}
   catch{status.textContent='Still unlocked. Try again.'}
  })

 }
 dialog.addEventListener('close',()=>{
  disposePhoto?.();disposePhoto=null
  if(!dialog.open)options.replaceChildren()
 })
 document.querySelector('header').addEventListener('click',()=>{pendingPhoto=null})
 dialog.addEventListener('cancel',e=>{if(busy)e.preventDefault()})

 nav.onclick=()=>{
  tab('personal')
  if(draft||busy)return
  run(start)
 }
 window.addEventListener('keydown',e=>{
  if(!$('personal').hidden&&draft&&!dialog.open&&e.metaKey&&e.key.toLowerCase()==='s'){
   e.preventDefault();save(draft)
  }
 })
 window.addEventListener('beforeunload',e=>{
  if(busy||dirty&&lastSession!==JSON.stringify(snapshot())){e.preventDefault();e.returnValue=false}
 })
 return persist
}
