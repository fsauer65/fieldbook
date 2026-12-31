import {listen} from './read-aloud.js'
export function target(raw,path){
 if(!raw)return
 try{
  const base='https://archive.invalid/'
  const url=new URL(raw,base+path.split('/').map(encodeURIComponent).join('/'))
  let key=decodeURIComponent(url.pathname.slice(1))
  if(url.origin!==base.slice(0,-1)){
   if(url.hostname!=='en.wikipedia.org'||!key.startsWith('wiki/'))return
   key=key.slice(5)
  }
  if(!key||url.search||key.startsWith('_res_/')||key.startsWith('_mw_/'))return
  return {path:key,fragment:decodeURIComponent(url.hash.slice(1))}
 }catch{return}
}
function make(tag,text){
 const e=document.createElement(tag)
 if(text)e.textContent=text
 return e
}
// The sandboxed document owns its CSS, fonts, MathML and layout. Only the
// surrounding reader handles navigation and maintains the reading history.
async function content(reader,d,open,status){
 const frame=make('iframe')
 frame.className='wikiText'
 frame.title=d.title
 frame.hidden=true
 frame.setAttribute('sandbox','allow-same-origin')
 const loaded=new Promise(resolve=>frame.onload=resolve)
 frame.src=d.url
 reader.append(frame)
 await loaded
 const doc=frame.contentDocument
 if(!doc?.body||doc.contentType!=='text/html'){frame.remove();throw Error('Missing article')}
 const anchors=new Map(Array.from(doc.querySelectorAll('[id]'),el=>[el.id,el]))
 for(const el of doc.querySelectorAll('a[name]'))anchors.set(el.name,el)
 const headings=[...doc.querySelectorAll('h2,h3,h4')]
 function follow(e){
  const link=e.target.closest('a,area')
  if(!link)return
  e.preventDefault()
  const href=link.getAttribute('href')||link.getAttributeNS('http://www.w3.org/1999/xlink','href')
  const dest=target(href,d.doc[1])
  if(!dest){status.textContent='External link unavailable offline.';return}
  if(dest.path.startsWith('_assets_/')){
   const img=link.querySelector('img')
   if(img)img.scrollIntoView({block:'center'})
   return
  }
  open([d.doc[0],dest.path],dest.fragment)
 }
 doc.addEventListener('click',follow,true)
 doc.addEventListener('auxclick',follow,true)
 // Some archives set min-height:100vh plus a footer. Measuring against the
 // previous frame height would grow those articles on every resize.
 let pending,width
 function measure(){
  if(!frame.isConnected)return
  width=frame.clientWidth
  const y=window.scrollY
  frame.height=300
  frame.height=Math.max(doc.body.scrollHeight,doc.documentElement.scrollHeight)
  window.scrollTo(0,y)
 }
 function schedule(){
  cancelAnimationFrame(pending)
  pending=requestAnimationFrame(measure)
 }
 const observer=new ResizeObserver(()=>{if(width!==frame.clientWidth)schedule()})
 return {frame,anchors,headings,show(){
  frame.hidden=false
  measure()
  observer.observe(frame)
  doc.addEventListener('load',schedule,true)
  doc.addEventListener('toggle',schedule,true)
  doc.fonts.ready.then(schedule)
 },dispose(){observer.disconnect();cancelAnimationFrame(pending);frame.remove()}}
}
function icon(path){
 const svg=document.createElementNS('http://www.w3.org/2000/svg','svg')
 const line=document.createElementNS(svg.namespaceURI,'path')
 svg.setAttribute('viewBox','0 0 24 24')
 svg.setAttribute('aria-hidden','true')
 line.setAttribute('d',path)
 svg.append(line)
 return svg
}
function historyButton(label,path){
 const button=make('button')
 button.title=label
 button.setAttribute('aria-label',label)
 button.append(icon(path))
 return button
}
export function encyclopedia(api,tab,record=()=>{},translate){
 const reader=document.getElementById('reader')
 let stack=[],index=-1,origin,serial=0,view
 function stop(){
  serial++
  view?.dispose()
  if(reader.classList.contains('wiki')){
   reader.classList.remove('wiki')
   reader.replaceChildren()
   reader.hidden=true
  }
  view=null;stack=[];index=-1
 }
 function close(){
  stop();tab(origin.page);window.scrollTo(0,origin.y)
 }
 function remember(){
  if(index>=0)stack[index].y=window.scrollY
 }
 function position(entry){
  if(entry.y!==undefined){window.scrollTo(0,entry.y);return}
  const anchor=view.anchors.get(entry.fragment)
  if(anchor){anchor.scrollIntoView();window.scrollBy(0,-80)}
  else window.scrollTo(0,0)
 }
 async function go(entry,at){
  remember()
  const request=++serial
  const same=view&&entry.id[0]===view.doc[0]&&entry.id[1]===view.doc[1]
  if(view)view.status.textContent='Opening…'
  else{
   reader.hidden=false;reader.className='wiki'
   const cancel=make('button','Close')
   cancel.onclick=close
   reader.replaceChildren(cancel,make('p','Opening offline article…'))
  }
  try{
   if(!same){
    const d=await api('wiki',{id:entry.id,para:entry.para})
    if(request!==serial)return

    const bar=make('nav'),back=historyButton('Back','M15 5l-7 7 7 7'),next=historyButton('Forward','M9 5l7 7-7 7'),exit=make('button')
    const contents=make('select'),status=make('small')
    const page=await content(reader,d,(id,fragment)=>go({id,fragment}),status)
    if(request!==serial){page.dispose();return}
    const {frame,anchors,headings}=page
    status.setAttribute('role','status')
    bar.className='wikiBar'
    back.onclick=()=>index?go(stack[index-1],index-1):close()
    next.onclick=()=>go(stack[index+1],index+1)
    exit.onclick=close
    contents.setAttribute('aria-label','Article contents')
    contents.add(new Option('Contents…',''))
    contents.add(new Option('Top of article','top'))
    headings.forEach((h,i)=>contents.add(new Option((h.localName==='h2'?'':'　')+h.textContent.trim(),i)))
    contents.onchange=()=>{
     const key=contents.value
     if(key==='top')window.scrollTo(0,0)
     else if(key){headings[Number(key)].scrollIntoView();window.scrollBy(0,-80)}
     contents.value=''
    }
    bar.setAttribute('aria-label','Article navigation')
    const jump=make('label')
    jump.append(icon('M4 6h.5M4 12h.5M4 18h.5M9 6h11M9 12h11M9 18h11'),make('span','Contents'),icon('M6 9l6 6 6-6'),contents)
    const ask=origin.page==='ask'
    exit.title=ask?'Return to Ask':'Return to Library'
    exit.setAttribute('aria-label',exit.title)
    exit.append(icon(ask?'M5 4h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H9l-6 4V6a2 2 0 0 1 2-2Z':'M3 4h4v16H3zM9 4h4v16H9zM15 5l4-1 3 15-4 1z'),make('span',ask?'Ask':'Library'))
    const name=d.doc[0]
    const book=name.startsWith('wikipedia_en_medicine')?'WikiMed':name.startsWith('wikipedia_')?'Wikipedia':
     name.startsWith('ifixit_')?'iFixit':name.includes('.stackexchange.')?name.split('.')[0]+' · Stack Exchange':name.split('_')[0]
    const source=make('small',book+' · Offline · '+d.doc[0].replace(/.*_(\d{4}-\d\d)\.zim$/,'$1'))
    const identity=make('div')
    identity.title=d.title
    identity.append(make('strong',d.title),source)
    bar.append(back,next,identity,jump,exit,status)
    const article=frame.contentDocument.body
    listen(bar,()=>article.innerText,{root:article})
    if(translate){
     const selection=make('button','Translate selection')
     selection.onmousedown=e=>e.preventDefault()
     selection.onclick=()=>{
      const text=frame.contentWindow.getSelection().toString().trim()
      if(text)translate(text)
      else status.textContent='Select an article passage first.'
     }
     bar.append(selection)
    }
    const nodes=[bar]
    if(d.passage){
     const excerpt=make('details')
     excerpt.append(make('summary','Matching passage'),make('blockquote',d.passage))
     listen(excerpt,d.passage)
     nodes.push(excerpt)
    }
    view?.dispose()
    for(const node of [...reader.children])if(node!==frame)node.remove()
    reader.prepend(...nodes)
    page.show()
    view={anchors,doc:d.doc,status,next,back,dispose:page.dispose}
    entry.id=d.doc
   }
   if(at===undefined){stack.splice(index+1);stack.push(entry);index++}
   else index=at
   view.next.disabled=index===stack.length-1
   view.back.disabled=false
   view.status.textContent=entry.fragment&&!view.anchors.has(entry.fragment)?'Section unavailable. Showing article.':''
   position(entry)
   record({kind:'Reading',title:reader.querySelector('nav strong')?.textContent||entry.id[1],doc:entry.id,para:entry.para})
  }catch{
   if(request!==serial)return
   if(view)view.status.textContent='That article is unavailable offline.'
   else reader.lastChild.textContent='This article could not be opened. Check the archive drive.'
  }
 }
 function start(id,para){
  stop()
  origin={page:document.querySelector('[data-tab].on').dataset.tab,y:window.scrollY}
  tab('library')
  return go({id,para})
 }
 function snapshot(){
  if(index<0)return null
  remember()
  return {stack,index,origin}
 }
 async function restore(state){
  if(!state?.stack?.[state.index])return
  stop()
  stack=state.stack;origin=state.origin
  tab('library')
  await go(stack[state.index],state.index)
 }
 return {start,stop,snapshot,restore}
}
