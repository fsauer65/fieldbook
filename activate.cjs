// Runs outside the kit while it is being replaced. Only these paths can move.
const fs=require('node:fs')
const {join}=require('node:path')
const {spawn,execFileSync}=require('node:child_process')
const {setTimeout:delay}=require('node:timers/promises')
const {existsSync:exists,renameSync:move,mkdirSync:mkdir}=fs
const kit=['Prepare Fieldbook','Start Fieldbook.cmd','Start Fieldbook.sh','Fieldbook.sha256.json',
 'Fieldbook.release.json','Runtime','Fieldbook.app']
const allowed=new Set(['BrandedFoods.sqlite','OpenFoodFacts.sqlite','DailyMed.sqlite'])
const host=process.platform==='darwin'?'mac':(process.platform==='win32'?'win':'linux')+'-'+process.arch
function platforms(root){
 return JSON.parse(fs.readFileSync(join(root,'Fieldbook.release.json'),'utf8')).platforms
}
// Removable volumes can leave entries behind during recursive deletion.
// Retry the whole tree with a fresh directory listing, off the server thread.
async function discard(path){
 for(let attempt=0;;attempt++){
  try{
   await fs.promises.rm(path,{recursive:true,force:true})
   if(!fs.lstatSync(path,{throwIfNoEntry:false}))return
   throw Object.assign(Error('Incomplete cleanup'),{code:'ENOTEMPTY'})
  }catch(error){
   if(attempt>=4||!['ENOTEMPTY','EBUSY','EPERM','EMFILE','ENFILE','ENOENT'].includes(error.code))throw error
   await delay(200*(attempt+1))
  }
 }
}
function transaction(drive){
 const work=join(drive,'.fieldbook-update'),next=join(work,'next'),old=join(work,'previous')
 const journal=join(work,'ready.json'),trial=join(work,'trial'),committed=join(work,'committed')
 const hasUpdate=()=>exists(journal)||exists(trial)||exists(committed)
 function entries(){
  const files=JSON.parse(fs.readFileSync(journal,'utf8'))
  if(!Array.isArray(files)||!files.every(file=>allowed.has(file)))throw Error('Invalid update inventory')
  return [...new Set(files)].map(file=>join('Archives',file)).concat(kit)
 }
 function rollback(){
  for(const name of entries().reverse()){
   const saved=join(old,name),live=join(drive,name)
   if(!exists(saved)){
    if(name==='Fieldbook.app'&&exists(join(old,'without-mac'))&&exists(live))move(live,join(next,name))
    continue
   }
   if(exists(live))move(live,join(next,name))
   move(saved,live)
  }
  fs.writeFileSync(join(work,'failed'),'The previous version was restored. Check for updates to retry.')
  fs.rmSync(trial,{force:true})
  fs.rmSync(journal,{force:true})
  for(const path of [next,old])fs.rmSync(path,{recursive:true,force:true})
 }
 function activate(){
  if(exists(old)){rollback();return}
  const names=entries()
  const hasMac=root=>platforms(root)?.includes('mac')??true
  const fromMac=hasMac(drive),toMac=hasMac(next)
  for(const name of names){
   for(const base of [drive,next]){
    if(name==='Fieldbook.app'&&!(base===drive?fromMac:toMac)){
     if(exists(join(base,name)))throw Error('Unexpected Mac app')
     continue
    }
    if(fs.lstatSync(join(base,name)).isSymbolicLink())throw Error('Unexpected link')
   }
  }
  mkdir(join(old,'Archives'),{recursive:true})
  try{
   if(!fromMac)fs.writeFileSync(join(old,'without-mac'),'',{flush:true})
   for(const name of names){
    if(name!=='Fieldbook.app'||fromMac)move(join(drive,name),join(old,name))
    if(name!=='Fieldbook.app'||toMac)move(join(next,name),join(drive,name))
   }
   fs.writeFileSync(trial,'pending',{flush:true})
  }catch(error){rollback();throw error}
 }
 function commit(){
  if(exists(trial))move(trial,committed)
 }
 async function cleanup(startupDone){
  if(!exists(committed))return
  await fs.promises.rm(journal,{force:true})
  for(const path of [old,next,join(work,'cache')])await discard(path)
  for(const name of await fs.promises.readdir(work)){
   if(/^runner-[A-Za-z0-9]{6}$/.test(name))await discard(join(work,name))
  }
  // Keep the retry marker if the app exits during the host's digest scan.
  await startupDone
  await fs.promises.unlink(committed)
 }
 return {hasUpdate,activate,rollback,commit,cleanup,trial,committed,work}
}

