import {execFile,spawn} from 'node:child_process'
import {existsSync,statSync} from 'node:fs'
import {resolve,dirname,join} from 'node:path'
import {promisify} from 'node:util'
import {readerPath,routerPath} from './runtime-paths.js'

const once=promisify(execFile)
function command(){
 if(process.env.FIELD_TILE_ROUTER)return
 const native=resolve(dirname(routerPath),'router-worker')
 if(existsSync(native))return [native]
 if(existsSync(readerPath)&&existsSync('scripts/router-worker.py')&&
    (process.platform!=='darwin'||existsSync('runtime/roads/bindings/valhalla')))
  return [resolve(readerPath),'-IBu',resolve('scripts/router-worker.py')]
}

// A single actor owns the tile cache. Never pass requests over a listening socket.
export function routingEngine(worker=command,cli=once){
 let child,pending,ready=false,buffer='',tail=Promise.resolve(),generation,disabled=false,total=0
 const cache=new Map()
 function stop(error=Error('Router stopped')){
  const old=child
  child=null;ready=false;buffer=''
  old?.kill()
  pending?.reject(error)
 }
 function refs(method){
  for(const io of [child,child?.stdin,child?.stdout])io?.[method]()
 }
 function launch(args,cwd){
  const proc=child=spawn(args[0],args.slice(1),{cwd,windowsHide:true,stdio:['pipe','pipe','ignore']})
  const fail=err=>{if(child===proc)stop(err)}
  proc.on('error',fail)
  proc.stdin.on('error',fail)
  proc.stdout.on('error',fail)
  proc.on('exit',()=>fail(Error('Routing worker exited')))
  proc.stdout.setEncoding('utf8').on('data',chunk=>{
   if(child!==proc)return
   buffer+=chunk
   if(buffer.length>25*1024*1024)return fail(Error('Oversized route'))
   let end
   while((end=buffer.indexOf('\n'))!==-1){
    const line=buffer.slice(0,end).trim()
    buffer=buffer.slice(end+1)
    if(!ready&&line==='ready'){ready=true;pending?.send();continue}
    if(!ready||!pending)return fail(Error('Unexpected routing response'))
    try{JSON.parse(line)}catch{return fail(Error('Invalid routing response'))}
    pending.resolve(line)
   }
  })
 }
 async function execute(file,args,opts){
  const {cwd,signal,timeout}=opts
  signal?.throwIfAborted()
  const id=[cwd,...['config.json','tiles'].map(name=>{
   const s=statSync(join(cwd,name),{throwIfNoEntry:false})
   return s&&[s.ino,s.mtimeMs].join(':')
  })].join('|')
  if(id!==generation){
   stop();cache.clear();total=0;disabled=false;generation=id
  }
  const key=args&&args[1]+'\t'+args[2]
  if(cache.has(key))return {stdout:cache.get(key)}
  // Installed workers only support route and trace. Send matrices to
  // the bundled CLI without terminating the warm guidance worker.
  const cmd=args?.[1]!=='sources_to_targets'&&!disabled&&worker()
  if(!args&&(!cmd||ready))return
  let stdout
  if(cmd){
   let timer
   // Drain a short in-flight reply so cancelling optional work doesn't
   // discard a warm tile cache. Interrupt a slow request after 250 ms.
   const abort=()=>{
    clearTimeout(timer)
    timer=setTimeout(()=>stop(signal.reason),250)
   }
   try{
    if(!child)launch(cmd,cwd)
    refs('ref')
    stdout=await new Promise((resolve,reject)=>{
     pending={resolve,reject,send:()=>{
      if(signal?.aborted)return
      clearTimeout(timer)
      if(!args)return resolve()
      timer=setTimeout(()=>stop(Error('Router timed out')),timeout)
      child.stdin.write(key+'\n')
     }}
     signal?.addEventListener('abort',abort,{once:true})
     if(ready)pending.send()
     else timer=setTimeout(()=>stop(Error('Router startup timed out')),90000)
    })
    signal?.throwIfAborted()
   }catch(error){
    if(signal?.aborted)throw error
    disabled=true
   }finally{
    clearTimeout(timer);signal?.removeEventListener('abort',abort);pending=null;refs('unref')
   }
  }
  if(!args)return
  // Older kits and custom routers still support the one-shot interface.
  if(stdout===undefined)({stdout}=await cli(file,args,opts))
  const data=JSON.parse(stdout)
  if(data.error_code||data.error)throw Object.assign(Error(data.error||'Routing failed'),{stdout,code:1})
  const size=key.length+stdout.length
  if(size<=2000000){
   cache.set(key,stdout);total+=size
   while(cache.size>128||total>8000000){
    const first=cache.keys().next().value
    total-=first.length+cache.get(first).length
    cache.delete(first)
   }
  }
  return {stdout}
 }
 return {run(...args){
  const task=tail.then(()=>execute(...args))
  tail=task.catch(()=>{})
  return task
 },close:stop}
}
const engine=routingEngine()
export const runRouter=engine.run
export function warmRouter(cwd){
 if(existsSync(join(cwd,'config.json')))void engine.run(null,null,{cwd}).catch(()=>{})
}
process.once('exit',engine.close)
