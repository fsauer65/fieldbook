import {loadNavigation,saveNavigation,loadWakePhrase,saveWakePhrase} from './navigation-settings.js'
import {directions} from './direction-languages.js'
import {analyzePhoto,visionStatus,cleanupVision,stopVision} from './vision.js'
import {mapIntent,closeMapIntent} from './map-intent.js'
import {readerPath} from './runtime-paths.js'
import {outdoors,outdoorDirectory} from './outdoors.js'
import {pdfNotes} from './pdf-notes.js'
import {factbook} from './factbook.js'
import {books,bookAsset} from './gutenberg.js'
import {roadNames,numberedWays} from './road-labels.js'
import {navigation} from './navigation.js'
import {randomUUID} from 'node:crypto'
import {aerial,displayNAIP,previewNAIP,locate,folder as aerialFolder} from "./naip.js"
import {area,mapsRoot} from './data-paths.js'
import {inflateSync} from 'node:zlib'
import {startup} from './startup.js'
import {safetyNotice} from './safety-notice.js'
import {mapCorrections} from './map-corrections.js'
import {zones} from './zones.js'
import {updates} from './updates.js'
import {runtimeUpdates} from './runtime-updates.js'
import activation from './activate.cjs'
import {fieldSpeech} from './field-speech.js'
import {guidance,speaker} from './guidance.js'
import {wikiPhoto,wikiArticle,archiveAsset,browseArchives,article,inventory,retrieve,medicines,clearResults} from './archives.js'
import {geocoder} from './geocode.js'
import {liveDirectory} from './overture.js'
import {businessResults,placeSuggestions,mapDestination,destinationCandidates,rankStores,groceryStores,waypointName,mapPlaces,nearbyATMs,fuelCandidates,planFuelStop,storefrontSide,storefrontPoint} from './business.js'
import {Worker} from 'node:worker_threads'
import {DatabaseSync} from 'node:sqlite'
import {join} from 'node:path'
import {activity} from './activity.js'
import {trips} from './trips.js'
import {readdirSync,mkdirSync,writeFileSync,renameSync} from 'node:fs'
const checking=process.argv.includes('--fieldbook-check')
const browserDrive=process.env.LAUNCH_FIELD==='1'&&process.env.FIELD_ARCHIVES&&join(process.env.FIELD_ARCHIVES,'..')
if(!checking&&browserDrive&&activation.intercept(browserDrive,process.cwd()))process.exit(0)
const extra=liveDirectory()
const geo=geocoder(undefined,undefined,extra)
function rankFrom(body){
 const boxes=[...(body.boxes||[]),...zones().filter(z=>z.enabled).map(z=>z.area)]
 return (origin,rows)=>travelTimes(origin,rows,{...body,boxes})
}
let finding=false
async function nearby(q,origin){
 if(typeof q!=='string'||q.trim().length<2||q.length>350||!valid(origin))throw Error('Choose a location and enter a place or service.')
 if(finding)throw Error('A nearby search is already running.')
 finding=true
 try{
  if(/^(?:(?:find|where can i find|the|nearest|closest|nearby|an?)\s+)*(?:atms?|cash machines?)(?:\s+(?:near me|nearby))?[?.!]*$/i.test(q.trim()))return await nearbyATMs(origin,area,localPlaces)
  return await new Promise((resolve,reject)=>{
   const child=spawn(readerPath,['-IB','nearby.py'],{stdio:['pipe','pipe','ignore'],timeout:30000})
   const failed=()=>reject(Error('Nearby search unavailable. Check that the drive is connected.'))
   let output=''
   child.stdout.on('data',chunk=>output+=chunk)
   child.once('error',failed)
   child.stdin.on('error',failed)
   child.once('close',code=>{
    if(code!==0)return failed()
    try{resolve(JSON.parse(output))}catch{failed()}
   })
   child.stdin.end(JSON.stringify({q,origin}))
  })
 }finally{finding=false}
}
import {favorites} from './favorites.js'
import {spawn} from "node:child_process"
import {profile,declination,elevationPyramid} from './terrain.js'
import {valid,travelTimes} from './regional.js'
import http from 'node:http'
import {existsSync,readFileSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import {collections} from './collections.js'
import {warmRouter} from './router-runner.js'
import {maps,plan,visibleControls,crosswalks} from './regional.js'
import {createReadStream} from 'node:fs'
import {answer,modelName,inferNavigation} from './library.js'
import {receiver,parse,receiverPoll} from './gps.js'
process.chdir(fileURLToPath(new URL('.',import.meta.url)))
process.env.FIELD_OUTDOORS=outdoorDirectory(process.env.FIELD_ARCHIVES||'runtime/archives')
const lib=collections(), gps=receiver(), pollGPS=receiverPoll(gps,process.env.FIELD_GPS_PREFS), region=maps()
const settingsDir=join(process.env.FIELD_ARCHIVES||'runtime/archives','Settings')
const corrections=mapCorrections(settingsDir,region)
const mapEditLock=()=>gps.editLock()
function localPlaces(box,types,area){
 const data=mapPlaces(box,types,area)
 extra?.markers(box,types,data.results)
 data.results=data.results.map(corrections.place)
 return data
}
let {routeLanguage,units,autoZoom}=loadNavigation(settingsDir)
let mapWake=loadWakePhrase(settingsDir)
const routeLanguages=Object.fromEntries(Object.entries(directions).map(([code,item])=>[code,item.name]))
for(const [code,name] of Object.entries(languages)){
 if(!directions[code])routeLanguages[code]=name+' · AI'
}
const playback=fieldSpeech(process.env.FIELD_ARCHIVES||'runtime/archives')
const voice=guidance(speaker(playback.narration),()=>units)
const refresh=updates(name=>{
 if(name==='overture')extra.reload()
 else if(['usda','world-foods','food-images'].includes(name))pantry=null
 else if(['dailymed','wikimed'].includes(name))clearResults()
 else geo.reload()
})
const runtime=runtimeUpdates({archives:checking?null:process.env.FIELD_ARCHIVES,refresh,refreshStartup:()=>startup('refresh'),restart(){
 if(process.send)process.send('restart-update')
 else if(browserDrive&&activation.intercept(browserDrive,process.cwd()))process.exit(0)
}})
// Only guide a route the map accepted, never a speculative access search.
let displayedRoute
setInterval(()=>{
 const state=voice.status()
 if(state.active&&state.id===displayedRoute)voice.update(gps.position())
},500).unref()
import {languages} from './public/languages.js'
import {translate,translator,stopTranslation} from './translate.js'
const gridModules=['mgrs','utm','dms','vector3d','latlon-ellipsoidal','latlon-ellipsoidal-datum']
const files={
 ...Object.fromEntries(gridModules.map(name=>['/vendor/geodesy/'+name+'.js','vendor/geodesy/'+name+'.js'])),
 '/supplies.js':'supplies.js','/shopping.js':'shopping.js','/stores.js':'stores.js','/stock.js':'stock.js','/food-storage.js':'food-storage.js','/barcode.js':'barcode.js','/vendor/zxing.js':'vendor/zxing.js',
 '/coordinates.js':'coordinates.js',
 '/read-aloud.js':'read-aloud.js',
 '/speech-settings.js':'speech-settings.js',
 '/map-voice.js':'map-voice.js',
 '/highway.js':'highway.js',
 '/morse-listener.js':'morse-listener.js','/field-tools.js':'field-tools.js','/field-math.js':'field-math.js','/markdown.js':'markdown.js','/vendor/prosemirror.js':'vendor/prosemirror.js','/vendor/prosemirror.css':'vendor/prosemirror.css','/tools.js':'tools.js','/tools.css':'tools.css','/vendor/tinyld.js':'vendor/tinyld.js','/languages.js':'languages.js','/mic-capture.js':'mic-capture.js','/dictation.js':'dictation.js','/image-viewer.js':'image-viewer.js','/vision.js':'vision.js','/vision.css':'vision.css','/outdoor-map.js':'outdoor-map.js','/world.js':'world.js','/world-data.js':'world-data.js','/world.css':'world.css','/help.js':'help.js','/notebook.js':'notebook.js','/notebook.css':'notebook.css','/wiki.js':'wiki.js','/theme.css':'theme.css','/sky.js':'sky.js','/astronomy.js':'astronomy.js','/layers.js':'layers.js','/':'index.html','/style.css':'style.css','/app.js':'app.js','/atlas.js':'atlas.js','/profile.js':'profile.js','/atlas.css':'atlas.css','/route.js':'route.js'}
const types={html:'text/html',css:'text/css',js:'text/javascript',json:'application/json'}
const imagery=aerial()
if(process.env.FIELD_AUTO_NAIP==='1'){
 try{imagery({action:'resume'})}catch{console.error('Unable to resume saved imagery selection.')}
}
const pages=new Map()
let lastRoadView
// Run the catalog scan off the server thread, shared by concurrent requests.
let pantry
function pantryProducts(){
 return pantry??=new Promise((resolve,reject)=>{
  const worker=new Worker(new URL('./pantry-catalog.js',import.meta.url),{
   workerData:{archives:process.env.FIELD_ARCHIVES||'runtime/archives'}
  })
  worker.once('message',resolve)
  worker.once('error',reject)
  worker.once('exit',()=>reject(Error('Catalog scan stopped')))
 }).catch(err=>{pantry=null;throw err})
}
// The hidden packaging check must not create an acceptance record.
const notice=checking?null:safetyNotice()
const server=http.createServer(async(req,res)=>{
 const host='127.0.0.1:'+server.address().port
 res.setHeader('Content-Security-Policy',"default-src 'self'; img-src 'self' blob:; media-src 'self' blob:; object-src 'none'; frame-ancestors 'none'")
 res.setHeader('Cache-Control','no-store')
 try{
  if(req.headers.host!==host||req.headers['sec-fetch-site']==='cross-site')throw Error('Local requests only')
  const send=x=>{res.setHeader('Content-Type','application/json');res.end(JSON.stringify(x))}
  if(notice&&await notice(req,res,'http://'+host))return
  if(req.method==='GET'&&req.url==='/guide'){
   const text=readFileSync('USER_GUIDE.md','utf8')
    .replace(' Starting with an empty drive? See [How to prepare a Fieldbook drive](BUILD.md).','')
    .replace(' See [map and photo credits](NOTICE.md).','')
   const sizes={}
   for(const file of readdirSync('docs/screenshots')){
    if(!/^[\w-]+\.png$/.test(file))continue
    const png=readFileSync('docs/screenshots/'+file)
    sizes[file]=[png.readUInt32BE(16),png.readUInt32BE(20)]
   }
   res.setHeader('Content-Type','application/json')
   return res.end(JSON.stringify({text,sizes}))
  }
  if(req.method==='GET'&&/^\/guide\/[\w-]+\.png$/.test(req.url)){
   const png=readFileSync('docs/screenshots/'+req.url.slice(7))
   res.setHeader('Content-Type','image/png')
   return res.end(png)
  }
  const book=req.method==='GET'&&req.url.match(/^\/book\/(\d+)\/([^?]+)/)
  if(book){
   const path=decodeURIComponent(book[2])
   const type=new Map(Object.entries({html:'text/html',htm:'text/html',css:'text/css',jpg:'image/jpeg',jpeg:'image/jpeg',png:'image/png',gif:'image/gif',svg:'image/svg+xml',webp:'image/webp',woff:'font/woff',woff2:'font/woff2'})).get(path.split('.').pop().toLowerCase())
   const data=type&&bookAsset(book[1],path)
   if(!data){res.statusCode=404;return res.end()}
   const base='http://'+host+'/book/'+book[1]+'/'
   res.setHeader('Content-Security-Policy',"sandbox allow-same-origin; default-src 'none'; base-uri 'none'; frame-ancestors 'self'; form-action 'none'; style-src 'unsafe-inline' "+base+"; img-src data: "+base+"; font-src "+base)
   res.setHeader('X-Content-Type-Options','nosniff')
   res.setHeader('Content-Type',type)
   return res.end(data)
  }
  if(req.method==='GET'&&req.url.startsWith('/zim/')){
   const url=new URL(req.url,'http://'+host)
   const [, ,archive,...parts]=url.pathname.split('/').map(decodeURIComponent)
   const resources='http://'+host+'/zim/'
   res.setHeader('Content-Security-Policy',`sandbox allow-same-origin; default-src 'none'; base-uri 'none'; frame-ancestors 'self'; form-action 'none'; style-src 'unsafe-inline' ${resources}; img-src data: ${resources}; font-src data: ${resources}; media-src data: ${resources}`)
   res.setHeader('X-Content-Type-Options','nosniff')
   const page=pages.get(req.url)
   if(page){
    pages.delete(req.url)
    res.setHeader('Content-Type','text/html; charset=utf-8')
    return res.end(page)
   }
   return await archiveAsset([archive,parts.join('/')],res)
  }
  const nir=req.url.startsWith('/layers/nir/')
  const layerURL=nir?req.url.replace('/layers/nir/','/layers/'):req.url
  const photoRoot=nir?join(aerialFolder,'NIR'):aerialFolder
  if(layerURL==='/layers/aerial-index'&&req.method==='GET'){
   res.setHeader('Content-Type','application/json')
   return res.end(JSON.stringify(displayNAIP(photoRoot)))
  }
  const thumb=layerURL.match(/^\/layers\/preview\/(128|512)\/(-\d{4,5}_\d{4}(?:(?:\.2x2)?\.jpg|\.png))$/)
  if(thumb&&req.method==='GET'){
   const file=await previewNAIP(thumb[2],Number(thumb[1]),photoRoot)
   res.setHeader('Content-Type',file.endsWith('.png')?'image/png':'image/jpeg')
   const stream=createReadStream(file);stream.on('error',()=>res.destroy());stream.pipe(res);return
  }
  const aerialFile=layerURL.match(/^\/layers\/naip\/(-\d{4,5}_\d{4}\.jpg)$/)
  if(aerialFile&&req.method==='GET'){
   const cell=aerialFile[1].slice(0,-4).split('_').map(Number)
   const match=locate(cell,f=>existsSync(join(photoRoot,f)))
   const edge=aerialFile[1].replace('.jpg','.png')
   if(!match&&!existsSync(join(photoRoot,edge))){res.statusCode=404;return res.end()}
   const file=join(photoRoot,match?.file||edge)
   if(match?.crop)res.setHeader('X-NAIP-Crop',match.crop.join(','))
   res.setHeader('Content-Type',file.endsWith('.png')?'image/png':'image/jpeg')
   const stream=createReadStream(file);stream.on('error',()=>res.destroy());stream.pipe(res);return
  }
  const high=req.url.match(/^\/layers\/sentinel\/(N\d{2}[WE]\d{3})\/(3|6|12|24)\/(\d{1,2})\/(\d{1,2})$/)
  if(high&&req.method==='GET'){
   const [,cell,z,x,y]=high
   const file=join(process.env.FIELD_ARCHIVES||'runtime/archives','Sentinel',cell+'.sqlite')
   if(+x>=+z||+y>=+z||!existsSync(file)){res.statusCode=404;return res.end()}
   const db=new DatabaseSync(file,{readOnly:true})
   try{
    const data=db.prepare('select data from tiles where z=? and x=? and y=?').get(+z,+x,+y)?.data
    if(!data?.length){res.statusCode=404;return res.end()}
    res.setHeader('Content-Type',data[0]===255?'image/jpeg':'image/webp')
    return res.end(data)
   }finally{db.close()}
  }
  if(req.method==='GET'&&req.url==='/layers/terrain.json'){
   const terrain=elevationPyramid()
   return send({version:terrain?1:0,partial:terrain?.partial,revision:terrain?.revision})
  }
  const terrain=req.url.match(/^\/layers\/terrain\/([0-6])\/(\d{1,5})-(\d{1,5})\.bin$/)
  if(terrain&&req.method==='GET'){
   const tile=elevationPyramid()?.tile(+terrain[1],+terrain[2],+terrain[3])
   if(!tile){res.statusCode=404;return res.end()}
   res.setHeader('Content-Type','application/octet-stream')
   return res.end(Buffer.from(tile.buffer))
  }
  const layer=req.url.match(/^\/layers\/(world\.jpg|[AB]1\/[0-5]\/\d{1,2}\/\d{1,2}\.jpg|\d{1,3}-\d{1,3}\.bin)$/)
  if(layer&&req.method==='GET'){
   const heights=layer[1].endsWith('.bin')
   const f=join(heights?join(mapsRoot,'elevation'):join(process.env.FIELD_ARCHIVES||'runtime/archives','Satellite'),layer[1])
   if(!existsSync(f)){res.statusCode=404;return res.end()}
   res.setHeader('Content-Type',heights?'application/octet-stream':'image/jpeg')
   const stream=createReadStream(f);stream.on('error',()=>res.destroy());stream.pipe(res);return
  }
  if(req.url==='/pantry-products'&&req.method==='GET'){
   res.setHeader('Content-Type','application/json')
   return res.end(JSON.stringify(await pantryProducts()))
  }
  const foodImage=req.url.match(/^\/food-image\/(\d{14})$/)
  if(foodImage&&req.method==='GET'){
   const file=join(process.env.FIELD_ARCHIVES||'runtime/archives','FoodImages.sqlite')
   let db
   try{
    if(existsSync(file)){
     db=new DatabaseSync(file,{readOnly:true,allowExtension:false})
     db.exec('PRAGMA trusted_schema=OFF')
     const row=db.prepare('SELECT image FROM thumbnails WHERE code=? AND length(image) BETWEEN 1 AND 1000000').get(foodImage[1])
     if(row?.image instanceof Uint8Array){
      const image=Buffer.from(row.image)
      const jpeg=image[0]===255&&image[1]===216&&image[2]===255
      const webp=image.toString('latin1',0,4)==='RIFF'&&image.toString('latin1',8,12)==='WEBP'
      if(!jpeg&&!webp){res.statusCode=204;return res.end()}
      res.setHeader('Content-Type',jpeg?'image/jpeg':'image/webp')
      res.setHeader('X-Content-Type-Options','nosniff')
      return res.end(row.image)
     }
    }
   }catch{/* The optional image archive may be offline or updating. */}
   finally{db?.close()}
   res.statusCode=204
   return res.end()
  }
  const spl=req.url.match(/^\/spl\/(\d+)-([0-9a-f]{32})\.xml$/)
  if(spl&&req.method==='GET'){
   const db=new DatabaseSync(join(process.env.FIELD_ARCHIVES||'runtime/archives','DailyMed.sqlite'),{readOnly:true})
   try{
    const row=db.prepare('select xml from originals join labels using(id) where id=? and part=?').get(Number(spl[1]),spl[2])
    if(!row)throw Error('Label changed. Search again.')
    res.setHeader('Content-Type','application/octet-stream')
    res.setHeader('Content-Disposition','attachment; filename="DailyMed-'+spl[1]+'.xml"')
    return res.end(inflateSync(row.xml,{maxOutputLength:33554432}))
   }finally{db.close()}
  }
  if(await pdfNotes(req,res,lib,host))return
  const pdf=req.url.match(/^\/original\/(\d+:\d+)\.pdf$/)
  if(pdf&&req.method==='GET'){
   const path=lib.pdf(pdf[1]);if(!path)throw Error('Unknown PDF')
   res.setHeader('Content-Type','application/pdf')
   res.setHeader('Content-Disposition','inline; filename="manual.pdf"')
   const stream=createReadStream(path);stream.on('error',()=>res.destroy());stream.pipe(res);return
  }
  if(req.url==='/sky/catalog.json'&&req.method==='GET'){
   res.setHeader('Content-Type','application/json')
   return res.end(readFileSync(join(process.env.FIELD_ARCHIVES||'.','sky','catalog.json')))
  }
  if(Object.hasOwn(files,req.url)&&req.method==='GET'){
   const f=files[req.url]
   res.setHeader('Content-Type',types[f.split('.').pop()]+'; charset=utf-8')
   return res.end(readFileSync('public/'+f))
  }
  if(req.method!=='POST'||req.headers.origin!=='http://'+host||req.headers['content-type']!=='application/json')throw Error('Invalid request')
  if(['/vision','/translate','/map-corrections','/map-changes','/speech'].includes(req.url))req.setEncoding('utf8')
  let data=''
  for await(const part of req){data+=part;if(data.length>(req.url==='/vision'?7*1024*1024:req.url==='/activity'?1048576:req.url==='/speech'?32768:req.url==='/trips'?65536:['/trip','/zones'].includes(req.url)?8192:4096))throw Error('Request too large')}
  const body=JSON.parse(data), {q='',device,baud}=body
  if(req.url==='/translate'){
   if(body.action==='status'){
    const file=join(settingsDir,'ask-language.txt')
    const preference=body.preference
    if(preference!==undefined){
     if(typeof preference!=='string'||preference&&!Object.hasOwn(languages,preference))throw Error('Invalid language')
     mkdirSync(settingsDir,{recursive:true,mode:0o700})
     writeFileSync(file+'.'+process.pid,preference,{mode:0o600})
     renameSync(file+'.'+process.pid,file)
    }
    let saved=''
    try{saved=readFileSync(file,'utf8').trim()}catch{}
    return send({model:translator(),preference:Object.hasOwn(languages,saved)?saved:''})
   }
   const controller=new AbortController()
   res.once('close',()=>controller.abort())
   return send(await translate(body,controller.signal))
  }
  if(req.url==='/vision-settings')return send(visionStatus(body.preference))
  if(req.url==='/vision'){
   const controller=new AbortController()
   res.once('close',()=>controller.abort())
   if(res.destroyed)return
   return send(await analyzePhoto(body,controller.signal))
  }
  if(req.url==='/outdoors')return send(outdoors(body))
  if(req.url==='/factbook'){
   const result=await factbook(body)
   if(result.narrative&&body.generate===true){
    const hits=result.results.map(r=>({...r,section:'World Factbook',match:'Factbook'}))
    const ai=await answer(q,hits)
    if(ai.text)result.draft=ai.text
   }
   return send(result)
  }
  if(req.url==='/books')return send(await books(body))
  if(req.url==='/navigation'&&body.outdoor===true){
   if(typeof q!=='string'||q.length>350)return send(null)
   const hint=await inferNavigation(q,true)
   return send(['wildlife','hunting'].includes(hint?.kind)?{kind:hint.kind}:null)
  }
  if(req.url==='/navigation')return send(await navigation(q,inferNavigation))
  if(req.url==="/naip")return send(imagery(body))
  if(req.url==='/map-intent')return send(await mapIntent(q))
  if(req.url==='/map-wake'){
   mapWake=saveWakePhrase(settingsDir,body.phrase)
   return send({mapWake})
  }
  if(req.url==='/speech')return send(await playback.request(body,()=>{
   const state=voice.status()
   return state.active&&state.live
  }))
  if(req.url==='/auto-zoom'){
   if(typeof body.autoZoom!=='boolean')throw Error('Choose automatic zoom on or off.')
   autoZoom=saveNavigation(settingsDir,routeLanguage,units,body.autoZoom).autoZoom
   return send({autoZoom})
  }
  if(req.url==='/directions-language'||req.url==='/units'){
   const switching=req.url==='/directions-language'
   if(!switching&&body.units===undefined)throw Error('Choose navigation units.')
   const saved=saveNavigation(settingsDir,switching?body.language:routeLanguage,switching?units:body.units,autoZoom)
   if(switching)voice.setRoute(null)
   routeLanguage=saved.routeLanguage
   units=saved.units
   return send(saved)
  }
  if(req.url==='/startup'){
   if(!['status','enable','disable'].includes(body.action))throw Error('Unknown startup action.')
   return send(await startup(body.action))
  }
  if(req.url==='/runtime-updates')return send(runtime.request(body))
  if(req.url==='/updates')return send(refresh.status())
  if(req.url==='/update'){
   if(runtime.busy())throw Error('Finish the runtime update first.')
   if(body.dataset==='overture')extra.release()
   return send(refresh.start(body.dataset,body.scope))
  }
  if(req.url==='/medicines')return send(await medicines(q))
  if(req.url==='/browse'&&Array.isArray(body.names))return send(await browseArchives(q,body.names))
  if(req.url==='/library')return send({...lib.catalog(q,body.browse===true||!!q),archives:inventory(),model:modelName(),regional:!!region,area,units,routeLanguage,routeLanguages,mapWake,autoZoom})
  if(req.url==='/vision-reference'){
   let id=body.id
   if(!id){
    // Let the encyclopedia resolve exact redirects, including common and scientific names.
    const name=inventory().find(a=>/^wikipedia_en_all.*\.zim$/.test(a.name))?.name
    if(!name||typeof q!=='string'||!q.trim()||q.length>100)return send(null)
    const key=q.trim().replace(/\s+/g,'_')
    id=[name,key[0].toUpperCase()+key.slice(1)]
   }
   const {doc:[archive,path],src,title}=await wikiPhoto(id)
   return send({doc:[archive,path],src,title,url:'/zim/'+[archive,...path.split('/')].map(encodeURIComponent).join('/')})
  }
  if(req.url==='/wiki'){
   const {html,...article}=await wikiArticle(body.id,body.para)
   // Hand off the original document once, preserving relative archive URLs.
   const [archive,path]=article.doc
   const url='/zim/'+[archive,...path.split('/')].map(encodeURIComponent).join('/')+'?page='+randomUUID()
   if(pages.size>=4)pages.delete(pages.keys().next().value)
   pages.set(url,html)
   setTimeout(()=>pages.delete(url),60000).unref()
   return send({...article,url})
  }
  if(req.url==='/doc')return send(Array.isArray(body.id)?await article(body.id):lib.document(body.id))
  if(req.url==='/grocery-stores')return send(await rankStores(body.origin,groceryStores(body.origin,body.miles,undefined,extra),rankFrom(body)))
  if(req.url==='/map-places')return send(localPlaces(body.box,body.types,area))
  if(req.url==='/nearby'){
   if(typeof q!=='string'||q.length>350||!valid(body.origin))throw Error('Choose a location and enter a place or service.')
   const term=q.toLowerCase().trim().replace(/^(?:(?:find|the|nearest|closest|nearby) +)+/,'').replace(/(?: near me)?[?.!]*$/,'')
   // Prefer exact branches and mapped categories over descriptive matches.
   let data=await destinationCandidates(term,body.origin,true,geo,area,localPlaces,false)
   if(!data.results)data=await nearby(q,body.origin)
   const rows=businessResults(data.results,geo)
   const ranked=await rankFrom(body)(body.origin,rows)
   return send({partial:data.partial,results:ranked.slice(0,8)})
  }
  if(req.url==='/travel-order'){
   if(!Array.isArray(body.points)||body.points.length>128||!body.points.every(valid))throw Error('Invalid destinations.')
   const rows=body.points.map(([lat,lon],index)=>({lat,lon,index}))
   return send(await rankFrom(body)(body.origin,rows))
  }
  if(req.url==='/map-destination'){
   if(typeof q!=='string'||!/^[a-z0-9 ]{1,120}$/.test(q)||!valid(body.origin))throw Error('A business name and GPS fix are required.')
   return send(await mapDestination(q,body.origin,body.nearest===true,geo,area,localPlaces,rankFrom(body)))
  }
  if(req.url==='/places')return send(placeSuggestions(q,valid(body.origin)?body.origin:null,geo,region))
  if(req.url==='/building-addresses'){
   const [w,s,e,n]=Array.isArray(body.box)?body.box:[]
   if(!valid([s,w])||!valid([n,e])||e<=w||n<=s||e-w>.03||n-s>.03)throw Error('Invalid building bounds')
   return send(geo?.addressPoints(body.box)||[])
  }
  if(req.url==='/near'&&valid(body.point)){
   const nearest=geo?.near(body.point)
   if(body.waypoint)return send({nearest,place:waypointName(body.point,geo,undefined,extra)})
   return send(nearest||null)
  }
  if(req.url==='/map-changes'){
   const state=voice.status()
   if(state.navigating)throw Error('Finish navigation before reviewing map changes.')
   if(body.action==='submit'){
    const reason=mapEditLock()
    if(reason)throw Error(reason)
    return send(await corrections.submit(body))
   }
   return send(corrections.pending())
  }
  if(req.url==='/map-corrections'){
   const reason=mapEditLock()
   if(reason)throw Error(reason)
   return send({...corrections.edit(body),changeCount:corrections.count()})
  }
  if(req.url==='/zones')return send(zones(body))
  if(req.url==='/activity'){
   // The sample route must neither load nor replace a real session.
   if(checking)return send(body.action==='list'?[]:{})
   return send(activity(body))
  }
  if(req.url==='/trips')return send(trips(body))
  if(req.url==='/favorites')return send(favorites(body))
  if(req.url==='/crosswalks')return send(await crosswalks(body.box))
  if(req.url==='/road-controls')return send(await visibleControls(body.box))
  if(req.url==='/roads'||req.url==='/road-names'){
   const key=JSON.stringify(body.box)
   if(req.url==='/road-names'){
    const ways=lastRoadView?.key===key?lastRoadView.ways:numberedWays(region?.draw(body)?.roads||[])
    return send(await roadNames(ways,body.box))
   }
   const view=corrections.draw(region?.draw(body)||{labels:[],roads:[]},body.box)
   if(body.print)view.aliases=await roadNames(numberedWays(view.roads),body.box)
   else if(body.labels){
    const ways=numberedWays(view.roads)
    lastRoadView={key,ways}
    view.lookup=ways.length>0
   }
   return send(view)
  }
  if(req.url==='/voice')return send(await voice.command(body.action,body.id,gps.position(),routeLanguage))
  if(req.url==='/warm-router'){warmRouter(join(mapsRoot,'roads'));return send({})}
  if(req.url==='/trip'){
   const active=zones().filter(z=>z.enabled)
   if(body.zoneIds&&JSON.stringify(body.zoneIds)!==JSON.stringify(active.map(z=>z.id)))throw Error('Saved zones changed. Reopen Fieldbook to reload them.')
   body.boxes=[...(body.boxes??[]),...active.map(z=>z.area)]
   const fuel=body.mode==='auto'&&body.fuel
   if(!fuel)voice.setRoute(null)
   if(body.mode==='direct'){
    if(body.avoid?.length||body.boxes?.length)throw Error('Compass legs cannot avoid exclusions.')
    if(!Array.isArray(body.points)||body.points.length<2||body.points.length>10||!body.points.every(valid))throw Error('Check endpoints.')
    return send({path:body.points,direct:true,decl:declination(body.points),terrain:profile(body.points)})
   }
   if(!fuel)playback.narration.prepare(routeLanguage)
   const options={...body,usesCrossing:corrections.usesCrossing,language:routeLanguage,resolveStore:(pin,place)=>storefrontPoint(pin,place,geo),resolveSide:(path,place)=>storefrontSide(path,place,geo)}
   const improve=body.mode==='auto'&&body.preferEasyParking===true
   options.preferEasyParking=false
   let result
   if(fuel){
    const context=voice.fuelContext(fuel.id,fuel.revision)
    const type=fuel.type==='atm'?'atm':'fuel'
    const choice=await planFuelStop(context,options,fuelCandidates(context,area,localPlaces,type),plan,type)
    const latest=voice.fuelContext(fuel.id,fuel.revision)
    if(latest.end!==context.end||latest.remaining.length!==context.remaining.length)throw Error('Route changed. Try again.')
    options.points=choice.points
    options.places=choice.places
    result=corrections.apply(choice.result)
    result.station=choice.station
    result.origin=context.origin
   }else result=corrections.apply(await plan(options))
   const recalculate=async(points,signal,preferEasyParking=false)=>{
    // Reroutes retain the unvisited suffix and replace the origin with GPS.
    const places=Array.isArray(options.places)?[null,...options.places.slice(1-points.length)]:[]
    const next=corrections.apply(await plan({...options,points,places,preferEasyParking},undefined,signal))
    return {...next,terrain:profile(next.path)}
   }
   return send({...result,terrain:profile(result.path),voiceId:voice.setRoute(result,body.mode,recalculate,options.points,improve,!fuel&&body.gpsStart===true),optimizing:improve})
  }
  if(req.url==='/sample')return send(parse('$GPGGA,123519,4807.038,N,01131.000,E,1,08,0.9,545.4,M,46.9,M,,*47'))
  if(req.url==='/gps'){
   const receiver=pollGPS(device,baud)
   if(body.voiceId===voice.status().id){
    displayedRoute=body.voiceId
    voice.update(gps.position())
   }
   return send({...receiver,voice:{...voice.status(body.after??0,body.voiceId,body.routeRevision,body.signalBox),editLock:mapEditLock(),changeCount:corrections.count()}})
  }
  if(req.url==='/ask'||req.url==='/search'){
   const query=q.trim().slice(0,350), {hits,mode}=await retrieve(query,lib)
   return send({hits,mode,...(req.url==='/ask'?await answer(query,hits):{})})
  }
  throw Error('Unknown request')
 }catch(e){res.writeHead(400);res.end(JSON.stringify({error:e.message}))}
})
server.listen(Number(process.env.PORT??4185),'127.0.0.1',()=>console.log('http://127.0.0.1:'+server.address().port))
try{cleanupVision()}catch{}
process.on('exit',()=>{closeMapIntent();stopTranslation();stopVision();runtime.stop();refresh.stop();voice.setRoute(null);playback.close();gps.connect('')})
for(const sig of ['SIGINT','SIGTERM'])process.on(sig,()=>process.exit())
server.once('listening',()=>{
 if(process.env.LAUNCH_FIELD==='1'){
  const url='http://127.0.0.1:'+server.address().port
  const opener=spawn(process.platform==='linux'?'/usr/bin/xdg-open':'/usr/bin/open',[url])
  opener.on('error',()=>console.error('Open '+url+' in a local browser.'))
 }
})
