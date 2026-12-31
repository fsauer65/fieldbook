// Only explicitly supported commands can run. Never route a transcript through Ask.
const normalize=text=>text.toLowerCase().normalize('NFD').replace(/\p{M}/gu,'').replace(/[^a-z0-9]+/g,' ').trim()
const aliases={
 aerial:['aerial','aerial imagery','aerial photos','photos','aerial view','nape','naip','napip'],nir:['infrared','near infra red'],
 relief:['terrain','elevation profile'],publicLand:['public lands'],satellite:['satellite imagery'],
 fuel:['gas','gas station','fuel'],food:['restaurant','food'],coffee:['coffee','coffee shops','cafes','cafe'],
 atm:['atm','a t m','a t ms','a t m s','atm s','cash machines'],groceries:['grocery stores','supermarkets'],charging:['charging stations'],repair:['repair shops'],
 hospital:['hospital'],pharmacy:['pharmacy','drugstores'],water:['water'],toilets:['bathrooms','toilets'],
 lodging:['hotels'],camp:['camping','campsites'],sources:['water source'],backcountry:['trails','shelters']
}
export function mapCommands(labels,trigger='Hey Map'){
 const wake=normalize(trigger)
 const names=new Map([['speedometer','speedometer'],['speed ometer','speedometer'],['speed o meter','speedometer']])
 for(const [id,label] of Object.entries(labels)){
  for(const name of [label,...aliases[id]||[]])names.set(normalize(name),id)
 }
 return (text,awake=false)=>{
  let phrase=normalize(text).replace(/^hey mapp\b/,'hey map')
  if(wake&&(phrase===wake||phrase.startsWith(wake+' '))){
   phrase=phrase.slice(wake.length).trim()
   if(!phrase)return {wake:true}
  }else if(!awake)return null
  if(phrase==='zoom in'||phrase==='zoom out')return {view:phrase}
  if(/^re ?[cs]ent(?:er|re)(?: (?:the )?map)?$/.test(phrase))return {view:'recenter'}
  const orientation=/^(?:(?:switch|set|change)(?: the map)? to )?(north|direction|heading|course) ?up$/.exec(phrase)
  if(orientation)return {view:orientation[1]==='north'?'north':'course'}
  if(phrase==='i need cash'||phrase==='i need money'||/^(add|i need) an a ?t ?m$/.test(phrase))return {atmStop:true}
  if(phrase==='i need gas')return {gasStop:true}
  if(phrase==='stop listening')return {stop:true}
  if(/^(clear|hide) (all )?places$/.test(phrase))return {clear:true}
  const match=/^(show|hide|enable|disable|turn on|turn off|switch on|switch off) (.+)$/.exec(phrase)
  const reverse=/^(?:turn |switch )?(.+) (on|off)$/.exec(phrase)
  if(!match&&!reverse)return {unknown:true}
  const name=(match?match[2]:reverse[1]).replace(/^the /,'').replace(/ layer$/,'')
  // Whisper joins letters and can render the initial N as “an”, “and” or “&”.
  // Only match the entire layer name after a recognized display command.
  const spelled=/^(?:(?:n|an|and) ?a ?i ?p|a ?i ?p|and? a ?i ?t)$/.test(name)
  const id=names.get(spelled?'naip':name)
  if(!id)return {unknown:true}
  return {id,show:match?/^(show|enable|turn on|switch on)$/.test(match[1]):reverse[2]==='on'}
 }
}

// Probe speech after 640 ms, then every 512 ms even when music never stops.
// Keep a bounded overlap. Quiet ends a clip early but is not needed for a result.
export function phraseDetector(){
 let parts=[],quiet=0,voiced=0,ticks=0,group=0
 function reset(){
  parts=[];quiet=voiced=ticks=0;group++
 }
 function detect(block){
  let power=0
  for(const value of block)power+=value*value
  const sound=power>block.length*110**2
  parts.push(block)
  if(!voiced&&!sound){
   if(parts.length>2)parts.shift()
   return
  }
  if(parts.length>32)parts.shift()
  if(sound)voiced++
  quiet=sound?0:quiet+1
  const final=quiet>=2
  if(!final&&++ticks<(voiced<=5?5:4))return
  ticks=0
  if(voiced<2){reset();return}
  const samples=new Int16Array(parts.length*block.length)
  parts.forEach((part,i)=>samples.set(part,i*block.length))
  const clip={samples,final,group,time:Date.now()}
  if(final)reset()
  return clip
 }
 // Retire overlapping audio once its command has run, without losing a new phrase.
 detect.consume=id=>{if(id===group)reset()}
 return detect
}

// Respond to a wake phrase immediately, but let an unfinished command settle.
// For example, Whisper can guess "zoom in" before it has heard "out".
export function commandStream(parse){
 let until=0,previous,group
 return (text,clip,now)=>{
  const command=parse(text,clip.time<until)
  const key=JSON.stringify(command)
  const stable=clip.final||group===clip.group&&previous===key
  previous=key;group=clip.group
  if(!command)return null
  if(command.wake||!stable||command.unknown&&!clip.final){
   if(clip.time<until)return null
   until=now+5000
   return {wake:true}
  }
  until=0;previous=null
  return command
 }
}

