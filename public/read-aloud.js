// Keep requests short enough to interrupt, and never split a surrogate pair.
export function* speechChunks(text,limit=600){
 if(!Number.isInteger(limit)||limit<2)throw RangeError('Invalid chunk size')
 const rest=String(text).trim()
 let start=0
 while(start<rest.length){
  let end=Math.min(start+limit,rest.length)
  if(end<rest.length){
   const window=rest.slice(start,end+1)
   let cut=0
   for(const match of window.matchAll(/[.!?。！？]["’”]?(?=\s)|\n/gu)){
    if(match.index+match[0].length<=limit)cut=match.index+match[0].length
   }
   if(!cut)cut=window.search(/\s+\S*$/)
   if(cut>0&&cut<=limit)end=start+cut
   if(/[\uD800-\uDBFF]/.test(rest[end-1]))end--
  }
  const part=rest.slice(start,end).trim()
  if(part)yield part
  start=end
  while(start<rest.length&&/\s/.test(rest[start]))start++
 }
}

export function selectedText(root){
 const selection=root?.ownerDocument.getSelection()
 return selection&&root.contains(selection.anchorNode)&&root.contains(selection.focusNode)
  ?selection.toString().trim():''
}

async function send(data){
 const response=await fetch('/speech',{method:'POST',headers:{'Content-Type':'application/json'},
  body:JSON.stringify(data),keepalive:data.action==='stopReading'})
 const result=await response.json()
 if(!response.ok)throw Error(result.error)
 return result
}

let current
export function stopReading(){
 if(!current)return
 const {id,bar,observer,button,label}=current
 current=null
 observer.disconnect()
 if(button)button.textContent=label
 if(button?.classList.contains('selectionListen'))button.remove()
 bar.remove()
 send({action:'stopReading',id}).catch(()=>{})
}

export function listen(parent,source,{root=parent,language='en',label='▶ Listen'}={}){
 const button=document.createElement('button')
 button.type='button'
 button.className='listenButton'
 button.textContent=label
 button.title='Read selected text or the full passage aloud'
 button.onmousedown=e=>e.preventDefault()
 parent.append(button)
 button.onclick=async()=>{
  if(current?.button===button)return stopReading()
  stopReading()
  const scope=typeof root==='function'?root():root
  const selection=selectedText(scope)
  const id=crypto.randomUUID()
  const bar=document.createElement('aside'),status=document.createElement('span'),stop=document.createElement('button')
  bar.className='readingBar'
  status.setAttribute('role','status')
  status.textContent='Preparing audio…'
  stop.type='button'
  stop.textContent='■ Stop'
  stop.onclick=stopReading
  bar.append(status,stop)
  const host=button.closest('dialog')||document.body
  host.append(bar)
  const observer=new MutationObserver(()=>{
   if(!button.isConnected||scope?.isConnected===false||button.closest('[hidden],dialog:not([open]),details:not([open])'))stopReading()
  })
  observer.observe(document.body,{subtree:true,childList:true,attributes:true,attributeFilter:['hidden','open']})
  current={id,bar,observer,button,label}
  button.textContent='■ Stop'
  try{
   const text=selection||(typeof source==='function'?await source():source)
   if(current?.id!==id)return
   if(!text?.trim())throw Error('No readable text here. Try selecting a passage.')
   const chunks=speechChunks(text)
   for(const part of chunks){
    status.textContent=selection?'Reading selection':'Reading aloud'
    const result=await send({action:'read',id,language,text:part})
    if(current?.id!==id)return
    if(result.interrupted)throw Error('Reading interrupted.')
   }
   stopReading()
  }catch(e){
   if(current?.id!==id)return
   status.textContent=e.message
   stop.textContent='Close'
   button.textContent=label
   if(button.classList.contains('selectionListen'))button.remove()
   current.button=null
  }
 }
 return button
}

// A shortcut keeps selections accessible even far below a reader's toolbar.
export function selectionShortcut(){
 let shortcut
 document.addEventListener('selectionchange',()=>{
  if(shortcut&&shortcut!==current?.button)shortcut.remove()
  if(current)return
  const selection=document.getSelection()
  if(!selection?.rangeCount||selection.isCollapsed)return
  const start=selection.anchorNode
  const el=start.nodeType===1?start:start.parentElement
  const scope=el?.closest('#library,#results')
  if(!scope||el.closest('[hidden]')||!scope.contains(selection.focusNode))return
  const text=selection.toString().trim()
  if(!text)return
  const language=el.closest('[lang]')?.lang||'en'
  shortcut=listen(scope,text,{root:el,label:'▶ Listen to selection',language})
  shortcut.classList.add('selectionListen')
 })
}
if(typeof window!=='undefined')window.addEventListener('pagehide',stopReading)
