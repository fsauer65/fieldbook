// macOS owns the encrypted volume and keys. The renderer never gets a mount path.
const fs=require('node:fs/promises')
const {join}=require('node:path')
const {tmpdir}=require('node:os')
const {createReadStream}=require('node:fs')
const {createHash,randomUUID}=require('node:crypto')
const {execFile}=require('node:child_process')
async function stat(file){
 try{return await fs.lstat(file)}catch(e){if(e.code!=='ENOENT')throw e}
}
function disk(args,password){
 return new Promise((resolve,reject)=>{
  const child=execFile('/usr/bin/hdiutil',args,{timeout:180000},err=>err?reject(Error('Disk image operation failed')):resolve())
  child.stdin.on('error',()=>{})
  child.stdin.end(password)
 })
}
async function manifest(root){
 const rows=[]
 async function walk(file){
  const info=await fs.lstat(file)
  if(info.isDirectory()){
   rows.push([file.slice(root.length),'directory'])
   for(const name of (await fs.readdir(file)).sort())await walk(join(file,name))
  }else if(info.isFile()&&info.nlink===1){
   const hash=createHash('sha256')
   for await(const chunk of createReadStream(file))hash.update(chunk)
   rows.push([file.slice(root.length),info.size,hash.digest('hex')])
  }else throw Error('Unsupported link or special file')
 }
 await walk(root)
 return JSON.stringify(rows)
}
function vault(base){
 const image=join(base,'Fieldbook Personal.sparsebundle')
 const plain=join(base,'Personal Documents')
 let mount,device
 async function mounted(){
  if(!mount)return false
  if((await stat(mount))?.dev===device)return true
  mount=null;device=null
  return false
 }
 async function status(){
  const exists=await stat(image)
  const active=await mounted()
  const protectedMode=!!exists||active
  return {protected:protectedMode,locked:protectedMode&&!active,duplicate:protectedMode&&(!!await stat(plain)||(await fs.readdir(base)).some(n=>n.startsWith('.original-')))}
 }
 async function location(){
  if(await mounted())return mount
  if(await stat(image))throw Error('Locked')
  if(!(await fs.lstat(base)).isDirectory())throw Error('Drive unavailable')
  return base
 }
 async function lock(){
  if(await mounted()){
   await disk(['detach',mount])
   await fs.rmdir(mount).catch(()=>{})
   mount=null;device=null
  }
  return status()
 }
 async function attach(file,password){
  if(await mounted()||!(await fs.lstat(file)).isDirectory())throw Error('Invalid volume')
  const dir=await fs.mkdtemp(join(tmpdir(),'Fieldbook-'))
  const before=await fs.stat(dir)
  try{
   await disk(['attach','-stdinpass','-nobrowse','-mountpoint',dir,file],password)
   const after=await fs.stat(dir)
   if(before.dev===after.dev)throw Error('Not mounted')
   mount=dir;device=after.dev
  }catch(e){await fs.rmdir(dir).catch(()=>{});throw e}
 }
 async function unlock(password){
  if(!password||password.includes('\0'))throw Error('Invalid password')
  await attach(image,password)
  try{
   if(!(await fs.lstat(join(mount,'Personal Documents'))).isDirectory())throw Error('Missing documents')
  }catch(e){await lock();throw e}
  return status()
 }
 async function enable(password){
  if(typeof password!=='string'||password.length<12||/[\0\r\n]/.test(password)||await stat(image)||mount)throw Error('Invalid setup')
  if(!await stat(plain))await fs.mkdir(plain,{mode:0o700})
  const check=await manifest(plain)
  const temp=join(base,'.setup-'+randomUUID()+'.sparsebundle')
  // Allocate bands on demand. No plaintext staging folder or stored password.
  try{
   await disk(['create','-size','1t','-type','SPARSEBUNDLE','-fs','APFS','-volname','Fieldbook Personal','-encryption','AES-256','-stdinpass',temp],password)
   await attach(temp,password)
   await fs.writeFile(join(mount,'.metadata_never_index'),'')
   await fs.cp(plain,join(mount,'Personal Documents'),{recursive:true,force:false,errorOnExist:true,preserveTimestamps:true})
   await lock()
   await attach(temp,password)
   if(await manifest(join(mount,'Personal Documents'))!==check)throw Error('Copy verification failed')
   await lock()
   if(await stat(image)||await manifest(plain)!==check)throw Error('Documents changed')
   await fs.rename(temp,image)
   await unlock(password)
   // Move the verified source out of the public path first. A newly created
   // Personal Documents folder must never be swept up by source cleanup.
   const original=join(base,'.original-'+randomUUID())
   await fs.rename(plain,original)
   try{
    if(await manifest(original)!==check)throw Error('Documents changed')
    await fs.rm(original,{recursive:true})
   }catch(e){
    if(!await stat(plain))await fs.rename(original,plain)
    throw e
   }
   return status()
  }catch(e){
   await lock().catch(()=>{})
   if(!mount)await fs.rm(temp,{recursive:true,force:true}).catch(()=>{})
   throw e
  }
 }
 return {location,lock,unlock,enable,status,mounted}
}
module.exports={vault}
