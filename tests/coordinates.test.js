import test from 'node:test'
import assert from 'node:assert/strict'
import {parsePoint} from '../public/atlas.js'
import {point,formats,parseCoordinates} from '../public/coordinates.js'
import {leg} from '../public/route.js'

function close(text,target,tolerance=1){
 const result=parsePoint(text)
 assert.deepEqual(result,point(text))
 assert.ok(leg(result,target).meters<tolerance,text+' gave '+result)
}

test('Navigation and the converter accept all six formats for the same point',()=>{
 const phoenix=[33.5,-112-5/60]
 for(const text of ['33.5, -112.083333','33° 30′ N, 112° 5′ W','N33 30 W112 5','N 33° 30′ W 112° 5′',
  '33°30\'0"N 112°5\'0"W','12 N 399371.82 3707244.33','UTM 12N 399372 E 3707244 N',
  '12SUC9937107244','USNG 12s uc 99371 07244'])close(text,phoenix)
 for(const [,text] of formats(phoenix))close(text,phoenix)
})

test('published UTM and MGRS example and reduced USNG precision',()=>{
 // https://movable-type.co.uk/scripts/docs/geodesy/module-mgrs-Utm_Mgrs.html
 assert.equal(formats(point('31 N 448251 5411932'))[4][1],'31UDQ4825111932')
 close('31U DQ 48251 11932',[48.8582,2.2945])
 // https://www.ngs.noaa.gov/TOOLS/usng.shtml
 const {p,size}=parseCoordinates('18S UJ 23 06')
 assert.equal(size,1000)
 close('18 N 323500 4306500',p,.01)
})

test('round trips across hemispheres, special zones, band edges and the date line',()=>{
 for(const p of [[0,0],[0.0000002,-0.0000003],[-33.87,151.2],[-64,-174],[60,4],[75,8],[81,10],[81,30],[84,0],[-80,12],[19,-155],[0,180],[0,-180]]){
  const rows=formats(p)
  assert.equal(rows.length,6)
  for(const [,text] of rows)close(text,p)
 }
 assert.equal(formats([85,45]).length,3)
})

test('ordinary addresses, malformed grids and invalid angles do not become route pins',()=>{
 for(const s of ['12 Oak','12 Main St','85001','N 45, E 181','33 60 N, 112 W','12SUC993710724',
  '61 N 500000 5000000','31 N 900000 123456','18S UJ 23 067','18S IJ 12345 12345',
  '32X NA 12345 12345','12S UC 00000 999999','12S UC 12 345','-10 N,20 W']){
  assert.equal(parsePoint(s),undefined,s)
 }
})
