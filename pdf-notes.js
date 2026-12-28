import {openSync,closeSync,fsyncSync,writeFileSync,renameSync,unlinkSync,mkdirSync,statSync,createReadStream} from 'node:fs'
import {join,basename,extname} from 'node:path'
import {randomUUID} from 'node:crypto'

const types={'.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.json':'application/json','.wasm':'application/wasm','.ftl':'text/plain','.ttf':'font/ttf','.gif':'image/gif'}
function stream(res,file,type){
 res.setHeader('Content-Type',type)
 res.setHeader('Content-Length',statSync(file).size)
 createReadStream(file).on('error',()=>res.destroy()).pipe(res)
}
function revision(file){
 try{return '"'+statSync(file,{bigint:true}).mtimeNs+'"'}
 catch(e){if(e.code==='ENOENT')return '"original"';throw e}
}
export async function pdfNotes(req,res,lib,host,root=process.env.FIELD_ARCHIVES||'runtime/archives'){
 if(req.method==='GET'&&req.url.startsWith('/original/pdfjs/')){
  const viewer=/^\/original\/pdfjs\/web\/viewer\.html\?doc=(?:\d+:\d+|personal)$/.test(req.url)
  const path=req.url.split('?')[0].slice('/original/'.length)
  if(!/^pdfjs\/(web|build)\/(?:[\w.-]+\/)*[\w.-]+$/.test(path)||path.includes('..')||(!viewer&&path.endsWith('.html')))throw Error('Invalid viewer path')
  res.setHeader('Content-Security-Policy',"default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; font-src 'self' blob: data:; object-src 'none'; frame-ancestors 'none'")
  stream(res,join('public',path),viewer?'text/html':types[extname(path)]||'application/octet-stream')
  return true
 }
 const match=req.url.match(/^\/annotated\/(\d+:\d+)\.pdf$/)
 if(!match)return false
 const original=lib.pdf(match[1])
 if(!original||!/^([a-f0-9]{64})\.pdf$/.test(basename(original)))throw Error('Missing original')
 const dir=join(root,'PDF Annotations'),file=join(dir,basename(original))
 if(req.method==='GET'){
  const tag=revision(file)
  res.setHeader('ETag',tag)
  res.setHeader('X-Document',basename(original))
  stream(res,tag==='"original"'?original:file,'application/pdf')
  return true
 }
 if(req.method!=='PUT'||req.headers.origin!=='http://'+host||req.headers['content-type']!=='application/pdf'||req.headers['x-document']!==basename(original))throw Error('Invalid save request')
 const max=statSync(original).size+64*1024*1024
 try{mkdirSync(dir,{mode:0o700})}catch(e){if(e.code!=='EEXIST')throw e}
 const tmp=join(dir,randomUUID()+'.tmp')
 let fd=openSync(tmp,'wx',0o600)
 try{
  let size=0,head=Buffer.alloc(0),tail=Buffer.alloc(0)
  for await(const chunk of req){
   size+=chunk.length
   if(size>max)throw Error('Too large')
   if(head.length<5)head=Buffer.concat([head,chunk]).subarray(0,5)
   tail=Buffer.concat([tail,chunk]).subarray(-1024)
   writeFileSync(fd,chunk)
  }
  if(!head.equals(Buffer.from('%PDF-'))||!tail.includes('%%EOF')||size<statSync(original).size)throw Error('Incomplete PDF')
  fsyncSync(fd);closeSync(fd);fd=null
  if(req.headers['if-match']!==revision(file)){
   res.writeHead(412);res.end();return true
  }
  renameSync(tmp,file)
  res.setHeader('ETag',revision(file))
  res.end()
  return true
 }finally{
  if(fd!==null)closeSync(fd)
  try{unlinkSync(tmp)}catch{}
 }
}
