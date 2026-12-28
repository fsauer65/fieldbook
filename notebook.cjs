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
async function fetchFile(url,hops=0){
 if(hops>5||url.protocol!=='https:'||url.username||url.password||url.port||url.hostname.includes(':'))throw Error('Use a public HTTPS file link.')
 const {address}=await lookup(url.hostname,{family:4})
 if(isIP(address)!==4||blocked.check(address))throw Error('Use a public HTTPS file link.')
 const res=await new Promise((accept,reject)=>{
  const req=https.get(url,{agent:false,family:4,lookup:(_,opts,cb)=>cb(null,address,4)},accept)
  req.setTimeout(30000,()=>req.destroy(Error('Timeout')))
  req.on('error',reject)
 })
 if(res.statusCode>=300&&res.statusCode<400&&res.headers.location){
  res.destroy()
  return fetchFile(new URL(res.headers.location,url),hops+1)
 }
 if(res.statusCode!==200){res.destroy();throw Error('File unavailable')}
 return {res,url}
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
  if(photo){
   if(!docs.savePhotoPage||!(photo.bytes instanceof Uint8Array)||!photo.bytes.length||photo.bytes.length>32*1024**2||
      !['jpg','png','webp'].includes(photo.ext))throw Error('Invalid photo')
   docs.savePhotoPage(page,photo)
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
module.exports={notebook,bindLinks}
