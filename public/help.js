// Render the user guide from the packaged USER_GUIDE.md. Links stay within Help.
const slug=s=>s.toLowerCase().replace(/[^a-z0-9 -]/g,'').replaceAll(' ','-')
function node(parent,tag,text=''){
 const el=document.createElement(tag)
 el.textContent=text
 parent.append(el)
 return el
}
function inline(parent,text){
 const parts=/\*\*(.+?)\*\*|`([^`]+)`|\[([^\]]+)\]\(([^)]+)\)/g
 let start=0
 for(const m of text.matchAll(parts)){
  parent.append(text.slice(start,m.index))
  if(m[1])inline(node(parent,'strong'),m[1])
  else if(m[2])node(parent,'code',m[2])
  else if(/^#[a-z0-9-]+$/.test(m[4]))node(parent,'a',m[3]).href='#guide-'+m[4].slice(1)
  else parent.append(m[3])
  start=m.index+m[0].length
 }
 parent.append(text.slice(start))
}
export async function loadHelp(){
 const root=document.getElementById('help')
 const guide=document.getElementById('guideText')
 const search=document.getElementById('guideSearch')
 const list=document.getElementById('guideTopics')
 const menu=document.getElementById('guideMenu')
 const response=await fetch('/guide')
 if(!response.ok)throw Error('Missing guide')
 const {text,sizes}=await response.json()
 const topics=[]
 let block,group='',sequence
 guide.replaceChildren()
 for(const line of text.split(/\r?\n/)){
  const heading=line.match(/^(#{1,6}) (.+)$/)
  if(heading){
   const level=heading[1].length,title=heading[2]
   if(level===2)group=title
   block=node(guide,'div')
   block.id='guide-'+slug(title)
   node(block,'h'+level,title)
   topics.push({title,block,group,level})
   sequence=null
   continue
  }
  if(!block||!line)continue
  if(line.startsWith('[Get started]')){
   const links=node(block,'div')
   links.className='guideLinks'
   inline(links,line)
   continue
  }
  const photo=line.match(/^!\[(.*?)\]\(docs\/screenshots\/([\w-]+\.png)\)$/)
  if(photo&&sizes[photo[2]]){
   const image=node(block,'img')
   image.alt=photo[1]
   ;[image.width,image.height]=sizes[photo[2]]
   image.loading='lazy'
   image.src='/guide/'+photo[2]
   sequence=null
   continue
  }
  const kind=line.startsWith('|')?'table':line.startsWith('- ')?'ul':/^\d+\. /.test(line)?'ol':null
  if(!kind){
   sequence=null
   inline(node(block,'p'),line)
  }else{
   if(sequence?.localName!==kind)sequence=node(block,kind)
   if(kind!=='table')inline(node(sequence,'li'),line.replace(/^(-|\d+\.) /,''))
   else if(!/^\| *---/.test(line)){
    const first=!sequence.rows.length,row=node(sequence,'tr')
    for(const cell of line.slice(1,-1).split('|'))inline(node(row,first?'th':'td'),cell.trim())
   }
  }
 }
 // Index once. Include illustration captions, but keep navigation labels out of search.
 for(const t of topics){
  const content=Array.from(t.block.children)
   .filter(el=>el.className!=='guideLinks')
   .map(el=>el.alt||el.textContent)
  t.search=[t.group,...content].join(' ').toLowerCase()
 }
 function jump(id){
  const target=topics.find(t=>t.block.id===id)
  if(!target)return
  menu.open=false
  search.value=''
  filter()
  target.block.scrollIntoView({block:'start'})
  target.block.tabIndex=-1
  target.block.focus({preventScroll:true})
 }
 function filter(){
  const words=search.value.toLowerCase().trim().split(/\s+/)
  list.replaceChildren()
  for(const t of topics){
   t.block.hidden=!words.every(w=>t.search.includes(w))
   if(t.block.hidden)continue
   const button=node(list,'button',t.title)
   button.className=t.level>=3?'subtopic':''
   button.onclick=()=>jump(t.block.id)
  }
  document.getElementById('guideEmpty').hidden=!!list.children.length
 }
 guide.onclick=e=>{
  const link=e.target.closest('a')
  if(link){e.preventDefault();jump(link.hash.slice(1))}
 }
 document.addEventListener('click',e=>{if(!menu.contains(e.target))menu.open=false})
 menu.onkeydown=e=>{
  if(e.key==='Escape'){menu.open=false;menu.querySelector('summary').focus()}
 }
 search.oninput=()=>{menu.open=false;filter();root.scrollIntoView()}
 search.onkeydown=e=>{if(e.key==='Enter')list.firstChild?.click()}
 filter()
}
