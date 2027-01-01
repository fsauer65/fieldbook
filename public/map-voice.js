// Only explicitly supported commands can run. Never route a transcript through Ask.
const normalize=text=>text.toLowerCase().normalize('NFD').replace(/\p{M}/gu,'').replace(/[^a-z0-9]+/g,' ').trim()
const aliases={
 aerial:['aerial','aerial imagery','aerial photos','photos','aerial view','nape','naip','napip'],nir:['infrared','near infra red'],
 relief:['terrain','elevation profile'],publicLand:['public lands'],satellite:['satellite imagery'],
 fuel:['gas','gas station','fuel'],food:['restaurant','food'],
 coffee:['coffee','coffee shop','coffee shops','coffeeshop','coffeeshops','coffee house','coffee houses','coffeehouse','coffeehouses','cafes','cafe'],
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
  if(phrase==='follow my location'||/^re ?[cs]ent(?:er|re)(?: (?:the )?map)?$/.test(phrase))return {view:'recenter'}
  const orientation=/^(?:(?:switch|set|change)(?: the map)? to )?(north|direction|heading|course) ?up$/.exec(phrase)
  if(orientation)return {view:orientation[1]==='north'?'north':'course'}
  if(/^i need (cash|cache|money)$/.test(phrase)||/^(add|i need) an a ?t ?m$/.test(phrase))return {atmStop:true}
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

// Only called for a final, wake-authorized miss. Keep the action literal,
// especially for route changes, and let embeddings resolve the subject.
export async function semanticCommand(text,trigger,labels,request,origin,hasRoute=false,selectedMode='auto'){
 let phrase=normalize(text).replace(/^hey mapp\b/,'hey map')
 const wake=normalize(trigger)+' '
 if(phrase.startsWith(wake))phrase=phrase.slice(wake.length)
 phrase=phrase.replace(/^(?:(?:could|can|would) you )?(?:please )?/,'').replace(/ please$/,'')
 if(!phrase||phrase.length>120||/\b(and|or|then|not|never|no|don|dont|didn|won|can t|cannot|do i|later|tomorrow|if|without|except|instead|cancel)\b/.test(phrase))return null
 // A partial transcript could match a shorter saved name. Resolve only
 // after the final clip and never use similarity to choose a destination.
 phrase=phrase.replace(/^(go|take me|drive|walk|bike|cycle|navigate|route|guide me|bring me) home$/,'$1 to home')
 const route=/^(?:go to|navigate to|drive to|walk to|bike to|cycle to|route to|plan a route to|start guidance to|take me to|guide me to|bring me to) (.+)$/.exec(phrase)
 if(route){
  const mode=({drive:'auto',walk:'pedestrian',bike:'bicycle',cycle:'bicycle'})[phrase.split(' ')[0]]||selectedMode
  const nearest=/^(?:the )?(?:nearest|closest) (.+)$/.exec(route[1])
  if(!nearest){
   const places=await request('favorites',{})
   const matches=places.filter(p=>normalize(p.name)===route[1])
   if(matches.length===1)return {destination:matches[0],mode}
   if(matches.length)return {message:'More than one saved place matches'}
   if(route[1]==='home')return {message:'Save a place named Home first'}
  }
  const q=nearest?.[1]||route[1]
  // Preserve the existing in-route gas and ATM stop requests.
  const service=/^(?:the |an? )?(?:gas|gas station|fuel|fuel station|petrol station|refueling|atm|a t m|cash machine|cashpoint)$/.test(q)
  if(!hasRoute||!service||!phrase.startsWith('take me to ')){
   if(!origin)return {message:'Waiting for GPS. Try again after a fix.'}
   try{
    const result=await request('map-destination',{q,origin,nearest:!!nearest,mode})
    return {...result,mode}
   }
   catch{return {message:'Offline place search unavailable'}}
  }
 }
 const stop=/^(?:add|insert|make) (?:an? )?(.+?) stop(?: to my route)?$|^(?:stop at|add a stop at|take me to|add) (?:the |an? )?(?:nearest |closest )?(.+)$/.exec(phrase)
 const display=/^(show me|show|find|locate|display|bring up|enable|turn on|switch on|hide|remove|disable|turn off|switch off|where can i|where is|where are|look for|i want to|i need to) (.+)$/.exec(phrase)
 const reverse=/^(.+) (on|off)$/.exec(phrase)
 if(display&&reverse)return null
 const hide=display?/^(hide|remove|disable|turn off|switch off)$/.test(display[1]):reverse?.[2]==='off'
 let subject=stop?.[1]||stop?.[2]||display?.[2]||reverse?.[1]||phrase
 subject=subject.replace(/^(?:me |the |an? |some |nearby |nearest |closest |somewhere to |a place to )+/,'').replace(/ (?:near me|around here|nearby|on the map|layer)$/,'')
 if(!subject||/\b(show|hide|turn off|turn on|disable|enable|remove|add|stop at)\b/.test(subject))return null
 const lowFuel=/^(?:i m|im|i am|we re|we are|my car is|the car is|running) (?:almost out of|nearly out of|low on|running low on) (?:gas|fuel|petrol)$/.test(phrase)
 const key=await request('map-intent',{q:subject})
 if(!key)return null
 if(lowFuel)return key==='fuel'&&Object.hasOwn(labels,key)?{id:key,show:true}:null
 if(stop){
  if(key==='fuel'&&/^(?:gas|gas station|fuel|fuel station|petrol station|refueling)$/.test(subject))return {gasStop:true}
  if(key==='atm'&&/^(?:atm|a t m|cash machine|cashpoint)$/.test(subject))return {atmStop:true}
  return null
 }
 if(key==='stop')return (hide||/^(mute|stop|quit|deactivate) /.test(phrase))&&/\b(mic|microphone|listening|voice commands)\b/.test(phrase)?{stop:true}:null
 if(key==='clear')return /^(clear|hide|remove|erase) (?:the )?all (?:the )?(?:place )?(?:markers|places|pins)$/.test(phrase)?{clear:true}:null
 if(['in','out','north','course','recenter'].includes(key)){
  if(hide||!/\b(zoom|closer|wider|farther|further|pull back|map|north|heading|direction|location|position|follow|center|centre|gps|where i am)\b/.test(phrase))return null
  if(key==='in'||key==='out')return {view:'zoom '+key}
  return {view:key}
 }
 if(!display&&!reverse&&!/^how fast am i going$/.test(phrase))return null
 if(key!=='speedometer'&&!Object.hasOwn(labels,key))return null
 return {id:key,show:!hide}
}

export function mountMapVoice(api,labels,trigger,request,apply,getRouteContext){
 const $=id=>document.getElementById(id)
 const pulse=$('mapVoicePulse')
 const indicator=$('heyMapMic'),status=$('heyMapStatus')
 if(!api?.startMap)return
 indicator.hidden=false
 let session,parse,enabled=false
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
   let command=s.decode(text,clip,Date.now())
   if(command?.unknown&&clip.final){
    const {origin,hasRoute,mode}=getRouteContext()
    try{command=await semanticCommand(text,trigger,labels,request,origin,hasRoute,mode)||command}catch{}
    if(session!==s||Date.now()-clip.time>12000)return
    if(command.destination&&getRouteContext().mode!==mode)return feedback(s,'Travel mode changed. Please try again.')
   }
   if(!command)return
   if(command.stop)return disable()
   if(command.wake){
    showPulse(s,5000)
    return feedback(s,'Say a map command…',5000)
   }
   s.detect.consume(clip.group)
   if(s.next?.group===clip.group)s.next=null
   showPulse(s,1400)
   let message
   try{message=command.message||(command.unknown?'Try “'+trigger+', show restaurants”':await apply(command))}
   catch{message='Map command unavailable'}
   if(session===s)feedback(s,message)
  }catch{if(session===s)disable('Voice commands stopped. Tap the mic to retry.')}
  finally{
   s.busy=false
   const next=s.next
   s.next=null
   if(session===s&&next&&Date.now()-next.time<5000)void recognize(s,next)
  }
 }
 function sync(){
  if(!enabled||$('atlas').hidden||document.hidden){
   if(session||enabled)stop()
  }else if(!session)void listen()
 }
 indicator.onclick=()=>{enabled=!enabled;sync()}
 new MutationObserver(sync).observe($('atlas'),{attributes:true,attributeFilter:['hidden']})
 document.addEventListener('visibilitychange',sync)
 window.addEventListener('pagehide',stop)
}
