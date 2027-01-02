// Existing basemaps store the surveyed height as a suffix on the peak name.
export function peakTitle(title,units){
 if(units!=='imperial')return title
 return title.replace(/ · (-?\d+(?:\.\d+)?) m$/,(_,meters)=>' · '+Math.round(Number(meters)/.3048)+' ft')
}

// Canvas coordinates are linear in longitude and latitude. NASA tiles use the
// same projection. Terrarium heights are sampled in Web Mercator.
export function layers(cx,xy,paint){
 const $=id=>document.getElementById(id)
 let terrainVersion,revision,checkTerrainAt=0
 let generation=0,overlay=null,cache=new Map()
 const mercator=lat=>256*(1-Math.asinh(Math.tan(Math.max(-85,Math.min(85,lat))*Math.PI/180))/Math.PI)
 const maskedTiles=new WeakSet()
 // Bound simultaneous decoding across viewport changes, including stale work.
 function pool(limit){
  let active=0
  const waiting=[]
  return async function run(items,current,visit){
   async function worker(){
    while(current()&&items.length){
     if(active>=limit)await new Promise(resolve=>waiting.push(resolve))
     else active++
     try{
      if(current()&&items.length)await visit(items.pop())
     }finally{
      if(waiting.length)waiting.shift()()
      else active--
     }
    }
   }
   await Promise.all(Array.from({length:Math.min(limit,items.length)},worker))
  }
 }
 const previewPool=pool(5),detailPool=pool(3)
 function priority(w,s,e,n){
  const distance=({i,j,size=1})=>(i+size/2-50*(w+e))**2+(j+size/2-50*(s+n))**2
  return (a,b)=>distance(b)-distance(a)
 }
 async function tile(key){
  if(!cache.has(key)){
   const promise=fetch('/layers/'+key).then(async r=>{
    if(!r.ok)return null
    if(key.endsWith('.bin')){
     const bytes=await r.arrayBuffer()
     return bytes.byteLength===131072?new Int16Array(bytes):null
    }
    const blob=await r.blob()
    const crop=r.headers.get('X-NAIP-Crop')
    const bitmap=crop?await createImageBitmap(blob,...crop.split(',').map(Number),1536,1536):await createImageBitmap(blob)
    if(blob.type==='image/webp')maskedTiles.add(bitmap)
    return bitmap
   }).catch(()=>null)
   if(key.includes('naip/')){
    const keys=[...cache.keys()].filter(k=>k.includes('naip/'))
    if(keys.length>=6)cache.delete(keys[0])
   }
   if(cache.size>=80)cache.delete(cache.keys().next().value)
   cache.set(key,promise)
  }
  const value=cache.get(key)
  cache.delete(key)
  cache.set(key,value)
  return value
 }
 // Cache small images across pans. New downloads update only the missing
 // parts of the viewport and leave the full-resolution zoom path intact.
 const previews=new Map()
 let overview,previewBytes=0,previewID=0,previewFrame
 function schedulePaint(){
  if(!previewFrame)previewFrame=requestAnimationFrame(()=>{previewFrame=0;paint()})
 }
 async function updateOverview(){
  if(!overview)return
  const id=++previewID,view=overview
  const {w,s,e,n,image,done}=view,ctx=image.getContext('2d')
  const X=lon=>Math.round((lon-w)*image.width/(e-w))
  const Y=lat=>Math.round((n-lat)*image.height/(n-s))
  try{
   const files=await (await fetch('/layers/'+view.prefix+'aerial-index')).json()
   const current=()=>id===previewID&&overview===view
   const visible=[]
   for(const file of files){
    const [i,j]=file.split('.')[0].split('_').map(Number),size=file.includes('.2x2.')?2:1
    if(i<e*100&&i+size>w*100&&j<n*100&&j+size>s*100)visible.push({i,j,file,size})
   }
   visible.sort(priority(w,s,e,n))
   const levels=image.width/(e-w)*.01>128?[128,512]:[128]
   for(const level of levels){
    if(!current())return
    const jobs=visible.filter(({file})=>(done.get(file)||0)<level)
    const base=view.prefix+'preview/'+level+'/'
    jobs.sort((a,b)=>Number(previews.has(base+a.file))-Number(previews.has(base+b.file)))
    await previewPool(jobs,current,async({file,i,j,size})=>{
     const cacheKey=base+file
     let bitmap=previews.get(cacheKey)
     if(!bitmap){
      try{
       const response=await fetch('/layers/'+cacheKey)
       if(!response.ok||!current())return
       bitmap=await createImageBitmap(await response.blob())
      }catch{return} // A bad preview must not stop the remaining workers.
      if(id!==previewID||overview!==view){bitmap.close();return}
      while(previews.size>=160||previewBytes+bitmap.width*bitmap.height*4>32*1024*1024){
       if(!previews.size)break
       const oldest=previews.keys().next().value
       const old=previews.get(oldest);previewBytes-=old.width*old.height*4
       old.close();previews.delete(oldest)
      }
      previewBytes+=bitmap.width*bitmap.height*4
      previews.set(cacheKey,bitmap)
     }
     const x=X(i/100),y=Y((j+size)/100)
     ctx.drawImage(bitmap,x,y,Math.max(1,X((i+size)/100)-x),Math.max(1,Y(j/100)-y))
     done.set(file,level)
     schedulePaint()
    })
   }
  }catch{if(overview===view)$('layerInfo').textContent='Aerial previews unavailable. Check the drive.'}
 }
 function setOverview(w,s,e,n,enabled,prefix,width,height,moving){
  if(!enabled){overview=null;return}
  const prev=overview
  if(prev&&prev.prefix===prefix&&prev.w===w&&prev.s===s&&prev.e===e&&prev.n===n&&prev.image.width===width&&prev.image.height===height){
   updateOverview();return
  }
  const image=document.createElement('canvas')
  image.width=width;image.height=height
  const done=new Map()
  // A fullscreen resize changes the geographic footprint even at fixed heading.
  // Carry over the overlap immediately, then fill the newly exposed edges.
  const carried=moving&&prev?.prefix===prefix&&(prev.done.size||prev.carried)&&prev.w<e&&prev.e>w&&prev.s<n&&prev.n>s
  if(carried){
   const sx=width/(e-w),sy=height/(n-s)
   image.getContext('2d').drawImage(prev.image,(prev.w-w)*sx,(n-prev.n)*sy,(prev.e-prev.w)*sx,(prev.n-prev.s)*sy)
   // Repaint at the new resolution on zoom rather than magnifying an old mosaic.
   const sameScale=Math.abs(sx*(prev.e-prev.w)-prev.image.width)<2&&Math.abs(sy*(prev.n-prev.s)-prev.image.height)<2
   if(sameScale)for(const [file,level] of prev.done){
    const [i,j]=file.split('.')[0].split('_').map(Number),size=file.includes('.2x2.')?2:1
    // Clipped edge tiles need reloading. Never mark the exposed half complete.
    if(i>=prev.w*100&&i+size<=prev.e*100&&j>=prev.s*100&&j+size<=prev.n*100&&
       i<e*100&&i+size>w*100&&j<n*100&&j+size>s*100)done.set(file,level)
   }
  }
  overview={w,s,e,n,prefix,image,done,carried}
  updateOverview()
 }
 let buffered
 async function load([w,s,e,n],view,units='metric'){
  const relief=$('relief').checked
  const info=$('layerInfo'),notes=[]
  const viewSpan=(view?.span??(e-w))*1200/cx.canvas.width
  const aerial=$('aerial').checked&&viewSpan<=.04
  const prefix=$('nir').checked?'nir/':''
  // Keep a little extra imagery around a moving map. A rotation does not
  // change street-level detail or cancel an in-flight load of the same area.
  const wide=$('aerial').checked&&!aerial
  // Use the offline satellite base under saved photos as fullscreen exposes new edges.
  const fallback=wide&&view?.fullscreen&&!prefix&&!relief&&viewSpan<=1.6&&
   (overview?.done.size>0||overview?.carried)
  const sat=$('satellite').checked||fallback
  const buffer=view&&$('aerial').checked&&!relief&&(!sat||wide)
  let width=cx.canvas.width,height=cx.canvas.height
  if(buffer){
   const key=[width,height,view.span,prefix,aerial,!!sat].join('/')
   if(buffered?.key===key&&w>=buffered.w&&e<=buffered.e&&s>=buffered.s&&n<=buffered.n)return
   const dx=(e-w)*.12,dy=(n-s)*.12
   w-=dx;e+=dx;s-=dy;n+=dy
   buffered={key,w,s,e,n}
   // Preserve pixel density while bounding the backing store on large displays.
   width*=(e-w)/view.span
   height*=(n-s)/view.latSpan
   const scale=Math.min(1,Math.sqrt(6000000/(width*height)),4096/Math.max(width,height))
   width=Math.ceil(width*scale)
   height=Math.ceil(height*scale)
  }else buffered=null
  const id=++generation
  // Reproject the completed frame while its replacement loads. Match user
  // choices, not zoom-dependent imagery sources, so crossing a zoom threshold
  // during guidance doesn't expose the bare map for a frame.
  const selection=[relief,relief?units:'',$('satellite').checked,$('aerial').checked,prefix].join('/')
  const retain=!!((sat||relief||aerial)&&overlay?.selection===selection&&
   overlay.w<e&&overlay.e>w&&overlay.s<n&&overlay.n>s)
  if(!retain)overlay=null
  const note=prefix?'Near infrared · experimental · brighter means higher reflectance · gaps where unavailable':''
  setOverview(w,s,e,n,wide,prefix,width,height,view)
  // Changing the layer caption while loading resizes the map and triggers
  // another load. Keep the caption in place until the final result arrives.
  info.setAttribute('aria-busy',String(sat||relief||aerial))
  if(!sat&&!relief&&!aerial){info.textContent=note;paint();return}
  const image=document.createElement('canvas')
  image.width=width;image.height=height
  const g=image.getContext('2d')
  const X=lon=>(lon-w)*width/(e-w),Y=lat=>(n-lat)*height/(n-s)
  if(sat){
   const z=Math.min(5,Math.max(0,Math.ceil(Math.log2(160/(e-w)))))
   const count=2**z,step=90/count
   let missing=false
   if(w< -180||e>0||s<0){
    const world=await tile('world.jpg')
    if(world)g.drawImage(world,X(-180),Y(90),X(180)-X(-180),Y(-90)-Y(90))
    else missing=true
   }
   for(let x=Math.max(0,Math.floor((w+180)/step));x<Math.min(2*count,(e+180)/step);x++){
    for(let y=Math.max(0,Math.floor((90-n)/step));y<Math.min(count,(90-s)/step);y++){
     if(id!==generation)return
     const bitmap=await tile([x<count?'A1':'B1',z,y,x%count+'.jpg'].join('/'))
     if(!bitmap){missing=true;continue}
     const left=X(-180+x*step),top=Y(90-y*step)
     g.drawImage(bitmap,left,top,width*step/(e-w)+.5,height*step/(n-s)+.5)
    }
   }
   // Each cell is exactly one degree. Draw the ESA pyramid over NASA so
   // unfinished cells and masked pixels retain the lower-resolution view.
   let used=0,absent=0,masked=false
   if(viewSpan<=1.6){
    const z=[3,6,12,24].find(k=>k*viewSpan>=2.4)||24
    for(let i=Math.floor(w*z);i<Math.ceil(e*z);i++){
     for(let j=Math.floor(s*z);j<Math.ceil(n*z);j++){
      if(id!==generation)return
      const lon=Math.floor(i/z),lat=Math.floor(j/z)
      if(lat<0||lat>=90||lon< -180||lon>=180)continue
      const cell='N'+String(lat).padStart(2,'0')+(lon<0?'W':'E')+String(Math.abs(lon)).padStart(3,'0')
      const key=['sentinel',cell,z,i-lon*z,z-1-(j-lat*z)].join('/')
      const bitmap=await tile(key)
      if(!bitmap){absent++;cache.delete(key);continue}
      if(maskedTiles.has(bitmap))masked=true
      used++
      const left=Math.round(X(i/z)),top=Math.round(Y((j+1)/z))
      g.drawImage(bitmap,left,top,Math.round(X((i+1)/z))-left,Math.round(Y(j/z))-top)
     }
    }
   }
   if(used)notes.push('ESA WorldCover · Sentinel-2 · 2021 median · 10 m source'+(absent||masked?' · partial coverage':''))
   if(!used||absent||masked)notes.push(missing?'Some overview tiles unavailable':'NASA Blue Marble · July 2004 · overview')
  }
  if(aerial){
   let count=0,empty=0
   const jobs=[]
   for(let i=Math.floor(w*100);i<Math.ceil(e*100);i++){
    for(let j=Math.floor(s*100);j<Math.ceil(n*100);j++){
     jobs.push({i,j,key:prefix+'naip/'+i+'_'+j+'.jpg'})
    }
   }
   jobs.sort(priority(w,s,e,n))
   jobs.sort((a,b)=>Number(cache.has(a.key))-Number(cache.has(b.key)))
   await detailPool(jobs,()=>id===generation,async({i,j,key})=>{
    const bitmap=await tile(key)
    if(id!==generation)return
    if(!bitmap){cache.delete(key);empty++;return}
    const x=Math.round(X(i/100)),y=Math.round(Y((j+1)/100))
    g.drawImage(bitmap,x,y,Math.round(X((i+1)/100))-x,Math.round(Y(j/100))-y)
    count++
    // A partially filled photo mosaic has no terrain or contour labels yet.
    if(!retain&&!relief){
     overlay={image,w,s,e,n,aerial,selection}
     schedulePaint()
    }
   })
   if(id!==generation)return
   if(count){
    if(!empty)notes.length=0
    notes.unshift('USDA NAIP · Microsoft Planetary Computer / USGS · saved aerial imagery'+(empty?' · partial coverage':''))
   }
  }
  let contours=[]
  if(relief){
   // Keep the sampled terrain and shading in meters. Trace contours in the
   // display unit so both the minor and bold lines land on round elevations.
   const factor=units==='imperial'?1/.3048:1
   const suffix=units==='imperial'?' ft':' m'
   const elevation=h=>Math.round(h*factor)
   if(!terrainVersion||Date.now()>=checkTerrainAt){
    checkTerrainAt=Date.now()+60000
    terrainVersion=fetch('/layers/terrain.json').then(r=>r.json()).catch(()=>({version:0}))
   }
   const version=await terrainVersion
   if(id!==generation)return
   if(revision!==version.revision){
    for(const key of cache.keys())if(key.startsWith('terrain/'))cache.delete(key)
    revision=version.revision
   }
   const modern=version.version===1
   const level=terrainLevel(e-w,n-s)

   const scale=4**level
   async function readGrid(detailed){
    const X=detailed?lon=>(180+lon)*8192/scale:lon=>(180+lon)*131072/360
    const Y=detailed?lat=>(90-lat)*10240/scale:lat=>256*mercator(lat)
    const left=X(w),dx=(X(e)-left)/600
    const smooth=dx<1||detailed
    const pad=smooth?2:0
    const x0=Math.max(0,Math.floor((left-pad)/256)),x1=Math.floor(Math.min(X(180)-1,X(e)+pad)/256)
    const y0=Math.max(0,Math.floor((Y(n)-pad)/256)),y1=Math.floor(Math.min(Y(-90)-1,Y(s)+pad)/256)
    if((x1-x0+1)*(y1-y0+1)>48)return null
    const grid=new Map(),pending=[],stride=detailed?8192:512
    for(let x=x0;x<=x1;x++)for(let y=y0;y<=y1;y++)pending.push([x,y])
    await detailPool(pending,()=>id===generation,async ([x,y])=>{
     const data=await tile((detailed?'terrain/'+level+'/':'')+x+'-'+y+'.bin')
     if(data)grid.set(x*stride+y,data)
    })
    const sample=terrainSampler(grid,stride)
    return {Y,read(i,y){
     const x=left+(i+.5)*dx
     const h=sample.height(Math.floor(x),Math.floor(y))
     if(h==null)return null
     const blend=smooth?sample.interpolate(x,y):null
     const slope=blend?.slope??sample.gradient(Math.floor(x),Math.floor(y),h)
     return {height:blend?.h??h,value:detailed?(blend?.h??h):h,shade:slope*(detailed?Math.min(16,20/scale):.8)}
    }}
   }
   const primary=await readGrid(modern)
   if(id!==generation)return
   const fallback=modern&&version.partial?await readGrid(false):null
   if(id!==generation)return
   if(!primary)notes.push('Zoom in for elevation')
   else{
    const tint=document.createElement('canvas')
    tint.width=600;tint.height=525
    const ctx=tint.getContext('2d'),pixels=ctx.createImageData(600,525)
    let low=Infinity,high=-Infinity,center,covered=0
    let detailedPixels=0
    const heights=new Float32Array(600*525).fill(NaN)
    for(let j=0;j<525;j++){
     const lat=n-(j+.5)*(n-s)/525,y=primary.Y(lat),oldY=fallback?.Y(lat)
     for(let i=0;i<600;i++){
      const main=primary.read(i,y)
      const cell=main??fallback?.read(i,oldY)
      if(!cell)continue
      if(main&&modern)detailedPixels++
      const shade=Math.max(-65,Math.min(55,cell.shade)),t=Math.max(0,Math.min(1,cell.height/3000))
      heights[j*600+i]=cell.height*factor
      const p=(j*600+i)*4
      pixels.data[p]=92+130*t+shade
      pixels.data[p+1]=161-30*t+shade
      pixels.data[p+2]=131-51*t+shade
      pixels.data[p+3]=sat?145:255
      const value=cell.value
      low=Math.min(low,value);high=Math.max(high,value);covered++
      if(i===300&&j===262)center=value
     }
    }
    ctx.putImageData(pixels,0,0);g.drawImage(tint,0,0,width,height)
    if(covered){
     if(detailedPixels)notes.push('USGS 3DEP · ≈ '+(10*4**level)+' m grid')
     if(modern&&detailedPixels<covered)notes.push('Original terrain outside downloaded coverage')
     const interval=contourInterval(e-w,high-low,factor)
     contours=drawContours(g,heights,width,height,interval).map(([x,y,h])=>({
      point:[n-y/height*(n-s),w+x/width*(e-w)],text:h+suffix
     }))
     notes.push('Contours every '+interval+suffix+' · bold every '+interval*5+suffix)
    }
    notes.push(!covered?'Elevation unavailable here':(center!=null?'Center ≈ '+elevation(center)+suffix+' · ':'')+'View '+elevation(low)+' to '+elevation(high)+suffix+' · green low / brown high'+(covered<600*525?' · partial coverage':''))
   }
  }
  if(id!==generation)return
  overlay={image,w,s,e,n,aerial,selection,contours}
  if(note)notes.unshift(note)
  info.setAttribute('aria-busy','false')
  info.textContent=notes.join(' · ')
  paint()
 }
 function draw(){
  if(overlay)drawImage(overlay)
  if((overview?.done.size||overview?.carried)&&!overlay?.aerial)drawImage(overview)
 }
 function drawLabels(project){
  if(!overlay?.contours?.length)return
  cx.save()
  cx.textAlign='center';cx.textBaseline='middle';cx.font='bold 17px system-ui'
  cx.strokeStyle='#fff6db';cx.lineWidth=4;cx.fillStyle='#48280c'
  const drawn=[]
  for(const {point,text} of overlay.contours){
   const [x,y]=project(point)
   if(x<45||x>cx.canvas.width-45||y<12||y>cx.canvas.height-12)continue
   if(drawn.some(([a,b])=>Math.abs(a-x)<100&&Math.abs(b-y)<30))continue
   drawn.push([x,y])
   cx.strokeText(text,x,y);cx.fillText(text,x,y)
  }
  cx.restore()
 }
 function drawImage({image,w,s,e,n}){
  const [x,y]=xy([n,w]),[u,v]=xy([s,e])
  cx.drawImage(image,x,y,u-x,v-y)
 }
 function invalidateEdges(){
  buffered=null
  previewID++
  for(const [key,bitmap] of previews)if(key.endsWith('.png')){
   previews.delete(key)
   previewBytes-=bitmap.width*bitmap.height*4
   bitmap.close()
  }
  for(const key of cache.keys())if(key.includes('naip/'))cache.delete(key)
  if(overview)for(const key of overview.done.keys())if(key.endsWith('.png'))overview.done.delete(key)
 }
 return {load,draw,drawLabels,updateOverview,invalidateEdges,wide:()=>!!overview&&!overlay?.aerial}
}

