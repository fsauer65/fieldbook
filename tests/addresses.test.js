import {test} from 'node:test'
import assert from 'node:assert/strict'
import {geocoder,keys} from '../geocode.js'
import {maps} from '../regional.js'
const geo=maps()?.places('Phoenix').some(p=>p.name==='Phoenix'&&p.region==='Arizona')?geocoder():null
test('address spelling and optional directions',()=>{
 assert.deepEqual(keys('200 West Washington Street','address'),['200 w washington st','200 washington st'])
})
test('intersection order and approximate city',{skip:!geo},()=>{
 const places=maps().places('Phoenix')
 for(const q of ['Central Ave & Washington St','Washington St / Central Ave']){
  const [p]=geo.search(q+', Phoenix, AZ',places)
  assert.equal(p.kind,'intersection')
  assert.ok(Math.abs(p.lat-33.448)<.01)
 }
})
test('Phoenix address and nearest mapped feature',{skip:!geo},()=>{
 const [r]=geo.search('200 W Washington St, Phoenix, AZ')
 assert.equal(r.city,'Phoenix')
 const nearest=geo.near([r.lat,r.lon])
 assert.ok(nearest.distance<50)
 assert.equal(geo.near([nearest.lat,nearest.lon]).distance,0)
 assert.equal(geo.search('200 W Washington St, Phoenix, UT').length,0)
 assert.equal(geo.near([0,0]),undefined)
 assert.ok(geo.search('Phoenix Mountains').some(r=>r.kind==='landmark'))
})
