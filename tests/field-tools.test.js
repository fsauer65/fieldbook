import test from 'node:test'
import assert from 'node:assert/strict'
import {convert,conversionQuery,coordinates,point,bearing,elevation,ohm,spell,morseTiming,morseLocation,duration} from '../public/field-math.js'
import {catalog,daylight,toolRequest} from '../public/field-tools.js'

const run=Object.fromEntries(catalog.flatMap(group=>group[3].map(([name,,,fn])=>[name,fn])))
test('field tools cover all groups and exclude standalone calculator',()=>{
 assert.equal(catalog.length,8)
 assert.equal(Object.keys(run).length,24)
 assert(!run.Calculator)
 for(const name of Object.keys(run))assert.equal(toolRequest('Open '+name),name)
 assert.equal(toolRequest('open water swimming'),undefined)
})
test('direct unit queries distinguish gallon systems and temperatures',()=>{
 assert.equal(conversionQuery('Convert 17 gallons to liters').result,17*3.785411784)
 assert.equal(conversionQuery('1 imperial gallon in litres?').result,4.54609)
 assert.equal(conversionQuery('-40 C to F').result,-40)
 assert.equal(convert(32,'°F','K'),273.15)
 for(const q of ['12 kg to km','how to read a map','3 to 5','2 constructor in m'])assert.equal(conversionQuery(q),undefined)
})
test('coordinate formats round trip and invalid points fail',()=>{
 for(const s of coordinates([33.5,-112.25]).split('\n'))assert.deepEqual(point(s),[33.5,-112.25])
 for(const s of ['91,0','0,181','0,0 N','12 60 N,0','-4 N, 2 E','1,'])assert.throws(()=>point(s))
 assert.match(bearing([0,179],[0,-179]),/^90° true/)
 assert.match(bearing([0,0],[0,0]),/No unique/)
 assert.match(run['Pace calculator'](5,'km',25),/00:05:00/)
})
test('outdoors includes polar days and cumulative climb',()=>{
 const summer=new Date(2026,5,21,12)
 assert.match(daylight([89,0],'2026-06-21',summer),/Remaining 12:00:00/)
 assert.match(daylight([-89,0],'2026-06-21',summer),/Remaining 00:00:00/)
 assert.deepEqual(elevation([0,100,60,80]),{up:120,down:40})
 assert.throws(()=>run['Elevation gain']('1,,2','m'))
})
test('electrical calculations handle all six input pairs and losses',()=>{
 const values={V:12,I:2,R:6,W:24}
 for(const pair of ['VI','IR','VR','VW','RW','IW'])assert.deepEqual(ohm(pair,...Array.from(pair,c=>values[c])),Object.values(values))
 assert.equal(run['Battery runtime'](1000,100,80,90),'7.2 hours')
 assert.equal(run['Solar charging'](800,200,80,5),'5 peak sun hours · 1 day')
})
test('construction estimates',()=>{
 assert.equal(run.Area('Triangle',4,5,'m'),'10 m²')
 assert.equal(run.Volume('Rectangle',2,3,4,'ft'),'24 ft³')
 assert.equal(run['Material estimates'](100,12,10),'10 items')
 assert.match(run['Roof pitch'](1,1),/45°/)
})
test('Morse round trip, symbol, letter and word gaps, NATO spelling',()=>{
 assert.equal(spell('SOS 1','Encode'),'... --- ... / .----')
 assert.equal(spell('... --- ... / .----','Decode'),'SOS 1')
 assert.equal(spell('AJ'),'Alfa Juliett')
 assert.deepEqual(morseTiming('.- . / -'),[[0,1],[2,5],[8,9],[16,19]])
 assert.throws(()=>morseTiming('?'))
})
test('travel units and date rollover',()=>{
 assert.equal(run['Fuel consumption']('km',250,20),'8 L/100 km')
 assert.equal(run['Fuel range']('mi',10,30),'300 mi')
 assert.equal(run['Fuel needed']('km',250,8),'20 L')
 assert.match(run['Arrival time']('km',120,60,'2026-01-01T23:00'),/02:00:00/)
 assert.equal(duration(90061),'25:01:01')
})

test('Morse coordinates retain hemisphere and decimal precision through playback encoding',()=>{
 for(const [p,text] of [[[33.5,-112.25],'33.50000N 112.25000W'],[[-45,170],'45.00000S 170.00000E'],[[0,0],'0.00000N 0.00000E']]){
  assert.equal(morseLocation(p),text)
  const code=spell(text,'Encode')
  assert.ok(morseTiming(code).length)
  assert.equal(spell(code,'Decode'),text)
 }
 assert.equal(spell('.','Encode'),'.-.-.-')
 for(const p of [undefined,null,[NaN,2],[100,0],[0,181],[1]])assert.equal(morseLocation(p),undefined)
})
