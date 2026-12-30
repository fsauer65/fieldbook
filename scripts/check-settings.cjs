// Run with the development Electron executable from the repository root.
const {app,BrowserWindow}=require('electron')
const {spawn}=require('node:child_process')
const {once}=require('node:events')
const path=require('node:path')
const assert=require('node:assert/strict')
app.disableHardwareAcceleration()
app.commandLine.appendSwitch('disable-background-networking')
const core=process.argv[2]?path.resolve(process.argv[2],'Contents/Resources/app/core'):process.cwd()
const fs=require('node:fs')
const trial=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'fieldbook-ui-'))
fs.symlinkSync(path.resolve(process.env.FIELD_ARCHIVES||'runtime/archives','US'),path.join(trial,'US'))
const archives=process.argv[2]?path.join(path.dirname(path.resolve(process.argv[2])),'Archives'):path.resolve(process.env.FIELD_ARCHIVES||'runtime/archives')
for(const item of ['Data','Maps','Satellite','Sentinel'])if(fs.existsSync(path.join(archives,item)))fs.symlinkSync(path.join(archives,item),path.join(trial,item))
if(process.env.FIELD_TEST_AERIAL){
 const dir=path.join(trial,'NAIP')
 fs.mkdirSync(dir)
 if(process.env.FIELD_TEST_GROUP)fs.copyFileSync(process.env.FIELD_TEST_GROUP,path.join(dir,'-11202_3364.2x2.jpg'))
 fs.copyFileSync(process.env.FIELD_TEST_AERIAL,path.join(dir,'-11201_3367.jpg'))
 fs.writeFileSync(path.join(dir,'areas.json'),JSON.stringify([{name:'Offline test',box:[-112.01,33.67,-112,33.68],time:Date.now()}]))
}
const server=spawn(process.argv[2]?path.join(core,'node'):process.env.NODE,['server.js'],{cwd:core,env:{...process.env,PORT:'0',FIELD_ARCHIVES:trial}})
const finish=code=>{server.kill();fs.rmSync(trial,{recursive:true,force:true});app.exit(code)}
setTimeout(()=>finish(2),90000)
async function check(){
 const [url]=await once(server.stdout,'data')
 await app.whenReady()
 const win=new BrowserWindow({show:false,webPreferences:{sandbox:true,contextIsolation:true,backgroundThrottling:false}})
 await win.loadURL(String(url).trim()+'/')
 win.setContentSize(1150,820)
 const result=await win.webContents.executeJavaScript(`(async()=>{
  const el=id=>document.getElementById(id)
  async function waitFor(fn){
   for(let i=0;i<150;i++){if(fn())return;await new Promise(r=>setTimeout(r,100))}
   throw Error('Timed out '+fn.toString())
  }
  await waitFor(()=>el('viaMap'))
  const tab=id=>document.querySelector('[data-tab="'+id+'"]').click()
  const headerStyle=id=>{
   tab(id)
   return JSON.stringify(['header','header strong','header i','nav button.on','nav button:not(.on)'].map(selector=>{
    const style=getComputedStyle(document.querySelector(selector))
    return [style.backgroundColor,style.color,style.font,style.padding,style.borderRadius]
   }))
  }
  if(new Set(['ask','library','atlas'].map(headerStyle)).size!==1)throw Error('Inconsistent main header')
  const headingStyles=['ask','library','personal','settings','atlas'].map(id=>{
   const style=getComputedStyle(el(id).querySelector('h1'))
   return [style.fontSize,style.fontFamily,style.fontWeight,style.letterSpacing].join('/')
  })
  if(new Set(headingStyles).size!==1)throw Error('Tab typography differs '+headingStyles)
  tab('settings')
  await waitFor(()=>el('storesDate').textContent)
  await waitFor(()=>!el('startupStatus').textContent.startsWith('Checking'))
  if(!el('settings').contains(el('autoLaunch'))||!el('autoLaunch').disabled)throw Error('Expected a disabled startup switch in the isolated development archive')
  await waitFor(()=>el('status').textContent!=='Disconnected')
  if(!el('navigationTests').hidden||['sampleTrip','voiceTest','verify'].some(id=>!el('navigationTests').contains(el(id))))throw Error('Navigation tests must start hidden')
  const tests=!document.querySelector('[data-tab="receiver"]')&&['devices','baud','connect','stop','status','fix','voiceTest','sampleTrip','verify'].every(id=>el('settings').contains(el(id)))
  if(el('baud').value!=='9600'||el('locate')||!el('gpsDot'))throw Error('GPS controls unavailable')
  const data=Array.from(document.querySelectorAll('[data-update]')).every(b=>!b.disabled)
  tab('atlas')
  if(el('states')||el('atlas').querySelector('h1').textContent!=='Plan a route')throw Error('Unexpected route heading')
  const originalFetch=window.fetch
  let fix={lat:33.4484,lon:-112.074,time:Date.now()}
  window.fetch=(url,opts)=>url==='/gps'?Promise.resolve(new Response(JSON.stringify({devices:[],port:'',live:!!fix,fix,voice:{}}))):originalFetch(url,opts)
  el('stop').disabled=false;el('stop').click()
  await waitFor(()=>!el('gpsDot').hidden)
  if(el('stops').children.length||el('place0').value)throw Error('GPS changed route')
  enter(1,'33.4484, -112.05')
  await waitFor(()=>!el('go').disabled)
  el('go').click()
  await waitFor(()=>el('directions').children.length>0)
  if(el('place0').value!=='My Location')throw Error('Missing current origin')
  el('clearTrip').click()
  fix=null;el('stop').disabled=false;el('stop').click()
  await waitFor(()=>el('gpsDot').hidden)
  window.fetch=originalFetch
  function enter(i,p){el('place'+i).value=p;el('place'+i).dispatchEvent(new KeyboardEvent('keydown',{key:'Enter'}))}
  enter(0,'33.4484, -112.074');enter(1,'33.4484, -112.05')
  enter(2,'33.447, -112.069');enter(2,'33.448, -112.06')
  const stops=el('stops').children.length
  el('go').click()
  await waitFor(()=>el('directions').children.length>0)
  const box=el('regional').getBoundingClientRect()
  if(${fs.existsSync(path.join(archives,"Satellite","ready"))}){
   el('satellite').click()
   await waitFor(()=>/NASA|Sentinel-2/.test(el('layerInfo').textContent))
   if(${fs.existsSync(path.join(archives,"Sentinel","N33W114.sqlite"))}){
    const {layers}=await import('/layers.js')
    const c=document.createElement('canvas')
    c.width=1200;c.height=1050
    const ctx=c.getContext('2d')
    const view=layers(ctx,([lat,lon])=>[(lon+113.6)*12000,(33.6-lat)*10500],()=>{})
    await view.load([-113.6,33.5,-113.5,33.6])
    view.draw()
    if(!el('layerInfo').textContent.includes('Sentinel-2')||!ctx.getImageData(600,525,1,1).data[3])throw Error('10m layer missing')
    await view.load([-113.1,33.5,-112.9,33.6])
    if(!el('layerInfo').textContent.includes('Sentinel-2'))throw Error('Cell boundary failed')
   }
   el('relief').click()
   await waitFor(()=>el('layerInfo').textContent.includes('Center ≈'))
   if(!/NASA|Sentinel-2/.test(el('layerInfo').textContent))throw Error('Satellite lost')
   el('satellite').click()
   await waitFor(()=>el('layerInfo').textContent.includes('Center ≈'))
   el('relief').click()
   await waitFor(()=>!el('layerInfo').textContent)
  }
  el('aerialOptions').open=true
  await new Promise(r=>setTimeout(r,100))
  const event=(name,dx,dy=dx)=>el('regional').dispatchEvent(new PointerEvent(name,{clientX:box.left+dx,clientY:box.top+dy,pointerId:1}))
  el('drawPhoto').click()
  const r=el('regional').getBoundingClientRect()
  const draw=(type,offset)=>el('regional').dispatchEvent(new PointerEvent(type,{clientX:r.left+offset,clientY:r.top+offset,pointerId:1}))
  draw('pointerdown',55);draw('pointermove',100);draw('pointerup',100)
  await waitFor(()=>!el('savePhoto').disabled)
  if(el('photoCoverage').hidden||!el('photoCount').textContent.includes('tiles'))throw Error('Missing coverage legend')
  if(el('stops').children.length!==stops||!el('directions').children.length)throw Error('Selection changed route')
  el('aerialOptions').open=false
  el('blockArea').click()
  event('pointerdown',25);event('pointermove',60);event('pointerup',60)
  el('shape').value='pen';el('blockArea').click()
  event('pointerdown',30,30);event('pointermove',55,30);event('pointermove',45,55);event('pointerup',30,30)
  el('shape').value='polygon';el('blockArea').click()
  event('pointerdown',65,30);event('pointerup',65,30)
  const initialScale=el('scale').textContent
  event('pointerdown',70,40);event('pointermove',82,52);event('pointerup',82,52)
  await waitFor(()=>el('scale').textContent!==initialScale)
  el('regional').dispatchEvent(new WheelEvent('wheel',{deltaY:-90,clientX:box.left+80,clientY:box.top+45}))
  for(const pt of [[85,40],[85,55]]){event('pointerdown',...pt);event('pointerup',...pt)}
  el('finishArea').click()
  const drawn=el('stops').textContent.includes('Blocked area 3')
  for(const name of ['Creek','Ridge']){
   Array.from(el('stops').querySelectorAll('button')).find(b=>b.textContent==='Save zone').click()
   const input=el('zoneEditor').querySelector('input')
   input.value=name
   el('zoneEditor').querySelector('button').click()
   await waitFor(()=>el('zones').textContent.includes(name))
  }
  el('clearTrip').click()
  el('zones').querySelector('input').click()
  await waitFor(()=>el('zoneCount').textContent==='1 of 2 on')
  if(${!!process.env.FIELD_TEST_AERIAL}){
   if(${!!process.env.FIELD_TEST_GROUP}){
    for(const [x,y] of [[-11202,3364],[-11201,3364],[-11202,3365],[-11201,3365]]){
     const r=await fetch('/layers/naip/'+x+'_'+y+'.jpg')
     const crop=r.headers.get('X-NAIP-Crop')
     if(crop!==[(x+11202)*1536,(3365-y)*1536].join(','))throw Error('Wrong NAIP quadrant')
     const part=await createImageBitmap(await r.blob(),...crop.split(',').map(Number),1536,1536)
     if(part.width!==1536||part.height!==1536)throw Error('Wrong NAIP size')
     part.close()
    }
   }
   for(const level of [128,512]){
    const reply=await fetch('/layers/preview/'+level+'/-11201_3367.jpg')
    const img=await createImageBitmap(await reply.blob())
    if(img.width!==level||img.height!==level)throw Error('Wrong aerial preview size')
    img.close()
   }
   const {layers:makePreview}=await import('/layers.js')
   const panel=document.createElement('canvas')
   panel.width=800;panel.height=600
   const ctx=panel.getContext('2d')
   const overview=makePreview(ctx,([lat,lon])=>[(lon+112.05)*8000,(33.7-lat)*6000],()=>{})
   await overview.load([-112.05,33.6,-111.95,33.7])
   await waitFor(()=>{overview.draw();return ctx.getImageData(360,150,1,1).data[3]>0})
   if(ctx.getImageData(30,50,1,1).data[3])throw Error('Unexpected imagery outside saved coverage')
   if(${!!process.env.FIELD_TEST_GROUP})await waitFor(()=>{overview.draw();return ctx.getImageData(310,270,1,1).data[3]>0})
   el('photoAreas').querySelector('button').click()
   await waitFor(()=>el('layerInfo').textContent.includes('USDA NAIP'))
   el('aerial').click()
   await waitFor(()=>!el('layerInfo').textContent.includes('USDA NAIP'))
  }
  return [tests,data,stops,drawn]
 })()`)
 console.log(result)
 assert.deepEqual(result,[true,true,4,true])
 const measure=async()=>win.webContents.executeJavaScript(`(async()=>{
  await new Promise(r=>setTimeout(r,350))
  const c=document.querySelector('#regional'),b=c.getBoundingClientRect()
  return [b.width,b.height,Math.abs(b.width/b.height-c.width/c.height),document.documentElement.scrollWidth-innerWidth]
 })()`)
 const original=await measure()
 win.setContentSize(1620,1010)
 const expanded=await measure()
 await win.webContents.executeJavaScript("document.querySelector('#controlsToggle').click()")
 const collapsed=await measure()
 console.log({original,expanded,collapsed})
 assert.ok(expanded[0]>original[0]+250&&expanded[1]>original[1]+90)
 assert.ok(collapsed[0]>expanded[0]+320)
 for(const v of [original,expanded,collapsed])assert.ok(v[2]<.01&&v[3]<2)
 await win.webContents.executeJavaScript("document.querySelector('#controlsToggle').click()")
 assert.equal((await measure())[0],expanded[0])
 const loaded=once(win.webContents,'did-finish-load')
 win.webContents.reload()
 await loaded
 const persisted=await win.webContents.executeJavaScript(`(async()=>{
  for(let i=0;i<150;i++){
   const inputs=document.querySelectorAll('#zones input')
   if(inputs.length===2)return Array.from(inputs,x=>[x.parentElement.textContent,x.checked])
   await new Promise(r=>setTimeout(r,100))
  }
 })()`)
 console.log(persisted)
 assert.deepEqual(persisted,[['Creek',false],['Ridge',true]])
}
check().then(()=>finish(0),err=>{console.error(err);finish(1)})
