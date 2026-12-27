import {DatabaseSync} from 'node:sqlite'
import {existsSync} from 'node:fs'
import {join} from 'node:path'
import {valid} from './regional.js'

export function favorites(request={},root=process.env.FIELD_ARCHIVES||'runtime/archives'){
 const file=join(root,'SavedPlaces.sqlite')
 const name=typeof request.name==='string'?request.name.trim():''
 const save=!!name&&name.length<=60&&valid(request.point)
 const remove=typeof request.remove==='string'&&!!request.remove
 if(request.point&&!save)throw Error('Check the place name and coordinates.')
 if(!save&&!existsSync(file))return []
 const db=new DatabaseSync(file,{readOnly:!save&&!remove})
 try{
  if(save){
   db.exec('CREATE TABLE IF NOT EXISTS favorites(name TEXT PRIMARY KEY,lat REAL,lon REAL,address TEXT)')
   db.prepare('INSERT INTO favorites VALUES(?,?,?,?)').run(name,...request.point,
    typeof request.address==='string'?request.address.trim().slice(0,500):'')
  }else if(remove)db.prepare('DELETE FROM favorites WHERE name=?').run(request.remove)
  return db.prepare('SELECT * FROM favorites ORDER BY name COLLATE NOCASE').all()
 }finally{db.close()}
}
