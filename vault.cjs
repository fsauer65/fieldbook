// All application data, including names and drafts, is encrypted before SQLite sees it.
// One transaction per import. SQLite rollback journals contain only ciphertext.
const {DatabaseSync}=require('node:sqlite')
const {randomBytes,randomUUID,createCipheriv,createDecipheriv,scrypt}=require('node:crypto')
const derive=require('node:util').promisify(scrypt)
const fs=require('node:fs')
const {join,parse,extname}=require('node:path')
const {pipeline}=require('node:stream/promises')
const {Readable}=require('node:stream')
const chunkSize=256*1024
const fold=s=>s.normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase()
function vault(base){
 const file=join(base,'Personal.sqlite')
 let db,key
 function status(){
  const exists=fs.existsSync(file)
  return {protected:exists,locked:!key,setup:!exists}
 }
 function locked(){if(!db||!key)throw Error('Locked')}
 function seal(data,aad){
  const iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',key,iv)
  cipher.setAAD(Buffer.from(aad))
  return Buffer.concat([iv,cipher.update(data),cipher.final(),cipher.getAuthTag()])
 }
 function open(bytes,aad){
  locked()
  const data=Buffer.from(bytes)
  const cipher=createDecipheriv('aes-256-gcm',key,data.subarray(0,12))
  cipher.setAAD(Buffer.from(aad))
  cipher.setAuthTag(data.subarray(-16))
  return Buffer.concat([cipher.update(data.subarray(12,-16)),cipher.final()])
 }
 function lock(){
  db?.close();db=null;key?.fill(0);key=null
  return status()
 }
 async function connect(password,create){
  if(db||typeof password!=='string'||password.length<12||password.length>256)throw Error('Invalid setup')
  if(create){
   if(fs.existsSync(join(base,'Fieldbook Personal.sparsebundle'))||fs.existsSync(join(base,'Personal Documents')))throw Error('Use an empty destination')
   fs.closeSync(fs.openSync(file,'wx',0o600))
  }else if(!fs.lstatSync(file).isFile())throw Error('Invalid vault')
  try{
   db=new DatabaseSync(file,{allowExtension:false})
   db.exec('PRAGMA trusted_schema=OFF; PRAGMA synchronous=FULL; PRAGMA journal_mode=DELETE')
   const salt=create?randomBytes(16):db.prepare('SELECT salt FROM header').get().salt
   if(salt.length!==16)throw Error('Invalid vault')
   key=await derive(password,salt,32,{N:131072,r:8,p:1,maxmem:192*1024**2})
   if(create){
    db.exec('BEGIN IMMEDIATE; CREATE TABLE header(salt BLOB,proof BLOB); CREATE TABLE records(id TEXT PRIMARY KEY,data BLOB); CREATE TABLE chunks(id TEXT,n INTEGER,data BLOB,PRIMARY KEY(id,n))')
    db.prepare('INSERT INTO header VALUES (?,?)').run(salt,seal('Fieldbook Personal v1','header'))
    db.exec('COMMIT')
   }
   if(open(db.prepare('SELECT proof FROM header').get().proof,'header').toString()!=='Fieldbook Personal v1')throw Error('Invalid vault')
   return status()
  }catch(err){
   lock()
   if(create)fs.unlinkSync(file)
   throw err
  }
 }
 function records(){
  locked()
  return db.prepare('SELECT id,data FROM records').all().map(({id,data})=>({id,...JSON.parse(open(data,id))}))
 }
 function put(id,record){
  locked()
  db.prepare('INSERT OR REPLACE INTO records VALUES (?,?)').run(id,seal(JSON.stringify(record),id))
 }
 function files(){return records().filter(r=>r.kind==='file')}
 function resolve(name){
  const item=files().find(f=>f.name===name)
  if(!item)throw Error('Unknown file')
  return item
 }
 async function importStream(name,stream,choose=async()=>'both',max=2**31){
  locked()
  if(!name||name.startsWith('.')||/[\\/:\0]/.test(name))throw Error('Invalid file')
  const all=files(),exists=n=>all.find(f=>fold(f.name)===fold(n))
  const old=exists(name)
  let replace=false
  if(old){
   const action=await choose(name)
   if(action==='skip')return false
   if(action==='both'){
    const {name:stem,ext}=parse(name)
    for(let n=2;exists(name);n++)name=stem+' ('+n+')'+ext
   }else if(action==='replace')replace=true
   else throw Error('Invalid action')
  }
  locked()
  const id=randomUUID()
  db.exec('BEGIN IMMEDIATE')
  try{
   let size=0,n=0
   const insert=db.prepare('INSERT INTO chunks VALUES (?,?,?)')
   for await(const buf of stream){
    size+=Buffer.byteLength(buf)
    if(size>max)throw Error('Too large')
    insert.run(id,n,seal(buf,id+':'+n))
    n++
   }
   if(replace){
    db.prepare('DELETE FROM chunks WHERE id=?').run(old.id)
    db.prepare('DELETE FROM records WHERE id=?').run(old.id)
   }
   put(id,{kind:'file',name,size,n,modified:Date.now()})
   db.exec('COMMIT')
   return name
  }catch(e){db.exec('ROLLBACK');throw e}
 }
 function* chunks(item){
  let size=0,n=0
  for(const row of db.prepare('SELECT n,data FROM chunks WHERE id=? ORDER BY n').iterate(item.id)){
   if(row.n!==n)throw Error('Missing chunk')
   const data=open(row.data,item.id+':'+n++)
   size+=data.length
   yield data
  }
  if(size!==item.size||n!==item.n)throw Error('Incomplete attachment')
 }
 function bytes(name,max){
  const item=resolve(name)
  if(item.size>max)throw Error('Preview too large')
  return Buffer.concat([...chunks(item)])
 }
 async function text(name,range){
  if(/\.(txt|md|json|csv|tsv|ics|vcf)$/i.test(name))return bytes(name,4*1024**2).toString()
  if(!/\.(pdf|docx|rtf)$/i.test(name))return ''
  if(range&&(!Array.isArray(range)||range.length!==2||!range.every(Number.isSafeInteger)||range[0]<1||range[1]<range[0]))throw Error('Invalid range')
  const {execFile}=require('node:child_process')
  const root=fs.existsSync(join(__dirname,'core'))?join(__dirname,'core'):__dirname
  return new Promise((accept,reject)=>{
   const worker=execFile(join(root,process.platform==='win32'?'runtime/reader/python.exe':'runtime/reader/bin/python3'),
    ['-IB','scripts/document-text.py',extname(name).toLowerCase(),...(range||[]).map(String)],
    {cwd:root,timeout:30000,maxBuffer:4*1024**2,windowsHide:true},(err,out)=>err?reject(err):accept(out))
   pipeline(Readable.from(chunks(resolve(name))),worker.stdin).catch(reject)
  })
 }
 const docs={
  resolve,bytes,text,importStream,base,
  async copy(source,choose){
   if(!(await fs.promises.lstat(source)).isFile())throw Error('Invalid file')
   const stream=fs.createReadStream(source,{highWaterMark:chunkSize})
   try{return await importStream(parse(source).base,stream,choose)}finally{stream.destroy()}
  },
  async exportFile(name,path){
   const item=resolve(name)
   const handle=await fs.promises.open(path,'wx',0o600)
   try{await pipeline(Readable.from(chunks(item)),handle.createWriteStream())}
   catch(e){await handle.close();await fs.promises.unlink(path);throw e}
  },
  async search(query){
   const terms=fold(query).split(/\s+/).filter(Boolean),all=files(),results=[]
   let limited=0
   for(const {name,modified} of all){
    const missing=terms.filter(t=>!fold(name).includes(t))
    if(missing.length){
     const body=fold(await text(name).catch(()=>''))
     if(!body)limited++
     if(!missing.every(t=>body.includes(t)))continue
    }
    results.push({name,modified,content:!!missing.length})
   }
   return {total:all.length,limited,results:results.sort((a,b)=>b.modified-a.modified)}
  },
  pages:()=>records().filter(r=>r.kind==='page').map(r=>r.value).sort((a,b)=>b.modified-a.modified),
  savePhotoPage(page,{bytes,ext}){
   locked()
   const id=randomUUID(),name='Photo-'+id+'.'+ext
   db.exec('BEGIN IMMEDIATE')
   try{
    let n=0
    const insert=db.prepare('INSERT INTO chunks VALUES (?,?,?)')
    for(let i=0;i<bytes.length;i+=chunkSize){
     insert.run(id,n,seal(bytes.subarray(i,i+chunkSize),id+':'+n))
     n++
    }
    put(id,{kind:'file',name,size:bytes.length,n,modified:Date.now()})
    page.files.push(name)
    put('page:'+page.id,{kind:'page',value:page})
    db.exec('COMMIT')
   }catch(e){db.exec('ROLLBACK');throw e}
  },
  savePage:value=>put('page:'+value.id,{kind:'page',value}),
  session:value=>value===undefined?(records().find(r=>r.kind==='session')?.value||{}):put('session',{kind:'session',value})
 }
 return {status,enable:p=>connect(p,true),unlock:p=>connect(p,false),lock,documents(){locked();return docs}}
}
module.exports={vault}
