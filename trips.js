import {existsSync} from 'node:fs'
import {join} from 'node:path'
import {DatabaseSync} from 'node:sqlite'
import {valid} from './regional.js'
import {checkAreas} from './public/route.js'

export function trips({action='list',name,trip},root=process.env.FIELD_ARCHIVES||'runtime/archives'){
 const file=join(root,'Trips.sqlite')
 if(action==='list'&&!existsSync(file))return []
 if(action!=='list'&&(typeof name!=='string'||!name.trim()||name.length>80))throw Error('Enter a trip name.')
 const db=new DatabaseSync(file,{readOnly:action==='list'||action==='open'})
 try{
  if(action==='open'){
   const row=db.prepare('SELECT data FROM trips WHERE name=?').get(name)
   if(!row)throw Error('Trip no longer available.')
   return JSON.parse(row.data)
  }
  if(action==='save'){
   if(trip?.version!==3||!['auto','pedestrian','bicycle','direct'].includes(trip.mode)||
      ![trip.stops,trip.avoid].every(g=>Array.isArray(g)&&g.length<=10&&g.every(valid))||trip.stops.length<2)
    throw Error('Choose the start and destination first.')
   checkAreas(trip.boxes)
   db.exec('CREATE TABLE IF NOT EXISTS trips(name TEXT PRIMARY KEY COLLATE NOCASE,data TEXT NOT NULL)')
   db.prepare('INSERT INTO trips VALUES(?,?)').run(name.trim(),JSON.stringify(trip))
  }else if(action==='remove')db.prepare('DELETE FROM trips WHERE name=?').run(name)
  else if(action!=='list')throw Error('Invalid trip action.')
  return db.prepare('SELECT name FROM trips ORDER BY name').all()
 }finally{db.close()}
}
