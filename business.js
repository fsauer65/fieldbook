import {DatabaseSync} from 'node:sqlite'
import {existsSync} from 'node:fs'
import {join} from 'node:path'
import {businessLabel} from './geocode.js'

// Read only the handful of matches returned to the user. Open per request
// so newly published state catalogs become available without restarting.
export function businessResults(rows,geo,root=process.env.FIELD_ARCHIVES||'runtime/archives'){
 const opened=new Map()
 try{
  return rows.map(row=>{
   const title=row.business||row.label
   if(!title||row.source!=='OpenStreetMap'||!/^[A-Z]{2}$/.test(row.state))return businessLabel(row,geo)
   const updated=join(root,'Updates','business-'+row.state+'.sqlite')
   const path=existsSync(updated)?updated:join(root,'Businesses',row.state+'.sqlite')
   if(!existsSync(path))return businessLabel(row,geo)
   if(!opened.has(path))opened.set(path,new DatabaseSync(path,{readOnly:true}))
   const db=opened.get(path)
   const matches=row.osm
    ?db.prepare('select * from business where osm=? and name=? and lat=? and lon=?').all(row.osm,title,row.lat,row.lon)
    :db.prepare('select * from business where lat=? and lon=? and name=? limit 2').all(row.lat,row.lon,title)
   if(matches.length!==1)return businessLabel(row,geo)
   const b=matches[0],info=JSON.parse(b.details)
   const address=b.address||row.address
   return businessLabel({...row,osm:b.osm,category:b.category,info,
    address:address&&info.unit?address+' #'+info.unit:address,
    city:b.city||row.city,zip:b.zip||row.zip},geo)
  })
 }finally{for(const db of opened.values())db.close()}
}