export function mountMapVoice(api,labels,trigger,request,apply){
 const $=id=>document.getElementById(id)
 const pulse=$('mapVoicePulse')
 const indicator=$('heyMapMic'),status=$('heyMapStatus')
 if(!api?.startMap)return ()=>{}
 let active,session,parse,enabled=false
 const form=$('mapWakeForm'),input=$('mapWake'),saved=$('mapWakeStatus')
 function configure(value){
  trigger=input.value=value
  parse=mapCommands(labels,trigger)
  for(const example of form.querySelectorAll('#mapCommandGuide span'))example.textContent=trigger
  display('')
 }
 configure(trigger)
 form.hidden=false
 form.onsubmit=async e=>{
  e.preventDefault()
  const phrase=input.value
  for(const control of form.elements)control.disabled=true
  try{
   const result=await request('map-wake',{phrase})
   stop()
   configure(result.mapWake)
   saved.textContent='Saved on this drive.'
   sync()
  }catch{saved.textContent='Could not save. Use one to five English words and check the drive.'}
  finally{for(const control of form.elements)control.disabled=false}
 }
 input.oninput=()=>{saved.textContent=''}
 $('resetMapWake').onclick=()=>{input.value='Hey Map';form.requestSubmit()}
 function display(text){
  status.textContent=text
  indicator.setAttribute('aria-pressed',String(enabled))
  indicator.title=(enabled?'Stop listening for ':'Listen for ')+trigger
  indicator.setAttribute('aria-label',indicator.title)
 }
 function stop(){
  const old=session
  session=null
  if(old){
   api.stopMap().catch(()=>{})
   clearTimeout(old.timer)
   clearTimeout(old.pulseTimer)
   pulse.hidden=true
   if(old.node)old.node.port.onmessage=null
   old.stream?.getTracks().forEach(t=>t.stop())
   old.ctx?.close().catch(()=>{})
  }
  display('')
 }
 function disable(message=''){
  enabled=false
  stop()
  display(message)
 }
 function feedback(s,text,ms=2400){
  clearTimeout(s.timer)
  display(text)
  s.timer=setTimeout(()=>{if(session===s)display('')},ms)
 }
 async function listen(){
  const s=session={detect:phraseDetector(),decode:commandStream(parse)}
  display('Starting microphone…')
  try{
   const ready=await api.startMap()
   if(session!==s)return
   if(!ready)return disable('Offline Whisper model or runtime unavailable.')
   const stream=await navigator.mediaDevices.getUserMedia({audio:{channelCount:1,echoCancellation:true,noiseSuppression:true},video:false})
   if(session!==s){stream.getTracks().forEach(t=>t.stop());return}
   s.stream=stream
   const fail=()=>{if(session===s)disable('Microphone stopped. Tap the mic to retry.')}
   stream.getAudioTracks()[0].onended=fail
   const ctx=s.ctx=new AudioContext({sampleRate:16000})
   await ctx.audioWorklet.addModule('/mic-capture.js')
   if(session!==s)return
   const node=s.node=new AudioWorkletNode(ctx,'question-recorder')
   node.onprocessorerror=fail
   node.port.onmessage=({data})=>{
    if(session!==s||!data)return
    const clip=s.detect(data)
    if(!clip)return
    if(s.busy){if(!s.next?.final||clip.final)s.next=clip}
    else void recognize(s,clip)
   }
   ctx.createMediaStreamSource(stream).connect(node)
   node.connect(ctx.destination)
   await ctx.resume()
   if(session===s)feedback(s,trigger+' · Listening')
  }catch{if(session===s)disable('Microphone unavailable. Check microphone permission.')}
 }
 function showPulse(s,ms){
  clearTimeout(s.pulseTimer)
  pulse.hidden=false
  s.pulseTimer=setTimeout(()=>{pulse.hidden=true},ms)
 }
 async function recognize(s,clip){
  s.busy=true
  try{
   const text=await api.mapCommand(clip.samples)
   if(session!==s||Date.now()-clip.time>12000)return
   const command=s.decode(text,clip,Date.now())
   if(!command)return
   if(command.stop)return disable()
   if(command.wake){
    showPulse(s,5000)
    return feedback(s,'Say a map command…',5000)
   }
   s.detect.consume(clip.group)
   if(s.next?.group===clip.group)s.next=null
   showPulse(s,1400)
   feedback(s,command.unknown?'Try “'+trigger+', show restaurants”':apply(command))
  }catch{if(session===s)disable('Voice commands stopped. Tap the mic to retry.')}
  finally{
   s.busy=false
   const next=s.next
   s.next=null
   if(session===s&&next&&Date.now()-next.time<5000)void recognize(s,next)
  }
 }
 function sync(){
  if(!enabled||!active||$('atlas').hidden||document.hidden){
   if(session||enabled)stop()
  }else if(!session)void listen()
 }
 indicator.onclick=()=>{enabled=!enabled;sync()}
 new MutationObserver(sync).observe($('atlas'),{attributes:true,attributeFilter:['hidden']})
 document.addEventListener('visibilitychange',sync)
 window.addEventListener('pagehide',stop)
 return live=>{if(active!==live){active=live;indicator.hidden=!live;sync()}}
}
