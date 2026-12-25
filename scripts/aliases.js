import {DatabaseSync} from 'node:sqlite'
import {keys} from '../geocode.js'
const db=new DatabaseSync('runtime/addresses.sqlite')
db.exec('pragma temp_store=file; pragma journal_mode=delete; begin; drop table if exists aliases; create table aliases(k,id)')
const put=db.prepare('insert into aliases values(?,?)')
for(const row of db.prepare('select rowid,label,kind from points').iterate()){
 for(const k of keys(row.label,row.kind))put.run(k,row.rowid)
}
db.exec('create index aliases_key on aliases(k); commit')
db.close()
