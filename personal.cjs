const fs=require('node:fs/promises')
const path=require('node:path')
const {randomUUID}=require('node:crypto')
const exec=require('node:util').promisify(require('node:child_process').execFile)
const limit=4*1024*1024
const fold=s=>s.normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase().replace(/\s+/g,' ')
const pdf=`ObjC.import('PDFKit')
function run(args){
 const doc=$.PDFDocument.alloc.initWithURL($.NSURL.fileURLWithPath(args[0]))
 if(!doc || doc.isLocked)return ''
 let text=''
 for(let i=0;i<doc.pageCount;i++){
   text+=' '+(ObjC.unwrap(doc.pageAtIndex(i).string)||'')
   if(text.length>4194304)throw Error('Too large')
 }
 return text
}`
async function extract(file,size){
 const ext=path.extname(file).toLowerCase()
 const opts={timeout:15000,maxBuffer:limit,encoding:'utf8'}
 if(size>64*1024*1024)return ''
 if(ext==='.pdf')return (await exec('/usr/bin/osascript',['-l','JavaScript','-e',pdf,'--',file],opts)).stdout
 if(['.docx','.rtf'].includes(ext))return (await exec('/usr/bin/textutil',['-format',ext.slice(1),'-convert','txt','-stdout',file],opts)).stdout
 if(size<=limit&&['.txt','.md','.csv','.tsv','.vcf','.ics','.json'].includes(ext))return fs.readFile(file,'utf8')
 return ''
}
async function stat(file){
 try{return await fs.lstat(file)}catch(e){if(e.code!=='ENOENT')throw e}
}
function personal(base){
 const root=path.join(base,'Personal Documents')
 async function folder(){
  if(!await stat(root))await fs.mkdir(root,{mode:0o700})
  if(!(await fs.lstat(root)).isDirectory())throw Error('Invalid documents folder')
  return root
 }
 async function resolve(name){
  let file=await folder()
  for(const part of name.split('/')){
   if(!part||part.startsWith('.'))throw Error('Invalid name')
   file=path.join(file,part)
   if((await fs.lstat(file)).isSymbolicLink())throw Error('Invalid link')
  }
  if(!(await fs.lstat(file)).isFile())throw Error('Invalid file')
  return file
 }
 async function copy(source,choose){
  const name=path.basename(source)
  if(name.startsWith('.')||!(await fs.lstat(source)).isFile())throw Error('Select a regular file')
  const dest=path.join(await folder(),name)
  const existing=await stat(dest)
  if(existing&&!existing.isFile())throw Error('Invalid destination')
  const action=existing?await choose(name):'new'
  if(action==='skip')return false
  const tmp=path.join(root,'.'+randomUUID())
  try{
   await fs.copyFile(source,tmp,fs.constants.COPYFILE_EXCL)
   await fs.chmod(tmp,0o600)
   if(existing&&action==='replace'){
    const current=await fs.lstat(dest)
    if(current.ino!==existing.ino||current.ctimeMs!==existing.ctimeMs)throw Error('File changed')
    await fs.rename(tmp,dest)
   }else{
    const {name:stem,ext}=path.parse(name)
    for(let n=1;;n++){
     try{await fs.link(tmp,n===1?dest:path.join(root,stem+' ('+n+')'+ext));break}
     catch(e){if(e.code!=='EEXIST'||action!=='both')throw e}
    }
   }
   return true
  }finally{await fs.rm(tmp,{force:true})}
 }
 async function search(query){
  const terms=fold(query).trim().split(' ').filter(Boolean)
  const results=[]
  let total=0,limited=0
  async function walk(dir){
   for(const entry of await fs.readdir(dir,{withFileTypes:true})){
    if(entry.name.startsWith('.')||entry.isSymbolicLink())continue
    const file=path.join(dir,entry.name)
    if(entry.isDirectory()){await walk(file);continue}
    if(!entry.isFile())continue
    const name=path.relative(root,file)
    const info=await fs.lstat(file)
    if(!info.isFile())continue
    total++
    const missing=terms.filter(t=>!fold(name).includes(t))
    if(missing.length){
     const text=fold(await extract(file,info.size).catch(()=>'')).trim()
     if(!text)limited++
     if(!missing.every(t=>text.includes(t)))continue
    }
    results.push({name,modified:info.mtimeMs,content:!!missing.length})
   }
  }
  await walk(await folder())
  return {total,limited,results:results.sort((a,b)=>b.modified-a.modified)}
 }
 return {folder,resolve,copy,search}
}
module.exports={personal}
