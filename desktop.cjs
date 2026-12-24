const {app,BrowserWindow,dialog,session}=require('electron')
const {spawn}=require('node:child_process')
const path=require('node:path')
const fs=require('node:fs')
const root=path.join(__dirname,'core')
const test=process.argv.includes('--fieldbook-check')
let server,main,origin,quitting=false
function fail(e){
 console.error(e)
 if(!test)dialog.showErrorBox('Fieldbook could not start',String(e))
 app.exit(1)
}
function windowFor(parent){
 const win=new BrowserWindow({width:1240,height:900,minWidth:780,minHeight:620,show:!test,parent,
  backgroundColor:'#f5f4ec',webPreferences:{nodeIntegration:false,contextIsolation:true,sandbox:true,partition:'fieldbook'}})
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
 server=spawn(path.join(root,'node'),['server.js'],{cwd:root,env:{FIELD_RERANK:process.env.FIELD_RERANK==='0'?'0':'1',FIELD_ARCHIVES:path.join(path.dirname(path.dirname(path.dirname(process.execPath))),'..','Archives'),PATH:'/usr/bin:/bin',PORT:'0',HOME:app.getPath('home'),TMPDIR:app.getPath('temp')},stdio:['ignore','pipe','pipe']})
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
    const result=await main.webContents.executeJavaScript("(async()=>{for(let n=0;n<120;n++){if(document.querySelector('#sampleTrip'))break;await new Promise(r=>setTimeout(r,250))}document.querySelector('#sampleTrip').click();for(let n=0;n<120;n++){if(document.querySelector('#directions button'))break;await new Promise(r=>setTimeout(r,250))}return [document.querySelector('#inventory').textContent,document.querySelector('#distance').textContent,document.querySelector('#model').textContent]})()")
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
