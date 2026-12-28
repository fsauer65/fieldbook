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
// Search fixed public catalogs. A successful response is the connectivity
// check, so a failed lookup never depends on an unrelated ping service.
async function catalog(url,limit=5*1024**2,timeout=9000){
 const {res}=await fetchFile(new URL(url),0,AbortSignal.timeout(timeout))
 const parts=[]
 let size=0
 try{
  for await(const part of res){
   size+=part.length
   if(size>limit)throw Error('Too large')
   parts.push(part)
  }
  return Buffer.concat(parts)
 }finally{res.destroy()}
}
function manualURL(raw){
 const url=new URL(raw)
 if(url.username||url.password||url.search||url.hash||!url.pathname.toLowerCase().endsWith('.pdf'))throw Error('Invalid manual')
 if(url.origin==='https://r.jackery.net'&&url.pathname.startsWith('/productGuide/')||
    url.origin==='https://archive.org'&&url.pathname.startsWith('/download/'))return url.href
 throw Error('Unknown source')
}
const compact=s=>s.toLowerCase().replace(/[^a-z0-9]/g,'')
// Verified publisher links avoid repeated product-page requests for known models.
// Keep only metadata on the drive. The user chooses what to download.
const publisherLinks=[
 {model:'Jackery HomePower 3600 Plus',page:'https://www.jackery.com/products/jackery-homepower-3600-plus',
  pdf:'https://r.jackery.net/productGuide/Jackery%20HomePower%203600%20Plus%20Portable%20Power%20Station%20User%20Manual.pdf'}
]
async function jackeryManuals(product,get,kind){
 const known=publisherLinks.find(entry=>compact(entry.model)===compact(product))
 if(known){
  const results=[{url:known.pdf,title:known.model+' User Manual',exact:true}]
  if(kind!=='manual')results.push({url:known.page,title:known.model,web:true})
  return results
 }
 const model=product.replace(/^jackery\s*/i,'')
 const params=new URLSearchParams({q:model,'resources[type]':'product','resources[limit]':'6'})
 const base='https://www.jackery.com'
 const {products}=JSON.parse(await get(base+'/search/suggest.json?'+params)).resources.results
 const exact=products.find(p=>compact(p.title)===compact(product))||products.find(p=>compact(p.title).includes(compact(model)))
 if(!exact)return []
 const path=new URL(exact.url,base).pathname
 if(!path.startsWith('/products/'))return []
 const html=(await get(base+path)).toString().replaceAll('\\/','/')
 const results=new Map()
 for(const match of html.matchAll(/https:\/\/r\.jackery\.net\/productGuide\/[^"<>\\?\n]{1,240}?\.pdf/gi)){
  const url=manualURL(match[0])
  const title=decodeURIComponent(url.split('/').pop()).slice(0,-4)
  if(compact(title).includes(compact(model))&&/manual|guide/i.test(title))results.set(url,{url,title,exact:compact(exact.title)===compact(product)&&/user manual/i.test(title)})
 }
 if(kind!=='manual')results.set(path,{title:exact.title,url:base+path,web:true})
 return [...results.values()]
}
async function archiveManuals(product,get){
 const words=product.match(/[a-z0-9]+/gi)
 const q='mediatype:texts AND title:('+words.join(' AND ')+') AND (collection:manuals OR title:(manual OR guide))'
 const params=new URLSearchParams({q,'fl[]':'identifier,title',rows:3,output:'json'})
 const {docs}=JSON.parse(await get('https://archive.org/advancedsearch.php?'+params)).response
 const results=[]
 for(const {identifier,title} of docs){
  if(!/^[\w.-]+$/.test(identifier)||!words.every(w=>compact(title).includes(compact(w))))continue
  const {files}=JSON.parse(await get('https://archive.org/metadata/'+identifier))
  const pdf=files.find(f=>!f.private&&/\.pdf$/i.test(f.name)&&Number(f.size)<=32*1024**2)
  if(pdf)results.push({title,url:manualURL('https://archive.org/download/'+identifier+'/'+encodeURIComponent(pdf.name))})
 }
 return results
}
async function encyclopedia(product,get){
 const params=new URLSearchParams({action:'query',list:'search',srsearch:product,srlimit:4,format:'json'})
 const {query}=JSON.parse(await get('https://en.wikipedia.org/w/api.php?'+params))
 return query.search.map(({title,snippet})=>({title,snippet,url:'https://en.wikipedia.org/wiki/'+encodeURIComponent(title.replaceAll(' ','_')),web:true}))
}
async function repairGuides(product,get){
 const {results}=JSON.parse(await get('https://www.ifixit.com/api/2.0/search/'+encodeURIComponent(product)+'?limit=5'))
 return results.filter(r=>r.type==='guide'&&r.title&&r.url?.startsWith('https://www.ifixit.com/Guide/')).map(({title,url})=>({title,url,web:true}))
}
async function findSources({topic,kind},get=catalog){
 if(typeof topic!=='string'||topic.length>100||!/^[\p{L}\p{N}][\p{L}\p{N} ._()+-]+$/u.test(topic))return {results:[],invalid:true}
 const providers=[archiveManuals]
 if(kind!=='manual')providers.push(encyclopedia,repairGuides)
 if(/^jackery\b/i.test(topic))providers.unshift(jackeryManuals)
 const responses=await Promise.allSettled(providers.map(source=>source(topic,get,kind)))
 const results=responses.flatMap(r=>r.value||[])
 const failed=responses.filter(r=>r.status==='rejected').length
 return {unavailable:failed===responses.length,partial:failed>0,results}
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
async function downloadSources(items,get=catalog){
 if(!Array.isArray(items)||items.length>3)throw Error('Invalid sources')
 const attachments=[]
 for(const item of items){
  const stem=item.title.replace(/[^\p{L}\p{N} _-]/gu,' ').trim().slice(0,96)||'Reference'
  if(item.web){
   const url=new URL(item.url)
   if(!['https://www.jackery.com','https://en.wikipedia.org','https://www.ifixit.com'].includes(url.origin))throw Error('Unknown source')
   attachments.push(await webAttachment(await get(url.href,8*1024**2,20000),url.href,stem))
   continue
  }
  const bytes=await get(manualURL(item.url),32*1024**2,30000)
  if(bytes.subarray(0,5).toString()!=='%PDF-'||!bytes.subarray(-2048).includes('%%EOF'))throw Error('Invalid PDF')
  attachments.push({bytes,ext:'pdf',stem})
 }
 return attachments
}
const formats={jpg:'image/jpeg',jpeg:'image/jpeg',png:'image/png',webp:'image/webp',gif:'image/gif',avif:'image/avif',mp3:'audio/mpeg',wav:'audio/wav',ogg:'audio/ogg',m4a:'audio/mp4',mp4:'video/mp4',webm:'video/webm',mov:'video/quicktime',pdf:'application/pdf',txt:'text/plain',csv:'text/csv',zip:'application/zip'}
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
 async function download(raw){
  const root=docs.base||await docs.folder()
  const {res,url}=await fetchFile(new URL(raw))
  const temp=join(root,'.'+randomUUID())
  try{
   const mime=(res.headers['content-type']||'').split(';')[0].trim().toLowerCase()
   if(/html/.test(mime)&&docs.importStream){
    const chunks=[]
    let size=0
    for await(const chunk of res){
     if((size+=chunk.length)>8*1024**2)throw Error('Web page too large')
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
   const ext=(Object.hasOwn(formats,suffix)&&(!mime||mime==='application/octet-stream'||formats[suffix]===mime))?suffix:Object.keys(formats).find(k=>formats[k]===mime)||'bin'
   const stem=original.slice(0,original.length-extname(original).length).replace(/[^\p{L}\p{N} _-]/gu,'_').trim().slice(0,55)||'Media'
   const disk=await fs.statfs(root)
   const max=Math.min(2**31,disk.bavail*disk.bsize-1024**3)
   let bytes=0
   if(Number(res.headers['content-length'])>max)throw Error('Too large')
   if(docs.importStream)return await docs.importStream(stem+'.'+ext,res,undefined,max)
   await pipeline(res,new Transform({transform(chunk,_,done){
    bytes+=chunk.length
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
 return {pages,save,download,media,session}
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
