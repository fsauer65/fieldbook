// Original all-encrypted notebooks and the optional protected folders share
// the same attachment and page implementation. Only unlocked stores expose docs.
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
 const seal=(data,aad)=>encrypt(key,data,aad)
 const open=(bytes,aad)=>{locked();return decrypt(key,bytes,aad)}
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
 return {status,enable:p=>connect(p,true),unlock:p=>connect(p,false),lock,documents(){
  locked()
  const handle=db
  return documentStore(base,db,seal,open,()=>{locked();if(handle!==db)throw Error('Closed')})
 }}
}

function encrypt(key,data,aad){
  const iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',key,iv)
  cipher.setAAD(Buffer.from(aad))
  return Buffer.concat([iv,cipher.update(data),cipher.final(),cipher.getAuthTag()])
 }
function decrypt(key,bytes,aad){
  const data=Buffer.from(bytes)
  const cipher=createDecipheriv('aes-256-gcm',key,data.subarray(0,12))
  cipher.setAAD(Buffer.from(aad))
  cipher.setAuthTag(data.subarray(-16))
  return Buffer.concat([cipher.update(data.subarray(12,-16)),cipher.final()])
 }

function documentStore(base,db,seal,open,locked,scope=''){
 const names=scope?tables(scope):{meta:'records',blobs:'chunks'}
 function records(){
  locked()
  return db.prepare(`SELECT id,data FROM ${names.meta}`).all().map(({id,data})=>({id,...JSON.parse(open(data,id))}))
 }
 function put(id,record){
  locked()
  db.prepare(`INSERT OR REPLACE INTO ${names.meta} VALUES (?,?)`).run(id,seal(JSON.stringify(record),id))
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
   const insert=db.prepare(`INSERT INTO ${names.blobs} VALUES (?,?,?)`)
   for await(const buf of stream){
    size+=Buffer.byteLength(buf)
    if(size>max)throw Error('Too large')
    locked()
    insert.run(id,n,seal(buf,id+':'+n))
    n++
   }
   if(replace){
    db.prepare(`DELETE FROM ${names.blobs} WHERE id=?`).run(old.id)
    db.prepare(`DELETE FROM ${names.meta} WHERE id=?`).run(old.id)
   }
   put(id,{kind:'file',name,size,n,modified:Date.now()})
   db.exec('COMMIT')
   return name
  }catch(e){db.exec('ROLLBACK');throw e}
 }
 function renameFile(name,next,renameImages){
  locked()
  if(typeof next!=='string'||!next||next!==next.trim()||next.startsWith('.')||
     /[\\/:*?"<>|\x00-\x1f]|\.$/.test(next)||Buffer.byteLength(next)>255||
     /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\.|$)/i.test(next))return {error:'Choose a valid filename without path separators or special characters.'}
  if(extname(next).toLowerCase()!==extname(name).toLowerCase())return {error:'Keep the original file extension.'}
  db.exec('BEGIN IMMEDIATE')
  try{
   const all=records(),file=all.find(r=>r.kind==='file'&&r.name===name)
   if(!file)throw Error('Unknown file')
   if(all.some(r=>r.kind==='file'&&r!==file&&fold(r.name)===fold(next))){
    db.exec('ROLLBACK')
    return {error:'That filename is already in use. Choose another name.'}
   }
   const revisions=new Map(),modified=Date.now()
   function update(page){
    if(!page?.files?.includes(name))return false
    page.files=page.files.map(f=>f===name?next:f)
    page.body=renameImages(page.body,name,next)
    if(page.body.length>500000)throw Error('Page too long')
    return true
   }
   // The blob ID stays stable, including any saved PDF markup.
   const {id,...meta}=file
   put(id,{...meta,name:next,modified})
   for(const row of all){
    if(row.kind!=='page'||!update(row.value))continue
    const page=row.value
    const previous=page.revision
    page.revision=randomUUID()
    revisions.set(previous,page.revision)
    page.modified=modified
    put(row.id,{kind:'page',value:page})
   }
   const session=all.find(r=>r.kind==='session')?.value
   if(session){
    if(session.fileView===name)session.fileView=next
    const draft=session.draft
    update(draft)
    if(draft&&revisions.has(draft.revision))draft.revision=revisions.get(draft.revision)
    put('session',{kind:'session',value:session})
   }
   db.exec('COMMIT')
   return {name:next,draft:session?.draft}
  }catch(e){db.exec('ROLLBACK');throw e}
 }
 function* chunks(item,start=0){
  locked()
  let size=0,n=start
  for(const row of db.prepare('SELECT n,data FROM '+names.blobs+' WHERE id=? AND n>=? AND n<? ORDER BY n').iterate(item.id,start,start+item.n)){
   if(row.n!==n)throw Error('Missing chunk')
   const data=open(row.data,item.id+':'+n++)
   size+=data.length
   yield data
  }
  if(size!==item.size||n!==start+item.n)throw Error('Incomplete attachment')
 }
 // The original stays at chunks [0,n). The annotated PDF follows it under
 // the same attachment ID and protection, so moving a page carries both.
 function pdf(name,expected,bytes){
  if(!/\.pdf$/i.test(name))throw Error('Not a PDF')
  const item=resolve(name),tag=item.markup?.revision||item.id
  if(!bytes){
   const version=item.markup||item
   if(version.size>256*1024**2)throw Error('PDF too large for viewer')
   const data=Buffer.concat([...chunks({...version,id:item.id},item.markup?item.n:0)])
   if(data.subarray(0,5).toString()!=='%PDF-')throw Error('Invalid PDF')
   return {tag,data}
  }
  if(tag!==expected)return {conflict:true}
  if(!Buffer.isBuffer(bytes)||bytes.length<item.size||bytes.length>Math.min(item.size+64*1024**2,256*1024**2)||
     bytes.subarray(0,5).toString()!=='%PDF-'||!bytes.subarray(-2048).includes('%%EOF'))throw Error('Incomplete PDF')
  db.exec('BEGIN IMMEDIATE')
  try{
   const {id,...record}=resolve(name)
   if(id!==item.id||(record.markup?.revision||id)!==expected)throw Error('Changed PDF')
   db.prepare('DELETE FROM '+names.blobs+' WHERE id=? AND n>=?').run(id,item.n)
   const insert=db.prepare('INSERT INTO '+names.blobs+' VALUES (?,?,?)')
   let n=item.n
   for(let i=0;i<bytes.length;i+=chunkSize){
    insert.run(id,n,seal(bytes.subarray(i,i+chunkSize),id+':'+n))
    n++
   }
   const revision=randomUUID()
   put(id,{...record,markup:{n:n-item.n,size:bytes.length,revision}})
   db.exec('COMMIT')
   return {tag:revision}
  }catch(e){db.exec('ROLLBACK');throw e}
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
   // The macOS kit ships a separate interpreter for native document wheels.
   const reader=join(root,'runtime/reader')
   const binary=process.platform==='win32'?'python.exe':process.platform==='darwin'&&fs.existsSync(join(reader,'bin/python-import'))?'bin/python-import':'bin/python3'
   const worker=execFile(join(reader,binary),
    ['-IB','scripts/document-text.py',extname(name).toLowerCase(),...(range||[]).map(String)],
    {cwd:root,timeout:30000,maxBuffer:4*1024**2,windowsHide:true},(err,out)=>err?reject(err):accept(out))
   pipeline(Readable.from(chunks(resolve(name))),worker.stdin).catch(reject)
  })
 }
 const docs={
  resolve,bytes,text,pdf,importStream,renameFile,base,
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
  savePhotoPage(page,photo,attachments=[]){
   locked()
   db.exec('BEGIN IMMEDIATE')
   try{
    const taken=new Set(files().map(f=>fold(f.name)))
    for(const {bytes,ext,stem} of [...attachments,...(photo?[photo]:[])]){
     const id=randomUUID(),base=stem||'Photo'
     let name=base+'.'+ext
     for(let i=2;taken.has(fold(name));i++)name=base+' ('+i+').'+ext
     taken.add(fold(name))
     let n=0
     const insert=db.prepare(`INSERT INTO ${names.blobs} VALUES (?,?,?)`)
     for(let i=0;i<bytes.length;i+=chunkSize){
      insert.run(id,n,seal(bytes.subarray(i,i+chunkSize),id+':'+n))
      n++
     }
     put(id,{kind:'file',name,size:bytes.length,n,modified:Date.now()})
     page.files.push(name)
    }
    put('page:'+page.id,{kind:'page',value:page})
    db.exec('COMMIT')
   }catch(e){db.exec('ROLLBACK');throw e}
  },
  savePage:value=>put('page:'+value.id,{kind:'page',value}),
  session:value=>value===undefined?(records().find(r=>r.kind==='session')?.value||{}):put('session',{kind:'session',value})
 }
 return docs
}

