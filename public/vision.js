const $=id=>document.getElementById(id)
const types={'image/jpeg':'jpg','image/png':'png','image/webp':'webp'}
function add(parent,tag,text='',cls=''){
 const el=document.createElement(tag)
 el.textContent=text;el.className=cls;parent.append(el)
 return el
}
function button(parent,title,fn,cls=''){
 const b=add(parent,'button',title,cls)
 b.type='button';b.onclick=fn
 return b
}
function input(parent,hint,max=350){
 const el=add(parent,'input')
 el.placeholder=hint;el.setAttribute('aria-label',hint);el.maxLength=max;el.autocomplete='off'
 return el
}
export async function normalize(file){
 if(!Object.hasOwn(types,file.type)||file.size>32*1024**2)throw Error('Choose a JPEG, PNG or WebP up to 32 MB.')
 const bitmap=await createImageBitmap(file,{imageOrientation:'from-image'}).catch(()=>null)
 if(!bitmap)throw Error('Cannot open that image. Try a different file.')
 try{
  const {width,height}=bitmap,ratio=Math.min(1,1536/Math.max(width,height))
  if(Math.max(width,height)<96)throw Error('This photo is too small to read reliably. Choose a larger image.')
  if(width*height>64000000||Math.max(width/height,height/width)>32)throw Error('Crop the image to a smaller area.')
  const canvas=document.createElement('canvas')
  canvas.width=Math.round(width*ratio);canvas.height=Math.round(height*ratio)
  const ctx=canvas.getContext('2d')
  ctx.fillStyle='white';ctx.fillRect(0,0,canvas.width,canvas.height)
  ctx.drawImage(bitmap,0,0,canvas.width,canvas.height)
  return canvas.toDataURL('image/jpeg',.91).split(',')[1]
 }finally{bitmap.close()}
}
async function analyze(image,q,signal,detailed,personal){
 const res=await fetch('/vision',{method:'POST',headers:{'Content-Type':'application/json'},signal,body:JSON.stringify({image,q,detailed,personal})})
 const data=await res.json()
 if(!res.ok)throw Error(data.error)
 return data
}

// The reader returns a relative asset name only. Never load an external image.
export function localReference(url,raw,archive,origin=location.origin){
 if(!raw)return
 const src=new URL(raw,new URL(url,origin))
 if(src.origin===origin&&src.pathname.startsWith('/zim/'+encodeURIComponent(archive)+'/'))return src.href
}
export function exactReference(hits,q){
 const fold=s=>s.trim().toLowerCase().replaceAll('_',' ')
 return hits.find(h=>Array.isArray(h.doc)&&h.doc[0].endsWith('.zim')&&fold(h.title)===fold(q))
}

