// Per-user enrollment is explicit. Runtime updates only refresh its digest.
import {execFile,spawn} from 'node:child_process'
import {promisify} from 'node:util'
import {existsSync} from 'node:fs'
import {copyFile,mkdir,readFile,rename,rm,writeFile} from 'node:fs/promises'
import {join,resolve,parse} from 'node:path'
import {setTimeout as wait} from 'node:timers/promises'

const exec=promisify(execFile)
export function sameWindowsDrive(saved,identity){
 return !!identity.Serial&&saved?.Serial===identity.Serial&&/^[a-f0-9]{64}$/.test(saved.Digest)
}
export async function windowsStartup(action){
 const root=resolve(process.env.FIELD_ARCHIVES,'..')
 const core=join(root,'Runtime','win-'+process.arch,'resources','app','core')
 const source=join(core,'FieldbookStartup.exe')
 const folder=join(process.env.LOCALAPPDATA,'Fieldbook','Startup')
 const helper=join(folder,'FieldbookStartup.exe')
 const config=join(folder,'drive.json')
 const link=join(process.env.APPDATA,'Microsoft','Windows','Start Menu','Programs','Startup','Fieldbook USB.lnk')
 const installed=existsSync(link)||existsSync(config)
 const enrolled=()=>existsSync(link)&&existsSync(config)&&existsSync(helper)
 if(action==='refresh'&&!enrolled())return
 async function watch(){
  const watcher=spawn(helper,['attached'],{cwd:folder,detached:true,stdio:'ignore',env:{SystemRoot:process.env.SystemRoot}})
  await new Promise((ok,fail)=>{watcher.once('spawn',ok);watcher.once('error',fail)})
  watcher.unref()
 }
 async function remove(){
  await rm(link,{force:true})
  await rm(config,{force:true})
  // The watcher terminates on the next poll after its settings disappear.
  for(let i=0;;i++){
   try{await rm(helper,{force:true});break}
   catch(e){if(i===20)throw e;await wait(250)}
  }
 }
 if(action==='disable'){await remove();return {available:true,enabled:false,installed:false}}
 const unavailable={available:false,enabled:false,installed}
 if(root!==parse(root).root||process.execPath.toLowerCase()!==join(core,'node.exe').toLowerCase()||!existsSync(source))return unavailable
 const ps=join(process.env.SystemRoot,'System32','WindowsPowerShell','v1.0','powershell.exe')
 const run=async script=>(await exec(ps,['-NoProfile','-NonInteractive','-Command',script],
  {windowsHide:true,timeout:60000,env:{...process.env,FB_LINK:link,FB_HELPER:helper}})).stdout.trim()
 if((await exec(source,['usb',root],{windowsHide:true,timeout:20000})).stdout.trim()!=='true')return unavailable
 if(action==='status'&&!installed)return {available:true,enabled:false,installed}
 // A cold scan over emulated USB can take several minutes. Always verify the entire runtime.
 const identity=JSON.parse((await exec(source,['identify',root],{windowsHide:true,timeout:600000})).stdout)
 if(!identity.Serial||!/^[a-f0-9]{64}$/.test(identity.Digest))return unavailable
 const contents=JSON.stringify(identity)
 if(action==='refresh'){
  if(!enrolled())return
  const previous=await readFile(config,'utf8')
  if(previous===contents||!sameWindowsDrive(JSON.parse(previous),identity))return
  // The running watcher exits when drive.json changes. Preserve the user's
  // shortcut and its Windows startup permissions.
  const tmp=config+'.'+process.pid+'.tmp'
  await writeFile(tmp,contents,{flag:'wx'})
  try{await rename(tmp,config)}finally{await rm(tmp,{force:true})}
  await watch()
 }
 if(action==='enable'){
  await mkdir(folder,{recursive:true})
  await remove()
  try{
   await copyFile(source,helper)
   await writeFile(config,contents,{flag:'wx'})
   await run("$ErrorActionPreference='Stop'; $s=(New-Object -ComObject WScript.Shell).CreateShortcut($env:FB_LINK); $s.TargetPath=$env:FB_HELPER; $s.Description='Open Fieldbook on the enrolled USB drive'; $s.Save()")
   await watch()
  }catch(err){await remove();throw err}
 }
 return {available:true,installed:existsSync(link),enabled:existsSync(helper)&&existsSync(link)&&existsSync(config)&&await readFile(config,'utf8')===contents}
}
