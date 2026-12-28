export function insertSpeech(value,speech,limit){
 const text=[value.trimEnd(),speech.trim()].filter(Boolean).join(' ')
 return text.length>limit?null:text
}
export function mountDictation(api,field,tools=false){
 if(!api)return
 const el=id=>document.getElementById(tools?'tr'+id:id)
 const mic=el('askMic'),bar=el('micBar'),message=el('micStatus'),cancel=el('micCancel')
 let active
 mic.hidden=false
 function display(text,cancellable=false){
  bar.hidden=!text
  message.textContent=text
  cancel.hidden=!cancellable
 }
 function release(session){
  clearInterval(session.timer)
  clearTimeout(session.timeout)
  session.stream?.getTracks().forEach(t=>t.stop())
  session.context?.close().catch(()=>{})
  session.stream=session.context=null
  if(session.node)session.node.port.onmessage=null
 }
 function finish(text=''){
  const session=active
  active=null
  if(session){
   release(session)
   if(session.phase==='transcribing')api.cancel()
  }
  mic.disabled=false
  mic.setAttribute('aria-pressed','false')
  mic.title=tools?'Dictate text offline':'Dictate a question offline'
  mic.setAttribute('aria-label',mic.title)
  display(text)
 }
 async function transcribe(session){
  if(active!==session)return
  release(session)
  if(session.count<4800||session.peak<100)return finish('No speech detected. Try speaking closer to the microphone.')
  session.phase='transcribing'
  mic.disabled=true
  mic.setAttribute('aria-pressed','false')
  display('Transcribing offline…',true)
  const samples=new Int16Array(session.count)
  let offset=0
  for(const part of session.parts){samples.set(part,offset);offset+=part.length}
  try{
   const text=await api.transcribe(samples)
   if(active!==session)return
   session.phase='done'
   if(!text)return finish('No speech detected. Please try again.')
   const value=insertSpeech(field.value,text,field.maxLength)
   if(value===null)return finish('Question too long. Shorten it and dictate again.')
   field.value=value
   field.dispatchEvent(new Event('input',{bubbles:true}))
   field.focus()
   field.setSelectionRange(value.length,value.length)
   finish()
  }catch{if(active===session)finish('Could not transcribe offline. Try again or type your question.')}
 }
 function stop(){
  const session=active
  if(session?.phase!=='recording')return
  session.phase='stopping'
  clearInterval(session.timer)
  mic.disabled=true
  session.stream.getTracks().forEach(t=>t.stop())
  session.node.port.postMessage('stop')
  session.timeout=setTimeout(()=>transcribe(session),300)
 }
 mic.onclick=async()=>{
  if(active)return stop()
  const session=active={phase:'starting',parts:[],count:0,peak:0}
  mic.disabled=true
  display('Preparing microphone…',true)
  session.timeout=setTimeout(()=>{
   if(active===session)finish('Microphone did not start. Check the system permission and try again.')
  },30000)
  try{
   const ready=await api.ready()
   if(active!==session)return
   if(!ready)return finish('Offline dictation is unavailable. Check the Whisper base model and runtime.')
   display('Waiting for microphone access…',true)
   const stream=await navigator.mediaDevices.getUserMedia({audio:{channelCount:1},video:false})
   if(active!==session){stream.getTracks().forEach(t=>t.stop());return}
   session.stream=stream
   const ctx=session.context=new AudioContext({sampleRate:16000})
   await ctx.audioWorklet.addModule('/mic-capture.js')
   if(active!==session)return
   const node=session.node=new AudioWorkletNode(ctx,'question-recorder')
   node.port.onmessage=({data})=>{
    if(active!==session||session.phase==='transcribing')return
    if(data===null)return transcribe(session)
    const part=data.subarray(0,960000-session.count)
    session.parts.push(part)
    session.count+=part.length
    for(const n of part)session.peak=Math.max(session.peak,Math.abs(n))
    if(session.count>=960000)stop()
   }
   node.onprocessorerror=()=>{if(active===session)finish('Could not record audio. Try again.')}
   ctx.createMediaStreamSource(stream).connect(node)
   node.connect(ctx.destination) // Silent output keeps the worklet active.
   await ctx.resume()
   if(active!==session)return
   clearTimeout(session.timeout)
   session.phase='recording'
   stream.getAudioTracks()[0].onended=()=>{if(active===session)stop()}
   mic.disabled=false
   mic.setAttribute('aria-pressed','true')
   mic.title='Stop and transcribe'
   mic.setAttribute('aria-label',mic.title)
   const started=Date.now()
   const tick=()=>{
    const elapsed=Math.floor((Date.now()-started)/1000)
    display('Listening · '+elapsed+'s / 60s · Click the mic to finish',true)
    if(elapsed>=60)stop()
   }
   session.timer=setInterval(tick,500)
   tick()
  }catch(e){
   if(active===session)finish(e.name==='NotAllowedError'?'Allow microphone access for Fieldbook in system settings, then try again.':'Microphone unavailable. Check your input device and try again.')
  }
 }
 cancel.onclick=()=>finish()
 document.addEventListener('keydown',e=>{if(e.key==='Escape'&&active)finish()})
 if(tools){
  const panel=document.getElementById('tools')
  new MutationObserver(()=>{if(panel.hidden)finish()}).observe(panel,{attributes:true,attributeFilter:['hidden']})
  window.addEventListener('pagehide',()=>finish())
  return ()=>finish()
 }
 const observer=new MutationObserver(()=>{if(el('ask').hidden||el('query').hidden)finish()})
 for(const id of ['ask','query'])observer.observe(el(id),{attributes:true,attributeFilter:['hidden']})
 field.form.addEventListener('submit',()=>finish())
 for(const id of ['search','mapSearch'])el(id).addEventListener('click',()=>finish())
 window.addEventListener('pagehide',()=>finish())
}
