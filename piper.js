import {execFile,spawn} from 'node:child_process'
import {createHash,randomUUID} from 'node:crypto'
import {existsSync,mkdirSync,statSync} from 'node:fs'
import {open,rename,rm} from 'node:fs/promises'
import {readerPath} from './runtime-paths.js'
import {join,resolve} from 'node:path'
import {createInterface} from 'node:readline'
import {promisify} from 'node:util'
import {catalog,revision,accents} from './piper-catalog.js'

const run=promisify(execFile)
const importPython=resolve('runtime/reader/bin/python-import')
const python=process.platform==='darwin'&&existsSync(importPython)?importPython:readerPath
const vctk='en_GB-vctk-medium'
const models=new Map(catalog.map(m=>[m.key,m]))

export function piperChoice(language,value){
 if(typeof value!=='string'||!value.startsWith('piper:'))return
 const [,key,id]=value.match(/^piper:([^:]+):(0|[1-9]\d*)$/)||[]
 const model=models.get(key)
 if(model&&key.startsWith(language+'_')&&Number(id)<model.speakers)return {model,speaker:Number(id)}
}

export async function downloadVoice(model,folder,signal,progress,request=fetch){
 const [locale,name,quality]=model.key.split('-')
 const path=[locale.split('_')[0],locale,name,quality,model.key+'.onnx'].map(encodeURIComponent).join('/')
 const url='https://huggingface.co/rhasspy/piper-voices/resolve/'+revision+'/'+path
 mkdirSync(folder,{recursive:true,mode:0o700})
 const base=join(folder,model.key+'.onnx'),temp=base+'.'+randomUUID()
 let received=0
 async function get(suffix,size,digest){
  const response=await request(url+suffix,{signal})
  if(!response.ok)throw Error('Voice download failed ('+response.status+').')
  // The index publishes SHA-256 for large files and Git blob IDs for configs.
  const hash=suffix?createHash('sha1').update('blob '+size+'\0'):createHash('sha256')
  const file=await open(temp+suffix,'wx',0o600)
  let bytes=0
  try{
   for await(const chunk of response.body){
    bytes+=chunk.length
    if(bytes>size)throw Error('Unexpected voice file size.')
    hash.update(chunk)
    await file.writeFile(chunk)
    received+=chunk.length
    progress(received)
   }
  }finally{await file.close()}
  if(bytes!==size||hash.digest('hex')!==digest)throw Error('Voice verification failed. Please retry.')
 }
 try{
  await get('.json',model.configBytes,model.configBlob)
  await get('',model.bytes,model.sha256)
  signal.throwIfAborted()
  await rename(temp+'.json',base+'.json')
  await rename(temp,base)
 }finally{
  await Promise.all([temp,temp+'.json'].map(file=>rm(file,{force:true})))
 }
}

export function piperPlayer(launch=spawn){
 let worker,pending,idle,prepared
 function stop(){
  clearTimeout(idle)
  worker?.kill()
  worker=null
  prepared=null
  pending?.finish()
 }
 function start(){
  clearTimeout(idle)
  if(!worker){
   const child=worker=launch(python,['-IBu','piper-worker.py'],{windowsHide:true,stdio:['pipe','pipe','ignore']})
   function failed(){
    if(child!==worker)return
    worker=null
    prepared=null
    child.kill()
    pending?.finish(Error('Piper unavailable.'))
   }
   child.on('error',failed).on('close',failed)
   child.stdin.on('error',failed)
   createInterface({input:child.stdout}).on('line',line=>{
    if(child!==worker)return
    if(line==='started')pending?.started()
    else if(line==='done')pending?.finish()
    else failed()
   })
  }
 }
 function prepare(model,speaker,text){
  if(pending)return
  start()
  idle=setTimeout(stop,180000).unref()
  const key=JSON.stringify({model,speaker,text,prepare:true})
  if(prepared===key)return
  prepared=key
  worker.stdin.write(key+'\n')
 }
 function play(model,speaker,text,guidance=false){
  if(pending)stop()
  start()
  return new Promise((resolve,reject)=>{
   function timeout(){
    pending.finish(Error('Piper timed out.'))
    stop()
   }
   // Allow a cold model to load, but discard stalled guidance before it goes stale.
   const startup=guidance?setTimeout(timeout,3000):null
   const timer=setTimeout(timeout,Math.min(300000,15000+text.length*150))
   pending={started(){clearTimeout(startup)},finish(error){
    clearTimeout(startup)
    clearTimeout(timer)
    pending=null
    if(worker)idle=setTimeout(stop,180000).unref()
    if(error)reject(error)
    else resolve()
   }}
   prepared=null
   worker.stdin.write(JSON.stringify({model,speaker,text})+'\n')
  })
 }
 return {play,prepare,stop,cancel(){if(pending)stop()}}
}

export function piperLibrary(root,{runtime=python,download=downloadVoice}={}){
 const folder=resolve(root,'Voices','Piper')
 const path=model=>join(folder,model.key+'.onnx')
 let busy=false,bytes=0,controller,available
 function installed(model){
  const file=path(model)
  try{
   return statSync(file,{throwIfNoEntry:false})?.size===model.bytes&&statSync(file+'.json',{throwIfNoEntry:false})?.size===model.configBytes
  }catch{return false}
 }
 function ready(){
  if(!existsSync(runtime))return false
  return available??=run(runtime,['-IB','piper-worker.py','--check'],{timeout:30000,windowsHide:true}).then(()=>true,()=>false)
 }
 async function setup(language,key){
  if(busy)throw Error('Another speech download is already running.')
  const model=models.get(key)
  if(!model||!key.startsWith(language+'_'))throw Error('Unknown voice model.')
  busy=true
  bytes=0
  controller=new AbortController()
  try{
   if(!installed(model))await download(model,folder,AbortSignal.any([controller.signal,AbortSignal.timeout(600000)]),n=>bytes=n)
  }catch(e){
   if(controller.signal.aborted)throw Error('Download canceled.')
   if(e.message==='fetch failed')throw Error('Could not download this voice. Check your internet connection.')
   throw e
  }finally{busy=false;controller=null}
 }
 function options(language){
  return catalog.filter(m=>m.key.startsWith(language+'_')).map(m=>({
   key:m.key,size:m.bytes+m.configBytes,speakers:m.speakers,installed:installed(m),
   accents:m.key===vctk?accents:undefined
  }))
 }
 return {ready,installed,options,path,setup,cancel:()=>controller?.abort(),progress:()=>({busy,bytes})}
}
