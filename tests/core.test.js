import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parse } from '../gps.js'
import { library,answer } from '../library.js'
import { leg } from '../public/route.js'

function sentence(raw){
 const checksum=[...raw].reduce((sum,c)=>sum^c.charCodeAt(0),0)
 return '$'+raw+'*'+checksum.toString(16).padStart(2,'0')
}
test('GPS parses western longitude and rejects damaged messages',()=>{
 const line=sentence('GNRMC,121212,A,3327.0000,N,11204.5000,W,0,0,231226,,,A')
 assert.deepEqual(parse(line),{lat:33.45,lon:-112.075})
 assert.equal(parse(line.replace('3327','3328')),undefined)
 assert.equal(parse(sentence('GNRMC,121212,V,,,,,,,,,,')),null)
 assert.equal(parse(sentence('GNGGA,121212,3399,N,11204,W,1')),null)
})
test('GGA and invalid fix',()=>{
 const point=parse('$GPGGA,123519,4807.038,N,01131.000,E,1,08,0.9,545.4,M,46.9,M,,*47');assert.ok(Math.abs(point.lat-48.1173)<1e-8 && Math.abs(point.lon-11-31/60)<1e-8)
 assert.equal(parse(sentence('GPGGA,123519,3327.0,N,11204.5,W,0')),null)
})
test('distance and true bearing',()=>{
 const l=leg([0,0],[0,1]);assert.equal(l.bearing,90);assert.ok(Math.abs(l.meters-111195)<1)
})
test('retrieval resolves to original text and empty queries abstain',async()=>{
 const {search,docs}=library()
 const [hit]=search('satellites')
 assert.equal(docs[hit.doc].body[hit.para],hit.body)
 assert.match(hit.body,/satellite/i)
 assert.deepEqual(search('plutonianxyz'),[])
 assert.match((await answer('unknown',[])).note,/No matching/)
})
