// Only the main desktop window can submit mono 16 kHz PCM. Keep audio off disk.
const {existsSync}=require('node:fs')
const {execFile,spawn}=require('node:child_process')
const rate=16000
function wav(samples){
 if(!(samples instanceof Int16Array)||!samples.length||samples.length>rate*60)throw Error('Invalid audio')
 const bytes=Buffer.alloc(44+samples.byteLength)
 bytes.write('RIFF')
 bytes.writeUInt32LE(bytes.length-8,4)
 bytes.write('WAVEfmt ',8)
 bytes.writeUInt32LE(16,16)
 bytes.writeUInt16LE(1,20)
 bytes.writeUInt16LE(1,22)
 bytes.writeUInt32LE(rate,24)
 bytes.writeUInt32LE(rate*2,28)
 bytes.writeUInt16LE(2,32)
 bytes.writeUInt16LE(16,34)
 bytes.write('data',36)
 bytes.writeUInt32LE(samples.byteLength,40)
 for(let i=0;i<samples.length;i++)bytes.writeInt16LE(samples[i],44+2*i)
 return bytes
}
function dictation(binary,model){
 let worker
 function available(){return existsSync(binary)&&existsSync(model)}
 async function transcribe(samples){
  if(worker)throw Error('Transcription already running')
  if(!available())throw Error('Missing dictation files')
  const input=wav(samples)
  const args=['-m',model,'-l','auto','-np','-nt','-otxt','-of','-','-']
  return new Promise((resolve,reject)=>{
   worker=execFile(binary,args,{windowsHide:true,timeout:90000,maxBuffer:65536},(err,out)=>{
    worker=null
    if(err)return reject(Error('Offline transcription failed'))
    resolve(out.replace(/\s+/g,' ').trim())
   })
   worker.stdin.on('error',()=>worker?.kill())
   worker.stdin.end(input)
  })
 }
 return {available,transcribe,cancel:()=>{worker?.kill()}}
}

// One private worker per listening session. Only one clip may be in flight.
function mapSpeech(binary,model){
 let current
 function stop(){
  const s=current
  if(!s)return
  current=null
  clearTimeout(s.timer)
  s.reject?.(Error('Map voice worker stopped'))
  s.child.kill()
 }
 function start(){
  if(current)return current.ready
  if(!existsSync(binary)||!existsSync(model))return Promise.resolve(false)
  const child=spawn(binary,[model],{windowsHide:true,stdio:['pipe','pipe','ignore']})
  const s=current={child,buffer:''}
  const fail=()=>{if(current===s)stop()}
  s.ready=new Promise((resolve,reject)=>{
   s.reject=reject
   s.resolve=line=>line==='ready'?resolve(true):reject(Error('Invalid map voice worker'))
   s.timer=setTimeout(fail,30000)
  })
  child.on('error',fail).on('exit',fail)
  child.stdin.on('error',fail)
  child.stdout.setEncoding('utf8').on('data',text=>{
   if(current!==s)return
   s.buffer+=text
   if(s.buffer.length>8192||!s.resolve)return fail()
   if(!s.buffer.endsWith('\n'))return
   const line=s.buffer.trim()
   clearTimeout(s.timer)
   s.resolve(line)
   s.buffer='';s.resolve=s.reject=null
  })
  return s.ready
 }
 async function recognize(samples){
  if(!(samples instanceof Int16Array)||!samples.length||samples.length>rate*8)throw Error('Invalid map audio')
  const s=current
  if(!s||!await s.ready||s!==current||s.resolve)throw Error('Map voice unavailable')
  const frame=Buffer.alloc(4+samples.byteLength)
  frame.writeUInt32LE(samples.length)
  frame.set(new Uint8Array(samples.buffer,samples.byteOffset,samples.byteLength),4)
  return new Promise((resolve,reject)=>{
   s.resolve=resolve;s.reject=reject
   s.timer=setTimeout(()=>{if(current===s)stop()},12000)
   s.child.stdin.write(frame)
  })
 }
 return {start,stop,recognize}
}
module.exports={dictation,wav,mapSpeech}
