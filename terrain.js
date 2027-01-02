import {DatabaseSync} from 'node:sqlite'
import {zstdDecompressSync} from 'node:zlib'
import {mapsRoot} from './data-paths.js'
import {createRequire} from 'node:module'
import {existsSync,readFileSync} from 'node:fs'
import {leg} from './public/route.js'
const require=createRequire(import.meta.url)
// Each row restarts the horizontal delta predictor. The low and high
// bytes of zigzag-coded differences are separate planes in one Zstd frame.
export function decodeElevation(blob){
 const raw=zstdDecompressSync(blob,{maxOutputLength:131072})
 if(raw.length!==131072)throw Error('Invalid elevation tile')
 const out=new Int16Array(65536)
 for(let i=0;i<out.length;i++){
  const z=raw[i]|raw[i+65536]<<8
  out[i]=(i%256?out[i-1]:0)+((z>>>1)^-(z&1))
 }
 return out
}

export function openElevation(file){
 const db=new DatabaseSync(file,{readOnly:true})
 try{
  db.exec('pragma trusted_schema=off')
  if(db.prepare('pragma user_version').get().user_version!==1)throw Error('Unknown elevation format')
  const find=db.prepare('select data from tiles where level=? and x=? and y=?')
  const tiles=new Map()
  function tile(level,x,y){
   const key=level+'/'+x+'/'+y
   if(!tiles.has(key)){
    let value=null
    try{
     const row=find.get(level,x,y)
     if(row)value=decodeElevation(row.data)
    }catch(error){console.warn('Unreadable elevation tile',key,error.message)}
    if(tiles.size>=128)tiles.delete(tiles.keys().next().value)
    tiles.set(key,value)
   }
   return tiles.get(key)
  }
  function height([lat,lon]){
   const x=Math.floor((lon+180)*8192),y=Math.floor((90-lat)*10240)
   const h=tile(0,x>>8,y>>8)?.[(y&255)*256+(x&255)]
   return h==null||h===-32768?null:h
  }
  return {tile,height,close:()=>db.close()}
 }catch(error){db.close();throw error}
}
const file=mapsRoot+'/elevation/terrain.sqlite'
let active,nextCheck=0
// A long import publishes by rename. Check once per minute on older drives
// so an open map can switch without ever reading the staging database.
export function elevationPyramid(){
 if(!active&&Date.now()>=nextCheck){
  nextCheck=Date.now()+60000
  try{if(existsSync(file))active=openElevation(file)}
  catch(error){console.warn('Elevation pyramid unavailable:',error.message)}
 }
 return active
}
const cache=new Map()
function legacyHeight([lat,lon]){
 if(Math.abs(lat)>85)return null
 const x=Math.floor((lon+180)/360*131072),y=Math.floor((1-Math.asinh(Math.tan(lat*Math.PI/180))/Math.PI)*65536)
 const name=mapsRoot+'/elevation/'+(x>>8)+'-'+(y>>8)+'.bin'
 if(!cache.has(name)){
  if(!existsSync(name))return null
  if(cache.size>=64)cache.delete(cache.keys().next().value)
  cache.set(name,readFileSync(name))
 }
 return cache.get(name).readInt16LE(((y&255)*256+(x&255))*2)
}
export function profile(points,samples=180){
 const height=elevationPyramid()?.height??legacyHeight
 const length=[0]
 for(let i=1;i<points.length;i++)length.push(length[i-1]+leg(points[i-1],points[i]).meters)
 const values=[]
 let n=1
 for(let i=0;i<=samples;i++){
  const d=length.at(-1)*i/samples
  while(n<points.length-1&&length[n]<d)n++
  const t=(d-length[n-1])/(length[n]-length[n-1]||1)
  values.push(height(points[n-1].map((v,j)=>v+(points[n][j]-v)*t)))
 }
 return values
}
export function declination(points,date=new Date()){
 if(date.getUTCFullYear()<2025||date.getUTCFullYear()>2029||!existsSync('runtime/magnet/index.js'))return null
 try{
  const field=require('./runtime/magnet/index.js').model(date,{allowOutOfBoundsModel:true})
  return points.map(p=>Math.abs(p[0])>80?null:field.point([...p]).decl)
 }catch{return null}
}
