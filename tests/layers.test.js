import test from 'node:test'
import assert from 'node:assert/strict'
import {layers,terrainSampler,peakTitle} from '../public/layers.js'

function fixture(){
 const requests=[],drawn=[],pending=[]
 const info={textContent:'',setAttribute(name,value){this[name]=value}}
 let peak=0,active=0
 globalThis.document={
  getElementById:id=>id==='layerInfo'?info:({checked:id==='aerial',value:100}),
  createElement:()=>({getContext:()=>({drawImage:b=>drawn.push(b.url)})})
 }
 globalThis.requestAnimationFrame=()=>1
 globalThis.createImageBitmap=async blob=>({...blob,width:128,height:128,close(){}})
 globalThis.fetch=async url=>{
  if(url.endsWith('aerial-index'))return {json:async()=>Array.from({length:10},(_,i)=>i+'_0.jpg')}
  requests.push(url)
  peak=Math.max(peak,++active)
  await new Promise(resolve=>pending.push(resolve))
  active--
  return {ok:true,headers:{get:()=>null},blob:async()=>({url})}
 }
 const canvas={width:1200,height:800},frames=[]
 const map=layers({canvas,save(){},restore(){},drawImage:image=>frames.push(image)},()=>[0,0],()=>{})
 async function flush(){
  do{
   for(const resolve of pending.splice(0))resolve()
   await new Promise(resolve=>setImmediate(resolve))
  }while(pending.length)
 }
 return {map,canvas,frames,info,requests,drawn,flush,peak:()=>peak}
}

test('loading imagery keeps the layer caption stable until the new view is ready',async()=>{
 const {map,info,flush}=fixture()
 info.textContent='Previous view'
 const loading=map.load([0,0,.03,.03])
 assert.equal(info['aria-busy'],'true')
 assert.equal(info.textContent,'Previous view')
 await flush()
 await loading
 assert.equal(info['aria-busy'],'false')
 assert.notEqual(info.textContent,'Previous view')
})

test('street imagery prioritizes center, skips previews and discards superseded views',async()=>{
 const {map,requests,drawn,flush,peak}=fixture()
 const first=map.load([0,0,.03,.03])
 assert.equal(requests[0],'/layers/naip/1_1.jpg')
 const second=map.load([.1,0,.13,.03])
 await flush()
 await Promise.all([first,second])
 assert.equal(peak(),3)
 assert.equal(drawn.length,9)
 assert.ok(drawn.every(url=>url.startsWith('/layers/naip/1')))
 assert.equal(requests.length,12)
})

test('overview fills visible previews in bounded batches and reuses them on pan',async()=>{
 const {map,requests,drawn,flush,peak}=fixture()
 await map.load([0,0,.1,.01])
 await flush()
 assert.equal(peak(),5)
 assert.equal(drawn.length,10)
 await map.load([.01,0,.11,.01])
 await flush()
 assert.equal(requests.length,10)
 assert.equal(drawn.length,19)
})

test('terrain shading interpolates at cell centers across elevation tile seams',()=>{
 const grid=new Map()
 for(let tile=0;tile<2;tile++){
  const data=new Int16Array(256*256)
  for(let i=0;i<data.length;i++)data[i]=tile*256+(i%256)+2*(i>>8)
  grid.set(tile*512,data)
 }
 const sample=terrainSampler(grid)
 assert.deepEqual(sample.interpolate(255.5,10.5),{h:275,slope:-3})
 assert.deepEqual(sample.interpolate(256,11),{h:276.5,slope:-3})
 assert.deepEqual(sample.interpolate(256.5,11.5),{h:278,slope:-3})
 assert.equal(sample.height(256,11),278)
})

test('missing elevation tiles remain transparent and do not darken available edges',()=>{
 const sample=terrainSampler(new Map([[0,new Int16Array(65536).fill(-20)]]))
 assert.deepEqual(sample.interpolate(255.9,255.9),{h:-20,slope:0})
 assert.equal(sample.interpolate(256.1,255.9),null)
 assert.equal(sample.interpolate(255.9,256.1),null)
})