export function sourceIntent(q){
 if(/\b(offline|local only|don't|do not|no internet|without internet)\b/i.test(q))return ''
 if(!/\b(search|look up|find|attach|download|fetch|get|online|web)\b/i.test(q))return ''
 if(/\bmanuals?\b/i.test(q)&&!/\b(guides?|info|information|pages?)\b/i.test(q))return 'manual'
 if(/\b(guides?|tutorials?|instructions?)\b/i.test(q))return 'guide'
 return /\b(search|look up|web|online|internet|articles?|sources?|info|information|resources?|references?|documentation|specs|specifications)\b/i.test(q)?'info':''
}
export function rankSources(topic,kind,items){
 const terms=s=>s.toLowerCase().match(/[\p{L}\p{N}]+/gu)||[]
 const words=terms(topic),unique=new Map()
 for(const item of items){
  const title=terms([item.title,item.snippet,item.url&&new URL(item.url).pathname].filter(Boolean).join(' '))
  const matches=words.filter(w=>title.includes(w))
  if(!matches.length||words.some(w=>/\d/.test(w)&&!title.includes(w)))continue
  if(item.local&&matches.length<words.length/2)continue
  const type=kind==='manual'?/manual/i:kind==='guide'?/guide|tutorial|repair/i:/./
  const brand=words[0]
  const pdf=item.url?!item.web:/\.pdf$/i.test(item.local)
  const exact=!!item.url&&pdf&&kind==='manual'&&words.length>=2&&brand.length>=3&&words.some(w=>/\d/.test(w))&&
   new URL(item.url).hostname.split('.').at(-2)===brand&&
   words.every(w=>terms(item.title).includes(w))&&/manual/i.test(item.title)
  const score=(pdf&&kind==='manual'?1000:0)+matches.length*10+(type.test(item.title)?5:0)+(exact?3:0)+(item.local?2:0)
  unique.set(item.url||item.local,{...item,exact,score})
 }
 return [...unique.values()].sort((a,b)=>b.score-a.score)
}
function sourcePicker(root,topic,kind,lookup,local,saveButton,text){
 const box=add(root,'div','','visionSources')
 add(box,'strong','Web search')
 const row=add(box,'div','','visionRow')
 const query=input(row,'Product or topic',100)
 query.value=topic
 const go=button(row,'Search web',search)
 if(text)button(row,'Use recognized text',()=>{
  const selection=text.value.slice(text.selectionStart,text.selectionEnd)
  query.value=(selection||text.value).replace(/\s+/g,' ').trim().slice(0,100)
  query.oninput();query.focus()
 })
 const summary=add(box,'small')
 const list=add(box,'div')
 summary.textContent='Review the search terms before sending them to Firecrawl.'
 let selected,serial=0
 function option(label,item,checked){
  const line=add(list,'label','','nbChoice')
  const radio=add(line,'input')
  radio.type='radio';radio.name='photoSource';radio.checked=checked
  line.append(label)
  if(item?.snippet)add(line,'small',item.snippet)
  if(checked)selected=item
  radio.onchange=()=>{selected=item}
 }
 async function search(){
  const current=++serial
  const topic=query.value.trim()
  selected=null;list.replaceChildren()
  if(!topic){summary.textContent='Enter the subject or model to search.';return}
  go.textContent='Search again';go.disabled=true;saveButton.disabled=true
  summary.textContent='Searching the web and this folder…'
  const response=await lookup({topic,kind}).catch(()=>({unavailable:true,results:[]}))
  if(current!==serial||!box.isConnected)return
  go.disabled=false;saveButton.disabled=false
  const matches=rankSources(topic,kind,[...local,...response.results])
  const auto=matches.length===1&&matches[0].exact&&/\d/.test(topic)&&kind==='manual'
  const status=response.limited?'Web search limit reached. Try later. ':response.unavailable?'Web search unavailable. ':response.invalid?'Check the search terms. ':''
  summary.textContent=status+(!matches.length&&status?'':auto?'One matching PDF. Review before saving.':matches.length?kind==='manual'?'PDF files are listed first. Web pages save as text only.':'Ranked by match. Choose one or skip.':'No matching sources. Try a shorter name or use From URL in the editor.')
  matches.slice(0,8).forEach((item,index)=>{
   const source=item.local?'This folder':new URL(item.url).hostname+' · '+(item.web?'Web page · text only':'PDF file')
   option((index+1)+'. '+item.title+' · '+source,item,auto)
  })
  if(matches.length)option('Skip source',null,!auto)
 }
 query.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();search()}}
 query.oninput=()=>{serial++;list.replaceChildren();selected=null;go.disabled=false;saveButton.disabled=false;summary.textContent='Search again to update the matches.'}
 if(kind&&topic)search()
 return ()=>selected
}

