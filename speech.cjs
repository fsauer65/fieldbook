// Resolve voice names locally. Text travels via stdin and never becomes a command.
const {execFile}=require('node:child_process')
const {promisify}=require('node:util')
const run=promisify(execFile)
const windows=process.platform==='win32'
const mac=process.platform==='darwin'
const exe=mac?'/usr/bin/say':windows?require('node:path').join(process.env.SystemRoot,'System32','WindowsPowerShell','v1.0','powershell.exe'):'/usr/bin/espeak-ng'
const ps=code=>['-NoProfile','-NonInteractive','-Command',
 '[Console]::InputEncoding=[Console]::OutputEncoding=[Text.Encoding]::UTF8; Add-Type -AssemblyName System.Speech; $s=New-Object System.Speech.Synthesis.SpeechSynthesizer; '+code]

// say -v '?' omits Apple's novelty flag. Include the older names for
// Wobble, Jester and Superstar on earlier macOS releases.
const novelty=new Set(['Albert','Bad News','Bahh','Bells','Boing','Bubbles','Cellos',
 'Good News','Jester','Organ','Superstar','Trinoids','Whisper','Wobble','Zarvox',
 'Deranged','Hysterical','Princess'])
function navigationRank([locale,name]){
 const quality=/\(Premium\)$/i.test(name)?2:/\(Enhanced\)$/i.test(name)?1:0
 const local=locale==='en_US'||locale==='nl_NL'
 const samantha=locale==='en_US'&&/^Samantha(?: |$)/.test(name)
 return quality*8+Number(local)*4+Number(samantha)*2+Number(!name.includes('('))
}

function defaultRank([locale,name]){
 // Prefer Netherlands Dutch even if a Belgian voice is listed first.
 return (/^nl[-_]NL$/i.test(locale)?2:0)+(name.includes('(')?0:1)
}
function selectVoices(entries,options,rank=defaultRank){
 const voices=new Map(),scores=new Map()
 for(const entry of entries){
  const [locale,name,label=name,automatic=name]=entry
  const [language]=locale.split(/[-_]/)
  const code=language==='nb'?'no':language
  if(options){
   if(!options.has(code))options.set(code,new Map())
   options.get(code).set(name,{name,label,locale:locale.replace('_','-')})
  }
  const score=rank(entry)
  if(score>(scores.get(code)??-1)){
   scores.set(code,score)
   voices.set(code,automatic)
  }
 }
 return voices
}
function macVoices(text,navigation=false,options){
 const entries=[]
 for(const line of text.split('\n')){
  const m=line.match(/^(.+?)\s+([a-z]{2,3}_[a-zA-Z0-9]+)(?:_\S+)?\s+#/)
  if(!m||navigation&&novelty.has(m[1]))continue
  entries.push([m[2],m[1]])
 }
 if(navigation)entries.sort((a,b)=>navigationRank(b)-navigationRank(a))
 return selectVoices(entries,options,navigation?navigationRank:defaultRank)
}
function systemVoices(text,platform,navigation,options){
 if(platform==='darwin')return macVoices(text,navigation,options)
 const entries=[]
 for(const line of text.split('\n')){
  if(platform==='win32'){
   const [locale,name]=line.trim().split('\t')
   if(locale&&name)entries.push([locale,name])
  }else{
   const [,locale,,label,file]=line.trim().split(/\s+/)
   if(file&&/^[a-z]{2,3}(-[a-zA-Z0-9]+)*$/.test(locale))
    entries.push([locale,file,label.replaceAll('_',' '),locale])
  }
 }
 return selectVoices(entries,options)
}
function speech(launch=execFile,discover,{navigation=false,preferences=new Map()}={}){
 let current,loaded
 const options=new Map()
 async function load(){
  const args=mac?['-v','?']:windows?ps('$s.GetInstalledVoices() | Where-Object Enabled | ForEach-Object { $_.VoiceInfo.Culture.Name + [char]9 + $_.VoiceInfo.Name }'):['--voices']
  const {stdout}=await run(exe,args,{windowsHide:true})
  return systemVoices(stdout,process.platform,navigation,options)
 }
 function stop(){current?.kill();current=null}
 async function handle(action,lang,text,preferred=preferences.get(lang)){
  if(action==='stop')return stop()
  if(!loaded)loaded=(discover||load)(options).catch(()=>new Map())
  const voices=await loaded
  if(action==='languages')return [...voices.keys()]
  if(action==='voices')return [...(options.get(lang)?.values()||[])]
  if(preferred&&!options.get(lang)?.has(preferred))throw Error('Selected system voice unavailable. Check Settings → Speech.')
  const voice=preferred||voices.get(lang)
  if(action!=='play'||!voice||typeof text!=='string'||!text.trim()||text.length>5000)throw Error('Speech unavailable')
  stop()
  const args=mac?['-v',voice]:windows?ps('$s.SelectVoice($env:FIELDBOOK_VOICE); $s.Speak([Console]::In.ReadToEnd())'):['-v',voice,'--stdin']
  const config={windowsHide:true,timeout:300000}
  if(windows)config.env={...process.env,FIELDBOOK_VOICE:voice}
  return new Promise((resolve,reject)=>{
   const child=current=launch(exe,args,config,err=>{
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
module.exports={speech,macVoices,selectVoices,systemVoices}
