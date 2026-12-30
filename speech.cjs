// Resolve voice names locally. Text travels via stdin and never becomes a command.
const {execFile}=require('node:child_process')
const {promisify}=require('node:util')
const run=promisify(execFile)
const windows=process.platform==='win32'
const mac=process.platform==='darwin'
const exe=mac?'/usr/bin/say':windows?require('node:path').join(process.env.SystemRoot,'System32','WindowsPowerShell','v1.0','powershell.exe'):'/usr/bin/espeak-ng'
const ps=code=>['-NoProfile','-NonInteractive','-Command',
 '[Console]::InputEncoding=[Console]::OutputEncoding=[Text.Encoding]::UTF8; Add-Type -AssemblyName System.Speech; $s=New-Object System.Speech.Synthesis.SpeechSynthesizer; '+code]

function selectVoices(entries){
 const voices=new Map(),scores=new Map()
 for(const [locale,name] of entries){
  const [language,region]=locale.split(/[-_]/)
  const code=language==='nb'?'no':language
  // Prefer Netherlands Dutch even if a Belgian voice is listed first.
  const score=(code==='nl'&&region?.toUpperCase()==='NL'?2:0)+(name.includes('(')?0:1)
  if(score>(scores.get(code)??-1)){
   scores.set(code,score)
   voices.set(code,name)
  }
 }
 return voices
}
function macVoices(text,navigation=false){
 const entries=[]
 for(const line of text.split('\n')){
  const m=line.match(/^(.+?)\s+([a-z]{2,3}_\w+)\s+#/)
  if(m)entries.push([m[2],m[1]])
 }
 const voices=selectVoices(entries)
 // The first US voice on macOS can be a novelty voice such as Albert.
 if(navigation&&entries.some(([locale,name])=>locale==='en_US'&&name==='Samantha'))voices.set('en','Samantha')
 return voices
}
function speech(launch=execFile,discover,{navigation=false}={}){
 let current,loaded
 async function load(){
  if(mac)return macVoices((await run(exe,['-v','?'])).stdout,navigation)
  const args=windows?ps('$s.GetInstalledVoices() | Where-Object Enabled | ForEach-Object { $_.VoiceInfo.Culture.Name }'):['--voices']
  const {stdout}=await run(exe,args,{windowsHide:true})
  const entries=[]
  for(const line of stdout.split('\n')){
   const locale=windows?line.trim():line.trim().split(/\s+/)[1]
   if(!/^[a-z]{2,3}(-[a-zA-Z0-9]+)*$/.test(locale))continue
   entries.push([locale,locale])
  }
  return selectVoices(entries)
 }
 function stop(){current?.kill();current=null}
 async function handle(action,lang,text){
  if(action==='stop')return stop()
  if(!loaded)loaded=(discover||load)().catch(()=>new Map())
  const voices=await loaded
  if(action==='languages')return [...voices.keys()]
  const voice=voices.get(lang)
  if(action!=='play'||!voice||typeof text!=='string'||!text.trim()||text.length>5000)throw Error('Speech unavailable')
  stop()
  const args=mac?['-v',voice]:windows?ps("$s.SelectVoice(($s.GetInstalledVoices() | Where-Object { $_.Enabled -and $_.VoiceInfo.Culture.Name -eq '"+voice+"' } | Select-Object -First 1).VoiceInfo.Name); $s.Speak([Console]::In.ReadToEnd())"):['-v',voice,'--stdin']
  return new Promise((resolve,reject)=>{
   const child=current=launch(exe,args,{windowsHide:true,timeout:300000},err=>{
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
module.exports={speech,macVoices,selectVoices}