export function photoSession(root,file,{close,save,api,read,question='',privatePage=false,original=false,lookup,local=[]}){
 root.replaceChildren()
 const card=add(root,'article','','visionCard')
 const top=add(card,'div','','visionRow')
 add(top,'strong',privatePage?'Analyze image':'Ask about a photo')
 button(top,privatePage?'Discard':'Remove photo',close)
 const compare=add(card,'div','','visionCompare')
 const figure=add(compare,'figure'),img=add(figure,'img')
 img.alt='Selected photo'
 add(figure,'figcaption','Your photo')
 const line=add(card,'div','','visionRow')
 const task=input(line,privatePage?'What should I add? For example, extract the model and capacity.':'Optional question or instructions')
 task.value=question
 const submit=button(line,'Analyze',()=>run(),'primary')
 const quick=add(card,'div','','visionRow')
 button(quick,'Identify',()=>run(true)).title='Analyze with Detailed'
 for(const [label,hint] of [['Read text','Transcribe the visible text exactly. Mark uncertain characters.'],['Troubleshoot','What visible faults can you see? What information would help confirm them?']])
  button(quick,label,()=>run(false,hint))
 if(privatePage)add(card,'small','Detailed runs offline. Requests for online sources send the identified topic to Firecrawl for web search. Add “offline” to keep the request local.')
 const note=add(card,'p','Preparing photo…')
 note.setAttribute('role','status')
 const cancel=button(card,'Cancel',()=>controller?.abort())
 cancel.hidden=true
 const output=add(card,'div')
 submit.disabled=true;quick.hidden=true
 let image,url,controller,disposed=false,previous='',comparison,version=0
 function show(result){
  output.replaceChildren()
  let draft,includeText,includePhoto
  if(privatePage){
   add(output,'h3','Review what goes in your note')
   draft=add(output,'textarea')
   draft.setAttribute('aria-label','Answer to add to the note')
   draft.rows=5;draft.value=result.answer
  }else{
   add(output,'h3','Possible identification and observations')
   add(output,'p',result.answer,'visionAnswer')
  }
  add(output,'small','AI can misidentify objects and species. A photo cannot establish whether something is safe to eat, handle or operate.')
  let text
  if(result.text){
   add(output,'h3','Recognized text')
   add(output,'small','Compare numbers and labels with your photo. Correct mistakes here before saving.')
   text=add(output,'textarea')
   text.setAttribute('aria-label','Correct recognized text')
   text.value=result.text;text.rows=Math.min(8,result.text.split('\n').length+1)
  }
  if(privatePage){
   function choice(label,checked){
    const row=add(output,'label','','nbChoice')
    const box=add(row,'input')
    box.type='checkbox';box.checked=checked
    row.append(label)
    return box
   }
   if(text)includeText=choice('Include recognized text',result.readText)
   if(original)includePhoto=choice('Attach original photo with metadata when I save',true)
  }
  const actions=add(output,'div','','visionRow')
  const refs=add(output,'div')
  let sources=[]
  let chosen
  const saveButton=save&&button(actions,privatePage?'Add to page draft':'Save to Personal',()=>save({
   file,subject:result.search,source:chosen?.(),ext:types[file.type],answer:draft?.value??result.answer,
   text:privatePage&&!includeText?.checked?'':text?.value||'',sources,attachOriginal:includePhoto?.checked
  }),'primary')
  if(privatePage){
   actions.before(refs)
   chosen=sourcePicker(refs,result.search,result.kind,lookup,local,saveButton,text)
  }
  if(!privatePage){
   const terms=input(actions,'Library search terms',100)
   if(text)button(actions,'Use text',()=>{terms.value=text.value.trim().slice(0,100);terms.focus()})
   terms.value=result.search
   button(actions,'Search Library',search)
   terms.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();search()}}
   async function search(){
    const q=terms.value.trim()
    if(!q)return terms.focus()
    const current=++version
    comparison?.remove();sources=[]
    refs.textContent='Searching offline…'
    try{
     const {hits}=await api('search',{q})
     if(current!==version)return
     const exact=exactReference(hits,q)
     const refData=await api('vision-reference',exact?{id:exact.doc}:{q}).catch(()=>null)
     const hit=refData&&(exact||{doc:refData.doc,title:refData.title,para:0})
     if(hit)hits.unshift(hit)
     if(current!==version)return
     refs.textContent=hits.length?'Related passages · Check the original source':'No close matches. Try fewer words.'
     const seen=new Set()
     for(const h of hits){
      if(seen.has(h.title))continue
      seen.add(h.title);sources.push({title:h.title,doc:h.doc,para:h.para})
      button(refs,h.title+' ↗',()=>read(h.doc,h.para))
      if(h.body)add(refs,'p',h.body)
      if(seen.size===3)break
     }
     if(!hit)return
     const src=localReference(refData.url,refData.src,hit.doc[0])
     if(!src||current!==version)return
     const ref=comparison=add(compare,'figure')
     const photo=add(ref,'img')
     photo.alt=hit.title;photo.onerror=()=>ref.remove();photo.src=src
     button(ref,hit.title+' ↗',()=>read(hit.doc,hit.para))
     add(ref,'figcaption','Reference · '+hit.doc[0].split('_')[0]+' · Comparison only')
    }catch{if(current===version)refs.textContent='Library unavailable. Try again.'}
   }
   if(result.search)search()
  }
 }
 async function run(detailed=false,hint){
  if(!image||controller||disposed)return
  const q=hint&&privatePage?[hint,task.value.trim()].filter(Boolean).join(' '):hint||task.value.trim()
  const kind=privatePage&&sourceIntent(q)
  detailed=privatePage||detailed
  controller=new AbortController()
  cancel.hidden=false;submit.disabled=true;task.disabled=true
  quick.hidden=true
  note.textContent=detailed?'Analyzing with Detailed…':'Analyzing on this computer…'
  try{
   const request=kind?'Identify the subject in ANSWER and summarize visible identifying features. In TEXT transcribe the visible label exactly for the note. In SEARCH give only brand and product name with model number, or a specific subject for non-products. Exclude serial numbers and personal information. The application independently handles the following source request. Do not discuss availability or search results. Request: '+q:
    q&&previous&&!privatePage&&!detailed?'Previous observation: '+previous.slice(0,850)+'\nFollow-up: '+q:q
   const result=await analyze(image,request,controller.signal,detailed,privatePage)
   if(disposed)return
   version++;comparison?.remove()
   previous=result.answer
   note.textContent=result.tier+(kind?' · Photo analyzed locally':' · Offline')+(result.fallback?' · Preferred model unavailable. Used an available tier.':'')
   if(privatePage)submit.textContent='Analyze again'
   else{task.value='';task.placeholder='Ask a follow-up';submit.textContent='Ask AI'}
   show({...result,kind,readText:/\b(ocr|transcribe|read (?:the )?text|extract (?:the )?text)\b/i.test(q)})
   if(privatePage)output.scrollIntoView({block:'nearest'})
  }catch(e){note.textContent=controller.signal.aborted?'Analysis canceled.':e.message}
  finally{cancel.hidden=true;controller=null;submit.disabled=false;task.disabled=false;quick.hidden=false}
 }
 task.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();run()}}
 normalize(file).then(data=>{
  if(disposed)return
  submit.disabled=false;quick.hidden=false
  image=data;url=URL.createObjectURL(file);img.src=url
  note.textContent='Ready · Runs offline. Leave the question blank for automatic analysis.'
  task.focus()
 }).catch(e=>{note.textContent=e.message;submit.disabled=true;quick.hidden=true})
 return ()=>{disposed=true;version++;controller?.abort();if(url)URL.revokeObjectURL(url);root.replaceChildren()}
}

