// Analyze 10 ms frames of mono PCM from the same worklet as dictation.
// Goertzel bins spaced at half a bin width tolerate pitches between bins.
const bins=Array.from({length:19},(_,i)=>300+50*i)
const coefficients=bins.map(hz=>2*Math.cos(2*Math.PI*hz/16000))
function pitch(frame,locked){
 let energy=0
 for(const v of frame)energy+=v*v
 if(energy<frame.length*100**2)return 0
 let best=0,hz=0
 for(let i=0;i<bins.length;i++){
  if(locked&&Math.abs(bins[i]-locked)>50)continue
  const c=coefficients[i]
  let a=0,b=0
  for(const v of frame){
   const next=v+c*a-b
   b=a;a=next
  }
  const power=a*a+b*b-c*a*b
  if(power>best){best=power;hz=bins[i]}
 }
 return 2*best/(energy*frame.length)>.54?hz:0
}

export function morseDecoder(wpm){
 const unit=120/wpm // frames per dot
 const frame=new Int16Array(160)
 let used=0,mark=0,gap=0,hz=0,pending='',code='',lastHz=0,separator='',prefix=''
 function finishMark(){
  if(mark>=Math.max(2,unit*.4)&&mark<unit*5){
   if(!pending)prefix=code?separator:''
   pending+=mark>=unit*2?'-':'.'
   lastHz=hz
  }
  mark=0
 }
 function commit(){
  if(pending){
   code+=prefix+pending
   pending=''
  }
 }
 function step(freq){
  if(freq){
   if(!hz)hz=freq
   if(!mark)separator=gap>=5*unit?' / ':' '
   mark+=1
   gap=0
  }else{
   if(mark)finishMark()
   gap++
   if(gap>=2*unit)commit()
   if(gap>=7*unit)hz=0
  }
 }
 return {
  push(samples){
   for(const sample of samples){
    frame[used++]=sample
    if(used===frame.length){
     step(pitch(frame,hz))
     used=0
    }
   }
   return {code,pending,hz:lastHz,signal:!!mark}
  },
  finish(){
   if(mark)finishMark()
   commit()
   return code
  }
 }
}

export function mountMorseListener({panel,mode,field,speed,play,stopPlayback}){
 const row=document.createElement('div')
 row.className='ftListen'
 const listen=document.createElement('button')
 const status=document.createElement('small')
 status.role='status'
 row.append(listen,status)
 panel.querySelector('.ftGrid').after(row)
 let active
 function display(message){
  listen.textContent=active?'■ Stop listening':'🎙 Listen to Morse'
  listen.setAttribute('aria-pressed',String(!!active))
  status.textContent=message
  field.readOnly=!!active
  speed.disabled=!!active
  play.disabled=!!active||!field.value.trim()
 }
 const hint='Match Speed to the sender. Pitch is detected automatically (300–1200 Hz).'
 display(hint)
 function publish(session,code){
  if(!code||session.code===code)return
  session.code=code
  field.value=session.prefix+code
  field.dispatchEvent(new Event('input',{bubbles:true}))
  field.scrollLeft=field.scrollWidth
  play.disabled=true
 }
 function close(message=''){
  const session=active
  if(!session)return
  active=null
  clearTimeout(session.timeout)
  if(session.node)session.node.port.onmessage=null
  session.stream?.getTracks().forEach(track=>track.stop())
  session.ctx?.close().catch(()=>{})
  if(session.decoder&&mode.value==='Decode')publish(session,session.decoder.finish())
  display(message||(session.code?'Listening stopped.':'No Morse detected. Check the pitch and speed.'))
 }
 listen.onclick=async()=>{
  if(active){
   if(!active.node)return close('Listening canceled.')
   const session=active
   session.stream.getTracks().forEach(track=>track.stop())
   session.node.port.postMessage('stop')
   clearTimeout(session.timeout)
   session.timeout=setTimeout(()=>{if(active===session)close()},300)
   return
  }
  stopPlayback()
  if(mode.value!=='Decode'){
   mode.value='Decode'
   mode.dispatchEvent(new Event('input',{bubbles:true}))
  }
  const session=active={prefix:field.value.trim()?field.value.trim()+' / ':''}
  display('Waiting for microphone access…')
  session.timeout=setTimeout(()=>{if(active===session)close('Check microphone access and try again.')},30000)
  try{
   const stream=await navigator.mediaDevices.getUserMedia({audio:{channelCount:1,echoCancellation:false,noiseSuppression:false,autoGainControl:false}})
   if(session!==active){stream.getTracks().forEach(track=>track.stop());return}
   session.stream=stream
   const ctx=session.ctx=new AudioContext({sampleRate:16000})
   await ctx.audioWorklet.addModule('/mic-capture.js')
   if(session!==active)return
   const node=session.node=new AudioWorkletNode(ctx,'question-recorder')
   const decoder=session.decoder=morseDecoder(Number(speed.value))
   node.port.onmessage=({data})=>{
    if(session!==active)return
    if(data===null)return close()
    const {code,pending,hz,signal}=decoder.push(data)
    publish(session,code)
    if(code.length+pending.length>=8000)return close('Message limit reached.')
    status.textContent='Listening · '+speed.value+' WPM'+(hz?' · ~'+hz+' Hz':'')+(signal?' · Tone':'')+(pending?' · '+pending:'')
   }
   node.onprocessorerror=()=>{if(session===active)close('Audio capture failed. Try again.')}
   stream.getAudioTracks()[0].onended=()=>{if(session===active)close('Microphone disconnected.')}
   ctx.createMediaStreamSource(stream).connect(node)
   node.connect(ctx.destination)
   await ctx.resume()
   if(session!==active)return
   clearTimeout(session.timeout)
  }catch(e){
   if(active===session)close(e.name==='NotAllowedError'?'Allow microphone access in system settings and retry.':'Could not start the microphone. Check the input device.')
  }
 }
 mode.addEventListener('input',()=>{close(hint);display(hint)})
 window.addEventListener('pagehide',()=>close(hint))
 return ()=>close(hint)
}
