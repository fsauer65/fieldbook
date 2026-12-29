import {
 Schema,DOMSerializer,schema as base,defaultMarkdownParser as common,
 defaultMarkdownSerializer as writer,MarkdownParser,MarkdownSerializer,
 EditorState,EditorView,Selection,history,undo,redo,keymap,baseKeymap,
 toggleMark,setBlockType,wrapIn,lift,chainCommands,exitCode,
 wrapInList,splitListItem,liftListItem,sinkListItem
} from './vendor/prosemirror.js'

// HTML stays literal. No Markdown URL is ever assigned to an image or link.
const nodes=base.spec.nodes
 .update('heading',{...base.nodes.heading.spec,content:'inline*'})
 .update('image',{...base.nodes.image.spec,toDOM:n=>['span',{class:'nbPicture'},n.attrs.alt||'Image']})
 .addToEnd('page',{inline:true,group:'inline',atom:true,attrs:{title:{}},
  toDOM:n=>['span',{class:'nbPageLink'},n.attrs.title]})
const marks=base.spec.marks.update('link',{...base.marks.link.spec,
 toDOM:m=>['span',{class:'nbWebLink',title:m.attrs.href},0]})
const schema=new Schema({nodes,marks})
const n=schema.nodes,m=schema.marks
common.tokenizer.inline.ruler.before('link','fieldbook',(state,silent)=>{
 if(!state.src.startsWith('[[',state.pos))return false
 const match=/^\[\[([^\[\]\n]{1,160})\]\]/.exec(state.src.slice(state.pos,state.pos+164))
 if(!match)return false
 if(!silent)state.push('page','',0).content=match[1]
 state.pos+=match[0].length
 return true
})
const parser=new MarkdownParser(schema,common.tokenizer,{
 ...common.tokens,softbreak:{node:'hard_break'},page:{node:'page',getAttrs:t=>({title:t.content})},
 image:{node:'image',getAttrs:t=>({src:t.attrGet('src'),title:t.attrGet('title'),alt:t.content})}
})
const serializer=new MarkdownSerializer({...writer.nodes,
 // Preserve page references typed or pasted directly into the visual editor.
 text(s,node){
  if(s.inAutolink)return writer.nodes.text(s,node)
  let start=0
  for(const match of node.text.matchAll(/\[\[([^\[\]\n]{1,160})\]\]/g)){
   s.text(node.text.slice(start,match.index))
   s.write(match[0])
   start=match.index+match[0].length
  }
  s.text(node.text.slice(start))
 },
 page:(s,node)=>s.write('[['+node.attrs.title+']]')
},writer.marks)
export const parseNote=text=>parser.parse(text)
export const writeNote=doc=>serializer.serialize(doc)
export const isPicture=name=>/\.(png|jpe?g|gif|webp|avif)$/i.test(name)
export function imageSource(name){
 return 'attachment:'+encodeURIComponent(name).replaceAll('(','%28').replaceAll(')','%29')
}
export function attachmentName(src,files){
 if(!src.startsWith('attachment:'))return
 try{
  const name=decodeURIComponent(src.slice(11))
  if(isPicture(name)&&files.includes(name))return name
 }catch{}
}

// Keep source formatting when possible. Verify replacements against the parsed
// images so code samples, unrelated links and plain text are never renamed.
export function renameImages(body,oldName,newName){
 if(!isPicture(oldName)||!body.includes('attachment:'))return body
 const doc=parseNote(body),src=imageSource(newName)
 let changed=false
 const tree=doc.toJSON()
 function visit(node){
  if(node.type==='image'&&attachmentName(node.attrs.src,[oldName])){
   node.attrs={...node.attrs,src}
   changed=true
  }
  node.content?.forEach(visit)
 }
 visit(tree)
 if(!changed)return body
 const expected=schema.nodeFromJSON(tree)
 const candidate=body.replace(/attachment:[^\s)>]+/g,match=>attachmentName(match,[oldName])?src:match)
 if(parseNote(candidate).eq(expected))return candidate
 // Handles reference-style Markdown, escaped parentheses and code examples.
 const serialized=writeNote(expected)
 if(!parseNote(serialized).eq(expected))throw Error('Cannot safely update this image reference.')
 return serialized
}

