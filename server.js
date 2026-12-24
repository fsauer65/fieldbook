import {browseArchives,article,inventory,retrieve} from './archives.js'
import {geocoder} from './geocode.js'
import {DatabaseSync} from 'node:sqlite'
import {join} from 'node:path'
import {homedir} from 'node:os'
import {mkdirSync} from 'node:fs'
const geo=geocoder(fileURLToPath(new URL('./runtime/addresses.sqlite',import.meta.url)))
let saved
import {spawn} from "node:child_process"
import {profile,declination} from './terrain.js'
import {valid} from './regional.js'
import http from 'node:http'
import {existsSync,readFileSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import {collections} from './collections.js'
import {maps,plan} from './regional.js'
import {createReadStream} from 'node:fs'
import {answer,modelName} from './library.js'
import {receiver,parse} from './gps.js'
process.chdir(fileURLToPath(new URL('.',import.meta.url)))
const area=existsSync('runtime/region.json')?JSON.parse(readFileSync('runtime/region.json')):null
const lib=collections(), gps=receiver(), region=maps()
const files={'/':'index.html','/style.css':'style.css','/app.js':'app.js','/atlas.js':'atlas.js','/profile.js':'profile.js','/atlas.css':'atlas.css','/route.js':'route.js'}
const types={html:'text/html',css:'text/css',js:'text/javascript',json:'application/json'}
const server=http.createServer(async(req,res)=>{
 const host='127.0.0.1:'+server.address().port
 res.setHeader('Content-Security-Policy',"default-src 'self'; object-src 'none'; frame-ancestors 'none'")
 res.setHeader('Cache-Control','no-store')
 try{
  if(req.headers.host!==host||req.headers['sec-fetch-site']==='cross-site')throw Error('Local requests only')
  const pdf=req.url.match(/^\/original\/(\d+:\d+)\.pdf$/)
  if(pdf&&req.method==='GET'){
   const path=lib.pdf(pdf[1]);if(!path)throw Error('Unknown PDF')
   res.setHeader('Content-Type','application/pdf')
   res.setHeader('Content-Disposition','inline; filename="manual.pdf"')
   const stream=createReadStream(path);stream.on('error',()=>res.destroy());stream.pipe(res);return
  }
  if(Object.hasOwn(files,req.url)&&req.method==='GET'){
   const f=files[req.url]
   res.setHeader('Content-Type',types[f.split('.').pop()]+'; charset=utf-8')
   return res.end(readFileSync('public/'+f))
  }
  if(req.method!=='POST'||req.headers.origin!=='http://'+host||req.headers['content-type']!=='application/json')throw Error('Invalid request')
  let data=''
  for await(const part of req){data+=part;if(data.length>4096)throw Error('Request too large')}
  const body=JSON.parse(data), {q='',device,baud}=body
  const send=x=>{res.setHeader('Content-Type','application/json');res.end(JSON.stringify(x))}
  if(req.url==='/browse'&&Array.isArray(body.names))return send(await browseArchives(q,body.names))
  if(req.url==='/library')return send({...lib.catalog(q,body.browse===true||!!q),archives:inventory(),model:modelName(),regional:!!region,area})
  if(req.url==='/doc')return send(Array.isArray(body.id)?await article(body.id):lib.document(body.id))
  if(req.url==='/places')return send([...(region?.places(q.split(',')[0])||[]).slice(0,4),...(geo?.search(q,region?.places((q.split(',')[1]||'').trim().replace(/ [a-z]{2}$/i,'')))||[])])
  if(req.url==='/near'&&valid(body.point))return send(geo?.near(body.point)||null)
  if(req.url==='/favorites'){
   if(!saved){
    const dir=join(homedir(),'Library','Application Support','Fieldbook')
    mkdirSync(dir,{recursive:true,mode:0o700})
    saved=new DatabaseSync(join(dir,'locations.sqlite'))
    saved.exec('create table if not exists favorites(name text primary key,lat real,lon real)')
   }
   if(body.remove)saved.prepare('delete from favorites where name=?').run(body.remove)
   if(valid(body.point)&&typeof body.name==='string'&&body.name.trim())saved.prepare('insert into favorites values(?,?,?)').run(body.name.trim().slice(0,60),...body.point)
   return send(saved.prepare('select * from favorites order by name').all())
  }
  if(req.url==='/roads')return send(region?.draw(body)||{labels:[],roads:[]})
  if(req.url==='/trip'){
   if(body.mode==='direct'){
    if(!Array.isArray(body.points)||body.points.length<2||body.points.length>10||!body.points.every(valid))throw Error('Check endpoints.')
    return send({path:body.points,direct:true,decl:declination(body.points),terrain:profile(body.points)})
   }
   const result=await plan(body)
   return send({...result,terrain:profile(result.path)})
  }
  if(req.url==='/sample')return send(parse('$GPGGA,123519,4807.038,N,01131.000,E,1,08,0.9,545.4,M,46.9,M,,*47'))
  if(req.url==='/gps'){if(device!==undefined)gps.connect(device,baud);return send(gps.status())}
  if(req.url==='/ask'||req.url==='/search'){
   const query=q.trim().slice(0,350), {hits,mode}=await retrieve(query,lib)
   return send({hits,mode,...(req.url==='/ask'?await answer(query,hits):{})})
  }
  throw Error('Unknown request')
 }catch(e){res.writeHead(400);res.end(JSON.stringify({error:e.message}))}
})
server.listen(Number(process.env.PORT??4185),'127.0.0.1',()=>console.log('http://127.0.0.1:'+server.address().port))
process.on('exit',()=>gps.connect(''))
for(const sig of ['SIGINT','SIGTERM'])process.on(sig,()=>process.exit())
server.once('listening',()=>{
 if(process.env.LAUNCH_FIELD==='1')spawn('/usr/bin/open',['http://127.0.0.1:'+server.address().port])
})
