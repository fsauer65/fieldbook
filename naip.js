import {readerPath} from './runtime-paths.js'
// Imagery is fetched only after an explicit area download. Map reads are local.
import {createInterface} from 'node:readline'
import {spawn,execFile} from 'node:child_process'
import {setTimeout as delay} from 'node:timers/promises'
import {promisify} from 'node:util'
import {join,resolve} from 'node:path'
import {unlinkSync,statSync,existsSync,readdirSync,mkdirSync,statfsSync,readFileSync,renameSync,writeFileSync} from 'node:fs'
import {randomUUID} from 'node:crypto'
const run=promisify(execFile)
const source='https://imagery.nationalmap.gov/arcgis/rest/services/USGSNAIPImagery/ImageServer/exportImage'
export const folder=join(resolve(process.env.FIELD_ARCHIVES||'runtime/archives'),'NAIP')
function bounds(box){
 if(!Array.isArray(box)||box.length!==4||!box.every(Number.isFinite))throw Error('Choose a rectangle.')
 const [w,s,e,n]=box
 if(w>=e||s>=n||w< -125||e> -66||s<24||n>50)throw Error('Select a rectangle in the contiguous US.')
 const a=Math.floor(w*100+1e-8),b=Math.floor(s*100+1e-8),c=Math.ceil(e*100-1e-8),d=Math.ceil(n*100-1e-8)
 const total=(c-a)*(d-b)
 if(a>=c||b>=d)throw Error('Draw a larger rectangle.')
 return {box,x:a,y:b,width:c-a,height:d-b,total}
}
export function grid(box){
 const {x,y,width,total}=bounds(box)
 return Array.from({length:total},(_,i)=>[x+i%width,y+Math.floor(i/width)])
}
// Keep even very long, narrow selections within one catalog page per typical block.
export function* regions(view){
 const {x,y,width,height,flags}=view
 const size=128
 for(let j=0;j<height;j+=size)for(let i=0;i<width;i+=size){
  const cells=[]
  for(let r=j;r<Math.min(j+size,height);r++)for(let c=i;c<Math.min(i+size,width);c++){
   if(flags[r*width+c]===48)cells.push([x+c,y+r])
  }
  if(cells.length)yield cells
 }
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
  ;({stdout}=await run(process.platform==='win32'?'curl.exe':'/usr/bin/curl',['-q','-fsS','-w',format,'--connect-timeout','15','--max-time','180','--max-filesize','24000000','--limit-rate','1M',url(cell,side)],{signal,encoding:'buffer',maxBuffer:24000256}))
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
// The app owns the worker. Cancel the whole process group, including curl.
export function bulkDownload(root,cells,signal,report,selection){
 return new Promise((resolve,reject)=>{
  const proc=spawn(readerPath,['-IB','scripts/importers.py','naip',root],{detached:true})
  function stop(){if(process.platform==='win32')return proc.kill();if(proc.pid)try{process.kill(-proc.pid,'SIGTERM')}catch{}}
  process.once('exit',stop)
  signal.addEventListener('abort',stop,{once:true})
  const lines=createInterface({input:proc.stdout})
  let detail=''
  proc.stderr.on('data',chunk=>{detail=(detail+chunk).slice(-500)})
  proc.stdin.on('error',()=>{})
  proc.on('error',reject)
  lines.on('line',line=>{
   try{report(JSON.parse(line))}catch{stop()}
  })
  proc.on('close',code=>{
   process.off('exit',stop)
   signal.removeEventListener('abort',stop)
   if(code===0)resolve()
   else reject(Error(detail.trim().split('\n').at(-1)||'Bulk download stopped'))
  })
  proc.stdin.end(JSON.stringify({cells,selection}))
 })
}

// Move only files entirely inside the selected area. Keep unrelated saved maps intact.
function restartArea(root,box){
 const view=bounds(box)
 const backup=join(root,'.previous-'+randomUUID())
 mkdirSync(backup)
 const partials=join(root,'.partials')
 if(existsSync(partials))for(const file of readdirSync(partials)){
  const match=/^(-\d+)_(\d+)\.zip$/.exec(file)
  if(!match)continue
  const x=Number(match[1]),y=Number(match[2])
  if(x>=view.x&&x<view.x+view.width&&y>=view.y&&y<view.y+view.height)
   renameSync(join(partials,file),join(backup,file))
 }
 for(const file of displayNAIP(root)){
  const [,x,y,pack]=imageName.exec(file)||edgeName.exec(file)
  const size=pack?2:1
  if(+x<view.x||+y<view.y||+x+size>view.x+view.width||+y+size>view.y+view.height)continue
  renameSync(join(root,file),join(backup,file))
  for(const sub of ['NIR','NIR/.previews/128','NIR/.previews/512']){
   const path=join(root,sub,file)
   if(existsSync(path))renameSync(path,join(backup,sub.replaceAll('/','-')+'-'+file))
  }
  for(const level of ['128','512']){
   const preview=join(root,'.previews',level,file)
   if(existsSync(preview))renameSync(preview,join(backup,level+'-'+file))
  }
 }
}
// Download durations can overlap. Count the union of memory waits across lanes.
export function bulkMetrics(clock=()=>performance.now()){
 const start=clock(),waiting=new Set()
 let pauseStart=0,end
 const totals={photos:0,bytes:0,transfer:0,warp:0,encode:0,conversions:0,complete:0,peakMiB:0,paused:0}
 function record(m){
  if(m.stage==='transfer'){
   totals.photos++;totals.bytes+=m.bytes;totals.transfer+=m.seconds
  }else if(m.stage==='conversion'){
   totals.conversions++;if(m.complete)totals.complete++
   totals.warp+=m.warp;totals.encode+=m.encode
   if(m.tileMiB)totals.tileMiB=Math.max(totals.tileMiB||0,m.tileMiB)
   totals.peakMiB=Math.max(totals.peakMiB,m.peakMiB)
  }else if(m.stage==='pause'){
   if(!waiting.size)pauseStart=clock()
   waiting.add(m.lane)
  }else if(m.stage==='resume'&&waiting.delete(m.lane)&&!waiting.size){
   totals.paused+=(clock()-pauseStart)/1000
  }
 }
 function snapshot(){
  const now=end??clock()
  return {...totals,elapsed:(now-start)/1000,paused:totals.paused+(waiting.size?(now-pauseStart)/1000:0)}
 }
 function clearWait(){
  if(waiting.size)totals.paused+=(clock()-pauseStart)/1000
  waiting.clear()
 }
 return {record,snapshot,clearWait,get waiting(){return waiting.size},finish(){clearWait();end=clock()}}
}
export function aerial(root=folder,fetcher=download,retryMs=30000,bulk=fetcher===download?bulkDownload:null){
 const manifest=join(root,'areas.json'),pending=join(root,'pending.json')
 let metrics,extent,edgeRevision=0
 let usingBulk=false,active,progress='',coverage,lastSaved=0,limited=false,streak=0
 const recoveryTarget=3
 const failures=[],waiting=new Map()
 function record(error,cell,side,attempt){
  const event={...explainFailure(error),time:Date.now(),cell,side,attempt}
  failures.unshift(event);failures.length=Math.min(5,failures.length)
  return event
 }
 let lanes=2
 function inspect(box,fresh=false){
  const view=bounds(box)
  const flags=Buffer.alloc(view.total,48)
  let count=view.total
  if(!fresh)for(const file of inventoryNAIP(root)){
   const [,x,y,pack]=imageName.exec(file),size=pack?2:1
   for(let j=0;j<size;j++)for(let i=0;i<size;i++){
    const col=+x+i-view.x,row=+y+j-view.y
    if(col<0||col>=view.width||row<0||row>=view.height)continue
    const index=row*view.width+col
    if(flags[index]===48){flags[index]=49;count--}
   }
  }
  if(count&&existsSync(root)){
   const disk=statfsSync(root)
   if(count*1500000+10*1024**3>disk.bavail*disk.bsize)
    throw Error('Estimated '+Math.ceil(count*1.5/1000)+' GB needed plus 10 GiB free. Select a smaller area or free up storage.')
  }
  Object.defineProperty(view,'flags',{value:flags})
  Object.defineProperty(view,'bits',{enumerable:true,get:()=>flags.toString('ascii')})
  return {count,coverage:view}
 }
 function areas(){return existsSync(manifest)?JSON.parse(readFileSync(manifest,'utf8')):[]}
 function status(){
  const draft=existsSync(pending)?JSON.parse(readFileSync(pending,'utf8')):null
  const retries=[...waiting.values()].filter(time=>time>Date.now())
  const retryAt=retries.length?Math.min(...retries):0
  const message=usingBulk&&metrics?.waiting?'Waiting for normal memory pressure · '+progress:retryAt?'Retrying in '+Math.ceil((retryAt-Date.now())/1000)+' seconds · '+draft?.name:progress
  return {busy:!!active,metrics:metrics?.snapshot(),usingBulk,lanes,progress:message,areas:areas(),draft,coverage,extent,edgeRevision,lastSaved,limited,streak,recoveryTarget,failures,retryAt}
 }
 async function save(job,box,name,count){
  metrics=bulkMetrics()
  let requests=[],cells=[]
  let saved=coverage.total-count
  let next=0,pausedUntil=0,lowSpace=false,failure
  limited=false;streak=0;failures.length=0;lastSaved=0
  if(saved)for(const file of readdirSync(root)){
   if(file.endsWith('.jpg'))lastSaved=Math.max(lastSaved,statSync(join(root,file),{throwIfNoEntry:false})?.mtimeMs||0)
  }
  let initial=saved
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
      progress='Batch '+batch+' of '+Math.ceil(cells.length/100)+' · '+saved+' of '+coverage.total+' tiles saved · '+(limited?'Reduced rate':'Downloading')+' · '+name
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
     const partial=join(root,'.partials',x+'_'+y+'.zip')
     if(existsSync(partial))unlinkSync(partial)
     const index=(y-coverage.y)*coverage.width+x-coverage.x
     coverage.flags[index]=49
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
   if(bulk&&count>=16){
    usingBulk=true
    progress='Finding bulk imagery…'
    function error(cause){
     failures.unshift({cause,time:Date.now(),bulk:true})
     failures.length=Math.min(5,failures.length)
    }
    try{
     let block=0
     for(const part of regions(coverage)){
      if(job.signal.aborted)break
      block++
      const prefix=coverage.width>128||coverage.height>128?'Area '+block+' · ':''
      await bulk(root,part,job.signal,event=>{
       if(event.metric)metrics.record(event.metric)
       if(event.lanes)lanes=event.lanes
       if(event.progress)progress=prefix+event.progress
       if(event.error)error(event.error)
       if(event.extra&&!job.signal.aborted){
        edgeRevision++
        const [x,y]=event.extra,[w,s,e,n]=extent
        const next=[Math.min(w,x/100),Math.min(s,y/100),Math.max(e,(x+1)/100),Math.max(n,(y+1)/100)]
        if(next.some((v,i)=>v!==extent[i])){
         extent=next
         publish(pending,JSON.stringify({box,name,extent}))
        }
       }
       if(event.saved){
        const [x,y]=event.saved,index=(y-coverage.y)*coverage.width+x-coverage.x
        if(x>=coverage.x&&x<coverage.x+coverage.width&&y>=coverage.y&&y<coverage.y+coverage.height&&coverage.flags[index]===48){
         coverage.flags[index]=49
         saved++;lastSaved=Date.now()
        }
       }
      },[coverage.x,coverage.y,coverage.x+coverage.width,coverage.y+coverage.height])
      metrics.clearWait()
     }
    }catch(e){if(!job.signal.aborted)error('Bulk imagery unavailable · '+e.message)}
    finally{usingBulk=false;metrics.clearWait()}
    const result=inspect(box)
    coverage=result.coverage
    count=result.count
    saved=coverage.total-count
    if(count)progress='Filling remaining gaps via USGS'
   }
   for(const part of regions(coverage)){
    if(job.signal.aborted)break
    cells=part;next=0
    initial=saved
    requests=packs(cells)
    // Drain both workers before restarting parallel requests. A failed
    // second worker can requeue its group after the first has finished.
    while(!job.signal.aborted&&next<requests.length){
     await Promise.all([runWorker(0),runWorker(1)])
     if(limited&&streak>=recoveryTarget){
      limited=false
      streak=0
     }
    }
   }
   if(job.signal.aborted)throw Error('Stopped')
   const list=areas().filter(a=>JSON.stringify(a.box)!==JSON.stringify(box))
   publish(manifest,JSON.stringify([{name,box,extent,time:Date.now()},...list]))
   publish(pending,'null')
   progress='Saved offline · '+name
  }catch{
   progress=lowSpace?'Less than 10 GiB free. Download paused.':(!failure?'Stopped.':'Download failed. Check the connection, USGS coverage and drive space.')+' '+saved+' tiles saved. Retry to continue.'
  }finally{metrics.finish();active=null;waiting.clear()}
 }
 return function handle({action,box,name,fresh=false}){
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
   return handle({action:'save',box:draft.box,name:draft.name,fresh:draft.fresh===true})
  }
  if(action==='estimate'){
   const {count,coverage:view}=inspect(box,fresh)
   return {total:view.total,count,coverage:view}
  }
  if(action!=='save'||active)throw Error('Download unavailable or already running.')
  bounds(box)
  if(typeof name!=='string'||!name.trim()||name.length>80)throw Error('Enter an area name.')
  mkdirSync(root,{recursive:true})
  if(fresh===true){
   inspect(box,true)
   publish(pending,JSON.stringify({box,name:name.trim(),fresh:true}))
   restartArea(root,box)
  }
  const selection=inspect(box)
  const prior=fresh?null:status().draft
  const {x,y,width,height}=selection.coverage
  extent=prior?.extent&&JSON.stringify(prior.box)===JSON.stringify(box)?prior.extent:
   [x/100,y/100,(x+width)/100,(y+height)/100]
  publish(pending,JSON.stringify({box,name:name.trim(),...(extent.every((v,i)=>v===box[i])?{}:{extent})}))
  active=new AbortController()
  coverage=selection.coverage
  void save(active,box,name.trim(),selection.count)
  return status()
 }
}

