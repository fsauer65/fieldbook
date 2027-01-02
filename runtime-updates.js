import elevationAreas from './scripts/elevation-areas.json' with {type:'json'}
import {spawn} from 'node:child_process'
import {createInterface} from 'node:readline'
import {join,resolve} from 'node:path'
import {existsSync,mkdirSync,readFileSync,writeFileSync,renameSync,rmSync} from 'node:fs'
import {readerPath} from './runtime-paths.js'
import activation from './activate.cjs'

const day=86400000
const archivesByPlatform={mac:'mac-universal.zip','win-x64':'windows-x64.zip','win-arm64':'windows-arm64.zip',
 'linux-x64':'linux-x64.zip','linux-arm64':'linux-arm64.zip'}
const all=Object.keys(archivesByPlatform)
const intervals={daily:day,weekly:7*day,startup:Infinity,manual:Infinity}
const read=file=>JSON.parse(readFileSync(file,'utf8'))
function save(file,value){
 writeFileSync(file+'.tmp',JSON.stringify(value),{flush:true})
 renameSync(file+'.tmp',file)
}
export function runtimeUpdates({archives,refresh,restart,refreshStartup,launch=spawn,clock=Date.now}){
 const drive=archives&&resolve(archives,'..')
 const stamp=drive&&join(drive,'Fieldbook.release.json')
 if(!stamp||!existsSync(stamp))return {request:()=>({enabled:false}),stop(){},busy:()=>false}
 const t=activation.transaction(drive)
 const settings=join(archives,'Settings'),file=join(settings,'runtime-updates.json')
 const failed=join(t.work,'failed'),pending=join(t.work,'optional.json')
 let installed,localBuild,installedPlatforms
 try{
  const release=read(stamp)
  installed=release.tag
  installedPlatforms=release.platforms??all
  localBuild=release.localBuild
  if(typeof installed!=='string')throw Error()
 }catch{
  // An unreadable release marker must not prevent the offline library opening.
  return {request:()=>({enabled:false}),stop(){},busy:()=>false}
 }
 let prefs={channel:installed.includes('-preview.')?'preview':'stable',schedule:'daily',last:0}
 try{prefs={...prefs,...read(file)}}catch{}
 let report=prefs.report||{},cached=!!report.pin
 if(report.pin?.tag===installed&&(!report.sameVersion||installedPlatforms.length===all.length)){
  report={data:report.data};prefs.report=report;cached=false
 }
 let message='',task='',worker,started=false,ready=false,attempt=0,queue=[]
 let validating=existsSync(t.trial),cleaning=false
 const deferred=!validating&&!existsSync(t.committed)&&existsSync(join(t.work,'ready.json'))
 if(deferred)message='A platform update is ready. Open this drive on the computer that prepared it to finish.'
 function persist(){
  mkdirSync(settings,{recursive:true})
  save(file,prefs)
 }
 function status(){
  if(report.data?.elevation&&existsSync(join(archives,'Maps','elevation','terrain.sqlite')))delete report.data.elevation
  const {pin,...details}=report
  const parts=pin&&Object.fromEntries(Object.entries(archivesByPlatform).map(([key,name])=>[key,pin.assets[name]]))
  return {enabled:true,schedule:prefs.schedule,channel:prefs.channel,last:prefs.last,...details,installed,localBuild,message,task,ready,queued:queue.length,
   host:activation.host,installedPlatforms,parts,shared:pin?.assets['preparation-tools.zip'],deferred,
   version:pin?.tag,bytes:pin&&Object.values(pin.assets).reduce((n,a)=>n+a.size,0)}
 }
 function run(mode,input){
  return new Promise((resolve,reject)=>{
   const child=launch(readerPath,['-IB','scripts/runtime_update.py',mode,drive],{stdio:'pipe',windowsHide:true})
   worker=child
   let last='',error=''
   createInterface({input:child.stdout}).on('line',line=>{
    last=line
    if(mode==='stage')message=line.slice(0,180)
   })
   child.stderr.on('data',chunk=>{error=(error+chunk).slice(-300)})
   child.on('error',reject)
   child.stdin.on('error',()=>{})
   child.stdin.end(mode==='validate'?undefined:JSON.stringify(input))
   child.once('close',code=>{
    if(worker===child)worker=null
    if(code!==0)return reject(Error(error.trim()||'Update interrupted. Retry when connected.'))
    try{resolve(mode==='check'?JSON.parse(last):null)}catch{reject(Error('Invalid update report.'))}
   })
  })
 }
 function optional(){
  if(!queue.length||ready||validating||task||refresh.status().active)return
  const [name,scope]=queue[0].split(':')
  try{
   refresh.start(name,scope,success=>{
    queue.shift()
    if(success){
     if(name!=='elevation'||!scope||scope==='US'||refresh.status().data?.elevation?.ready)delete report.data?.[name]
     try{persist()}catch{}
    }
    else message=name==='elevation'?'Elevation is incomplete. Resume in Data updates.':'An optional update failed. Retry in Data updates.'
    try{
     if(queue.length)save(pending,queue)
     else rmSync(pending,{force:true})
    }catch{message='Could not save download progress.'}
    optional()
   })
  }catch(error){message=error.message;queue=[]}
 }
 async function check(){
  task='checking'
  message=''
  attempt=clock()
  try{
   const result=await run('check',{channel:prefs.channel})
   report=result
   prefs.report=result
   cached=false
   if(!result.incomplete){
    prefs.last=clock()
    persist()
   }else message='Some release information is unavailable. Check again when online.'
  }catch(error){message=error.message}
  finally{task='';optional()}
 }
 async function prepare(platforms){
  task='preparing'
  message='Preparing the update…'
  try{
   // Reconfirm a cached offer against GitHub before trusting any asset hashes.
   if(cached){
    const fresh=await run('check',{channel:prefs.channel})
    const same=fresh.pin&&JSON.stringify(fresh.pin)===JSON.stringify(report.pin)&&
     JSON.stringify(fresh.required)===JSON.stringify(report.required)
    if(fresh.incomplete||!same||fresh.blocked)throw Error('Check for updates again before downloading.')
    report=fresh
    cached=false
   }
   await run('stage',{...report,platforms})
   ready=true
   message='Ready to restart.'
  }catch(error){message=error.message}
  finally{task='';optional()}
 }
 async function initialize(){
  if(deferred)return
  if(validating){
   task='validating'
   try{
    await run('validate',{})
    t.commit()
    validating=false
   }catch{
    message='Compatibility checks failed. Restoring the previous version…'
    setTimeout(restart,250)
    return
   }finally{task=''}
  }
  // Only the next runtime transaction needs the staging paths to be free.
  if(existsSync(t.committed)){
   cleaning=true
   // The host pins the installed runtime. Never enroll a new drive or
   // change that pin before a trial has passed validation.
   const startupDone=Promise.resolve().then(refreshStartup).catch(()=>{
    message='Could not refresh automatic startup. Check Settings → Startup.'
   })
   void t.cleanup(startupDone).catch(error=>{
    message='Cleanup will resume next launch ('+(error.code||'unknown error')+').'
   }).finally(()=>{cleaning=false})
  }
  if(existsSync(failed)){
   message=readFileSync(failed,'utf8')
   rmSync(failed,{force:true})
   return
  }
  if(existsSync(pending)){
   const stored=read(pending)
   queue=Array.isArray(stored)?stored.filter(n=>['usda','food-images','overture','wikimed','dailymed','elevation'].includes(n)||
    (typeof n==='string'&&n.startsWith('elevation:')&&Object.hasOwn(elevationAreas,n.slice(10)))):[]
   optional()
  }
  tick(true)
 }
 function tick(startup=false){
  if(!started||task||ready||validating||deferred)return
  if(queue.length)return optional()
  if(prefs.schedule==='manual')return
  if((startup&&prefs.schedule==='startup')||
      (clock()-prefs.last>=intervals[prefs.schedule]&&(!attempt||clock()-attempt>=day/24)))void check()
 }
 const timer=setInterval(tick,60000)
 timer.unref()
 function request({action='status',schedule,channel,version,elevationScope='US',selected=[],platforms=installedPlatforms,confirmRemoval=false}){
  if(!started){
   started=true
   void initialize().catch(error=>{message=error.message})
  }
  if(action==='status')return status()
  if(deferred)throw Error(message)
  if(task||validating)throw Error('An update is in progress.')
  if(action==='restart'&&ready){
   setTimeout(restart,150)
   return status()
  }
  if(ready)throw Error('Restart Fieldbook to finish updating.')
  if(action==='save'){
   if(!Object.hasOwn(intervals,schedule)||!['stable','preview'].includes(channel))throw Error('Invalid update preference.')
   const changed=prefs.channel!==channel
   prefs={...prefs,channel,schedule}
   if(changed){cached=false;report={};delete prefs.report;prefs.last=0;attempt=0}
   persist()
   if(changed&&schedule!=='manual')void check()
  }else if(action==='check')void check()
  else if(action==='install'){
   if(version&&(cleaning||existsSync(t.committed)))throw Error(cleaning?
    'Wait for the previous runtime cleanup to finish.':'Reopen Fieldbook to retry runtime cleanup.')
   if(refresh.status().active||queue.length)throw Error('Wait for the current data update to finish.')
   if(!Array.isArray(selected)||selected.some(n=>report.data?.[n]!=='available'||report.required?.[n]))throw Error('Check for updates again.')
   if(version&&(version!==report.pin?.tag||report.blocked))throw Error('Check the runtime requirements again.')
   if(version){
    if(!Array.isArray(platforms)||!platforms.includes(activation.host)||new Set(platforms).size!==platforms.length||
       platforms.some(p=>!all.includes(p)))throw Error('Include this computer and select valid platforms.')
    if(installedPlatforms.some(p=>!platforms.includes(p))){
     if(report.sameVersion)throw Error('Keep installed platforms when adding to this release.')
     if(confirmRemoval!==true)throw Error('Confirm platform removal first.')
    }
    if(report.sameVersion&&!platforms.some(p=>!installedPlatforms.includes(p)))throw Error('Select a platform to add.')
   }
   if(!version&&!selected.length)throw Error('Choose an update.')
   if(selected.includes('elevation')&&(typeof elevationScope!=='string'||!Object.hasOwn(elevationAreas,elevationScope)))
    throw Error('Choose an elevation area')
   queue=[...new Set(selected)].map(n=>n==='elevation'&&elevationScope!=='US'?n+':'+elevationScope:n)
   if(queue.length){mkdirSync(t.work,{recursive:true});save(pending,queue)}
   if(version)void prepare(platforms)
   else optional()
  }else throw Error('Unknown update action.')
  return status()
 }
 return {request,busy:()=>deferred||ready||validating||task==='preparing',stop(){clearInterval(timer);worker?.kill()}}
}
