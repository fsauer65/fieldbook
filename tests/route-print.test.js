import test from 'node:test'
import assert from 'node:assert/strict'
import {printView,areaLabels} from '../public/atlas.js'

test('print overview includes all stops and route detours with margins',()=>{
 const path=[[33,-112],[45,-108],[40,-74]],points=[[33,-113],[40,-73]]
 const {xy}=printView(path,points,1500,720)
 for(const p of [...path,...points]){
  const [x,y]=xy(p)
  assert.ok(x>25&&x<1475&&y>25&&y<695)
 }
})
test('each endpoint uses centered street detail even on a long trip',()=>{
 const points=[[33,-112],[40,-74]]
 for(const p of points){
  const {span,xy}=printView(points,points,740,510,p)
  assert.ok(span>0&&span<=.022)
  assert.deepEqual(xy(p),[370,255])
 }
})

import {lengthText} from '../public/route.js'
import {distance} from '../guidance.js'
test('US default, metric alternative and spoken instructions',()=>{
 assert.equal(lengthText(26),'85 ft')
 assert.equal(lengthText(1666),'1.04 mi')
 assert.equal(lengthText(26,'metric'),'26 m')
 assert.equal(lengthText(1666,'metric'),'1.67 km')
 assert.equal(distance(200,'imperial'),'655 feet')
 assert.equal(distance(200,'metric'),'200 meters')
 assert.equal(distance(1609.344,'imperial'),'1 mile')
})

test('area names disappear at street scale on screen and in printed close-ups',()=>{
 const labels=[{name:'South Mountain'}]
 assert.deepEqual(areaLabels(labels,.003,1200),[])
 assert.deepEqual(areaLabels(labels,.04,2400),[])
 assert.deepEqual(areaLabels(labels,.04,1200),labels)
 const point=[33.3785447,-112.0466041]
 assert.deepEqual(areaLabels(labels,printView([point],[point],740,480,point).span,740),[])
})
