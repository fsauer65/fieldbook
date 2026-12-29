import {markdownEditor,renderNote,noteSource,noteMedia,guide,isPicture} from './markdown.js'
import {imageViewer} from './image-viewer.js'
import {readImageText} from './vision.js'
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
 const b=add(parent||document.createDocumentFragment(),'button',text,cls)
 b.type='button'
 b.onclick=fn
 return b
}
export function imageFormat(file){
 const mime={'image/jpeg':'jpg','image/png':'png','image/webp':'webp','image/gif':'gif','image/avif':'avif'}
 const ext=mime[file.type]||(!file.type&&isPicture(file.name)&&file.name.split('.').pop().toLowerCase().replace(/^jpeg$/,'jpg'))
 if(typeof ext!=='string'||!ext)throw Error('Use a JPEG, PNG, WebP, GIF or AVIF image.')
 if(!file.size||file.size>32*1024**2)throw Error('Use an image up to 32 MB.')
 return ext
}
export function appendOCR(body,text){
 const plain=text.trim().replaceAll('[[','［［')
 return plain?body+(body?'\n\n':'')+plain:body
}
export function photoTitle(subject,find){
 const base=(subject||'').replace(/[\[\]]/g,'').replace(/\s+/g,' ').trim().slice(0,160)
 if(!base||/^(unknown|unidentified|none|n\/a|unclear|not applicable)$/i.test(base))return ''
 let title=base
 for(let n=2;find(title);n++){
  const suffix=' ('+n+')'
  title=base.slice(0,160-suffix.length)+suffix
 }
 return title
}
export function mountNotebook(tab,api,read){
 let pendingPhoto,ocrController,drag,disposeImage,editor,mediaView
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
  editor?.destroy();editor=null
  mediaView?.close();mediaView=null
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
  if(/\.pdf$/i.test(file)){
   await writing.catch(()=>{})
   const result=await api.openPDF(file)
   if(result?.error)status.textContent=result.error
   return
  }
  picker(file)
  dialog.classList.add('nbPreview')
  const notice=add(options,'small','Loading preview…')
  try{
   await inline(file,options)
   if(options.childElementCount>1){notice.remove();return}
   const text=await api.preview(file)
   notice.remove()
   add(options,'pre',text||'No preview available. Export a copy to open it in another app.').tabIndex=0
  }catch{notice.textContent='Preview unavailable. Export a copy from Files to open it in another app.'}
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
    makeDraggable(b,{page:p.id})
    add(b,'strong',p.title)
    add(b,'small',date(p.modified)+'  ·  '+(p.body.replace(/[\[\]#]/g,'').trim()||'No text yet'))
   }
  }
  if(showFiles){
   if(query.value&&results.length)add(list,'h3','Files')
   for(const f of results){
    const b=button(list,'',()=>draft?attach(f.name):showFile(f.name))
    makeDraggable(b,{file:f.name})
    add(b,'strong',f.name)
    add(b,'small',(draft?'＋ Attach  ·  ':'')+date(f.modified)+(f.content?'  ·  Text match':''))
   }
  }
  if(!list.childElementCount)add(list,'p',query.value?'No matches':mode==='Pages'?'No pages yet':mode==='Files'?'No files yet':'No archived pages')
 }
 function singleItem(){return ['page','file'].includes(currentFolder().kind)}
 function welcome(){
  reset()
  const box=add(main,'div','','nbWelcome')
  add(box,'div','PERSONAL WIKI','nbKicker')
  add(box,'h1','Your field notes')
  add(box,'p','Keep records, notes and media together. Link pages by typing [[Page name]] anywhere in a note.')
  if(!singleItem())button(box,'Create a page',()=>edit(),'primary')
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
  button(main,/\.pdf$/i.test(name)?'Open PDF & annotate ↗':'Preview',()=>preview(name),'primary')
  button(main,'Rename',()=>renameAttachment(name))
  button(main,'Export unencrypted copy…',()=>run(()=>api.exportFile(name)))
  organize(main,{file:name})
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
  if(el.tagName==='IMG'){
   if(where===options){
    const disconnect=imageViewer(where,el)
    disposeImage=()=>{
     disconnect()
     URL.revokeObjectURL(url)
     urls=urls.filter(u=>u!==url)
    }
   }else el.onclick=()=>preview(name)
  }
 }
 function backlinks(items,label='Linked from'){
  if(!items.length)return
  add(main,'h3',label)
  for(const p of items)button(main,p.title,()=>open(p))
 }
 function linkId(p,label){
  return p.targets?.find(t=>t.label===fold(label))?.id||find(label)?.id
 }
 async function follow(id){
  if(!available())return
  let location
  await run(async()=>{
   await writing.catch(()=>{})
   location=await api.folder({action:'locate',page:id})
  })
  if(!location)return
  const folder=security.folders.find(f=>f.id===location.id)
  if(!folder){status.textContent='Linked page unavailable.';return}
  navigate(folder,id)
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
  organize(top,{page:p.id})
  button(top,'Edit',()=>edit(p),'primary')
  add(main,'h1',p.title)
  const text=add(main,'div','','nbBody')
  mediaView=noteMedia(p,api,preview)
  renderNote(text,p.body,mediaView,label=>{
   const id=linkId(p,label),target=pages.find(x=>x.id===id)
   const b=button(null,target&&find(label)===target?target.title:label,()=>target?open(target):id?follow(id):edit(null,label),id?'':'missing')
   b.title=id?'Open linked page':'Create linked page'
   return b
  })
  for(const ref of p.references||[])button(main,ref.title+' ↗',()=>read(ref.doc,ref.para).catch(()=>{status.textContent='Reference unavailable.'}))
  if(p.files.length)add(main,'h3','Attachments')
  for(const name of p.files){
   const row=add(main,'div','','nbFile')
   button(row,name+' ↗',()=>preview(name))
   button(row,'Rename',()=>renameAttachment(name))
   offerOCR(row,name)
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
  backlinks(pages.filter(x=>x.id!==p.id&&[...x.body.matchAll(links)].some(m=>linkId(x,m[1])===p.id)))
 }
 function save(page){
  return run(async()=>{
   status.textContent=page.pendingSources?.length?'Downloading source and saving…':'Saving…'
   const fields=main.querySelectorAll('input,textarea')
   fields.forEach(f=>f.readOnly=true)
   editor?.lock(true)
   const result=await api.save(page).finally(()=>{
    editor?.lock(false)
    fields.forEach(f=>f.readOnly=false)
   })
   if(result.error){status.textContent=result.error;return}
   pages=[result.page,...pages.filter(x=>x.id!==result.page.id)]
   dirty=false;draft=null;query.value=''
   for(const name of result.page.files)if(!files.some(f=>f.name===name))files.unshift({name,modified:Date.now()})
   results=files
   status.textContent=''
   busy=false;open(result.page)
  })
 }
 function picker(title){
  options.replaceChildren()
  $('nbHeading').textContent=title
  dialog.showModal()
 }
 function linkPicker(){
  picker('Link a page')
  const panel=add(options,'div','','nbFolderForm')
  const select=add(panel,'select')
  select.setAttribute('aria-label','Look in folder')
  for(const f of security.folders){
   if(f.id===security.id||security.id!=='legacy'&&!['file','legacy'].includes(f.kind))
    add(select,'option',(f.protected?'🔒 ':'')+f.label).value=f.id
  }
  select.value=security.id
  const area=add(panel,'div')
  function show(items,privateTarget){
   area.replaceChildren()
   const input=add(area,'input')
   input.placeholder='Link label or page name';input.maxLength=160
   const hint=add(area,'small','The label is visible to anyone who can read this page.')
   function link(page){
    const label=input.value.trim()||(!privateTarget&&page?.title)
    if(!label||/[\[\]]/.test(label)){hint.textContent='Enter a link label without square brackets.';input.focus();return}
    const id=linkId(draft,label)
    if(page&&id&&id!==page.id){hint.textContent='This label already links to another page. Choose a different label.';return}
    if(page&&!id)draft.targets=[...(draft.targets||[]),{label:fold(label),id:page.id}]
    dialog.close();insertLink(label)
   }
   if(select.value===security.id)button(area,'Insert link',()=>link(),'primary')
   if(privateTarget)input.placeholder='Enter a public label, e.g. Private note'
   for(const page of items)if(page.id!==draft.id)button(area,page.title,()=>link(page))
   if(!items.length)add(area,'p','No pages here yet.')
   input.focus()
  }
  select.onchange=()=>{
   area.replaceChildren()
   if(select.value===security.id)return show(pages,false)
   const folder=security.folders.find(f=>f.id===select.value)
   const message=add(area,'p')
   const pass=add(area,'input')
   pass.hidden=!folder.protected;pass.type='password';pass.placeholder='Folder or item password'
   const load=()=>run(async()=>{
    await writing.catch(()=>{})
    const result=await api.folder({action:'targets',id:folder.id,password:pass.value})
    pass.value=''
    if(!panel.isConnected||select.value!==folder.id)return
    if(result.error){message.textContent=result.error;return}
    show(result.pages,folder.protected)
   })
   if(folder.protected){button(area,'Unlock to choose a page',load);pass.focus()}
   else load()
  }
  select.onchange()
 }
 function insertLink(title){editor.link(title)}
 function attach(name){
  if(!draft.files.includes(name)){draft.files.push(name);dirty=true;editor?.attachmentsChanged()}
  attachments()
 }
 function attachments(){
  const wrap=$('nbAttached')
  wrap.replaceChildren()
  for(const item of draft.pendingSources||[]){
   const row=add(wrap,'div','','nbRow')
   add(row,'small',item.title+(item.pdf?' · PDF':' · Page text')+' · downloads on save')
   button(row,'Remove',()=>{draft.pendingSources=draft.pendingSources.filter(x=>x!==item);dirty=true;attachments()})
  }
  for(const name of draft.files){
   const row=add(wrap,'div','','nbRow')
   button(row,name,()=>preview(name))
   if(isPicture(name))button(row,'Embed',()=>editor.embed(name))
   button(row,'Rename',()=>renameAttachment(name))
   offerOCR(row,name)
   button(row,'Remove',()=>{
    dirty=true
    draft.files=draft.files.filter(n=>n!==name)
    editor.attachmentsChanged()
    attachments()
   })
  }
 }
 function edit(p=null,title='',attached=[]){
  if(!loaded||!leave())return
  if(!p&&singleItem()){status.textContent='Select a folder to create a new page.';return}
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
  button(tools,'Link page',linkPicker)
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
  mediaView=noteMedia(draft,api,preview)
  editor=markdownEditor(main,body,mediaView,()=>{
   picker('Markdown help')
   guide(add(options,'div','','nbGuide'))
  },message=>{status.textContent=message},importImages)
  add(main,'small','Drop images into the note or paste at the cursor. Use Embed for existing attachments.')
  add(main,'div').id='nbAttached'
  attachments()
  if(title||p)editor.focus();else name.focus()
 }
 function importImages(images){
  if(busy||!draft)return
  run(async()=>{
   main.inert=true
   status.textContent='Attaching images…'
   const added=[]
   let error=''
   try{
    await writing.catch(()=>{})
    for(const file of images){
     try{
      const ext=imageFormat(file)
      const bitmap=await createImageBitmap(file).catch(()=>{throw Error('Cannot open this image.')})
      bitmap.close()
      const name=await api.addImage({name:file.name,ext,bytes:new Uint8Array(await file.arrayBuffer())})
      draft.files.push(name)
      dirty=true
      mediaView.remember(name,file)
      added.push(name)
      files.unshift({name,modified:Date.now()})
     }catch(e){error=e.message}
    }
   }finally{main.inert=false}
   if(added.length){
    results=files;sidebar();attachments()
    for(const name of added)editor.embed(name)
   }
   const skipped=images.length-added.length
   if(skipped)status.textContent=skipped+(skipped===1?' image':' images')+' skipped. '+error
   else if(status.textContent==='Attaching images…')status.textContent=''
  })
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
  add(options,'p','Enter an HTTPS page or file link. Download saves readable web page text with the source URL or the original file up to 2 GB. Only save files you trust and have permission to copy.')
  const bar=add(options,'progress')
  bar.hidden=true
  bar.setAttribute('aria-label','Download progress')
  const mb=n=>(n/1000000).toFixed(2)+' MB'
  function update({received,total}){
   if(total){
    bar.max=total;bar.value=received
    feedback.textContent=received===total?'Saving '+mb(total)+'…':Math.floor(received*100/total)+'% · '+mb(received)+' of '+mb(total)
   }else feedback.textContent='Downloaded '+mb(received)
  }
  const feedback=add(options,'p')
  feedback.setAttribute('role','status')
  const download=button(options,draft?'Download and attach':'Download',()=>run(async()=>{
   const raw=input.value.trim()
   if(!raw||!input.validity.valid||!/^https:\/\//i.test(raw)){
    feedback.textContent='Enter a public link beginning with https://'
    input.focus();return
   }
   input.readOnly=true;download.disabled=true
   bar.removeAttribute('value');bar.hidden=false
   feedback.textContent='Connecting…'
   try{
    await writing.catch(()=>{})
    const name=await api.download(raw,update)
    if(draft)attach(name)
    files=[{name,modified:Date.now()},...files];results=files;query.value=''
    if(!draft)mode='Files'
    sidebar()
    dialog.close()
    status.textContent=draft?'Attached '+name+'. Save the page to keep the attachment.':'Saved '+name+' in Files.'
    if(draft)$('nbAttached').lastElementChild?.scrollIntoView({block:'nearest'})
   }catch{
    bar.hidden=true
    feedback.textContent='Download failed. Check the link, connection and free space. For a PDF, use a direct link that returns a PDF file.'
    input.readOnly=false;download.disabled=false;input.focus()
   }
  }),'primary')
  input.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();download.click()}}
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
 function renameAttachment(name){
  if(busy)return
  picker('Rename attachment')
  const input=add(options,'input')
  input.value=name
  input.setAttribute('aria-label','Filename')
  const suffix=name.lastIndexOf('.')>0?name.slice(name.lastIndexOf('.')):''
  add(options,'p','Renaming updates all pages using this file immediately, including embedded images. Keep the file extension.')
  const message=add(options,'small')
  message.setAttribute('role','alert')
  const submit=button(options,'Rename',async()=>{
   if(busy)return
   const next=input.value.trim().normalize('NFC')
   if(!next||next===name){input.focus();return}
   if(suffix&&!next.toLowerCase().endsWith(suffix.toLowerCase())){
    message.textContent='Keep the '+suffix+' extension.'
    return
   }
   input.readOnly=submit.disabled=true
   message.textContent='Updating references…'
   // Persist first so the transaction also updates the latest unsaved draft.
   const saved=persist()
   await run(async()=>{
    await saved
    const result=await api.rename(name,next)
    if(result.error){message.textContent=result.error;return}
    if(draft){
     const wasDirty=dirty
     Object.assign(draft,result.draft)
     editor.replace(draft.body)
     editor.attachmentsChanged()
     dirty=wasDirty
     attachments()
    }
    if(fileView===name)fileView=next
    lastSession=JSON.stringify(snapshot())
    await refresh()
    current=pages.find(p=>p.id===current?.id)
    dialog.close()
    busy=false
    if(!draft){
     if(current)open(current,false)
     else showFile(next)
    }
    status.textContent='Renamed to '+next
   })
   input.readOnly=submit.disabled=false
   if(dialog.open&&status.textContent)message.textContent='Could not rename the file. Check the drive and try again.'
  },'primary')
  input.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();submit.click()}}
  input.focus()
  input.setSelectionRange(0,name.length-suffix.length)
 }
 function offerOCR(row,name){
  if(isPicture(name))button(row,'Read text (OCR)',()=>readAttachment(name))
 }
 async function readAttachment(name){
  if(busy)return
  const page=draft||current
  const controller=ocrController=new AbortController()
  picker('Read text (OCR)')
  dialog.classList.add('nbOCR')
  add(options,'strong',name)
  const message=add(options,'p','Reading text offline…')
  message.setAttribute('role','status')
  const cancel=button(options,'Cancel',()=>dialog.close())
  try{
   const media=await api.media(name)
   if(!dialog.open||controller.signal.aborted)return
   if(!media)throw Error('Choose an image up to 32 MB.')
   const file=new Blob([media.bytes],{type:media.type})
   const preview=add(options,'img')
   preview.alt=name
   preview.src=URL.createObjectURL(file)
   controller.signal.addEventListener('abort',()=>URL.revokeObjectURL(preview.src),{once:true})
   const recognized=await readImageText(file,controller.signal)
   if(!dialog.open||controller.signal.aborted)return
   if(!recognized)throw Error('No readable text found. Try a clearer image.')
   cancel.remove()
   message.textContent='Check the text against the image. You can correct it before adding it to the page.'
   const field=add(options,'textarea')
   field.setAttribute('aria-label','Recognized text')
   field.value=recognized
   field.dir='auto'
   const append=button(options,'Add to page draft',()=>{
    if(page!==(draft||current)||!page.files.includes(name))return
    const value=appendOCR(page.body,field.value)
    if(value.length>500000){message.textContent='Shorten the text to fit this page.';return}
    dialog.close()
    if(!draft)edit(current)
    if(!draft)return
    editor.replace(value)
   },'primary')
   field.oninput=()=>{append.disabled=!field.value.trim()}
   button(options,'Cancel',()=>dialog.close())
  }catch(e){
   if(!controller.signal.aborted)message.textContent=e.message||'Could not read this image.'
  }
 }
 function chooseDestination(){
  if(!pendingPhoto||security.locked)return
  const data=pendingPhoto
  pendingPhoto=null
  if(draft){status.textContent='Save or cancel your draft, then choose Save to Personal again.';return}
  if(currentFolder().kind==='file'){status.textContent='Select a folder and try Save to Personal again.';return}
  dialog.classList.add('nbDestination')
  picker('Save to Personal')
  let saved=false
  dialog.addEventListener('close',()=>{if(!saved)tab(data.shopping?'ftSupplies':data.file?'ask':'tools')},{once:true})
  add(options,'p',currentFolder().label+(security.protected?' · Password protected':' · Unencrypted'))
  const panel=add(options,'div','','visionSave')
  if(data.shopping){
   add(panel,'strong','Shopping list')
   const preview=add(panel,'div','','nbBody nbShoppingPreview')
   renderNote(preview,noteSource(data.answer))
  }
  const select=add(add(panel,'label','Destination'),'select')
  select.setAttribute('aria-label','Destination page')
  if(!singleItem())add(select,'option','New page').value=''
  for(const p of pages.filter(p=>singleItem()||!p.archived))add(select,'option',p.title).value=p.id
  const titleLabel=add(panel,'label','Page title')
  const title=add(titleLabel,'input')
  title.placeholder='New page title';title.maxLength=160
  title.value=photoTitle(data.subject,find)
  title.setAttribute('aria-label',title.placeholder)
  const destination=add(panel,'small')
  destination.setAttribute('role','status')
  function check(label){
   const row=add(panel,'label'),box=add(row,'input')
   box.type='checkbox';box.checked=true;row.append(label)
   return box
  }
  const photo=data.file&&check('Original photo, including its metadata')
  const analysis=data.shopping?null:check(data.file?'Analysis':'Original and translation')
  const ocr=data.text&&check('Recognized text')
  const refs=data.sources.length>0&&check('Library links')
  const message=add(panel,'p')
  message.setAttribute('role','alert')
  const actions=add(panel,'div','','nbSaveActions')
  button(actions,'Cancel',()=>dialog.close())
  const confirmSave=button(actions,'Create page',()=>run(async()=>{
   const old=pages.find(p=>p.id===select.value)
   const page=old?{...old}:{title:title.value.trim(),files:[],body:''}
   if(!page.title){message.textContent='Enter a page title.';return}
   const note=[(data.shopping||analysis.checked)&&data.answer,ocr?.checked&&data.text].filter(Boolean).join('\n\n')
   if(!note&&!photo?.checked&&!refs?.checked){message.textContent='Select something to save.';return}
   if(note)page.body=[page.body,noteSource(note)].filter(Boolean).join('\n\n')
   if(refs?.checked)page.references=[...(page.references||[]),...data.sources]
   const controls=dialog.querySelectorAll('button,input,select')
   controls.forEach(el=>el.disabled=true)
   message.textContent='Saving…'
   try{
    const attachment=photo?.checked?{name:data.file.name,ext:data.ext,bytes:new Uint8Array(await data.file.arrayBuffer())}:null
    const result=attachment?await api.savePhoto({page,photo:attachment}):await api.save(page)
    if(result.error){message.textContent=result.error;return}
    saved=true
    dialog.close()
    pages=[result.page,...pages.filter(p=>p.id!==result.page.id)]
    busy=false;open(result.page)
    busy=true
    try{await refresh()}catch{status.textContent='Saved. Reopen Personal to refresh the file list.'}
   }catch{message.textContent='Could not save. Check free space. Your original result is still available.'}
   finally{controls.forEach(el=>el.disabled=false)}
  }),'primary')
  select.onchange=()=>{
   const append=!!select.value
   titleLabel.hidden=append
   title.disabled=append
   confirmSave.textContent=append?'Append to page':'Create page'
   destination.textContent=append?'Add to the end of “'+select.selectedOptions[0].textContent+'”.':'Create a separate page in “'+currentFolder().label+'”.'
  }
  select.onchange()
  select.focus()
 }
 persist.savePhoto=data=>{
  if(busy)return
  $('personal').classList.add('nbPreparingSave')
  tab('personal')
  pendingPhoto=data
  run(async()=>{
   try{await start();chooseDestination()}
   finally{$('personal').classList.remove('nbPreparingSave')}
  })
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
    editor.replace([input.value.trimEnd(),section.replaceAll('[[','［［')].filter(Boolean).join('\n\n'))
   },'primary')
  }),'primary')
 }
 function currentFolder(){return security.folders.find(f=>f.id===security.id)}
 function setSecurity(state){
  security=state
  const select=$('nbFolder')
  select.replaceChildren()
  for(const f of state.folders){
   const selected=f.id===state.id
   const b=button(select,'',()=>navigate(f))
   b.dataset.folder=f.id
   b.setAttribute('aria-pressed',String(selected))
   add(b,'span',f.kind==='page'?'▤':f.kind==='file'?'▧':'▰','nbFolderIcon')
   add(b,'span',f.label)
   if(f.protected)add(b,'small',selected?'Unlocked':'Locked')
   if(f.kind==='folder'&&!selected){
    b.ondragover=e=>{
     if(!drag||busy||draft)return
     e.preventDefault()
     e.dataTransfer.dropEffect='move'
     b.classList.add('nbDrop')
    }
    b.ondragleave=e=>{if(!b.contains(e.relatedTarget))b.classList.remove('nbDrop')}
    b.ondrop=e=>{
     e.preventDefault()
     const selection=drag
     endDrag()
     if(!selection||!available())return
     if(f.protected||security.protected)return folderDialog('move',selection,f.id)
     changeFolder({action:'move',...selection,id:f.id},status)
    }
   }
  }
  select.querySelector('[aria-pressed=true]')?.scrollIntoView({block:'nearest'})
  $('nbAccess').textContent=state.protected?'Unlocked':'Unencrypted'
  $('nbSecurity').hidden=!state.protected
  $('nbProtect').hidden=state.id==='home'||state.id==='legacy'
  $('nbProtect').textContent=state.protected?'Remove password':'Protect '+currentFolder().kind
  const single=['page','file'].includes(currentFolder().kind)
  $('newPage').hidden=single
  $('personalAdd').hidden=single
  $('webImport').hidden=single
 }
 async function start(destination){
  setSecurity(await api.status())
  if(loaded)return
  const state=await api.session()
  await refresh()
  busy=false
  const target=pages.find(p=>p.id===destination?.page)
  if(!state.draft&&target)return open(target,false)
  if(!state.draft&&destination?.file)return showFile(destination.file)
  current=pages.find(p=>p.id===state.page)
  if(state.draft){
   edit(state.draft)
   dirty=!!state.dirty
   if(target)status.textContent='Finish this draft first, then select the linked page.'
  }else if(state.fileView&&files.some(f=>f.name===state.fileView))showFile(state.fileView)
  else if(state.mode==='Files')switchMode('Files')
  else if(!pages.length&&files.length&&currentFolder().kind==='file'){mode='Files';sidebar();showFile(files[0].name)}
  else open(current||pages.find(p=>!p.archived),false)
  history=state.history||[]
  if(state.query){query.value=state.query;$('personalSearch').requestSubmit()}
  $('nbPane').scrollTop=state.scroll||0
 }
 function endDrag(){
  drag=null
  for(const el of $('nbFolder').querySelectorAll('.nbDrop'))el.classList.remove('nbDrop')
 }
 function makeDraggable(b,selection){
  if(security.id==='legacy'||draft)return
  b.draggable=true
  b.title='Drag to a folder to move'
  b.ondragstart=e=>{
   if(!available()){e.preventDefault();return}
   drag=selection
   e.dataTransfer.effectAllowed='move'
   e.dataTransfer.setData('application/x-fieldbook-item','move')
  }
  b.ondragend=endDrag
 }
 function organize(where,selection){
  if(security.id==='legacy')return
  if(!security.protected)button(where,'Protect',()=>folderDialog('protectItem',selection))
  if(security.folders.some(f=>f.kind==='folder'&&f.id!==security.id))
   button(where,'Move',()=>folderDialog('move',selection))
 }
 function available(){
  if(draft)status.textContent='Save or cancel your page edits first.'
  return !draft&&!busy&&loaded
 }
 async function changeFolder(request,message){
  if(request.action!=='lock'&&!available())return
  const saved=persist()
  await run(async()=>{
   await saved
   const state=request.action==='lock'?await api.lock():await api.folder(request)
   if(state.error){message.textContent=state.error;return}
   if(dialog.open)dialog.close()
   reset();list.replaceChildren();options.replaceChildren();$('nbHeading').textContent=''
   pages=[];files=[];results=[];history=[];query.value=''
   current=draft=fileView=null
   dirty=loaded=false;lastSession='';mode='Pages'
   setSecurity(state)
   await start(request)
  })
 }
 function folderDialog(action,selection={},targetId){
  if(!available())return
  const {id,page,file}=selection
  const title={create:'New folder',protectItem:page?'Protect page':'Protect file',open:'Unlock',protect:'Protect folder',move:'Move to folder'}[action]
  picker(title)
  const panel=add(options,'div','','nbFolderForm')
  function field(label,type='text'){
   const row=add(panel,'label',label)
   const input=add(row,'input')
   input.type=type;input.maxLength=type==='password'?256:100
   input.autocomplete='off'
   return input
  }
  const setup=['protect','create','protectItem'].includes(action)
  const name=action==='create'||action==='protectItem'?field(action==='create'?'Folder name':'Public label for this locked item'):null
  if(name)add(panel,'small','This label remains visible when locked. Choose a non-sensitive name.')
  if(action==='protectItem')add(panel,'p','The item and its attached files will move to a separate password-protected entry in the folder menu.')
  let destination,opt
  if(action==='move'){
   destination=add(panel,'select')
   destination.setAttribute('aria-label','Move to folder')
   for(const f of security.folders.filter(f=>f.kind==='folder'&&f.id!==security.id))
    add(destination,'option',(f.protected?'🔒 ':'')+f.label).value=f.id
   if(targetId)destination.value=targetId
   if(page)add(panel,'p','Attached files move with this page.')
  }
  if(action==='create'){
   opt=add(panel,'label')
   const check=add(opt,'input');check.type='checkbox'
   opt.append(' Protect with a password');opt=check
  }
  const pass=field(setup?'Password · at least 12 characters':'Password','password')
  const repeat=setup?field('Confirm password','password'):null
  const info=add(panel,'p')
  const message=add(panel,'p')
  message.setAttribute('role','alert')
  function update(){
   const target=security.folders.find(f=>f.id===(destination?.value||id))
   const needs=setup?(!opt||opt.checked):target?.protected
   pass.parentElement.hidden=!needs
   if(repeat)repeat.parentElement.hidden=!needs
   info.textContent=needs?(setup?'There is no password recovery.':'Enter the password for '+target.label+'.'):
    'Items in this folder are saved without encryption.'
  }
  if(opt)opt.onchange=update
  if(destination)destination.onchange=update
  update()
  const submit=button(panel,title,async()=>{
   if(busy)return
   if(name&&!name.value.trim()){message.textContent='Choose a name.';return}
   const password=pass.parentElement.hidden?undefined:pass.value
   if(password!==undefined&&(password.length<12||repeat&&password!==repeat.value)){
    message.textContent=repeat?'Use at least 12 characters and match both entries.':'Enter a password of at least 12 characters.';return
   }
   if(destination&&security.protected&&!password&&!confirm('Move this item and its attachments into an unencrypted folder?'))return
   pass.value='';if(repeat)repeat.value=''
   message.textContent='Working…'
   submit.disabled=true
   try{await changeFolder({action,...selection,id:destination?.value||id,label:name?.value,password},message)}
   finally{submit.disabled=false}
  },'primary')
  panel.onkeydown=e=>{if(e.key==='Enter'&&e.target.tagName==='INPUT'){e.preventDefault();submit.click()}}
  ;(name||destination||pass).focus()
 }
 function navigate(folder,page){
  if(!available()||folder.id===security.id)return
  if(folder.protected)folderDialog('open',{id:folder.id,page})
  else changeFolder({action:'open',id:folder.id,page},status)
 }
 $('nbCreateFolder').onclick=()=>folderDialog('create')
 $('nbProtect').onclick=()=>{
  if(!available())return
  if(!security.protected)return folderDialog('protect')
  if(confirm('Remove password protection and store this item or folder in readable form?'))changeFolder({action:'unprotect'},status)
 }
 $('nbSecurity').onclick=()=>changeFolder({action:'lock'},status)
 dialog.addEventListener('close',()=>{
  dialog.classList.remove('nbOCR','nbPreview','nbDestination')
  dialog.style.removeProperty('width')
  dialog.style.removeProperty('height')
  disposeImage?.();disposeImage=null
  ocrController?.abort();ocrController=null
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
  if(!$('personal').hidden&&draft&&!dialog.open&&(e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==='s'){
   e.preventDefault();save(draft)
  }
 })
 window.addEventListener('beforeunload',e=>{
  if(busy||dirty&&lastSession!==JSON.stringify(snapshot())){e.preventDefault();e.returnValue=false}
 })
 return persist
}
