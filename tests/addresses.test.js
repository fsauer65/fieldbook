import {matchWaypoint} from '../business.js'
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {geocoder,keys,businessLabel,streetHint} from '../geocode.js'
import {area} from '../data-paths.js'
import {maps} from '../regional.js'
const phoenix={skip:!area?.states?.includes('AZ')&&'Arizona map unavailable'}
test('address spelling and optional directions',()=>{
 assert.deepEqual(keys('200 West Washington Street','address'),['200 w washington st','200 washington st'])
})
test('intersection order and approximate city',phoenix,()=>{
 const geo=geocoder()
 const places=maps().places('Phoenix')
 for(const q of ['Central Ave & Washington St','Washington St / Central Ave']){
  const [p]=geo.search(q+', Phoenix, AZ',places)
  assert.equal(p.kind,'intersection')
  assert.ok(Math.abs(p.lat-33.448)<.01)
 }
})
test('Phoenix address and nearest mapped feature',phoenix,()=>{
 const geo=geocoder()
 const [r]=geo.search('200 W Washington St, Phoenix, AZ')
 assert.equal(r.city,'Phoenix')
 const nearest=geo.near([r.lat,r.lon])
 assert.ok(nearest.distance<50)
 assert.equal(geo.near([nearest.lat,nearest.lon]).distance,0)
 assert.equal(geo.search('200 W Washington St, Phoenix, UT').length,0)
 assert.equal(geo.near([0,0]),area.nationwide?null:undefined)
 assert.ok(geo.search('Phoenix Mountains').some(r=>r.kind==='landmark'))
})

test('use a business address before consulting other map features',()=>{
 const store={business:'Outdoor Store',address:'52 W Lake St',city:'Madison',state:'WI'}
 const label=businessLabel(store,{street(){assert.fail('unneeded spatial query')}})
 assert.equal(label.name,'Outdoor Store, 52 W Lake St, Madison, WI')
 assert.equal(label.streetLine,'52 W Lake St, Madison, WI')
})
test('only show a house number for one exact coordinate match',()=>{
 const pin={kind:'address',label:'182 North 27th Avenue',lat:33,lon:-112}
 const hint=(rows,lat=33)=>streetHint(rows,lat,-112)
 assert.equal(hint([pin]),pin.label)
 assert.equal(hint([pin],33.0002),'Near North 27th Avenue')
 assert.equal(hint([pin,{...pin,label:'184 North 27th Avenue'}]),'Near North 27th Avenue')
 assert.equal(hint([pin],33.01),'')
 assert.equal(hint([{...pin,kind:'landmark'}]),'')
})

test('numbered streets allow omitted ordinal suffixes without changing numbers',async()=>{
 const {streetParts,match}=await import('../nationwide.js')
 const score=(q,label)=>match(streetParts(q),streetParts(label))
 for(const n of ['1st','2nd','3rd','11th','12th','13th','21st','56th','112th']){
  assert.ok(score('N '+parseInt(n),'North '+n+' Street')<10)
 }
 for(const label of ['N 560th St','N 156th St','S 56th St','N 56th Ave']){
  assert.equal(score('N 56 St',label),Infinity)
 }
})

test('waypoint naming keeps distinct stores separate and skips uncertain pins',()=>{
 const point=[33.65,-112]
 const store={kind:'retailer',name:'Albertsons 2985',lat:point[0],lon:point[1]}
 const landmark={kind:'landmark',label:'Albertsons',lat:33.65005,lon:point[1]}
 assert.equal(matchWaypoint(point,[landmark,store]).business,'Albertsons')
 assert.equal(matchWaypoint(point,[{...store,name:'Costco Wholesale 0738'}]).business,'Costco')
 assert.equal(matchWaypoint(point,[store,{...landmark,label:'Coffee house'}]),undefined)
 assert.equal(matchWaypoint(point,[{...store,lat:33.651}]),undefined)
 assert.equal(matchWaypoint(point,[]),undefined)
})