// All tables live in Personal.sqlite so a page and its files can change
// protection in one transaction. User labels never become SQL identifiers.
function tables(id){
 if(!/^(home|[a-f0-9]{32})$/.test(id))throw Error('Invalid folder')
 return {meta:'items_'+id,blobs:'files_'+id}
}
function workspace(base){
 const file=join(base,'Personal.sqlite')
 let db,active,legacy
 function create(id,label,kind){
  const {meta,blobs}=tables(id)
  db.prepare('INSERT INTO folders(id,label,kind) VALUES(?,?,?)').run(id,label,kind)
  db.exec(`CREATE TABLE ${meta}(id TEXT PRIMARY KEY,data BLOB);
   CREATE TABLE ${blobs}(id TEXT,n INTEGER,data BLOB,PRIMARY KEY(id,n))`)
 }
 function transaction(fn){
  db.exec('BEGIN IMMEDIATE')
  try{fn();db.exec('COMMIT')}catch(e){db.exec('ROLLBACK');throw e}
 }
 function init(){
  if(db)return
  if(!fs.existsSync(file))fs.closeSync(fs.openSync(file,'wx',0o600))
  if(!fs.lstatSync(file).isFile())throw Error('Invalid notebook')
  db=new DatabaseSync(file,{allowExtension:false})
  try{
   db.exec('PRAGMA trusted_schema=OFF; PRAGMA secure_delete=ON; PRAGMA temp_store=MEMORY; PRAGMA synchronous=FULL; PRAGMA journal_mode=DELETE')
   const has=name=>!!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(name)
   if(has('header'))legacy=vault(base)
   if(!has('folders'))transaction(()=>{
    db.exec('CREATE TABLE folders(id TEXT PRIMARY KEY,label TEXT UNIQUE COLLATE NOCASE,kind TEXT,salt BLOB,proof BLOB)')
    create('home','My notes','folder')
   })
   active={id:'home'}
  }catch(e){close();throw e}
 }
 function list(){
  const folders=db.prepare('SELECT id,label,kind,proof IS NOT NULL AS protected FROM folders ORDER BY rowid').all()
  if(legacy)folders.push({id:'legacy',label:'Original notebook',kind:'legacy',protected:1})
  return folders
 }
 function status(){
  // The packaged startup check asks for status on pristine, distributable drives.
  if(!db&&!fs.existsSync(file))return {folders:[{id:'home',kind:'folder',label:'My notes',protected:0}],id:'home',protected:false,locked:false}
  init()
  return {folders:list(),id:active.id,protected:!!active.key||active.id==='legacy',locked:false}
 }
 function select(next){
  if(active?.id==='legacy')legacy.lock()
  active?.key?.fill(0)
  active=next
 }
 function close(){
  select(null)
  db?.close();db=null;legacy=null
 }
 function lock(){
  if(!db)return
  select({id:'home'})
  return status()
 }
 function codec({id,key}){
  return {
   seal:(data,aad)=>key?encrypt(key,data,id+':'+aad):Buffer.from(data),
   open:(data,aad)=>key?decrypt(key,data,id+':'+aad):Buffer.from(data)
  }
 }
 function documents(){
  init()
  if(active.id==='legacy')return legacy.documents()
  const current=active,{seal,open}=codec(current)
  const check=()=>{
   if(active!==current)throw Error('Closed folder')
   const row=db.prepare('SELECT salt FROM folders WHERE id=?').get(current.id)
   if(!row||!Buffer.from(row.salt||[]).equals(Buffer.from(current.salt||[])))throw Error('Reopen folder')
  }
  check()
  return documentStore(base,db,seal,open,check,current.id)
 }
 async function access(id,password,setup=false){
  const row=db.prepare('SELECT salt,proof FROM folders WHERE id=?').get(id)
  if(!row&&!setup)throw Error('Unknown folder')
  if(!setup&&!row.proof)return {id}
  if(typeof password!=='string'||password.length<12||password.length>256)throw Error('Invalid password')
  const salt=setup?randomBytes(16):row.salt
  const key=await derive(password,salt,32,{N:131072,r:8,p:1,maxmem:192*1024**2})
  const target={id,key,salt}
  if(!setup){
   try{
    if(codec(target).open(row.proof,'proof').toString()!=='Fieldbook folder')throw Error('Invalid password')
   }catch(e){key.fill(0);throw e}
  }
  return target
 }
 function saveKey(target){
  db.prepare('UPDATE folders SET salt=?,proof=? WHERE id=?').run(target.salt||null,
   target.key?codec(target).seal('Fieldbook folder','proof'):null,target.id)
 }
 // Transfer in bounded chunks, including private metadata. A failed move
 // (even halfway through a multi-GB file) rolls back both sides.
 function transfer(source,target,selection){
  const from=tables(source.id),to=tables(target.id),same=source.id===target.id
  const {open}=codec(source),{seal}=codec(target)
  const records=db.prepare(`SELECT id,data FROM ${from.meta}`).all().map(({id,data})=>({id,...JSON.parse(open(data,id))}))
  let chosen=records
  if(!same){
   const page=records.find(r=>r.kind==='page'&&r.value.id===selection.page)
   // Resolve forward links created before their destination existed, in both
   // directions, before separating the two pages. Roll back with the move.
   if(page){
    const {bindLinks}=require('./notebook.cjs')
    const pages=records.filter(r=>r.kind==='page').map(r=>r.value)
    const update=db.prepare('UPDATE '+from.meta+' SET data=? WHERE id=?')
    for(const value of pages){
     const count=value.targets?.length||0
     bindLinks(value,pages)
     if(value!==page.value&&value.targets?.length>count){
      const id='page:'+value.id
      update.run(codec(source).seal(JSON.stringify({kind:'page',value}),id),id)
     }
    }
   }
   const names=page?page.value.files:[selection.file]
   const files=records.filter(r=>r.kind==='file'&&names.includes(r.name))
   if(!names.every(n=>files.some(f=>f.name===n))||(!page&&!files.length))throw Error('Missing document')
   if(records.some(r=>r.kind==='page'&&r!==page&&r.value.files.some(f=>names.includes(f))))throw Error('shared')
   chosen=page?[page,...files]:files
   const other=codec(target)
   const existing=db.prepare(`SELECT id,data FROM ${to.meta}`).all().map(r=>JSON.parse(other.open(r.data,r.id)))
   const titles=p=>[p.title,...p.aliases].map(fold)
   if(existing.some(r=>r.kind==='file'&&names.some(n=>fold(n)===fold(r.name))||
    page&&r.kind==='page'&&titles(r.value).some(t=>titles(page.value).includes(t))))throw Error('duplicate')
   db.prepare(`DELETE FROM ${from.meta} WHERE id='session'`).run()
  }
  const get=db.prepare(`SELECT data FROM ${from.blobs} WHERE id=? AND n=?`)
  const put=db.prepare(`INSERT ${same?'OR REPLACE':''} INTO ${to.blobs} VALUES (?,?,?)`)
  const save=db.prepare(`INSERT ${same?'OR REPLACE':''} INTO ${to.meta} VALUES (?,?)`)
  for(const {id,...record} of chosen){
   if(record.kind==='file'){
    let size=0
    for(let n=0;n<record.n+(record.markup?.n||0);n++){
     const aad=id+':'+n,bytes=open(get.get(id,n).data,aad)
     size+=bytes.length
     put.run(id,n,seal(bytes,aad))
    }
    if(size!==record.size+(record.markup?.size||0))throw Error('Invalid attachment')
    if(!same)db.prepare(`DELETE FROM ${from.blobs} WHERE id=?`).run(id)
   }
   save.run(id,seal(JSON.stringify(record),id))
   if(!same)db.prepare(`DELETE FROM ${from.meta} WHERE id=?`).run(id)
  }
 }
 async function change({action,id,label,password,page,file}){
  init()
  if(action==='locate'){
   for(const f of list()){
    if(f.id!=='legacy'&&db.prepare('SELECT 1 FROM '+tables(f.id).meta+' WHERE id=?').get('page:'+page))return {id:f.id}
   }
   return {error:'Linked page unavailable.'}
  }
  if(action==='targets'){
   const scope=await access(id,password)
   try{
    const {open}=codec(scope)
    const rows=db.prepare("SELECT id,data FROM "+tables(id).meta+" WHERE id LIKE 'page:%'").all()
    return {pages:rows.map(row=>{
     const {title,id}=JSON.parse(open(row.data,row.id)).value
     return {title,id}
    })}
   }finally{scope.key?.fill(0)}
  }
  if(action==='open'){
   if(id===active.id)return status()
   if(id==='legacy'&&legacy){await legacy.unlock(password);select({id})}
   else select(await access(id,password))
   return status()
  }
  if(active.id==='legacy')throw Error('Original notebook')
  const current=list().find(f=>f.id===active.id)
  const creating=action==='create'||action==='protectItem'
  const kind=action==='protectItem'?(page?'page':'file'):'folder'
  if(creating){
   label=label?.trim()
   if(!label||label.length>100||list().some(f=>fold(f.label)===fold(label)))throw Error('duplicate')
   id=randomUUID().replaceAll('-','')
  }else if(action==='protect'||action==='unprotect'){
   if(active.id==='home'||!!active.key!==(action==='unprotect'))throw Error('Invalid operation')
   id=active.id
  }else if(action!=='move'||id===active.id||!list().some(f=>f.id===id&&f.kind==='folder'))throw Error('Invalid destination')
  const next=action==='unprotect'||action==='create'&&!password?{id}:await access(id,password,action!=='move')
  try{
   transaction(()=>{
    documents()
    if(creating)create(id,label,kind)
    if(action!=='create')transfer(active,next,{page,file})
    if(action!=='move')saveKey(next)
    if(action==='move'&&current.kind!=='folder'){
     const {meta,blobs}=tables(active.id)
     if(!db.prepare(`SELECT 1 FROM ${meta}`).get()){
      db.exec(`DROP TABLE ${meta}; DROP TABLE ${blobs}`)
      db.prepare('DELETE FROM folders WHERE id=?').run(active.id)
     }
    }
   })
   select(next)
   return status()
  }catch(e){next.key?.fill(0);throw e}
 }
 // Inventory belongs to the unprotected household, independent of the open notes folder.
 function inventory(update){
  init()
  db.exec('CREATE TABLE IF NOT EXISTS supplies(id INTEGER PRIMARY KEY CHECK(id=1), revision INTEGER, data TEXT)')
  const row=db.prepare('SELECT revision,data FROM supplies WHERE id=1').get()
  if(update===undefined)return {revision:row?.revision||0,data:row?JSON.parse(row.data):null}
  const {revision,data}=update
  const json=JSON.stringify(data)
  if(!Number.isSafeInteger(revision)||revision<0||!Array.isArray(data?.items)||!Array.isArray(data.plans)||!data.plans.length||json.length>4000000)throw Error('Invalid inventory')
  const write=revision===0?db.prepare('INSERT OR IGNORE INTO supplies VALUES(1,1,?)').run(json):
   db.prepare('UPDATE supplies SET data=?,revision=revision+1 WHERE id=1 AND revision=?').run(json,revision)
  return write.changes?{revision:revision+1}:{conflict:true}
 }
 return {status,lock,close,documents,change,inventory}
}
module.exports={vault,workspace}