function tag(parent,type,text,cls){
 const el=document.createElement(type)
 if(cls)el.className=cls
 if(text)el.textContent=text
 parent?.append(el)
 return el
}
function button(parent,label,title,click){
 const b=tag(parent,'button',label)
 b.type='button'
 b.title=title
 b.setAttribute('aria-label',title)
 b.onclick=click
 return b
}

// The cache belongs only to this note. Ignore late media responses after lock.
export function noteMedia(page,api,preview){
 const cache=new Map()
 let closed=false
 async function load(name){
  try{
   const file=await api.media(name)
   if(!closed&&file?.type.startsWith('image/'))return URL.createObjectURL(new Blob([file.bytes],{type:file.type}))
  }catch{}
 }
 function image(node,editable=false){
  const {src,alt}=node.attrs
  const name=attachmentName(src,page.files)
  const el=tag(null,'span',null,'nbPicture')
  if(!name){el.textContent='[Image unavailable · '+(alt||'Attach the image to this page')+']';return el}
  const img=tag(el,'img')
  img.alt=alt||name
  img.title=name
  img.draggable=false
  if(!editable){
   el.tabIndex=0
   el.setAttribute('role','button')
   el.setAttribute('aria-label','View '+name)
   el.onclick=()=>preview(name)
   el.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();preview(name)}}
  }
  if(!cache.has(name))cache.set(name,load(name))
  cache.get(name).then(url=>{
   if(closed)return
   if(url)img.src=url
   else el.textContent='[Image unavailable · '+name+']'
  })
  return el
 }
 return {image,remember(name,file){
  if(!closed&&!cache.has(name))cache.set(name,Promise.resolve(URL.createObjectURL(file)))
 },close(){
  closed=true
  for(const item of cache.values())item.then(url=>{if(url)URL.revokeObjectURL(url)})
  cache.clear()
 }}
}
// Imported text must not create links to private pages.
export const noteSource=text=>text.replaceAll('[[','［［')

export function renderNote(root,body,media,pageLink){
 const dom=DOMSerializer.fromSchema(schema)
 const safe=media&&pageLink?new DOMSerializer({...dom.nodes,image:node=>media.image(node),page:node=>pageLink(node.attrs.title)},dom.marks):dom
 try{root.append(safe.serializeFragment(parseNote(body).content))}
 catch{tag(root,'pre',body)}
}

export function guide(root){
 tag(root,'p','Use WYSIWYG to format selected text, or type Markdown in Source. Both tabs edit the same page.')
 for(const [label,sample] of [
  ['Headings','# Heading\n## Subheading\n### Smaller heading'],
  ['Bold and italic','**bold** and *italic*'],
  ['Bullets','- First item\n- Second item'],
  ['Numbered list','1. First step\n2. Next step'],
  ['Quotation','> Quoted text'],
  ['Inline code and code block','`inline code`\n\n```\ncode block\n```'],
  ['Divider','---'],['Link to a Personal page','[[Page name]]'],
  ['Image attached to this page','![Caption](attachment:photo.jpg)']
 ]){
  tag(root,'strong',label)
  tag(root,'pre',sample)
 }
 tag(root,'p','Drop an image into either editor or paste it at the cursor. You can also attach a file, then choose Embed beside the image to insert it at the cursor. This handles spaces in filenames. Select an inline image and press Delete to remove it without detaching the file.')
 tag(root,'p','In WYSIWYG use Ctrl or ⌘ with B for bold, I for italic, Z to undo or S to save. Shift + Enter adds a line break. Remote images and raw HTML are disabled.')
}

// Textareas have no DOM text nodes for pointer hit testing. Mirror their
// wrapping and scroll offset just for the duration of a drop.
function sourceOffset(body,x,y){
 const rect=body.getBoundingClientRect(),style=getComputedStyle(body)
 const mirror=tag(document.body,'div')
 try{
  for(const prop of ['font','lineHeight','letterSpacing','wordSpacing','whiteSpace','overflowWrap','wordBreak','tabSize','direction','textAlign','padding']){
   mirror.style[prop]=style[prop]
  }
  Object.assign(mirror.style,{position:'fixed',left:rect.left+body.clientLeft+'px',top:rect.top+body.clientTop+'px',
   width:body.clientWidth+'px',height:body.clientHeight+'px',boxSizing:'border-box',opacity:'0',overflow:'hidden',zIndex:'2147483647'})
  mirror.textContent=body.value+'\u200b'
  mirror.scrollTop=body.scrollTop
  mirror.scrollLeft=body.scrollLeft
  const range=document.caretRangeFromPoint(x,y)
  if(range?.startContainer===mirror.firstChild)return Math.min(range.startOffset,body.value.length)
  return y<rect.top+rect.height/2?0:body.value.length
 }finally{mirror.remove()}
}

