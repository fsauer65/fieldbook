// Run from the project root with Playwright, Arizona maps and the offline router.
// Use isolated bookmarks and a stationary GPS fix. Capture speech without playback.
const {chromium}=require('playwright')
const assert=require('node:assert/strict')
const fs=require('node:fs')
const path=require('node:path')

async function check(){
 const {plan,travelTimes}=await import('../regional.js')
 const {mapDestination,mapPlaces}=await import('../business.js')
 const {area}=await import('../data-paths.js')
 const {geocoder}=await import('../geocode.js')
 const {liveDirectory}=await import('../overture.js')
 const extra=liveDirectory()
 const geo=geocoder(undefined,undefined,extra)
 function lookup(box,types,area){
  const data=mapPlaces(box,types,area)
  extra?.markers(box,types,data.results)
  return data
 }
 const {guidance}=await import('../guidance.js')
 const heard=[],requests=[],errors=[]
 const voice=guidance({stop(){},say:text=>heard.push(text)})
 const browser=await chromium.launch({executablePath:process.env.CHROME_PATH,headless:true})
 try{
  const page=await browser.newPage()
  page.on('pageerror',error=>errors.push(error.message))
  page.setDefaultTimeout(15000)
  await page.route('**/*',r=>{
   const url=new URL(r.request().url())
   const file=path.join('public',url.pathname==='/'?'index.html':url.pathname)
   if(url.origin!=='http://localhost'||!fs.existsSync(file))return r.abort()
   if(file===path.join('public','index.html'))return r.fulfill({contentType:'text/html',body:fs.readFileSync(file,'utf8').replace('src="app.js"','')})
   return r.fulfill({path:file})
  })
  const searches=[]
  await page.exposeFunction('namedPlace',body=>{
   searches.push(body)
   return mapDestination(body.q,body.origin,body.nearest,geo,area,lookup,(point,rows)=>travelTimes(point,rows,body))
  })
  let pathToFollow
  await page.exposeFunction('voiceCommand',({action,id})=>voice.command(action,id))
  await page.exposeFunction('calculate',async body=>{
   requests.push(body)
   const result=await plan(body)
   pathToFollow=result.path
   assert.equal(result.matchedStops.length,body.points.length)
   const voiceId=voice.setRoute(result,body.mode,null,body.points,false,body.gpsStart)
   return JSON.parse(JSON.stringify({...result,voiceId}))
  })
  await page.goto('http://localhost/')
  await page.evaluate(async()=>{
   const {atlas}=await import('/atlas.js')
   document.querySelector('#atlas').hidden=false
   const api=async(key,body)=>{
    if(key==='trip')return calculate(body)
    if(key==='map-destination')return namedPlace(body)
    if(key==='voice')return voiceCommand(body)
    if(key==='favorites')return [{name:'Work',shortcut:true,lat:33.472,lon:-112.07}]
    if(key==='roads')return {roads:[],labels:[],crosswalks:[]}
    if(key==='zones'||key==='road-controls')return []
    return {stations:[],areas:[],cells:[]}
   }
   // Feed final Whisper transcripts without opening the system microphone.
   window.dictation={startMap:async()=>true,stopMap:async()=>{},mapCommand:async()=>window.transcript}
   Object.defineProperty(navigator,'mediaDevices',{value:{getUserMedia:async()=>({getTracks:()=>[],getAudioTracks:()=>[{}]})}})
   window.AudioContext=class{
    audioWorklet={addModule:async()=>{}}
    createMediaStreamSource(){return {connect(){}}}
    async resume(){}
    async close(){}
   }
   window.AudioWorkletNode=class{
    port={}
    connect(){window.say=text=>{
     window.transcript=text
     for(const v of [900,900,0,0])this.port.onmessage({data:new Int16Array(2048).fill(v)})
    }}
   }
   window.displayRequests=[]
   window.navigationDisplay=awake=>displayRequests.push(awake)
   window.nav=atlas(api,true,{center:[33.4484,-112.074],example:[],span:.04,states:['AZ']},'imperial',undefined,undefined,{speechSettings:{setNavigationBusy(){},onLanguageChange(){}}})
   window.fix={lat:33.4484,lon:-112.074,time:Date.now(),speedMps:0}
   nav({},fix)
  })
  await page.waitForSelector('#heyMapMic')
  await page.click('#heyMapMic')
  await page.waitForFunction(()=>window.say)
  const move=lat=>page.evaluate(lat=>nav({},{...fix,lat,time:Date.now()}),lat)
  const center=()=>page.evaluate(()=>nav.snapshot().center)
  await move(33.452)
  await page.waitForFunction(()=>nav.snapshot().center[0]===33.452)
  const box=await page.locator('#gpsDot').boundingBox()
  await page.mouse.move(box.x+45,box.y)
  await page.mouse.down()
  await page.mouse.move(box.x+120,box.y,{steps:6})
  await page.mouse.up()
  const held=await center()
  await move(33.454)
  await page.waitForTimeout(400)
  assert.deepEqual(await center(),held)
  await page.click('#recenter')
  await move(33.4484)
  await page.waitForFunction(()=>nav.snapshot().center[0]===fix.lat)
  async function checkDock(driving){
   assert.ok(await page.isVisible('#mapDock > #heyMapMic'))
   for(const button of ['#fuelStop','#atmStop']){
    const control=page.locator('#mapDock > '+button)
    assert.ok(await control.isVisible())
    assert.equal(await control.isEnabled(),driving)
    if(driving){
     const bounds=await control.boundingBox()
     assert.ok((await page.locator('#etaClock').boundingBox()).x>=bounds.x+bounds.width)
    }
   }
  }
  await checkDock(false)
  await page.click('#mapFullscreen')
  await checkDock(false)
  async function endRoute(fullscreen){
   assert.ok(await page.isVisible('#endRoute'))
   assert.equal(await page.getAttribute('#endRoute','aria-label'),'End route')
   assert.ok(!await page.isVisible('#openRouteSheet'))
   await page.click('#endRoute')
   assert.ok(!await page.isVisible('#endRoute'))
   assert.ok(!await page.isVisible('#routeSheet'))
   assert.ok(!await page.isVisible('#routeEta'))
   assert.equal(await page.evaluate(()=>!!document.fullscreenElement),fullscreen)
   assert.equal(await page.isVisible('#openRouteSheet'),fullscreen)
   const cleared=await page.evaluate(()=>nav.snapshot())
   assert.deepEqual(cleared.stops,[])
   assert.equal(cleared.planned,false)
   assert.equal(await page.inputValue('#place1'),'')
   assert.equal(voice.status().active,false)
   await checkDock(false)
  }
  for(const mode of ['pedestrian','auto']){
   await page.click('#openRouteSheet')
   if(mode==='pedestrian')await page.click('[data-sheet-mode=pedestrian]')
   await page.evaluate(()=>nav({},Object.assign(fix,{time:Date.now()})))
   await page.click('#routeShortcuts button')
   await page.waitForSelector('#routeSheet',{state:'hidden'})
   assert.deepEqual(errors,[])
   assert.equal(requests.at(-1).mode,mode)
   assert.equal(requests.at(-1).gpsStart,true)
   assert.equal(await page.evaluate(()=>nav.translationCursor().voiceId),voice.status().id)
   if(mode==='pedestrian')await endRoute(true)
  }
  assert.equal(requests.length,2)
  const fix=await page.evaluate(()=>window.fix)
  voice.update({...fix,time:Date.now()})
  assert.equal(heard.length,1)
  assert.ok(voice.status().eta)
  await page.evaluate(status=>nav(status,window.fix),voice.status())
  assert.deepEqual(await page.evaluate(()=>window.displayRequests),[true])
  assert.ok(await page.isVisible('#routeEta'))
  assert.ok(await page.evaluate(()=>!!document.fullscreenElement))
  await checkDock(true)
  await page.click('#mapFullscreen')
  await checkDock(true)
  await page.evaluate(id=>nav({id,active:true,navigating:true,live:false},null),voice.status().id)
  assert.deepEqual(await page.evaluate(()=>window.displayRequests),[true])
  await checkDock(false)
  assert.ok(!await page.isVisible('#routeEta'))
  const unfinished=await page.evaluate(()=>nav.snapshot())
  assert.equal(unfinished.planned,true)
  assert.equal(unfinished.stops.length,2)
  // Complete the drive after the last UI poll, just before quitting.
  let now=Date.now()
  for(const [lat,lon] of pathToFollow){
   now+=10000
   voice.update({lat,lon,time:now},now)
   if(voice.status().arrived)break
  }
  assert.ok(voice.status().arrived)
  const finished=await page.evaluate(async()=>{await nav.checkArrival();return nav.snapshot()})
  assert.equal(finished.planned,false)
  assert.deepEqual(finished.stops,[])
  assert.deepEqual(finished.places,[])
  assert.equal(await page.inputValue('#place1'),'Work')
  await page.evaluate(state=>nav(state),voice.status())
  assert.deepEqual(await page.evaluate(()=>window.displayRequests),[true,false])
  assert.equal(await page.evaluate(()=>nav.snapshot().planned),false)
  await page.evaluate(d=>nav.restore(d),finished)
  assert.equal(await page.inputValue('#place1'),'')
  assert.equal(requests.length,2)
  await page.evaluate(d=>nav.restore(d),unfinished)
  assert.equal(requests.length,3)
  assert.equal(await page.inputValue('#place1'),'Work')
  console.log('Only the unfinished session resumed guidance.')
  voice.update({...fix,time:Date.now()})
  await page.evaluate(status=>nav(status,window.fix),voice.status())
  await checkDock(true)
  await endRoute(false)
  assert.deepEqual(await page.evaluate(()=>window.displayRequests),[true,false,true,false])
  await page.evaluate(()=>{nav({},Object.assign(fix,{time:Date.now()}));say('Hey Map, navigate to Work')})
  await page.waitForSelector('#endRoute')
  assert.equal(requests.at(-1).mode,'auto')
  assert.equal(requests.at(-1).gpsStart,true)
  assert.equal(await page.inputValue('#place1'),'Work')
  voice.update({...fix,time:Date.now()})
  assert.ok(voice.status().eta)
  await page.evaluate(status=>nav(status,window.fix),voice.status())
  await checkDock(true)
  await endRoute(false)
  await move(33.454)
  await page.waitForFunction(()=>nav.snapshot().center[0]===33.454)
  await page.evaluate(()=>{
   nav({},{lat:33.69065,lon:-112.03412,time:Date.now()})
   say('Hey Map, take me to the nearest Starbucks.')
  })
  await page.waitForSelector('#endRoute')
  assert.equal(requests.at(-1).mode,'auto')
  assert.equal(requests.at(-1).gpsStart,true)
  assert.match(await page.inputValue('#place1'),/Starbucks/)
  assert.match(await page.locator('#street1').textContent(),/Deer Valley/i)
  voice.update({lat:33.69065,lon:-112.03412,time:Date.now()})
  assert.ok(voice.status().eta)
  console.log('Started driving guidance to the nearest unsaved Starbucks.')
  for(const query of ['hospital','emergency room']){
   await endRoute(false)
   await page.evaluate(query=>{
    nav({},{lat:33.69065,lon:-112.03412,time:Date.now()})
    say('Hey Map, take me to the nearest '+query)
   },query)
   await page.waitForSelector('#endRoute')
   assert.equal(requests.at(-1).gpsStart,true)
   assert.match(await page.inputValue('#place1'),/Abrazo Scottsdale Campus/)
   voice.update({lat:33.69065,lon:-112.03412,time:Date.now()})
   assert.ok(voice.status().eta)
   console.log('Started offline driving guidance for '+query)
  }
  for(const mode of ['pedestrian','bicycle']){
   await endRoute(false)
   await page.click('[data-mode='+mode+']')
   await page.evaluate(()=>{
    nav({},{lat:33.69065,lon:-112.03412,time:Date.now()})
    say('Hey Map, take me to the nearest Starbucks.')
   })
   await page.waitForSelector('#endRoute')
   assert.equal(searches.at(-1).mode,mode)
   assert.equal(requests.at(-1).mode,mode)
   voice.update({lat:33.69065,lon:-112.03412,time:Date.now()})
   assert.ok(voice.status().eta)
   console.log('Verified nearest search and guidance for '+mode)
  }
  assert.deepEqual(errors,[])
  console.log('Verified free GPS following, pan, recenter and saved destination voice routing.')
  console.log('Ended routes in both map views and verified that guidance stopped and the itinerary cleared.')
 }finally{await browser.close()}
}
check().catch(error=>{console.error(error);process.exitCode=1})