// Small local previews of the original JPEGs for regional zoom levels.
const imageName=/^(-\d{4,5})_(\d{4})(\.2x2)?\.jpg$/
export function inventoryNAIP(root=folder){
 if(!existsSync(root))return []
 return readdirSync(root).filter(file=>imageName.test(file))
}
const edgeName=/^(-\d{4,5})_(\d{4})\.png$/
export function displayNAIP(root=folder){
 const files=inventoryNAIP(root),saved=new Set(files)
 if(existsSync(root))for(const file of readdirSync(root)){
  const m=edgeName.exec(file)
  if(m&&!locate([+m[1],+m[2]],name=>saved.has(name)))files.push(file)
 }
 return files
}
let preparing=Promise.resolve()
export function previewNAIP(file,level=128,root=folder){
 const match=imageName.exec(file)||edgeName.exec(file)
 if(!match||![128,512].includes(level))throw Error('Invalid image')
 const dir=join(root,'.previews',String(level)),dest=join(dir,file)
 if(existsSync(dest))return Promise.resolve(dest)
 const next=preparing.then(async()=>{
  if(existsSync(dest))return dest
  mkdirSync(dir,{recursive:true})
  const tmp=dest+'.tmp.'+file.slice(-3)
  if(process.platform!=='darwin')await run(readerPath,['-IB','scripts/thumbnail.py',String(level*(match[3]?2:1)),join(root,file),tmp],{timeout:15000,windowsHide:true})
  else await run('/usr/bin/sips',['-Z',String(level*(match[3]?2:1)),join(root,file),'--out',tmp],{timeout:15000})
  renameSync(tmp,dest)
  return dest
 })
 preparing=next.catch(()=>{})
 return next
}
