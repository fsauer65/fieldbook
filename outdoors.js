import {join} from 'node:path'
import {readFileSync} from 'node:fs'
import {DatabaseSync} from 'node:sqlite'

export function outdoorDirectory(root){
 const pointer=join(root,'Updates','outdoors.current')
 try{
  const value=readFileSync(pointer,'utf8').trim()
  if(/^outdoors-[a-f0-9]{32}$/.test(value))return join(root,'Updates',value)
 }catch(e){if(e.code!=='ENOENT')throw e}
 return join(root,'Outdoors')
}
export function outdoors({box,range},root=process.env.FIELD_ARCHIVES||'runtime/archives'){
 const dir=process.env.FIELD_OUTDOORS||outdoorDirectory(root)
 if(range!==undefined){
  if(typeof range!=='string'||!/^[mb][A-Z0-9]{4}x$/.test(range))throw Error('Invalid range')
  return JSON.parse(readFileSync(join(dir,range+'.json'),'utf8'))
 }
 if(box===undefined)return JSON.parse(readFileSync(join(dir,'index.json'),'utf8'))
 if(!Array.isArray(box)||box.length!==4||!box.every(Number.isFinite))throw Error('Invalid map extent')
 const [w,s,e,n]=box
 if(e<=w||n<=s||e-w>5||n-s>5)throw Error('Zoom in for public land boundaries.')
 const db=new DatabaseSync(join(dir,'land.sqlite'),{readOnly:true})
 try{
  const sql='SELECT name,owner,access,rings FROM bounds b JOIN parcels p ON p.rowid=b.id WHERE b.w<=? AND b.e>=? AND b.s<=? AND b.n>=? LIMIT 9001'
  const rows=[]
  let size=0
  for(const row of db.prepare(sql).iterate(e,w,n,s)){
   size+=row.rings.length
   if(size>8000000||rows.length>=9000)throw Error('Zoom in to see all mapped parcels.')
   rows.push({...row,rings:JSON.parse(row.rings)})
  }
  return rows
 }finally{db.close()}
}