export function mountVision({api,read,save,begin}){
 const desk=$('photoDesk'),pick=$('photoFile'),ask=$('ask'),mode=$('visionMode')
 const normal=['query','prompts','recent','results']
 $('addPhoto').title='Add a photo, drop an image here or paste from the clipboard'
 $('addPhoto').setAttribute('aria-label','Add photo')
 let dispose
 function close(){
  dispose?.();dispose=null;desk.hidden=true
  for(const id of normal)$(id).hidden=false
  $('addPhoto').focus()
 }
 function open(file){
  if(!file)return
  dispose?.();begin()
  for(const id of normal)$(id).hidden=true
  desk.hidden=false
  dispose=photoSession(desk,file,{api,read,save,close})
 }
 $('addPhoto').onclick=()=>pick.click()
 pick.onchange=()=>{open(pick.files[0]);pick.value=''}
 document.addEventListener('paste',e=>{
  if(ask.hidden)return
  const file=e.clipboardData.files[0]
  if(file){e.preventDefault();open(file)}
 })
 for(const type of ['dragover','drop'])ask.addEventListener(type,e=>{
  if(!e.dataTransfer.types.includes('Files'))return
  e.preventDefault()
  if(type==='drop')open(e.dataTransfer.files[0])
 })
 async function settings(preference){
  mode.disabled=true
  try{
   const v=await api('vision-settings',{preference})
   mode.value=v.preference
   $('visionHint').textContent=v.n?(v.requested!==v.n?'Selected tier unavailable. Using ':'Using ')+(v.n===2?'Fast':'Detailed')+' · Qwen3-VL '+v.n+'B. Automatic chooses based on memory and installed models.':'Vision unavailable. Check the offline models and application version.'
  }catch{$('visionHint').textContent='Could not load or save the vision preference.'}
  finally{mode.disabled=false}
 }
 mode.onchange=()=>settings(mode.value)
 settings()
}
