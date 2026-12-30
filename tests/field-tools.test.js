import test from 'node:test'
import assert from 'node:assert/strict'
import {convert,conversionQuery,coordinates,point,bearing,elevation,ohm,spell,morseTiming,morseLocation,duration} from '../public/field-math.js'
import {catalog,toolRequest} from '../public/field-tools.js'

test('Tools and Ask launch only Translate, Morse code and Unit converter',()=>{
 assert.deepEqual(catalog.map(t=>t.name),['Translate','Morse code','Unit converter'])
 for(const {name} of catalog)assert.equal(toolRequest('Open '+name),name)
 for(const q of ['Open Supply inventory','open water swimming','Open stopwatch','Open Sunrise & sunset','Open Coordinate converter'])assert.equal(toolRequest(q),undefined)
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
 assert.deepEqual(elevation([0,100,60,80]),{up:120,down:40})
})
test('electrical math handles all six input pairs',()=>{
 const values={V:12,I:2,R:6,W:24}
 for(const pair of ['VI','IR','VR','VW','RW','IW'])assert.deepEqual(ohm(pair,...Array.from(pair,c=>values[c])),Object.values(values))
})
test('Morse round trip, symbol, letter and word gaps, NATO spelling',()=>{
 assert.equal(spell('SOS 1','Encode'),'... --- ... / .----')
 assert.equal(spell('... --- ... / .----','Decode'),'SOS 1')
 assert.equal(spell('AJ'),'Alfa Juliett')
 assert.deepEqual(morseTiming('.- . / -'),[[0,1],[2,5],[8,9],[16,19]])
 assert.throws(()=>morseTiming('?'))
})
test('duration supports over 24 hours',()=>{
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
