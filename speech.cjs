// Resolve voice names locally. Text travels via stdin and never becomes a command.
const {execFile}=require('node:child_process')
const {promisify}=require('node:util')
const run=promisify(execFile)
const windows=process.platform==='win32'
const mac=process.platform==='darwin'
const exe=mac?'/usr/bin/say':windows?require('node:path').join(process.env.SystemRoot,'System32','WindowsPowerShell','v1.0','powershell.exe'):'/usr/bin/espeak-ng'
const ps=code=>['-NoProfile','-NonInteractive','-Command',
 '[Console]::InputEncoding=[Console]::OutputEncoding=[Text.Encoding]::UTF8; Add-Type -AssemblyName System.Speech; $s=New-Object System.Speech.Synthesis.SpeechSynthesizer; '+code]

function macVoices(text){
 const voices=new Map()
 for(const line of text.split('\n')){
  const m=line.match(/^(.+?)\s+([a-z]{2,3})_\w+\s+#/)
  if(!m)continue
  const code=m[2]==='nb'?'no':m[2]
  if(!voices.has(code)||voices.get(code).includes('('))voices.set(code,m[1])
 }
 return voices
}
function speech(){
 let current,loaded
 async function load(){
  if(mac)return macVoices((await run(exe,['-v','?'])).stdout)
  const args=windows?ps('$s.GetInstalledVoices() | Where-Object Enabled | ForEach-Object { $_.VoiceInfo.Culture.Name }'):['--voices']
  const {stdout}=await run(exe,args,{windowsHide:true})
  const map=new Map()
  for(const line of stdout.split('\n')){
   const locale=windows?line.trim():line.trim().split(/\s+/)[1]
   if(!/^[a-z]{2,3}(-[a-zA-Z0-9]+)*$/.test(locale))continue
   const code=locale.split('-')[0]
   if(!map.has(code))map.set(code,locale)
  }
  return map
 }
 function stop(){current?.kill();current=null}
 async function handle(action,lang,text){
  if(action==='stop')return stop()
  if(!loaded)loaded=load().catch(()=>new Map())
  const voices=await loaded
  if(action==='languages')return [...voices.keys()]
  const voice=voices.get(lang)
  if(action!=='play'||!voice||typeof text!=='string'||!text.trim()||text.length>5000)throw Error('Speech unavailable')
  stop()
  const args=mac?['-v',voice]:windows?ps("$s.SelectVoice(($s.GetInstalledVoices() | Where-Object { $_.Enabled -and $_.VoiceInfo.Culture.Name -eq '"+voice+"' } | Select-Object -First 1).VoiceInfo.Name); $s.Speak([Console]::In.ReadToEnd())"):['-v',voice,'--stdin']
  return new Promise((resolve,reject)=>{
   const child=current=execFile(exe,args,{windowsHide:true,timeout:300000},err=>{
    const stopped=current!==child
    if(!stopped)current=null
    if(err&&!stopped)reject(Error('Speech unavailable'))
    else resolve()
   })
   child.stdin.on('error',()=>{})
   child.stdin.end(text.replace(/\[\[|\]\]/g,' '))
  })
 }
 return {handle,stop}
}
module.exports={speech,macVoices}
