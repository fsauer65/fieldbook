import {DatabaseSync} from 'node:sqlite'
import {existsSync} from 'node:fs'
import {join} from 'node:path'

// Personal pages and drafts never enter this database.
export function activity({action='resume',value,before},root=process.env.FIELD_ARCHIVES||'runtime/archives'){
 const file=join(root,'Activity.sqlite')
 const write=['save','record','clear'].includes(action)
 if(!write&&!existsSync(file))return action==='list'?[]:{}
 const db=new DatabaseSync(file,{readOnly:!write})
 try{
  if(write)db.exec(`CREATE TABLE IF NOT EXISTS session(id INTEGER PRIMARY KEY,data TEXT);
   CREATE TABLE IF NOT EXISTS events(id INTEGER PRIMARY KEY,at INTEGER,data TEXT)`)
  if(action==='save'){
   db.prepare('INSERT OR REPLACE INTO session VALUES(1,?)').run(JSON.stringify(value))
  }else if(action==='record'){
   db.prepare('INSERT INTO events(at,data) VALUES(?,?)').run(Date.now(),JSON.stringify(value))
  }else if(action==='clear'){
   db.exec('BEGIN; DELETE FROM events; DELETE FROM session; COMMIT')
  }else if(action==='list'){
   return db.prepare('SELECT * FROM events WHERE id<? ORDER BY id DESC LIMIT 25').all(before||Number.MAX_SAFE_INTEGER)
    .map(r=>({...JSON.parse(r.data),id:r.id,at:r.at}))
  }else if(action==='resume'){
   return JSON.parse(db.prepare('SELECT data FROM session WHERE id=1').get()?.data||'{}')
  }else throw Error('Unknown history action')
  return {}
 }finally{db.close()}
}
