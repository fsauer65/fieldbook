import test from 'node:test'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {zstdCompressSync} from 'node:zlib'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {decodeElevation,openElevation} from '../terrain.js'
import {terrainLevel,terrainSampler,layers} from '../public/layers.js'

test('elevation differences wrap at voids and reset at each row',()=>{
 const raw=Buffer.alloc(131072)
 // zigzag(-32768), zigzag(-32767), zigzag(-2) and a new row at 589 m
 raw.set([255,253,3])
 raw.set([255,255],65536)
 raw[256]=154
 raw[65536+256]=4
 const values=decodeElevation(zstdCompressSync(raw))
 assert.deepEqual([...values.slice(0,3)],[-32768,1,-1])
 assert.equal(values[256],589)
 assert.throws(()=>decodeElevation(zstdCompressSync(Buffer.alloc(15))),/Invalid elevation/)
 const sampler=terrainSampler(new Map([[0,values]]),8192)
 assert.equal(sampler.interpolate(.5,.5),null)
 assert.equal(sampler.interpolate(1.5,.5).h,1)
})

test('map and route lookup use the same Phoenix cell, with separate overview tiles',t=>{
 const folder=mkdtempSync(join(tmpdir(),'fieldbook-elevation-'))
 t.after(()=>rmSync(folder,{recursive:true,force:true}))
 const file=join(folder,'terrain.sqlite')
 const db=new DatabaseSync(file)
 db.exec('create table tiles(level,x,y,data);pragma user_version=1')
 const insert=db.prepare('insert into tiles values(?,?,?,?)')
 const point=[33.69781,-112.04377]
 for(const level of [0,1]){
  const x=Math.floor((180+point[1])*8192/4**level)
  const y=Math.floor((90-point[0])*10240/4**level)
  const i=(y&255)*256+(x&255)
  const raw=Buffer.alloc(131072)
  raw[i]=154-6*level
  raw[i+65536]=4
  insert.run(level,x>>8,y>>8,zstdCompressSync(raw))
 }
 db.close()
 const store=openElevation(file)
 t.after(()=>store.close())
 assert.equal(store.height(point),589)
 assert.equal(store.height([0,0]),null)
 assert.equal(Math.max(...store.tile(1,543,563)),586)
})

test('terrain picks close, regional and nationwide scales and bounds world reads',()=>{
 assert.equal(terrainLevel(.01,.008),0)
 assert.equal(terrainLevel(1,.8),2)
 assert.equal(terrainLevel(65,40),5)
 assert.equal(terrainLevel(360,180),6)
})

test('modern relief draws the highest resolution tile and switches to overviews',async t=>{
 let partial=false
 const info={setAttribute(){}},requests=[]
 const ctx={createImageData:(w,h)=>({data:new Uint8ClampedArray(w*h*4)}),
  putImageData(){},drawImage(){},stroke(){},save(){},restore(){}}
 const mocks={
  Path2D:class{},
  document:{getElementById:id=>id==='layerInfo'?info:{checked:id==='relief'},createElement:()=>({getContext:()=>ctx})},
  fetch:async url=>{
   if(url.endsWith('terrain.json'))return {json:async()=>({version:1,partial})}
   requests.push(url)
   if(partial&&url.includes('/terrain/'))return {ok:false}
   return {ok:true,arrayBuffer:async()=>new Int16Array(65536).fill(589).buffer}
  }
 }
 for(const [key,value] of Object.entries(mocks)){
  const old=globalThis[key]
  t.after(()=>{if(old===undefined)delete globalThis[key];else globalThis[key]=old})
  globalThis[key]=value
 }
 const map=layers({...ctx,canvas:{width:1200,height:800}},()=>[0,0],()=>{})
 await map.load([-112.047,33.695,-112.041,33.701],null,'imperial')
 assert.match(info.textContent,/Center ≈ 1932 ft/)
 assert.ok(requests.includes('/layers/terrain/0/2174-2252.bin'))
 requests.length=0
 await map.load([-130,25,-65,50],null,'metric')
 assert.ok(requests.length>0&&requests.length<=48)
 assert.ok(requests.every(url=>url.startsWith('/layers/terrain/5/')))
 partial=true
 const regional=layers({...ctx,canvas:{width:1200,height:800}},()=>[0,0],()=>{})
 await regional.load([-112.047,33.695,-112.041,33.701],null,'imperial')
 assert.match(info.textContent,/Original terrain outside downloaded coverage/)
 assert.match(info.textContent,/Center ≈ 1932 ft/)
})

test('state coverage joins overview tiles and falls back to the original route grid',async()=>{
 const {combineElevation}=await import('../terrain.js')
 const first=new Int16Array(65536).fill(-32768),second=first.slice()
 first[0]=250
 second[1]=400
 const packs=[first,second].map((values,i)=>({tile:(level,x)=>level===3||x===i?values:null}))
 const local=combineElevation(packs,true,'test',()=>99)
 assert.deepEqual([...local.tile(3,0,0).slice(0,3)],[250,400,-32768])
 assert.equal(first[1],-32768)
 assert.equal(local.height([90,-180]),250)
 assert.equal(local.height([90,-180+257/8192]),400)
 assert.equal(local.height([34,-112]),99)
 assert.equal(combineElevation(packs,false,'full',()=>99).height([34,-112]),null)
})
