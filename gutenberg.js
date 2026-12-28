import {readerPath} from './runtime-paths.js'
import {DatabaseSync} from 'node:sqlite'
import {existsSync, mkdirSync, readdirSync, readFileSync, renameSync, writeFileSync, rmSync} from 'node:fs'
import {join} from 'node:path'

import {execFile} from 'node:child_process'
import {promisify} from 'node:util'

export function bookAsset(id,path){
 const db=new DatabaseSync(join(process.env.FIELD_ARCHIVES||'runtime/archives','Books',id+'.sqlite'),{readOnly:true})
 try{return db.prepare('SELECT data FROM assets WHERE path=?').get(path)?.data}
 finally{db.close()}
}
async function related(root,q){
 if(!existsSync(join(root,'BookVectors.sqlite')))return []
 const proc=promisify(execFile)(readerPath,['-IB','book_vectors.py','search',root],{timeout:30000})
 proc.child.stdin.on('error',()=>{})
 proc.child.stdin.end(q)
 return JSON.parse((await proc).stdout)
}
let downloading=null
async function transfer(id,html,mirror){
 const host=mirror?'gutenberg.pglaf.org':'www.gutenberg.org'
 const url='https://'+host+'/cache/epub/'+id+'/pg'+id+(html?'-h.zip':'.txt')
 const limit=(html?80:24)*1024*1024
 const controller=new AbortController()
 const state=downloading
 Object.assign(state,{mirror,received:0,total:0,stage:'connecting'})
 let timer
 function watch(){
  clearTimeout(timer)
  timer=setTimeout(()=>controller.abort(),mirror?30000:12000)
 }
 try{
  watch()
  const response=await fetch(url,{signal:controller.signal,redirect:'error',headers:{'Accept-Encoding':'identity'}})
  if(response.status!==200)throw Error('HTTP '+response.status)
  if(!response.headers.get('content-encoding'))state.total=Number(response.headers.get('content-length'))||0
  if(state.total>limit)throw Error('Oversized book')
  state.stage='downloading'
  const chunks=[]
  for await(const chunk of response.body){
   watch()
   state.received+=chunk.length
   if(state.received>limit)throw Error('Oversized book')
   chunks.push(chunk)
  }
  if(state.total&&state.received!==state.total)throw Error('Incomplete download')
  const data=Buffer.concat(chunks)
  if(html){
   if(data.readUInt32LE(0)!==0x04034b50||data.lastIndexOf(Buffer.from('PK\x05\x06'))<0)throw Error('Incomplete ZIP')
   return data
  }
  const text=new TextDecoder('utf-8',{fatal:true}).decode(data)
  if(!/\*\*\*\s*END OF (THE|THIS) PROJECT GUTENBERG/i.test(text))throw Error('Incomplete book')
  return text
 }finally{clearTimeout(timer);controller.abort()}
}
export async function books({action='list',format='html',discover=false,topic='',id,q='',offset=0,saved=false},root=process.env.FIELD_ARCHIVES||'runtime/archives'){
 if(action==='progress')return downloading?.id===id&&downloading.format===format?{...downloading}:{}
 const index=join(root,'Gutenberg.sqlite'),dir=join(root,'Books')
 if(!existsSync(index))return {missing:true,items:[]}
 const db=new DatabaseSync(index,{readOnly:true})
 try{
  if(action==='topics')return {topics:db.prepare('SELECT name,total FROM topic_counts ORDER BY name COLLATE NOCASE').all()}
  const lookup=db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='formats'").get()
    ?db.prepare('SELECT mask FROM formats WHERE id=?'):null
  const descriptions=db.prepare("SELECT 1 FROM pragma_table_info('formats') WHERE name='summary'").get()
   ?db.prepare('SELECT summary,contents FROM formats WHERE id=?'):null
  const available=id=>['html','text'].filter((_,i)=>(lookup?.get(id)?.mask||0)&(1<<i))
  if(action==='list'){
   const words=q.match(/[\p{L}\p{N}]+/gu)?.slice(0,18)||[]
   const where=[],args=[]
   if(topic){
    where.push('rowid IN (SELECT book FROM topics WHERE name=?)')
    args.push(topic)
   }
   if(words.length){
    where.push('books MATCH ?')
    args.push(words.map(w=>'"'+w+'"*').join(' AND '))
   }
   if(saved){
    const ids=existsSync(dir)?readdirSync(dir).filter(n=>/^\d+\.(txt|sqlite)$/.test(n)).map(n=>Number(n.split('.')[0])):[]
    where.push('rowid IN (SELECT value FROM json_each(?))')
    args.push(JSON.stringify(ids))
   }
   const order=words.length?'rank, rowid':'rowid'
   const items=db.prepare('SELECT rowid AS id,title,author,language FROM books '+(where.length?'WHERE '+where.join(' AND '):'')+' ORDER BY '+order+' LIMIT 21 OFFSET ?').all(...args,Number.isSafeInteger(offset)?Math.max(0,offset):0)
   if(discover&&q&&!topic&&!saved&&!offset&&items.length<20){
    const find=db.prepare('SELECT rowid AS id,title,author,language FROM books WHERE rowid=?')
    for(const number of await related(root,q)){
     if(items.length===20)break
     const book=find.get(number)
     if(book&&!items.some(b=>b.id===number))items.push({...book,related:true})
    }
   }
   for(const b of items){
    Object.assign(b,descriptions?.get(b.id))
    b.formats=['html','text'].filter(f=>existsSync(join(dir,b.id+(f==='html'?'.sqlite':'.txt'))))
    b.available=available(b.id)
    b.saved=!!b.formats.length
   }
   return {items:items.slice(0,20),more:items.length>20}
  }
  if(!Number.isSafeInteger(id)||!db.prepare('SELECT rowid FROM books WHERE rowid=?').get(id))throw Error('Unknown book')
  if(action==='download'&&!available(id).includes(format))return {error:'This format is not listed for this edition.'}
 }finally{db.close()}
 const html=format==='html'
 if(!html&&format!=='text')throw Error('Unknown format')
 const file=join(dir,id+(html?'.sqlite':'.txt'))
 if(action==='remove'){
  rmSync(file,{force:true})
  return {saved:false}
 }
 if(action==='read'&&html){
  const book=new DatabaseSync(file,{readOnly:true})
  try{
   const {page,missing}=book.prepare('SELECT * FROM edition').get()
   return {url:'/book/'+id+'/'+page.split('/').map(encodeURIComponent).join('/'),missing}
  }finally{book.close()}
 }
 if(action==='read')return {text:readFileSync(file,'utf8')}
 if(action!=='download')throw Error('Unknown book action')
 if(existsSync(file))return {saved:true}
 if(downloading)return {error:'Wait for the current book to finish downloading.'}
 downloading={id,format}
 const tmp=file+'.'+process.pid+'.part'
 try{
  let data
  try{data=await transfer(id,html,false)}
  catch{
   try{data=await transfer(id,html,true)}
   catch{return {error:'Download failed on both servers. Check your connection or try another format.'}}
  }
  downloading.stage='preparing'
  mkdirSync(dir,{recursive:true})
  if(html){
   writeFileSync(tmp+'.zip',data,{flag:'wx'})
   await promisify(execFile)(readerPath,['-IB','book_html.py',tmp+'.zip',tmp],{timeout:60000})
  }else writeFileSync(tmp,data,{flag:'wx'})
  renameSync(tmp,file)
  return {saved:true}
 }catch{return {error:'Could not prepare this edition. Check drive space or try another format.'}}
 finally{downloading=null;rmSync(tmp+'.zip',{force:true});rmSync(tmp,{force:true})}
}
