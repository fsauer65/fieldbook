// Positions are relative to the viewport center. Keep the image point under
// the pointer fixed when zooming, including while a pinch midpoint moves.
export function transform(view,frame,from,to,factor){
 const scale=Math.max(1,Math.min(16,view.scale*factor))
 const axis=(key,size)=>{
  const limit=Math.max(0,(frame.image[size]*scale-frame[size])/2)
  if(!limit)return 0
  const next=to[key]+(view[key]-from[key])*scale/view.scale
  return Math.min(limit,Math.max(-limit,next))
 }
 return {scale,x:axis('x','width'),y:axis('y','height')}
}
export function imageViewer(root,img){
 const tools=document.createElement('div'),stage=document.createElement('div')
 tools.className='imageControls'
 stage.className='imageStage'
 stage.tabIndex=0
 stage.setAttribute('aria-label','Image preview. Use plus or minus to zoom, arrow keys to pan, and zero to fit.')
 root.append(tools,stage)
 stage.append(img)
 img.draggable=false
 const center={x:0,y:0},points=new Map()
 let view={...center,scale:1},frame,tap,start
 function control(label,title,action){
  const b=document.createElement('button')
  b.type='button';b.textContent=label;b.title=title;b.setAttribute('aria-label',title)
  b.onclick=action;tools.append(b)
  return b
 }
 const minus=control('−','Zoom out',()=>zoom(1/1.5))
 const level=document.createElement('output')
 tools.append(level)
 const plus=control('+','Zoom in',()=>zoom(1.5))
 control('Fit','Fit image',()=>zoom(1/view.scale))
 function draw(from=center,to=center,factor=1){
  if(!frame)return
  view=transform(view,frame,from,to,factor)
  img.style.transform='translate('+view.x+'px,'+view.y+'px) translate(-50%,-50%) scale('+view.scale+')'
  stage.classList.toggle('zoomed',view.scale>1)
  level.value=Math.round(view.scale*100)+'%'
  minus.disabled=view.scale<=1
  plus.disabled=view.scale>=16
 }
 function fit(){
  const width=stage.clientWidth,height=stage.clientHeight
  if(!width||!height||!img.naturalWidth)return
  const ratio=Math.min(width/img.naturalWidth,height/img.naturalHeight,1)
  const image={width:img.naturalWidth*ratio,height:img.naturalHeight*ratio}
  frame={width,height,image}
  img.style.width=image.width+'px'
  img.style.height=image.height+'px'
  draw()
 }
 function zoom(factor,point=center){draw(point,point,factor)}
 function toggle(point){zoom(view.scale>1?1/view.scale:2.5,point)}
 function position(event){
  const rect=stage.getBoundingClientRect()
  return {x:event.clientX-rect.left-rect.width/2,y:event.clientY-rect.top-rect.height/2}
 }
 function distance(a,b){return Math.hypot(a.x-b.x,a.y-b.y)}
 function gesture(){
  const [a,b]=points.values()
  return b?{x:(a.x+b.x)/2,y:(a.y+b.y)/2,d:distance(a,b)}:a
 }
 stage.onpointerdown=e=>{
  if(e.button!==0||points.size===2)return
  stage.setPointerCapture(e.pointerId)
  points.set(e.pointerId,position(e))
  start=points.size===1?position(e):null
  if(!start)tap=null
 }
 stage.onpointermove=e=>{
  if(!points.has(e.pointerId))return
  const prev=gesture(),point=position(e)
  if(start&&distance(start,point)>6)start=null
  points.set(e.pointerId,point)
  const next=gesture()
  draw(prev,next,prev.d&&next.d?next.d/prev.d:1)
 }
 stage.onpointerup=e=>{
  points.delete(e.pointerId)
  if(e.pointerType==='touch'&&start){
   if(tap&&e.timeStamp-tap.time<350&&distance(tap,start)<28){toggle(start);tap=null}
   else tap={...start,time:e.timeStamp}
  }
  start=null
 }
 stage.onlostpointercapture=stage.onpointercancel=e=>{points.delete(e.pointerId)}
 stage.ondblclick=e=>{if(!e.sourceCapabilities?.firesTouchEvents)toggle(position(e))}
 stage.addEventListener('wheel',e=>{
  e.preventDefault()
  const delta=e.deltaY*(e.deltaMode?16:1)
  if(!e.ctrlKey&&e.deltaX&&view.scale>1)draw(center,{x:-e.deltaX,y:-delta})
  else zoom(Math.exp(-delta*(e.ctrlKey ? .012 : .002)),position(e))
 },{passive:false})
 stage.onkeydown=e=>{
  const arrows={ArrowLeft:[48,0],ArrowRight:[-48,0],ArrowUp:[0,48],ArrowDown:[0,-48]}
  if(e.key in arrows){
   const [x,y]=arrows[e.key];draw(center,{x,y})
  }else if(e.key==='+'||e.key==='=')zoom(1.5)
  else if(e.key==='-')zoom(1/1.5)
  else if(e.key==='0')zoom(1/view.scale)
  else return
  e.preventDefault()
 }
 const observer=new ResizeObserver(fit)
 observer.observe(stage)
 img.onload=fit
 fit()
 stage.focus()
 return ()=>observer.disconnect()
}
