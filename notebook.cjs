const fs=require('node:fs/promises')
const {join,extname}=require('node:path')
const {randomUUID}=require('node:crypto')
const {pipeline}=require('node:stream/promises')
const {Transform}=require('node:stream')
const https=require('node:https')
const {lookup}=require('node:dns/promises')
const {BlockList,isIP}=require('node:net')
const normalize=t=>t.trim().normalize('NFC').toLowerCase()
const blocked=new BlockList()
for(const [ip,bits] of [['0.0.0.0',8],['10.0.0.0',8],['100.64.0.0',10],['127.0.0.0',8],['169.254.0.0',16],['172.16.0.0',12],['192.0.0.0',24],['192.0.2.0',24],['192.168.0.0',16],['198.18.0.0',15],['198.51.100.0',24],['203.0.113.0',24],['224.0.0.0',3]])blocked.addSubnet(ip,bits)
async function fetchFile(url,hops=0,signal){
 if(hops>5||url.protocol!=='https:'||url.username||url.password||url.port||url.hostname.includes(':'))throw Error('Use a public HTTPS file link.')
 const {address}=await lookup(url.hostname,{family:4})
 if(isIP(address)!==4||blocked.check(address))throw Error('Use a public HTTPS file link.')
 const res=await new Promise((accept,reject)=>{
  const req=https.get(url,{signal,headers:{'User-Agent':'Fieldbook/1.0','Accept':'*/*','Accept-Encoding':'identity'},agent:false,family:4,lookup:(_,opts,cb)=>cb(null,address,4)},accept)
  req.setTimeout(30000,()=>req.destroy(Error('Timeout')))
  req.on('error',reject)
 })
 if(res.statusCode>=300&&res.statusCode<400&&res.headers.location){
  res.destroy()
  return fetchFile(new URL(res.headers.location,url),hops+1,signal)
 }
 if(res.statusCode!==200){res.destroy();throw Error('File unavailable')}
 return {res,url}
}
function sourceURL(raw){
 if(typeof raw!=='string'||raw.length>4096)return
 try{
  const url=new URL(raw)
  if(url.protocol!=='https:'||url.username||url.password||url.port||url.hostname.includes(':')||
     url.hostname==='localhost'||url.hostname.endsWith('.local')||isIP(url.hostname)&&blocked.check(url.hostname))return
  url.hash=''
  return url
 }catch{return}
}
async function findSources({topic,kind},request=fetch){
 if(typeof topic!=='string'||!topic.trim()||topic.length>100||/[\x00-\x1f]/.test(topic))return {results:[],invalid:true}
 const suffix=kind==='manual'?' user manual filetype:pdf':kind==='guide'?' guide':''
 const query=topic.trim()+suffix
 try{
  const res=await request('https://api.firecrawl.dev/v2/search',{
   method:'POST',headers:{'Content-Type':'application/json'},redirect:'error',
   body:JSON.stringify({query,limit:5}),signal:AbortSignal.timeout(15000)
  })
  if(res.status===429)return {limited:true,results:[]}
  if(!res.ok)throw Error('Search unavailable')
  const {data}=await res.json()
  if(!Array.isArray(data?.web))throw Error('Missing web results')
  const results=new Map()
  for(const hit of data.web){
   const url=sourceURL(hit?.url)
   if(!url||results.has(url.href)||typeof hit.title!=='string'||!hit.title.trim())continue
   const title=hit.title.trim().slice(0,240)
   const snippet=typeof hit.description==='string'?hit.description.slice(0,300):''
   const web=!/\.pdf$/i.test(url.pathname)
   results.set(url.href,{title,url:url.href,snippet,web})
  }
  return {results:[...results.values()]}
 }catch{return {unavailable:true,results:[]}}
}
async function readSource(url){
 // Verify the resolved address again on each redirect, including CDN downloads.
 const {res,url:final}=await fetchFile(url,0,AbortSignal.timeout(30000))
 const mime=(res.headers['content-type']||'').split(';')[0].trim().toLowerCase()
 const limit=mime.includes('html')?8*1024**2:32*1024**2
 const chunks=[]
 let size=0
 try{
  for await(const part of res){
   if((size+=part.length)>limit)throw Error('Source too large')
   chunks.push(part)
  }
  return {bytes:Buffer.concat(chunks),mime,url:final.href}
 }finally{res.destroy()}
}
async function webAttachment(bytes,url,title){
 const root=require('node:fs').existsSync(join(__dirname,'core'))?join(__dirname,'core'):__dirname
 const binary=join(root,process.platform==='win32'?'runtime/reader/python.exe':'runtime/reader/bin/python3')
 const text=await new Promise((resolve,reject)=>{
  const proc=require('node:child_process').execFile(binary,['-IB','texts.py'],{cwd:root,timeout:12000,maxBuffer:4*1024**2,windowsHide:true},(err,out)=>err?reject(err):resolve(out.trim()))
  proc.stdin.on('error',reject)
  proc.stdin.end(bytes)
 })
 if(!text)throw Error('No readable page text')
 return {ext:'txt',stem:title,bytes:Buffer.from(title+'\n'+url+'\n\n'+text+'\n')}
}
async function downloadSources(items,get=readSource){
 if(!Array.isArray(items)||items.length>3)throw Error('Invalid sources')
 const attachments=[]
 for(const item of items){
  const stem=item.title.replace(/[^\p{L}\p{N} _-]/gu,' ').trim().slice(0,96)||'Reference'
  const source=sourceURL(item.url)
  if(!source)throw Error('Invalid source')
  const {bytes,mime,url}=await get(source)
  if(bytes.subarray(0,5).toString()!=='%PDF-'){
   if(item.pdf||/\.pdf$/i.test(source.pathname)||!['text/html','application/xhtml+xml'].includes(mime)||bytes.length>8*1024**2)throw Error('Unsupported source')
   attachments.push(await webAttachment(bytes,url,stem))
   continue
  }
  if(!bytes.subarray(-2048).includes('%%EOF'))throw Error('Invalid PDF')
  attachments.push({bytes,ext:'pdf',stem})
 }
 return attachments
}
const formats={jpg:'image/jpeg',jpeg:'image/jpeg',png:'image/png',webp:'image/webp',gif:'image/gif',avif:'image/avif',mp3:'audio/mpeg',wav:'audio/wav',ogg:'audio/ogg',m4a:'audio/mp4',mp4:'video/mp4',webm:'video/webm',mov:'video/quicktime',pdf:'application/pdf',txt:'text/plain',csv:'text/csv',zip:'application/zip'}
// Validate before the document store commits the streamed attachment.
async function* checkedDownload(stream,pdf,report){
 let size=0,header=Buffer.alloc(0),tail=Buffer.alloc(0)
 for await(const part of stream){
  size+=part.length
  if(pdf){
   if(header.length<5)header=Buffer.concat([header,part.subarray(0,5-header.length)])
   if(header.length===5&&header.toString()!=='%PDF-')throw Error('Expected a PDF')
   tail=Buffer.concat([tail,part.subarray(-2048)]).subarray(-2048)
  }
  report(size)
  yield part
 }
 if(!size||pdf&&(header.toString()!=='%PDF-'||!tail.includes('%%EOF')))throw Error('Incomplete download')
}
function namedPhoto(photo){
 const name=typeof photo.name==='string'?photo.name.trim().normalize('NFC'):''
 const suffix=extname(name),ext=suffix.slice(1)
 const valid=ext.toLowerCase().replace(/^jpeg$/,'jpg')===photo.ext&&
  !name.startsWith('.')&&!/[\\/:*?"<>|\x00-\x1f]/.test(name)&&Buffer.byteLength(name)<=255&&
  !/^(con|prn|aux|nul|com[1-9]|lpt[1-9])\./i.test(name)
 return {bytes:photo.bytes,ext:valid?ext:photo.ext,stem:valid?name.slice(0,-suffix.length):'Photo'}
}
function notebook(docs){
 async function folder(){
  const dir=join(await docs.folder(),'.wiki')
  try{await fs.mkdir(dir,{mode:0o700})}catch(e){if(e.code!=='EEXIST')throw e}
  if(!(await fs.lstat(dir)).isDirectory())throw Error('Invalid notebook')
  return dir
 }
 async function pages(){
  if(docs.pages)return docs.pages()
  const dir=await folder(),items=[]
  for(const file of await fs.readdir(dir,{withFileTypes:true})){
   if(!file.isFile()||!/^[a-f0-9-]{36}\.json$/.test(file.name))continue
   const page=JSON.parse(await fs.readFile(join(dir,file.name),'utf8'))
   if(page.id+'.json'!==file.name)throw Error('Invalid page')
   items.push(page)
  }
  return items.sort((a,b)=>b.modified-a.modified)
 }
 async function save(input,photo){
  const all=await pages(),old=all.find(p=>p.id===input.id)
  if(input.id&&(!old||input.revision!==old.revision))return {error:'This page changed on the drive. Copy your edits and reopen it.'}
  const title=input.title.trim().normalize('NFC')
  if(!title||title.length>160||/[\[\]\r\n]/.test(title))return {error:'Enter a page name without square brackets.'}
  if(all.some(p=>p!==old&&[p.title,...p.aliases].some(t=>normalize(t)===normalize(title))))return {error:'That page name is already in use.'}
  if(typeof input.body!=='string'||input.body.length>500000||!Array.isArray(input.files))throw Error('Invalid page')
  const files=[...new Set(input.files)]
  for(const file of files)if(!old?.files.includes(file))await docs.resolve(file)
  const aliases=[...new Set(old?[...old.aliases,old.title]:[])].filter(t=>normalize(t)!==normalize(title))
  const page={id:old?.id||randomUUID(),revision:randomUUID(),title,body:input.body,aliases,files,modified:Date.now(),archived:!!input.archived}
  bindLinks(page,all,input.targets||old?.targets)
  if(input.references?.length){
   if(!Array.isArray(input.references)||input.references.length>500||JSON.stringify(input.references).length>200000)throw Error('Too many references')
   page.references=input.references.map(({title,doc,para})=>{
    if(typeof title!=='string'||!(typeof doc==='string'||Number.isInteger(doc)||Array.isArray(doc)&&doc.length===2&&doc.every(x=>typeof x==='string')))throw Error('Invalid reference')
    return {title,doc,para}
   })
  }
  if(photo||input.pendingSources?.length){
   if(!docs.savePhotoPage||photo&&(!(photo.bytes instanceof Uint8Array)||!photo.bytes.length||photo.bytes.length>32*1024**2||
      !['jpg','png','webp'].includes(photo.ext)))throw Error('Invalid photo')
   let attachments
   try{attachments=await downloadSources(input.pendingSources||[])}
   catch{return {error:'Could not download the selected source. Retry or remove it to save without it.'}}
   if(photo){
    photo=namedPhoto(photo)
   }
   docs.savePhotoPage(page,photo,attachments)
   return {page}
  }
  if(docs.savePage){docs.savePage(page);return {page}}
  const dir=await folder(),tmp=join(dir,'.'+randomUUID())
  try{
   await fs.writeFile(tmp,JSON.stringify(page),{mode:0o600,flag:'wx',flush:true})
   await fs.rename(tmp,join(dir,page.id+'.json'))
  }finally{await fs.rm(tmp,{force:true})}
  return {page}
 }
 async function download(raw,progress=()=>{}){
  const root=docs.base||await docs.folder()
  const {res,url}=await fetchFile(new URL(raw))
  const length=Number(res.headers['content-length'])
  const total=Number.isSafeInteger(length)&&length>0?length:null
  let last=0
  function report(received){
   const now=Date.now()
   if(received!==total&&now-last<100)return
   last=now
   progress({received,total})
  }
  report(0)
  const temp=join(root,'.'+randomUUID())
  try{
   const mime=(res.headers['content-type']||'').split(';')[0].trim().toLowerCase()
   const pdf=/\.pdf$/i.test(new URL(raw).pathname)||/\.pdf$/i.test(url.pathname)||mime==='application/pdf'
   if(pdf&&/html/.test(mime))throw Error('Expected a PDF')
   if(/html/.test(mime)&&docs.importStream){
    const chunks=[]
    let size=0
    for await(const chunk of res){
     if((size+=chunk.length)>8*1024**2)throw Error('Web page too large')
     report(size)
     chunks.push(chunk)
    }
    const raw=Buffer.concat(chunks)
    const title=(raw.toString().match(/<title[^>]*>([^<]{1,250})<\/title>/i)?.[1]||url.hostname).replace(/[^\p{L}\p{N} _-]/gu,' ').trim().slice(0,96)||'Page'
    const {bytes}=await webAttachment(raw,url.href,title)
    return await docs.importStream(title+'.txt',[bytes])
   }
   if(/html|javascript/.test(mime))throw Error('Use a direct file link')
   const original=decodeURIComponent(url.pathname.split('/').pop()||'Media')
   const suffix=extname(original).slice(1).toLowerCase()
   const ext=pdf?'pdf':(Object.hasOwn(formats,suffix)&&(!mime||mime==='application/octet-stream'||formats[suffix]===mime))?suffix:Object.keys(formats).find(k=>formats[k]===mime)||'bin'
   const stem=original.slice(0,original.length-extname(original).length).replace(/[^\p{L}\p{N} _-]/gu,'_').trim().slice(0,96)||'Media'
   const disk=await fs.statfs(root)
   const max=Math.min(2**31,disk.bavail*disk.bsize-1024**3)
   let bytes=0
   if(Number(res.headers['content-length'])>max)throw Error('Too large')
   if(docs.importStream)return await docs.importStream(stem+'.'+ext,checkedDownload(res,pdf,report),undefined,max)
   await pipeline(res,new Transform({transform(chunk,_,done){
    bytes+=chunk.length
    report(bytes)
    done(bytes>max?Error('Too large'):null,chunk)
   }}),require('node:fs').createWriteStream(temp,{mode:0o600,flags:'wx'}))
   if(!bytes)throw Error('Empty download')
   for(let n=1;;n++){
    const name=stem+(n===1?'':' ('+n+')')+'.'+ext
    try{await fs.link(temp,join(root,name));return name}
    catch(e){if(e.code!=='EEXIST')throw e}
   }
  }finally{res.destroy();await fs.rm(temp,{force:true})}
 }
 async function addImage(photo){
  if(!(photo?.bytes instanceof Uint8Array)||!photo.bytes.length||photo.bytes.length>32*1024**2||
     !['jpg','png','webp','gif','avif'].includes(photo.ext))throw Error('Invalid image')
  const {stem,ext,bytes}=namedPhoto(photo)
  function* parts(){
   const chunk=256*1024
   for(let i=0;i<bytes.length;i+=chunk)yield bytes.subarray(i,i+chunk)
  }
  return docs.importStream(stem+'.'+ext,parts(),undefined,32*1024**2)
 }
 async function media(name){
  const file=await docs.resolve(name),type=formats[extname(name).slice(1).toLowerCase()]
  if(docs.bytes)return /^(image|video|audio)\//.test(type)&&file.size<=32*1024**2?{type,bytes:docs.bytes(name,32*1024**2)}:null
  if(!/^(image|video|audio)\//.test(type)||(await fs.stat(file)).size>32*1024**2)return null
  return {type,bytes:await fs.readFile(file)}
 }
 async function session(value){
  if(docs.session)return docs.session(value)
  const dir=await folder(),file=join(dir,'session.json')
  if(value===undefined){
   try{
    if(!(await fs.lstat(file)).isFile())throw Error('Invalid session')
    return JSON.parse(await fs.readFile(file,'utf8'))
   }catch(e){if(e.code==='ENOENT')return {};throw e}
  }
  const tmp=join(dir,'.'+randomUUID())
  try{
   await fs.writeFile(tmp,JSON.stringify(value),{mode:0o600,flag:'wx',flush:true})
   await fs.rename(tmp,file)
  }finally{await fs.rm(tmp,{force:true})}
 }
 async function rename(name,next){
  const {renameImages}=await import(require('node:fs').existsSync(join(__dirname,'core'))?'./core/public/markdown.js':'./public/markdown.js')
  return docs.renameFile(name,next,renameImages)
 }
 return {pages,save,download,media,session,rename,addImage}
}
// Store only the label already present in this page and the permanent page ID.
// No folder paths or private destination titles need updating after a move.
function bindLinks(page,pages,targets=page.targets||[]){
 const known=new Map(targets.map(({label,id})=>{
  if(typeof label!=='string'||typeof id!=='string'||!/^[a-f0-9-]{36}$/.test(id))throw Error('Invalid link')
  return [normalize(label),id]
 }))
 const bound=[]
 for(const label of new Set(Array.from(page.body.matchAll(/\[\[([^\[\]\n]{1,160})\]\]/g),m=>normalize(m[1])))){
  const id=known.get(label)||pages.find(p=>[p.title,...p.aliases].some(a=>normalize(a)===label))?.id
  if(id)bound.push({label,id})
 }
 if(bound.length)page.targets=bound
}
module.exports={notebook,bindLinks,findSources,downloadSources}
