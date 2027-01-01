import {execFile} from 'node:child_process'
import {promisify} from 'node:util'
import {homedir} from 'node:os'
import {join,resolve} from 'node:path'
import {existsSync} from 'node:fs'
import {mkdir,readFile,rename,unlink,writeFile} from 'node:fs/promises'
const exec=promisify(execFile)
const run=async(file,args)=>(await exec(file,args,{timeout:15000})).stdout.trim()
const label='org.fieldbook.usb-launch'
const domain='gui/'+process.getuid?.()
const agents=join(homedir(),'Library','LaunchAgents')
const folder=join(homedir(),'Library','Application Support','Fieldbook','Startup')
const plist=join(agents,label+'.plist')
const helper=join(folder,'mount.zsh')

// launchd invokes this local script at login, on mount and on /Volumes changes.
// Remember the current attachment so other volumes do not reopen a closed app.
export const watcher=String.raw`#!/bin/zsh
set -eu
uuid=$1
hash=$2
intel=$3
marker="$0.attached"
if ! info=$(/usr/sbin/diskutil info -plist "$uuid" 2>/dev/null); then
 /bin/rm -f "$marker"
 exit 0
fi
field(){ /usr/bin/plutil -extract "$1" raw -o - - <<< "$info"; }
root=$(field MountPoint 2>/dev/null || true)
if [[ -z "$root" || ! -d "$root" ]]; then
 /bin/rm -f "$marker"
 exit 0
fi
[[ $(field VolumeUUID) == "$uuid" && $(field Internal) == false && $(field BusProtocol) == USB ]] || exit 0
app="$root/Fieldbook.app"
[[ -d "$app" ]] || exit 0
key="$uuid:$hash:$intel:$(/usr/bin/stat -f %d "$root")"
if [[ -f "$marker" && $(<"$marker") == "$key" ]]; then exit 0; fi
if ! /bin/ps -ax -o comm= | /usr/bin/grep -Fxq "$app/Contents/MacOS/Electron"; then
 /usr/bin/codesign --verify --strict --all-architectures -R "=cdhash H\"$hash\" or cdhash H\"$intel\"" "$app"
 /usr/bin/open "$app"
fi
print -r -- "$key" > "$marker"
`
function xml(value){
 return '<string>'+value.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')+'</string>'
}
export function configuration(uuid,hash,intel=hash){
 const args=['/bin/zsh','-f',helper,uuid,hash,intel]
 return '<?xml version="1.0" encoding="UTF-8"?>\n<plist version="1.0"><dict>'+
  '<key>Label</key>'+xml(label)+'<key>ProgramArguments</key><array>'+args.map(xml).join('')+'</array>'+
  '<key>RunAtLoad</key><true/><key>StartOnMount</key><true/><key>WatchPaths</key><array><string>/Volumes</string></array><key>ThrottleInterval</key><integer>1</integer>'+
  '<key>LimitLoadToSessionType</key><string>Aqua</string></dict></plist>\n'
}
export function eligible(disk,root){
 return disk.Internal===false&&disk.BusProtocol==='USB'&&disk.MountPoint===root&&/^[0-9a-f-]{36}$/i.test(disk.VolumeUUID)
}
export function sameRegistration(previous,current){
 // Only the two pinned CDHashes may differ. Preserve the drive and helper.
 const mask=xml=>xml.replace(/<string>[a-f0-9]{40}<\/string>/g,'<string>HASH</string>')
 return mask(previous)===mask(current)
}
async function identity(){
 const root=resolve(process.env.FIELD_ARCHIVES||'runtime/archives','..')
 const app=join(root,'Fieldbook.app')
 const resources=join(app,'Contents/Resources/app')
 const universal=existsSync(join(resources,'universal.cjs'))
 const core=universal&&process.arch==='x64'?join(root,'Runtime/mac-x64/resources/app/core'):join(resources,'core')
 if(process.platform!=='darwin'||process.execPath!==join(core,'node'))return null
 const data=await run('/usr/sbin/diskutil',['info','-plist',root])
 const disk=JSON.parse(await new Promise((ok,fail)=>{
  const proc=execFile('/usr/bin/plutil',['-convert','json','-o','-','-'],(e,out)=>e?fail(e):ok(out))
  proc.stdin.end(data)
 }))
 if(!eligible(disk,root))return null
 async function signature(arch){
  const {stderr}=await exec('/usr/bin/codesign',['-dv','--verbose=4',...arch,app])
  const hash=stderr.match(/^CDHash=([a-f0-9]{40})$/m)?.[1]
  if(!hash)throw Error('Cannot identify the signed app.')
  return hash
 }
 if(!universal)return configuration(disk.VolumeUUID,await signature([]))
 return configuration(disk.VolumeUUID,await signature(['-a','arm64']),await signature(['-a','x86_64']))
}
async function loaded(){
 try{await run('/bin/launchctl',['print',domain+'/'+label]);return true}catch{return false}
}
async function atomic(file,data){
 const tmp=file+'.'+process.pid+'.tmp'
 await writeFile(tmp,data,{mode:0o600,flag:'wx'})
 await rename(tmp,file)
}
async function remove(){
 if(await loaded())await run('/bin/launchctl',['bootout',domain+'/'+label])
 for(const file of [plist,helper,helper+'.attached',join(folder,'mount.js')])if(existsSync(file))await unlink(file)
}
let busy=false
async function bootstrap(){
 for(let attempt=0;;attempt++){
  try{await run('/bin/launchctl',['bootstrap',domain,plist]);return}
  catch(e){
   if(e.code!==5||attempt===4)throw e
   await new Promise(done=>setTimeout(done,750))
  }
 }
}
export async function startup(action='status'){
 if(busy)throw Error('Startup settings are busy.')
 busy=true
 try{
  if(process.platform==='win32')return await (await import('./startup-windows.js')).windowsStartup(action)
  if(action==='disable'){await remove();return {available:true,enabled:false}}
  if(action==='refresh'&&(process.platform!=='darwin'||!existsSync(plist)||!existsSync(helper)||!await loaded()))return
  const config=await identity()
  const installed=existsSync(plist)
  if(!config)return {available:false,enabled:false,installed}
  if(action==='refresh'){
   const previous=await readFile(plist,'utf8')
   if(previous===config||!sameRegistration(previous,config)||await readFile(helper,'utf8')!==watcher)return
   await run('/bin/launchctl',['bootout',domain+'/'+label])
   try{
    await atomic(plist,config)
    await bootstrap()
   }catch(error){
    await atomic(plist,previous)
    await bootstrap()
    throw error
   }
  }
  if(action==='enable'){
   await mkdir(agents,{recursive:true})
   await mkdir(folder,{recursive:true,mode:0o700})
   await remove()
   try{
    await atomic(helper,watcher)
    await atomic(plist,config)
    await bootstrap()
   }catch(e){await remove();throw e}
  }
  const present=existsSync(plist)
  const enabled=present&&existsSync(helper)&&await readFile(plist,'utf8')===config&&await readFile(helper,'utf8')===watcher&&await loaded()
  return {available:true,enabled,installed:present}
 }finally{busy=false}
}
