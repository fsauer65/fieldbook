import {createHash} from 'node:crypto'
import {mkdirSync,readFileSync,writeFileSync,renameSync} from 'node:fs'
import {homedir} from 'node:os'
import {join} from 'node:path'

// Help and first launch use the same text. An edit to another guide topic
// should never cause the user to be prompted again.
export function safetyNotice(home=homedir(),guide=readFileSync('USER_GUIDE.md','utf8')){
 const text=guide.replaceAll('\r\n','\n').match(/^### Safety notice\n([\s\S]*?)(?=^#)/m)?.[1].trim()
 if(!text)throw Error('Missing safety notice in USER_GUIDE.md')
 const version=createHash('sha256').update(text).digest('hex')
 const folder=join(home,'.fieldbook'),file=join(folder,'safety-acceptance.json')
 let accepted=false
 try{
  const saved=JSON.parse(readFileSync(file,'utf8'))
  accepted=saved.version===version&&Number.isFinite(Date.parse(saved.acceptedAt))
 }catch{} // Missing or unreadable records require fresh consent.
 const paragraphs=text.split(/\n\n+/).map(line=>'<p>'+line.replaceAll('&','&amp;').replaceAll('<','&lt;')
  .replace(/\*\*(.+?)\*\*/g,'<strong>$1</strong>')+'</p>').join('\n')
 const page=readFileSync('public/safety.html','utf8').replace('{{version}}',version).replace('{{notice}}',()=>paragraphs)
 return async function gate(req,res,origin){
  if(req.method==='POST'&&req.url==='/accept-safety'){
   if(req.headers.origin!==origin||req.headers['content-type']!=='application/x-www-form-urlencoded')throw Error('Invalid notice request')
   let data=''
   for await(const chunk of req){
    data+=chunk
    if(data.length>256)throw Error('Invalid notice request')
   }
   const fields=new URLSearchParams(data)
   if(fields.get('accept')==='yes'&&fields.get('version')===version){
    try{
     mkdirSync(folder,{recursive:true,mode:0o700})
     const temp=file+'.'+process.pid
     writeFileSync(temp,JSON.stringify({version,acceptedAt:new Date().toISOString()}),{mode:0o600})
     renameSync(temp,file)
    }catch{console.warn('Safety acceptance is valid for this session only.')}
    accepted=true
   }
   res.writeHead(303,{Location:'/'})
   res.end()
   return true
  }
  if(accepted)return false
  if(req.method==='GET'){
   if(req.url==='/style.css'||req.url==='/theme.css')return false
   if(req.url==='/'){
    res.setHeader('Content-Type','text/html; charset=utf-8')
    res.end(page)
    return true
   }
  }
  res.writeHead(403,{'Content-Type':'application/json'})
  res.end(JSON.stringify({error:'Read and accept the safety notice before using Fieldbook.'}))
  return true
 }
}