test('direction up reuses pending and completed NAIP mosaics across small rotations',async()=>{
 const {map,requests,drawn,flush}=fixture()
 const view={span:.03,latSpan:.02}
 const first=map.load([0,0,.03,.02],view)
 await map.load([-.001,-.002,.031,.022],view)
 await flush()
 await first
 const loads=requests.length,tiles=drawn.length
 assert.ok(tiles>0)
 await map.load([-.002,-.001,.032,.021],view)
 await flush()
 assert.equal(requests.length,loads)
 assert.equal(drawn.length,tiles)
 map.invalidateEdges()
 const reload=map.load([0,0,.03,.02],view)
 await flush()
 await reload
 assert.ok(requests.length>loads)
})
test('rotation keeps the NAIP zoom level and moving beyond the buffer loads new imagery',async()=>{
 const {map,requests,flush}=fixture()
 const view={span:.038,latSpan:.025}
 for(const left of [0,.1]){
  const count=requests.length
  const pending=map.load([left,0,left+.045,.043],view)
  await flush()
  await pending
  assert.ok(requests.length>count)
  assert.ok(requests.every(url=>url.includes('/naip/')))
 }
})

test('fullscreen with a fixed eastbound heading retains photos and fills clipped edge tiles',async()=>{
 const {map,canvas,frames,requests,drawn,flush}=fixture()
 // At 90 degrees the vertical screen dimension determines the longitude range.
 await map.load([.027,-.055,.073,.065],{span:.12,latSpan:.046})
 await flush()
 map.draw()
 assert.equal(frames.length,1)
 assert.ok(frames[0].height>frames[0].width)
 const prior=drawn.length
 canvas.width=1800;canvas.height=1200
 const loading=map.load([.0155,-.085,.0845,.095],{span:.18,latSpan:.069,fullscreen:true})
 map.draw()
 assert.equal(frames.length,2,'overlap drawn before the first new fetch finishes')
 assert.notEqual(frames[0],frames[1])
 await flush()
 await loading
 const extra=drawn.slice(prior).filter(url=>url?.includes('/preview/'))
 for(const i of [0,1,2,7,8,9])assert.ok(extra.some(url=>url.endsWith('/'+i+'_0.jpg')),String(i))
 assert.ok(!extra.some(url=>url.endsWith('/4_0.jpg')),'interior tiles carried forward')
 assert.ok(requests.some(url=>url.includes('/sentinel/')))
 const before=requests.length
 await map.load([.016,-.085,.085,.095],{span:.18,latSpan:.069,fullscreen:true})
 assert.equal(requests.length,before,'a small GPS movement stays within the buffer')
})

test('contours interpolate slopes, separate saddle branches and skip missing elevations',async()=>{
 const {contourSegments,contourInterval}=await import('../public/layers.js')
 const segments=grid=>{
  const lines=[]
  contourSegments(grid,2,2,10,(...args)=>lines.push(args))
  return lines
 }
 assert.deepEqual(segments([5,15,5,15]),[[10,[.5,0],[.5,1]]])
 assert.deepEqual(segments([-5,5,-5,5]),[[0,[.5,0],[.5,1]]])
 assert.equal(segments([5,15,15,5]).length,2)
 assert.deepEqual(segments([5,NaN,15,5]),[])
 assert.equal(contourInterval(.01,110),10)
 assert.ok(contourInterval(1,4000)>100)
})