// Pick the finest level that fits the viewport and its interpolation halo.
export function terrainLevel(width,height){
 let level=0
 while(level<6&&Math.max(width*8192,height*10240)>1275*4**level)level++
 return level
}

// The legacy Mercator grid is 512 tiles high. The geographic pyramid
// needs a larger stride to prevent adjacent columns aliasing at level 0.
export function terrainSampler(grid,stride=512){
 function height(x,y){
  const h=grid.get((x>>8)*stride+(y>>8))?.[(y&255)*256+(x&255)]
  return h===-32768?undefined:h
 }
 function gradient(x,y,h){
  const west=height(x-1,y)??h,east=height(x+1,y)??h
  const north=height(x,y-1)??h,south=height(x,y+1)??h
  return (west-east+north-south)/2
 }
 function corner(x,y){
  const h=height(x,y)
  return h==null?null:{h,slope:gradient(x,y,h)}
 }
 let col,row,a,b,c,d
 const mix=(u,v,t)=>u+(v-u)*t
 function interpolate(x,y){
  x-=.5;y-=.5
  const i=Math.floor(x),j=Math.floor(y)
  if(i!==col||j!==row){
   col=i;row=j
   a=corner(i,j);b=corner(i+1,j);c=corner(i,j+1);d=corner(i+1,j+1)
  }
  const u=x-i,v=y-j
  // Clamp to available edges. Leave uncovered cells transparent.
  const nearest=v<.5?(u<.5?a:b):(u<.5?c:d)
  if(!nearest)return null
  const nw=a??nearest,ne=b??nearest,sw=c??nearest,se=d??nearest
  return {
   h:mix(mix(nw.h,ne.h,u),mix(sw.h,se.h,u),v),
   slope:mix(mix(nw.slope,ne.slope,u),mix(sw.slope,se.slope,u),v)
  }
 }
 return {height,gradient,interpolate}
}


