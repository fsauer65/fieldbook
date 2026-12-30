// Only the main desktop window can submit mono 16 kHz PCM. Keep audio off disk.
const {existsSync}=require('node:fs')
const {join}=require('node:path')
const {execFile}=require('node:child_process')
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
module.exports={dictation,wav}
