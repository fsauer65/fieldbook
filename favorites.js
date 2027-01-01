import {DatabaseSync} from 'node:sqlite'
import {existsSync} from 'node:fs'
import {join} from 'node:path'
import {leg} from './public/route.js'
import {valid} from './regional.js'

export function favorites(request={},root=process.env.FIELD_ARCHIVES||'runtime/archives'){
 const file=join(root,'SavedPlaces.sqlite')
 const name=typeof request.name==='string'?request.name.trim():''
 const save=!!name&&name.length<=60&&valid(request.point)
 const remove=typeof request.remove==='string'&&!!request.remove
 const shortcut=typeof request.shortcut==='boolean'
 if(shortcut&&(!name||save||remove))throw Error('Choose a saved place.')
 if(request.point&&!save)throw Error('Check the place name and coordinates.')
 if(!save&&!existsSync(file))return []
 let db
 try{
  db=new DatabaseSync(file,{readOnly:!save&&!remove&&!shortcut})
  if(save){
   db.exec('CREATE TABLE IF NOT EXISTS favorites(name TEXT PRIMARY KEY,lat REAL,lon REAL,address TEXT)')
   db.exec('BEGIN IMMEDIATE')
   const old=db.prepare('SELECT * FROM favorites WHERE name=?').get(name)
   const address=typeof request.address==='string'?request.address.trim().slice(0,500):''
   const expected=request.replace
   if(old&&leg([old.lat,old.lon],request.point).meters<1){
    db.exec('COMMIT')
    return {status:'already',place:old}
   }
   // Confirmation only applies to the exact bookmark the user reviewed.
   if(old&&(!expected||['name','lat','lon','address'].some(k=>expected[k]!==old[k]))){
    db.exec('COMMIT')
    return {status:'conflict',place:old}
   }
   if(old)db.prepare('UPDATE favorites SET lat=?,lon=?,address=? WHERE name=?').run(...request.point,address,name)
   else db.prepare('INSERT INTO favorites VALUES(?,?,?,?)').run(name,...request.point,address)
   db.exec('COMMIT')
   return {status:old?'replaced':'saved'}
  }
  // Older drives can still browse bookmarks without a schema write.
  if(shortcut||remove)db.exec('BEGIN IMMEDIATE')
  if(shortcut){
   if(!db.prepare('SELECT 1 FROM favorites WHERE name=?').get(name))throw Error('This place is no longer saved.')
   db.exec('CREATE TABLE IF NOT EXISTS route_shortcuts(name TEXT PRIMARY KEY REFERENCES favorites(name) ON DELETE CASCADE)')
   if(request.shortcut){
    db.prepare('INSERT OR IGNORE INTO route_shortcuts VALUES(?)').run(name)
    if(db.prepare('SELECT count(*) AS n FROM route_shortcuts').get().n>2)throw Error('Choose up to two places for full screen.')
   }else db.prepare('DELETE FROM route_shortcuts WHERE name=?').run(name)
  }
  if(remove)db.prepare('DELETE FROM favorites WHERE name=?').run(request.remove)
  if(shortcut||remove)db.exec('COMMIT')
  const items=db.prepare('SELECT * FROM favorites ORDER BY name COLLATE NOCASE').all()
  if(db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='route_shortcuts'").get()){
   const names=new Set(db.prepare('SELECT name FROM route_shortcuts').all().map(row=>row.name))
   for(const item of items)if(names.has(item.name))item.shortcut=true
  }
  return items
 }catch(e){
  const reasons={
   3:'Permission denied. Check access to the drive.',
   5:'Saved places are busy. Try again in a moment.',
   6:'Saved places are locked. Try again in a moment.',
   8:'The drive is read-only. Check its write permissions.',
   10:'Drive I/O error. Check the USB connection.',
   11:'The saved places database is damaged. Check your backup.',
   13:'The drive is full. Free some space and try again.',
   14:'Cannot open saved places. Check the drive connection and permissions.',
   26:'The saved places file is invalid. Check your backup.'
  }
  throw Error(reasons[e.errcode&255]||e.message)
 }finally{db?.close()}
}