// Use a stable 1/2/5 interval and limit line density in mountainous views.
export function contourInterval(span,range,factor=1){
 const target=Math.max(10,span*60,range/36)*factor
 const scale=10**Math.floor(Math.log10(target))
 return scale*[1,2,5,10].find(n=>n*scale>=target)
}

// March squares at cell centers. Never interpolate across missing tiles.
export function contourSegments(grid,cols,rows,interval,emit){
 if(!(interval>0))return
 for(let j=0;j<rows-1;j++)for(let i=0;i<cols-1;i++){
  const k=j*cols+i,a=grid[k],b=grid[k+1],c=grid[k+cols+1],d=grid[k+cols]
  const low=Math.min(a,b,c,d),high=Math.max(a,b,c,d)
  if(!Number.isFinite(low)||!Number.isFinite(high)||low===high)continue
  for(let h=(Math.floor(low/interval)+1)*interval;h<=high;h+=interval){
   const edges=[]
   if((a<h)!==(b<h))edges.push([i+(h-a)/(b-a),j])
   if((b<h)!==(c<h))edges.push([i+1,j+(h-b)/(c-b)])
   if((d<h)!==(c<h))edges.push([i+(h-d)/(c-d),j+1])
   if((a<h)!==(d<h))edges.push([i,j+(h-a)/(d-a)])
   // The bilinear saddle determines which opposing corners connect.
   if(edges.length===4&&(a-h)*(c-h)<(b-h)*(d-h))edges.push(edges.shift())
   for(let n=0;n<edges.length;n+=2)emit(h,edges[n],edges[n+1])
  }
 }
}

function drawContours(ctx,heights,width,height,interval){
 const paths=[new Path2D(),new Path2D()],labels=[]
 const sx=width/600,sy=height/525
 contourSegments(heights,600,525,interval,(h,[x,y],[u,v])=>{
  const major=h%(5*interval)===0
  const path=paths[Number(major)]
  const a=(x+.5)*sx,b=(y+.5)*sy
  path.moveTo(a,b);path.lineTo((u+.5)*sx,(v+.5)*sy)
  if(major&&a>55&&a<width-55&&b>35&&b<height-35&&labels.length<35&&
     !labels.some(([px,py])=>Math.abs(a-px)<240&&Math.abs(b-py)<130))labels.push([a,b,h])
 })
 ctx.save()
 ctx.lineCap='round'
 for(const [i,path] of paths.entries()){
  ctx.strokeStyle=i?'#48280cdc':'#42250990';ctx.lineWidth=i?2.6:1.25;ctx.stroke(path)
 }
 ctx.restore()
 return labels
}
