// Imagery is fetched only after an explicit area download. Map reads are local.
import {execFile} from 'node:child_process'
import {setTimeout as delay} from 'node:timers/promises'
import {promisify} from 'node:util'
import {join,resolve} from 'node:path'
import {statSync,existsSync,readdirSync,mkdirSync,statfsSync,readFileSync,renameSync,writeFileSync} from 'node:fs'
import {randomUUID} from 'node:crypto'
const run=promisify(execFile)
const source='https://imagery.nationalmap.gov/arcgis/rest/services/USGSNAIPImagery/ImageServer/exportImage'
export const folder=join(resolve(process.env.FIELD_ARCHIVES||'runtime/archives'),'NAIP')
export function grid(box){
 if(!Array.isArray(box)||box.length!==4||!box.every(Number.isFinite))throw Error('Choose a rectangle.')
 const [w,s,e,n]=box
 if(w>=e||s>=n||w< -125||e> -66||s<24||n>50)throw Error('Select a rectangle in the contiguous US.')
 const a=Math.floor(w*100+1e-8),b=Math.floor(s*100+1e-8),c=Math.ceil(e*100-1e-8),d=Math.ceil(n*100-1e-8)
 const total=(c-a)*(d-b)
 if(a>=c||b>=d)throw Error('Draw a larger rectangle.')
 if(total>10000)throw Error('This selection covers '+total.toLocaleString('en-US')+' tiles. Select a smaller rectangle of up to 10,000 tiles.')
 const cells=[]
 for(let y=b;y<d;y++)for(let x=a;x<c;x++)cells.push([x,y])
 return cells
}
export function key([x,y]){return x+'_'+y+'.jpg'}
export function packKey([x,y]){return x+'_'+y+'.2x2.jpg'}
export function locate(cell,has){
 const [x,y]=cell
 if(has(key(cell)))return {file:key(cell)}
 // Filenames refer to the southwest cell. JPEG rows start at the north.
 for(const dx of [0,1])for(const dy of [0,1]){
  const file=packKey([x-dx,y-dy])
  if(has(file))return {file,crop:[dx*1536,(1-dy)*1536]}
 }
}
export function packs(cells){
 const remaining=new Set(cells.map(key)),result=[]
 for(const cell of cells){
  if(!remaining.delete(key(cell)))continue
  const [x,y]=cell,others=[[x+1,y],[x,y+1],[x+1,y+1]]
  if(others.every(other=>remaining.has(key(other)))){
   for(const other of others)remaining.delete(key(other))
   result.push([cell,...others])
  }else result.push([cell])
 }
 return result
}
export function url([x,y],side=1){
 const size=side*1536
 const bounds=[x,y,x+side,y+side].map(v=>(v/100).toFixed(4))
 return source+'?bbox='+bounds.join(',')+'&bboxSR=4326&imageSR=4326&size='+size+','+size+'&adjustAspectRatio=false&format=jpg&compressionQuality=90&f=image'
}
export async function download(cell,signal,side=1){
 const format='\nFIELD:%{http_code}:%{time_total}:%{time_starttransfer}:%{size_download}'
 let stdout
 try{
  ;({stdout}=await run('/usr/bin/curl',['-q','-fsS','-w',format,'--connect-timeout','15','--max-time','180','--max-filesize','24000000','--limit-rate','1M',url(cell,side)],{signal,encoding:'buffer',maxBuffer:24000256}))
 }catch(error){
  const metrics=String(error.stdout?.subarray(-160)||'').split('\nFIELD:')[1]
  if(metrics){
   const [http,seconds,first,bytes]=metrics.split(':').map(Number)
   Object.assign(error,{http,seconds,first,bytes})
  }
  throw error
 }
 const end=stdout.lastIndexOf('\nFIELD:')
 return jpeg(end<0?stdout:stdout.subarray(0,end),side*1536)
}
export function explainFailure(error){
 const http=error.http||Number(String(error.stderr||'').match(/\b[45]\d\d\b/)?.[0])||0
 const status={403:'Access denied',404:'Image endpoint not found',429:'Rate limit',500:'Internal server error',502:'Bad gateway',503:'Service unavailable',504:'Gateway timeout'}
 const reason={5:'Proxy lookup failed',6:'DNS lookup failed',7:'Connection failed',18:'Incomplete transfer',22:'HTTP request failed',28:error.bytes?'Transfer timed out':error.first===0?'Timed out before first byte':'Request timed out',35:'TLS handshake failed',52:'Empty response',55:'Send failed',56:'Receive failed',60:'Certificate verification failed',63:'Image exceeds size limit'}
 const cause=http>=400?'HTTP '+http+' · '+(status[http]||'Request failed'):reason[error.code]||error.message||'Unknown failure'
 const detail=String(error.stderr||'').trim().replace(/\s+/g,' ').slice(0,200)
 return {http,cause,detail,seconds:error.seconds,bytes:error.bytes,code:error.code}
}
export function jpeg(stdout,size=1536){
 // ArcGIS can append metadata after the JPEG end marker.
 const end=stdout.lastIndexOf(Buffer.from([255,217]))
 if(end<2048||stdout.length-end>8192||stdout.readUInt16BE(0)!==0xffd8)throw Error('No image')
 let p=2
 while(p+10<stdout.length&&stdout[p]===255){
  const marker=stdout[p+1]
  if(marker===192||marker===194){
   if(stdout.readUInt16BE(p+5)===size&&stdout.readUInt16BE(p+7)===size)return stdout.subarray(0,end+2)
   break
  }
  if(marker===218)break
  p+=2+stdout.readUInt16BE(p+2)
 }
 throw Error('Unexpected image')
}
function publish(path,bytes){
 const tmp=path+'.'+randomUUID()+'.part'
 writeFileSync(tmp,bytes,{flag:'wx'})
 renameSync(tmp,path)
}
export function aerial(root=folder,fetcher=download,retryMs=30000){
 const manifest=join(root,'areas.json'),pending=join(root,'pending.json')
 let active,progress='',coverage,lastSaved=0,limited=false,streak=0
 const recoveryTarget=3
 const failures=[],waiting=new Map()
 function record(error,cell,side,attempt){
  const event={...explainFailure(error),time:Date.now(),cell,side,attempt}
  failures.unshift(event);failures.length=Math.min(5,failures.length)
  return event
 }
 function inspect(box){
  const cells=grid(box),missing=[],bits=[]
  const files=new Set(existsSync(root)?readdirSync(root):[])
  for(const cell of cells){
   const saved=locate(cell,file=>files.has(file))
   bits.push(saved?'1':'0')
   if(!saved)missing.push(cell)
  }
  return {missing,coverage:{box,x:cells[0][0],y:cells[0][1],width:cells.at(-1)[0]-cells[0][0]+1,bits:bits.join('')}}
 }
 function areas(){return existsSync(manifest)?JSON.parse(readFileSync(manifest,'utf8')):[]}
 function status(){
  const draft=existsSync(pending)?JSON.parse(readFileSync(pending,'utf8')):null
  const retries=[...waiting.values()].filter(time=>time>Date.now())
  const retryAt=retries.length?Math.min(...retries):0
  const message=retryAt?'Retrying in '+Math.ceil((retryAt-Date.now())/1000)+' seconds · '+draft?.name:progress
  return {busy:!!active,progress:message,areas:areas(),draft,coverage,lastSaved,limited,streak,recoveryTarget,failures,retryAt}
 }
 async function save(job,box,name,cells){
  const requests=packs(cells)
  let saved=coverage.bits.length-cells.length
  let next=0,pausedUntil=0,lowSpace=false,failure
  limited=false;streak=0;failures.length=0;lastSaved=0
  if(saved)for(const file of readdirSync(root)){
   if(file.endsWith('.jpg'))lastSaved=Math.max(lastSaved,statSync(join(root,file),{throwIfNoEntry:false})?.mtimeMs||0)
  }
  const initial=saved
  async function worker(lane){
   while(next<requests.length){
    if(limited&&lane===1)return
    const group=requests[next++],cell=group[0],side=group.length===4?2:1
    if(job.signal.aborted)throw Error()
    const disk=statfsSync(root)
    if(disk.bavail*disk.bsize<10*1024**3){lowSpace=true;throw Error('Space')}
    let bytes,probe
    for(let attempt=0;;attempt++){
     try{
      while(pausedUntil>Date.now())await delay(pausedUntil-Date.now(),null,{signal:job.signal})
      waiting.delete(lane)
      if(limited&&lane===1){requests.push(group);return}
      const batch=Math.floor((saved-initial)/100)+1
      progress='Batch '+batch+' of '+Math.ceil(cells.length/100)+' · '+saved+' of '+coverage.bits.length+' tiles saved · '+(limited?'Reduced rate':'Downloading')+' · '+name
      probe=limited&&lane===0
      bytes=await fetcher(cell,job.signal,side)
      break
     }catch(error){
      if(job.signal.aborted)throw error
      streak=0
      const event=record(error,cell,side,attempt+1)
      if([429,500,502,503,504].includes(event.http)||error.code===28&&attempt>0&&!error.bytes){
       const until=Date.now()+Math.min(300000,retryMs*2**Math.min(attempt,4))
       pausedUntil=Math.max(pausedUntil,until)
       waiting.set('service',pausedUntil)
       limited=true

       progress='USGS busy. Backing off and reducing to one request.'
       if(lane===1){requests.push(group);return}
       continue
      }
      if(side===2&&(!error.code||[22,63].includes(error.code)||error.code===28&&attempt>0)){
       requests.push(...group.map(c=>[c]))
       break
      }
      if(![5,6,7,18,22,28,35,52,55,56].includes(error.code)||error.code===22&&attempt>=3)throw error
      const ms=Math.min(300000,retryMs*2**Math.min(attempt,4))
      waiting.set(lane,Date.now()+ms)
      await delay(ms,null,{signal:job.signal})
     }
    }
    if(job.signal.aborted)throw Error()
    if(!bytes)continue
    publish(join(root,side===2?packKey(cell):key(cell)),bytes)
    for(const [x,y] of group){
     const index=(y-coverage.y)*coverage.width+x-coverage.x
     coverage.bits=coverage.bits.slice(0,index)+'1'+coverage.bits.slice(index+1)
    }
    lastSaved=Date.now()
    saved+=group.length
    // Count only requests started after backoff, never a previous in-flight fetch.
    if(probe&&++streak>=recoveryTarget)return
   }
  }
  async function runWorker(lane){
   try{await worker(lane)}catch(error){
    if(!job.signal.aborted){failure=error;job.abort()}
   }
  }
  try{
   // Drain both workers before restarting parallel requests. A failed
   // second worker can requeue its group after the first has finished.
   while(!job.signal.aborted&&next<requests.length){
    await Promise.all([runWorker(0),runWorker(1)])
    if(limited&&streak>=recoveryTarget){
     limited=false
     streak=0
    }
   }
   if(job.signal.aborted)throw Error('Stopped')
   const list=areas().filter(a=>JSON.stringify(a.box)!==JSON.stringify(box))
   publish(manifest,JSON.stringify([{name,box,time:Date.now()},...list]))
   publish(pending,'null')
   progress='Saved offline · '+name
  }catch{
   progress=lowSpace?'Less than 10 GiB free. Download paused.':(!failure?'Stopped.':'Download failed. Check the connection, USGS coverage and drive space.')+' '+saved+' tiles saved. Retry to continue.'
  }finally{active=null;waiting.clear()}
 }
 return function handle({action,box,name}){
  if(action==='status')return status()
  if(action==='cancel'){
   const draft=status().draft
   if(active&&draft)publish(pending,JSON.stringify({...draft,paused:true}))
   active?.abort()
   return status()
  }
  if(action==='resume'){
   const draft=status().draft
   if(!draft||draft.paused||active)return status()
   return handle({action:'save',box:draft.box,name:draft.name})
  }
  if(action==='estimate'){
   const {missing,coverage:view}=inspect(box)
   return {total:view.bits.length,count:missing.length,coverage:view}
  }
  if(action!=='save'||active)throw Error('Download unavailable or already running.')
  const selection=inspect(box)
  if(typeof name!=='string'||!name.trim()||name.length>80)throw Error('Enter an area name.')
  mkdirSync(root,{recursive:true})
  publish(pending,JSON.stringify({box,name:name.trim()}))
  active=new AbortController()
  coverage=selection.coverage
  void save(active,box,name.trim(),selection.missing)
  return status()
 }
}

// Small local previews of the original JPEGs for regional zoom levels.
const imageName=/^(-\d{4,5})_(\d{4})(\.2x2)?\.jpg$/
export function inventoryNAIP(root=folder){
 if(!existsSync(root))return []
 return readdirSync(root).filter(file=>imageName.test(file))
}
let preparing=Promise.resolve()
export function previewNAIP(file,level=128,root=folder){
 const match=imageName.exec(file)
 if(!match||![128,512].includes(level))throw Error('Invalid image')
 const dir=join(root,'.previews',String(level)),dest=join(dir,file)
 if(existsSync(dest))return Promise.resolve(dest)
 const next=preparing.then(async()=>{
  if(existsSync(dest))return dest
  mkdirSync(dir,{recursive:true})
  const tmp=dest+'.tmp.jpg'
  await run('/usr/bin/sips',['-Z',String(level*(match[3]?2:1)),join(root,file),'--out',tmp],{timeout:15000})
  renameSync(tmp,dest)
  return dest
 })
 preparing=next.catch(()=>{})
 return next
}