// The new process gets one attempt. A later launch with an unfinished trial rolls back.
function intercept(drive,core){
 const t=transaction(drive)
 if(!t.hasUpdate()||exists(t.committed))return false
 // A deferred update may be opened on a different computer. Keep the old
 // runtime live there until a selected host can start the trial.
 if(!exists(join(t.work,'previous'))){
  try{
   if(platforms(join(t.work,'next'))?.includes(host)===false)return false
  }catch{
   // Let the runner reject a damaged stamp and relaunch the current kit.
  }
 }
 if(exists(t.trial)&&process.env.FIELDBOOK_TRIAL==='1'){
  delete process.env.FIELDBOOK_TRIAL
  return false
 }
 const win=process.platform==='win32'
 const bin=win?'node.exe':'node'
 // Keep a standalone launcher on the drive until activation is confirmed.
 const dir=fs.mkdtempSync(join(t.work,'runner-'))
 for(const file of [bin,'activate.cjs',...(win?fs.readdirSync(core).filter(f=>/\.dll$/i.test(f)):[])])
  fs.copyFileSync(join(core,file),join(dir,file))
 const child=spawn(join(dir,bin),[join(dir,'activate.cjs'),drive,String(process.pid)],{
  cwd:drive,detached:true,stdio:'ignore',windowsHide:true})
 child.unref()
 return true
}
module.exports={transaction,intercept,host}
if(require.main===module){
 const [drive,parent]=process.argv.slice(2)
 if(!drive||!/^\d+$/.test(parent))throw Error('Expected a drive and parent process ID')
 const t=transaction(drive)
 const timer=setInterval(()=>{
  if(parent!=='0'){
   try{process.kill(Number(parent),0);return}catch(error){if(error.code!=='ESRCH')throw error}
  }
  clearInterval(timer)
  if(!t.hasUpdate()||exists(t.committed))return
  try{
   // Restart Later may leave the kit on a removable drive for days.
   // Use the current reader, and never gate a rollback on the new signature.
   if(process.platform==='darwin'&&!exists(join(t.work,'previous'))){
    const core=join(drive,process.arch==='arm64'?'Fieldbook.app/Contents/Resources/app/core':'Runtime/mac-x64/resources/app/core')
    execFileSync(join(core,'runtime/reader/bin/python3'),['-IB','scripts/runtime_update.py','preactivate',drive],{cwd:core})
   }
   t.activate()
  }catch(error){
   fs.writeFileSync(join(t.work,'failed'),error.message)
   if(exists(join(t.work,'previous')))return
   fs.rmSync(join(t.work,'ready.json'),{force:true})
  }
  const [cmd,args]=process.platform==='win32'?[join(drive,'Runtime',process.arch==='arm64'?'win-arm64':'win-x64','Fieldbook.exe'),[]]:
   process.platform==='darwin'?[join(drive,'Fieldbook.app/Contents/MacOS/Electron'),[]]:
   ['/bin/sh',[join(drive,'Start Fieldbook.sh')]]
  const launched=spawn(cmd,args,{cwd:drive,detached:true,stdio:'ignore',env:{...process.env,FIELDBOOK_TRIAL:'1'}})
  launched.on('error',()=>{
   if(exists(t.trial))t.rollback()
  })
  launched.unref()

 },250)
}