export function markdownEditor(root,body,media,help,warn,importImages){
 const bar=tag(root,'div',null,'nbEditBar')
 const tabs=tag(bar,'div',null,'nbTabs')
 const visual=button(tabs,'WYSIWYG','WYSIWYG',()=>switchTo(true))
 const source=button(tabs,'Source','Source',()=>switchTo(false))
 button(bar,'Markdown help','Markdown help',help)
 const panel=tag(root,'div',null,'nbEditor')
 const tools=tag(panel,'div',null,'nbFormat')
 const rich=tag(panel,'div',null,'nbRich nbBody')
 panel.append(body)
 let view,rendered,locked=false
 const active=[]
 const plugins=[history(),keymap({
  'Mod-b':toggleMark(m.strong),'Mod-i':toggleMark(m.em),'Mod-`':toggleMark(m.code),
  'Mod-z':undo,'Mod-y':redo,'Shift-Mod-z':redo,Enter:splitListItem(n.list_item),
  Tab:sinkListItem(n.list_item),'Shift-Tab':liftListItem(n.list_item),
  'Shift-Enter':chainCommands(exitCode,(state,dispatch)=>{
   dispatch(state.tr.replaceSelectionWith(n.hard_break.create()).scrollIntoView())
   return true
  })
 }),keymap(baseKeymap)]
 function update(){
  const {selection,storedMarks}=view.state
  for(const [b,mark] of active){
   const on=selection.empty?mark.isInSet(storedMarks||selection.$from.marks()):view.state.doc.rangeHasMark(selection.from,selection.to,mark)
   b.setAttribute('aria-pressed',String(!!on))
  }
 }
 function send(value){
  rendered=body.value=value
  body.dispatchEvent(new Event('input',{bubbles:true}))
 }
 function refresh(){
  const state=EditorState.create({doc:parseNote(body.value),plugins})
  if(view)view.updateState(state)
  else view=new EditorView(rich,{
   state,attributes:{role:'textbox','aria-label':'Formatted page text','aria-multiline':'true'},
   nodeViews:{image:node=>({dom:media.image(node,true),ignoreMutation:()=>true})},
   editable:()=>!locked,
   handlePaste(v,event){
    const text=event.clipboardData?.getData('text/plain')
    if(text)v.dispatch(v.state.tr.insertText(text).scrollIntoView())
    return true
   },
   handleDrop:()=>true,
   dispatchTransaction(tr){
    const next=view.state.apply(tr)
    if(tr.docChanged){
     const value=writeNote(next.doc)
     if(value.length>body.maxLength){warn('This change exceeds the 500,000 character limit.');return}
     send(value)
    }
    view.updateState(next)
    update()
   }
  })
  rendered=body.value
  update()
 }
 function switchTo(formatted,focus=true){
  if(formatted&&rendered!==body.value){
   try{refresh()}catch{formatted=false;warn('This page could not be formatted. Use Source to edit it.')}
  }
  body.hidden=formatted
  tools.hidden=rich.hidden=!formatted
  visual.setAttribute('aria-pressed',String(formatted))
  source.setAttribute('aria-pressed',String(!formatted))
  if(focus)(formatted?view:body).focus()
 }
 function tool(label,title,command,mark){
  const b=button(tools,label,title,()=>{
   if(!locked){command(view.state,view.dispatch,view);view.focus()}
  })
  b.onmousedown=e=>e.preventDefault()
  if(mark)active.push([b,mark])
 }
 tool('¶','Paragraph',setBlockType(n.paragraph))
 for(const level of [1,2,3])tool('H'+level,'Heading '+level,setBlockType(n.heading,{level}))
 tool('B','Bold',toggleMark(m.strong),m.strong)
 tool('I','Italic',toggleMark(m.em),m.em)
 tool('</>','Inline code',toggleMark(m.code),m.code)
 function wrap(type){
  return (state,dispatch)=>{
   const pos=state.selection.$from
   for(let d=pos.depth;d>0;d--){
    if(pos.node(d).type===type)return (type===n.blockquote?lift:liftListItem(n.list_item))(state,dispatch)
   }
   return (type===n.blockquote?wrapIn(type):wrapInList(type))(state,dispatch)
  }
 }
 tool('• List','Bulleted list',wrap(n.bullet_list))
 tool('1. List','Numbered list',wrap(n.ordered_list))
 tool('❝','Block quote',wrap(n.blockquote))
 tool('↶','Undo',undo)
 tool('↷','Redo',redo)
 function insert(node,syntax){
  if(!body.hidden){
   if(body.value.length-body.selectionEnd+body.selectionStart+syntax.length>body.maxLength){
    warn('This change exceeds the 500,000 character limit.')
    return
   }
   body.setRangeText(syntax,body.selectionStart,body.selectionEnd,'end')
   body.dispatchEvent(new Event('input'))
   body.focus()
  }else{
   if(view.state.selection.$from.parent.type===n.code_block){warn('Choose a position outside the code block first.');return}
   view.dispatch(view.state.tr.replaceSelectionWith(node,false).scrollIntoView())
   view.focus()
  }
 }
 function transfer(event){
  const drop=event.type==='drop'
  const data=drop?event.dataTransfer:event.clipboardData
  if(!data)return
  const files=Array.from(data.files)
  if(!files.length)return
  event.preventDefault()
  event.stopPropagation()
  if(locked)return
  const images=files.filter(f=>f.type.startsWith('image/')||isPicture(f.name))
  if(!images.length){warn('Use Attach file for non-image files.');return}
  if(body.hidden){
   if(drop){
    const hit=view.posAtCoords({left:event.clientX,top:event.clientY})
    if(!hit){warn('Drop the image on the page text.');return}
    view.dispatch(view.state.tr.setSelection(Selection.near(view.state.doc.resolve(hit.pos))))
   }
   if(view.state.selection.$from.parent.type===n.code_block){
    warn('Choose a position outside the code block first.')
    return
   }
  }else if(drop){
   const pos=sourceOffset(body,event.clientX,event.clientY)
   body.setSelectionRange(pos,pos)
  }
  importImages(images)
 }
 for(const area of [rich,body]){
  // Capture before ProseMirror handles HTML and plain-text clipboard content.
  for(const type of ['drop','paste'])area.addEventListener(type,transfer,true)
  area.addEventListener('dragover',event=>{
   if(!event.dataTransfer.types.includes('Files'))return
   event.preventDefault()
   event.dataTransfer.dropEffect='copy'
   area.classList.add('nbImageDrop')
  })
  for(const type of ['dragleave','drop'])area.addEventListener(type,()=>area.classList.remove('nbImageDrop'),true)
 }
 switchTo(true,false)
 return {
  focus(){(body.hidden?view:body).focus()},
  link(title){insert(n.page.create({title}),'[['+title+']]')},
  embed(name){
   const src=imageSource(name)
   insert(n.image.create({src,alt:'Image'}),'![Image]('+src+')')
  },
  replace(value){
   if(value.length>body.maxLength){warn('This change exceeds the 500,000 character limit.');return}
   send(value)
   if(!body.hidden)rendered=undefined
   if(body.hidden){refresh();view.dispatch(view.state.tr.setSelection(Selection.atEnd(view.state.doc)).scrollIntoView());view.focus()}
   else{body.focus();body.setSelectionRange(value.length,value.length);body.scrollTop=body.scrollHeight}
  },
  lock(value){locked=value;view?.setProps({editable:()=>!locked});panel.inert=value;bar.inert=value},
  attachmentsChanged(){
   if(!view)return
   if(!body.hidden){view.destroy();view=null;rendered=undefined;return}
   const state=view.state
   view.destroy()
   view=null
   refresh()
   view.updateState(state)
   update()
  },
  destroy(){view?.destroy()}
 }
}
