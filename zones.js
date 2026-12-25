import {DatabaseSync} from 'node:sqlite'
import {existsSync,mkdirSync} from 'node:fs'
import {join} from 'node:path'
import {checkAreas} from './public/route.js'

export function zones(request={},root=process.env.FIELD_ARCHIVES||'runtime/archives'){
 const file=join(root,'DangerZones.sqlite')
 const {action,id,area,enabled}=request
 if(!action&&!existsSync(file))return []
 if(action)mkdirSync(root,{recursive:true})
 const db=new DatabaseSync(file,{readOnly:!action})
 try{
  if(action){
   db.exec('BEGIN IMMEDIATE; CREATE TABLE IF NOT EXISTS zones(id INTEGER PRIMARY KEY AUTOINCREMENT,name TEXT NOT NULL,area TEXT NOT NULL UNIQUE,enabled INTEGER NOT NULL)')
  }
  function list(){
   return db.prepare('SELECT * FROM zones ORDER BY name COLLATE NOCASE').all().map(r=>{
    const area=JSON.parse(r.area)
    checkAreas([area])
    return {...r,area,enabled:Boolean(r.enabled)}
   })
  }
  const before=list()
  if(!action)return before
  if(action!=='save'&&!before.some(z=>z.id===id))throw Error('Zone missing. Reopen Fieldbook.')
  if(action==='save'||action==='rename'){
   const name=typeof request.name==='string'?request.name.trim().normalize('NFC'):''
   if(!name||name.length>60)throw Error('Enter a zone name of 1 to 60 characters.')
   if(before.some(z=>(action==='save'||z.id!==id)&&z.name.toLowerCase()===name.toLowerCase()))throw Error('Choose a unique zone name.')
   if(action==='save'){
    checkAreas([area])
    if(before.some(z=>JSON.stringify(z.area)===JSON.stringify(area)))throw Error('This area is already saved.')
    db.prepare('INSERT INTO zones(name,area,enabled) VALUES(?,?,1)').run(name,JSON.stringify(area))
   }else db.prepare('UPDATE zones SET name=? WHERE id=?').run(name,id)
  }else if(action==='toggle'&&typeof enabled==='boolean'){
   db.prepare('UPDATE zones SET enabled=? WHERE id=?').run(Number(enabled),id)
  }else if(action==='delete')db.prepare('DELETE FROM zones WHERE id=?').run(id)
  else throw Error('Unknown zone action.')
  const result=list()
  checkAreas(result.filter(z=>z.enabled).map(z=>z.area))
  db.exec('COMMIT')
  return result
 }finally{db.close()}
}
