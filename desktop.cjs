const {app,BrowserWindow,dialog,session,nativeTheme}=require('electron')
const {spawn}=require('node:child_process')
const path=require('node:path')
const fs=require('node:fs')
const root=path.join(__dirname,'core')
const test=process.argv.includes('--fieldbook-check')
let server,main,origin,quitting=false
const {ipcMain,shell}=require('electron')
const docs=require('./personal.cjs').personal(path.resolve(process.execPath,'../../../..'))
let documentsBusy=false
ipcMain.handle('personal',async(event,action,arg)=>{
 if(!main||event.sender!==main.webContents||event.senderFrame!==main.webContents.mainFrame||
    event.senderFrame.url!==origin+'/'||documentsBusy)throw Error('Documents unavailable')
 documentsBusy=true
 try{
  if(action==='guide'){
   if(arg==='drugs')return await shell.openExternal('https://medicalguidelines.msf.org/sites/default/files/pdf/guideline-339-en.pdf')
   if(arg==='clinical')return await shell.openExternal('https://medicalguidelines.msf.org/sites/default/files/pdf/guideline-170-en.pdf')
   throw Error('Unknown reference')
  }
  if(action==='search')return await docs.search(arg)
  if(action==='folder'){
   if(await shell.openPath(await docs.folder()))throw Error()
   return true
  }
  if(action==='preview'){main.previewFile(await docs.resolve(arg));return true}
  if(action==='add'){
   const pick=await dialog.showOpenDialog(main,{title:'Copy to Personal Documents',buttonLabel:'Copy to USB',properties:['openFile','multiSelections','dontAddToRecent']})
   let copied=0,failed=0
   for(const file of pick.filePaths){
    try{
     if(await docs.copy(file,async name=>{
      const {response}=await dialog.showMessageBox(main,{type:'question',message:name+' already exists on the drive.',detail:'Replace overwrites the USB copy. Keep Both creates a numbered copy.',buttons:['Skip','Keep Both','Replace'],defaultId:0,cancelId:0})
      return ['skip','both','replace'][response]
     }))copied++
    }catch{failed++}
   }
   return {copied,failed,skipped:pick.filePaths.length-copied-failed}
  }
 }catch{throw Error('Check the drive, file permissions and free space.')}
 finally{documentsBusy=false}
})
function fail(e){
 console.error(e)
 if(!test)dialog.showErrorBox('Fieldbook could not start',String(e))
 app.exit(1)
}
const themeFile=path.join(app.getPath('userData'),'appearance.txt')
const themes=['system','light','dark']
let theme='system'
try{
 const saved=fs.readFileSync(themeFile,'utf8').trim()
 if(themes.includes(saved))theme=saved
}catch{}
nativeTheme.themeSource=theme
ipcMain.handle('appearance',(event,value)=>{
 if(!main||event.sender!==main.webContents||event.senderFrame!==main.webContents.mainFrame||
    event.senderFrame.url!==origin+'/')throw Error('Appearance unavailable')
 if(value!==undefined){
  if(!themes.includes(value))throw Error('Invalid appearance')
  fs.mkdirSync(path.dirname(themeFile),{recursive:true})
  const temp=themeFile+'.'+process.pid
  fs.writeFileSync(temp,value,{mode:0o600})
  fs.renameSync(temp,themeFile)
  nativeTheme.themeSource=value
 }
 return nativeTheme.themeSource
})
const windowColor=()=>nativeTheme.shouldUseDarkColors?'#141619':'#f2f4f7'
nativeTheme.on('updated',()=>{
 for(const win of BrowserWindow.getAllWindows())win.setBackgroundColor(windowColor())
})
function windowFor(parent){
 const win=new BrowserWindow({width:1240,height:900,minWidth:780,minHeight:620,show:!test,parent,
  backgroundColor:windowColor(),webPreferences:{preload:parent?undefined:path.join(__dirname,'personal-preload.cjs'),backgroundThrottling:!test,nodeIntegration:false,contextIsolation:true,sandbox:true,partition:'fieldbook'}})
 win.webContents.on('will-navigate',(e,url)=>{if(!url.startsWith(origin+'/'))e.preventDefault()})
 win.webContents.setWindowOpenHandler(({url})=>{
  if(url.startsWith(origin+'/original/'))windowFor(win).loadURL(url)
  return {action:'deny'}
 })
 return win
}
app.commandLine.appendSwitch('disable-background-networking')
app.whenReady().then(()=>{
 const ses=session.fromPartition('fieldbook')
 ses.setPermissionRequestHandler((wc,perm,cb)=>cb(false))
 ses.webRequest.onBeforeRequest((d,cb)=>cb({cancel:!d.url.startsWith(origin+'/')&&!/^(blob:|chrome-extension:|chrome:|data:|about:)/.test(d.url)}))
 server=spawn(path.join(root,'node'),['server.js'],{cwd:root,env:{FIELD_GPS_PREFS:test?'':path.join(app.getPath('userData'),'receiver.json'),FIELD_AUTO_NAIP:test?'0':'1',FIELD_GPU:process.env.FIELD_GPU||'auto',FIELD_IVF:process.env.FIELD_IVF||'1',FIELD_PROBES:process.env.FIELD_PROBES||'0',FIELD_RERANK:process.env.FIELD_RERANK==='0'?'0':'1',FIELD_ARCHIVES:path.join(path.dirname(path.dirname(path.dirname(process.execPath))),'..','Archives'),PATH:'/usr/bin:/bin',PORT:'0',HOME:app.getPath('home'),TMPDIR:app.getPath('temp')},stdio:['ignore','pipe','pipe']})
 let error=''
 server.stderr.on('data',b=>{error=(error+b).slice(-1000)})
 server.on('error',fail)
 server.on('exit',()=>{if(!quitting)fail(error||'Local service stopped')})
 server.stdout.once('data',async data=>{
  try{
   origin=String(data).trim()
   if(!/^http:\/\/127\.0\.0\.1:\d+$/.test(origin))throw Error('Invalid service URL')
   main=windowFor()
   main.on('closed',()=>app.quit())
   await main.loadURL(origin+'/')
   if(test){
    const filesReady=await main.webContents.executeJavaScript("window.personal.search('').then(v=>Number.isInteger(v.total))")
    if(!filesReady)throw Error("Personal documents unavailable")
    const result=await main.webContents.executeJavaScript("(async()=>{for(let n=0;n<240;n++){if(document.querySelector('#sampleTrip:enabled')&&document.querySelector('#go:enabled'))break;await new Promise(r=>setTimeout(r,250))}document.querySelector('#sampleTrip').click();for(let n=0;n<240;n++){if(document.querySelector('#directions button'))break;await new Promise(r=>setTimeout(r,250))}return [document.querySelector('#inventory').textContent,document.querySelector('#distance').textContent,document.querySelector('#model').textContent]})()")
    const voiceReady=await main.webContents.executeJavaScript("!document.querySelector('#voiceStart').disabled && !!document.querySelector('#voiceTest') && !!document.querySelector('#voiceStop')")
    if(!voiceReady)throw Error('Voice controls unavailable '+JSON.stringify(result))
    console.log(JSON.stringify(result))
    if(!result[1].includes('km'))throw Error('Route smoke test failed')
    app.quit()
   }
  }catch(e){fail(e)}
 })
}).catch(fail)
app.on('before-quit',()=>{quitting=true;server?.kill()})
process.on('exit',()=>server?.kill())
app.on('window-all-closed',()=>app.quit())
