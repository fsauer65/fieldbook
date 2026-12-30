// Analyze 10 ms frames of mono PCM from the same worklet as dictation.
// Goertzel bins spaced at half a bin width tolerate pitches between bins.
const bins=Array.from({length:19},(_,i)=>300+50*i)
const coefficients=bins.map(hz=>2*Math.cos(2*Math.PI*hz/16000))
function pitch(frame,locked){
 let energy=0
 for(const v of frame)energy+=v*v
 if(energy<frame.length*60**2)return {hz:0,power:0}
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
 return 2*best/(energy*frame.length)>.38?{hz,power:best}:{hz:0,power:0}
}

// Fit keyed tones (1 or 3 dots) and gaps (1, 3 or 7) together. Allow
// room reflections to lengthen each tone and shorten the following gap.
function estimate(events){
 let best=Infinity,unit=10
 const sample=events.slice(0,40)
 for(let wpm=5;wpm<=30;wpm++){
  const dot=120/wpm
  for(let tail=-1;tail<=Math.min(3,dot*.5);tail+=.5){
   let cost=.04*tail*tail
   for(const {length,gap} of sample){
    const mark=(length-tail)/dot
    cost+=Math.min(1,(mark-1)**2,(mark-3)**2)
    if(gap){
     const space=(gap+tail)/dot
     cost+=Math.min(1,(space-1)**2,(space-3)**2,(space-7)**2)
    }
   }
   if(cost<best){best=cost;unit=dot}
  }
 }
 return unit
}

export function morseDecoder(wpm=0){
 const frame=new Int16Array(160),events=[]
 let used=0,mark=0,gap=0,hz=0,lastHz=0,peak=0,preceding=0
 let unit=wpm?120/wpm:0
 function finishMark(){
  if(mark>=3&&mark<=88){
   events.push({length:mark,gap:events.length?preceding:0})
   if(!wpm&&events.length<=40)unit=estimate(events)
   lastHz=hz
  }else gap+=preceding+mark
  mark=0
 }
 function step(freq){
  if(freq){
   if(!mark)preceding=gap
   if(mark&&gap)mark+=gap
   mark++
   if(mark>=3&&!hz)hz=freq
   gap=0
  }else{
   gap++
   // Bridge a single missing frame without splitting a dash.
   if(mark&&gap===2)finishMark()
   if(gap>=Math.max(30,7*unit))hz=0
  }
 }
 function decode(final){
  let code='',pending='',prefix=''
  const commit=()=>{
   if(pending)code+=prefix+pending
   pending=''
  }
  for(const event of events){
   if(event.length<unit*.4||event.length>=unit*5)continue
   if(event.gap>=2*unit)commit()
   if(!pending)prefix=code?(event.gap>=5*unit?' / ':' '):''
   pending+=event.length>=2*unit?'-':'.'
  }
  if(final||(mark?preceding:gap)>=2*unit)commit()
  // A single beep cannot distinguish a fast dash from a slow dot.
  if(!wpm&&!final&&events.length<2)code=''
  return {code,pending,hz:lastHz,signal:mark>=3,wpm:unit&&(wpm||events.length>=2)?Math.round(120/unit):0}
 }
 return {
  push(samples){
   for(const sample of samples){
    frame[used++]=sample
    if(used===frame.length){
     const tone=pitch(frame,hz)
     peak=Math.max(peak*.98,tone.power)
     step(tone.power>=peak*.09?tone.hz:0)
     used=0
    }
   }
   return decode(false)
  },
  finish(rate=wpm){
   if(mark)finishMark()
   frame.fill(0)
   unit=rate?120/rate:estimate(events)
   return decode(true).code
  }
 }
}

export function mountMorseListener({panel,mode,field,speed,play,stopPlayback}){
 const row=document.createElement('div')
 row.className='ftListen'
 const listen=document.createElement('button')
 const status=document.createElement('small')
 status.role='status'
 const timing=document.createElement('label')
 timing.textContent='Receive speed '
 const receive=document.createElement('select')
 receive.add(new Option('Auto','0'))
 for(let n=5;n<=30;n++)receive.add(new Option(n+' WPM',n))
 timing.append(receive)
 row.append(listen,timing,status)
 panel.querySelector('.ftGrid').after(row)
 let active,previous
 field.addEventListener('input',()=>{previous=null})
 receive.onchange=()=>{
  if(!previous||active||mode.value!=='Decode')return
  const {decoder,prefix}=previous
  const code=decoder.finish(Number(receive.value))
  if(!code){status.textContent='No matching tones. Try another speed.';return}
  field.value=prefix+code
  field.dispatchEvent(new Event('input',{bubbles:true}))
  previous={decoder,prefix}
  display('Reinterpreted the last message at '+receive.selectedOptions[0].textContent+'.')
 }
 function display(message){
  listen.textContent=active?'■ Stop listening':'🎙 Listen to Morse'
  listen.setAttribute('aria-pressed',String(!!active))
  status.textContent=message
  field.readOnly=!!active
  receive.disabled=!!active
  speed.disabled=!!active
  play.disabled=!!active||!field.value.trim()
 }
 const hint='Auto detects speed from the first few tones. Playback speed is separate.'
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
  if(session.decoder&&mode.value==='Decode'){
   publish(session,session.decoder.finish())
   if(session.code)previous={decoder:session.decoder,prefix:session.prefix}
  }
  display(message||(session.code?'Stopped'+(session.rate?' · '+session.rate:'')+' · Change receive speed to retry.':'No Morse detected. Try a clearer tone.'))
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
  previous=null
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
   const decoder=session.decoder=morseDecoder(Number(receive.value))
   node.port.onmessage=({data})=>{
    if(session!==active)return
    if(data===null)return close()
    const {code,pending,hz,signal,wpm}=decoder.push(data)
    publish(session,code)
    if(code.length+pending.length>=8000)return close('Message limit reached.')
    session.rate=(wpm?(receive.value==='0'?'~':'')+wpm+' WPM':'Estimating speed…')+(hz?' · ~'+hz+' Hz':'')
    status.textContent='Listening · '+session.rate+(signal?' · Tone':'')+(pending?' · '+pending:'')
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
