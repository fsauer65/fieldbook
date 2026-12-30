import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync,readdirSync} from 'node:fs'

const guide=readFileSync(new URL('../USER_GUIDE.md',import.meta.url),'utf8')
test('offline Help links point to unique guide headings',()=>{
 const ids=[...guide.matchAll(/^#+ (.+)$/gm)].map(([,s])=>s.toLowerCase().replace(/[^a-z0-9 -]/g,'').replaceAll(' ','-'))
 assert.equal(new Set(ids).size,ids.length)
 for(const [,id] of guide.matchAll(/\]\(#([^)]+)\)/g))assert.ok(ids.includes(id),id)
})
test('each guide illustration has a caption and a local PNG served by Help',()=>{
 const folder=new URL('../docs/screenshots/',import.meta.url)
 const images=[...guide.matchAll(/^!\[(.+?)\]\(docs\/screenshots\/([\w-]+\.png)\)$/gm)]
 assert.equal(images.length,guide.match(/^!\[/gm).length)
 assert.deepEqual([...new Set(images.map(m=>m[2]))].sort(),readdirSync(folder).filter(f=>/^[\w-]+\.png$/.test(f)).sort())
 for(const [,caption,file] of images){
  assert.ok(caption.trim(),file)
  const data=readFileSync(new URL(file,folder))
  assert.equal(data.toString('hex',0,8),'89504e470d0a1a0a',file)
  assert.ok(data.readUInt32BE(16)>0&&data.readUInt32BE(20)>0,file)
 }
})