test('elevation labels and legend switch units on the same cached terrain',async t=>{
 const labels=[],info={setAttribute(){}}
 const tile=Int16Array.from({length:256*256},(_,i)=>((i%256)-36)*5)
 let reads=0
 const ctx={
  createImageData:(w,h)=>({data:new Uint8ClampedArray(w*h*4)}),
  putImageData(){},drawImage(){},save(){},restore(){},stroke(){},strokeText(){},
  fillText:text=>labels.push(text)
 }
 const mocks={
  Path2D:class{moveTo(){}lineTo(){}},
  document:{getElementById:id=>id==='layerInfo'?info:{checked:id==='relief'},
   createElement:()=>({getContext:()=>ctx})},
  fetch:async url=>{if(url.endsWith('terrain.json'))return {json:async()=>({version:0})};reads++;return {ok:true,arrayBuffer:async()=>tile.buffer}}
 }
 for(const [key,value] of Object.entries(mocks)){
  const old=globalThis[key]
  t.after(()=>{if(old===undefined)delete globalThis[key];else globalThis[key]=old})
  globalThis[key]=value
 }
 const map=layers({...ctx,canvas:{width:1200,height:800}},()=>[0,0],()=>{})
 for(const units of ['metric','imperial','metric']){
  labels.length=0
  await map.load([.1,.1,.2,.2],null,units)
  assert.deepEqual(labels,[])
  map.drawLabels(([lat,lon])=>[(lon-.1)*12000,(.2-lat)*8000])
  if(units==='imperial'){
   assert.match(info.textContent,/Contours every 50 ft · bold every 250 ft · Center ≈ 295 ft · View 0 to 591 ft/)
   assert.deepEqual([...new Set(labels)],['250 ft','500 ft'])
  }else{
   assert.match(info.textContent,/Contours every 10 m · bold every 50 m · Center ≈ 90 m · View 0 to 180 m/)
   assert.deepEqual([...new Set(labels)],['50 m','100 m','150 m'])
  }
 }
 assert.equal(reads,1)
})

test('peak labels convert the stored elevation without altering peak names',()=>{
 const adobe='Adobe Mountain · 517 m'
 assert.equal(peakTitle(adobe,'imperial'),'Adobe Mountain · 1696 ft')
 assert.equal(peakTitle(adobe,'metric'),adobe)
 assert.equal(peakTitle('Peak','imperial'),'Peak')
 assert.equal(peakTitle('Summit 42 · 304.8 m','imperial'),'Summit 42 · 1000 ft')
})

test('moving elevation keeps the last terrain and labels until a complete replacement is ready',async t=>{
 const frames=[],labels=[],info={setAttribute(){}}
 const tile=Int16Array.from({length:256*256},(_,i)=>i%256*5)
 let relief=true
 const ctx={
  createImageData:(w,h)=>({data:new Uint8ClampedArray(w*h*4)}),
  putImageData(){},drawImage(){},save(){},restore(){},stroke(){},strokeText(){},
  fillText:text=>labels.push(text)
 }
 const mocks={
  Path2D:class{moveTo(){}lineTo(){}},
  document:{getElementById:id=>id==='layerInfo'?info:{checked:id==='relief'&&relief},
   createElement:()=>({getContext:()=>ctx})},
  fetch:async()=>({ok:true,arrayBuffer:async()=>tile.buffer})
 }
 for(const [key,value] of Object.entries(mocks)){
  const old=globalThis[key]
  t.after(()=>{if(old===undefined)delete globalThis[key];else globalThis[key]=old})
  globalThis[key]=value
 }
 const view={span:.1,latSpan:.1}
 let shift=0
 const project=([lat,lon])=>[(lon-.1-shift)*12000,(.2-lat)*8000]
 const map=layers({...ctx,canvas:{width:1200,height:800},drawImage:(...args)=>frames.push(args)},project,()=>{})
 await map.load([.1,.1,.2,.2],view)
 map.draw()
 const original=frames[0][0]
 shift=.01
 const pending=map.load([.11,.1,.21,.2],view)
 map.draw()
 map.drawLabels(project)
 assert.equal(frames.length,2)
 assert.equal(frames[1][0],original)
 assert.equal(Math.round(frames[1][1]),-120)
 assert.ok(labels.length)
 await pending
 map.draw()
 assert.notEqual(frames[2][0],original)
 relief=false
 await map.load([.11,.1,.21,.2],view)
 map.draw()
 assert.equal(frames.length,3)
})
