import {mapsRoot} from './data-paths.js'
import {createRequire} from 'node:module'
import {existsSync,readFileSync} from 'node:fs'
import {leg} from './public/route.js'
const require=createRequire(import.meta.url)
const cache=new Map()
function height([lat,lon]){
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
