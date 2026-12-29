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

// Unlike Find Nearby, shopping needs every chain in range, including those
// beyond the top eight. Group all branches by chain, nearest first.
import {chainFor,branchKey} from './public/stores.js'
import {leg} from './public/route.js'
export function groceryStores(origin,miles,root=process.env.FIELD_ARCHIVES||'runtime/archives'){
 if(!Array.isArray(origin)||origin.length!==2||!origin.every(Number.isFinite)||Math.abs(origin[0])>90||Math.abs(origin[1])>180||
    !Number.isFinite(miles)||miles<=0)throw Error('Choose a position and a positive radius in miles.')
 const updated=join(root,'Updates','stores.sqlite')
 const path=existsSync(updated)?updated:join(root,'US','stores.sqlite')
 if(!existsSync(path))return {installed:false,results:[]}
 const db=new DatabaseSync(path,{readOnly:true,allowExtension:false})
 const groups=new Map()
 try{
  db.exec('PRAGMA trusted_schema=OFF')
  const dy=Math.min(180,miles*1609.344/110000)
  const query=db.prepare('SELECT name,address,city,state,lat,lon FROM stores WHERE lat BETWEEN ? AND ?')
  for(const row of query.iterate(origin[0]-dy,origin[0]+dy)){
   if(!Number.isFinite(row.lon))continue
   const distance=leg(origin,[row.lat,row.lon]).meters/1609.344
   if(distance>miles)continue
   const chain=chainFor(row.name)
   if(!chain)continue
   if(!groups.has(chain))groups.set(chain,new Map())
   const locations=groups.get(chain),key=branchKey(row)
   if(!locations.has(key)||locations.get(key).distance>distance)locations.set(key,{...row,chain,distance,key})
  }
  const byDistance=(a,b)=>a.distance-b.distance
  const results=Array.from(groups.values(),group=>{
   const locations=[...group.values()].sort(byDistance)
   return {...locations[0],locations}
  })
  return {installed:true,results:results.sort(byDistance)}
 }finally{db.close()}
}
