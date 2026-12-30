import {test} from 'node:test'
import assert from 'node:assert/strict'
import {signalMarkers,cameraCourses,followCenter,courseFilter,rotateMap,viewExtent,turnDelta} from '../public/atlas.js'

const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-7,a+' != '+b)
test('direction up rotates each direction of travel to the top',()=>{
 for(const [heading,x,y] of [[0,600,400],[90,700,500],[180,600,600],[270,500,500]]){
  const [u,v]=rotateMap(x,y,1200,1000,-heading*Math.PI/180)
  close(u,600);close(v,400)
 }
})
test('map click and drag invert the displayed rotation and all corners are loaded',()=>{
 for(const [w,h] of [[1400,700],[500,900]]){
  for(const angle of [0,.3,Math.PI/2,-2.2,Math.PI]){
   const [width,height]=viewExtent(w,h,angle)
   for(const [x,y] of [[0,0],[w,0],[w,h],[0,h],[70,290]]){
    const [a,b]=rotateMap(x,y,w,h,-angle)
    assert.ok(Math.abs(a-w/2)<=width+1e-8&&Math.abs(b-h/2)<=height+1e-8)
    const [u,v]=rotateMap(a,b,w,h,angle)
    close(u,x);close(v,y)
   }
  }
 }
})
test('crossing north rotates by the shorter arc',()=>{
 const degree=Math.PI/180
 close(turnDelta(-359*degree,-degree),-2*degree)
 close(turnDelta(-degree,-359*degree),2*degree)
})

test('road wiggles and an isolated bearing spike do not rotate the map',()=>{
 const filter=courseFilter()
 const initial=filter(359)
 for(const bearing of [1,355,3,358,0,14,359,0,358,359])close(filter(bearing),initial)
})
test('gradual curves accumulate and sharp turns respond on the first sample',()=>{
 const filter=courseFilter(),degree=Math.PI/180
 const start=filter(0)
 for(let i=1;i<=8;i++)close(filter(i),start)
 let course
 for(let i=9;i<=25;i++)course=filter(i)
 assert.ok(course>=15*degree&&course<=25*degree)
 close(filter(115),115*degree)
 close(filter(113),115*degree)
})

test('short offset after the Deer Valley left turn does not swing the camera back',()=>{
 const filter=courseFilter(),degree=Math.PI/180
 filter(180)
 let last=180
 for(const [bearing,meters] of [[161,8],[144,5],[126,9],[107,8],[92,10],[91,19],[118,13],[90,12],[90,12],[90,12]]){
  const angle=filter(bearing,meters)/degree
  assert.ok(angle<=last+1e-7)
  last=angle
 }
 assert.ok(Math.abs(last-90)<5)
})

test('the GPS fix remains anchored at 50%, 75% through rotation and zoom',()=>{
 const point=[33.7,-112]
 for(const angle of [0,-Math.PI/2,.47,Math.PI,5.9]){
  for(const span of [.004,.02,.5]){
   const [lat,lon]=followCenter(point,span,700/1200,angle)
   const x=600+(point[1]-lon)*1200/span
   const y=350+(lat-point[0])*1200/(span*Math.cos(lat*Math.PI/180))
   const [u,v]=rotateMap(x,y,1200,700,angle)
   close(u,600);close(v,525)
  }
 }
})
test('the camera holds one westbound heading across Robin Lane until the left turn',()=>{
 const path=[[0,0]]
 for(const [meters,heading] of [[8,254],[19,269],[23,268],[23,273],[17,279],[13,275],[14,271],[31,269],[11,269],[87,180]]){
  const [lat,lon]=path.at(-1),r=heading*Math.PI/180
  path.push([lat+meters*Math.cos(r)/111195,lon+meters*Math.sin(r)/111195])
 }
 const courses=cameraCourses(path,[{shape:0},{shape:9},{shape:10}])
 assert.equal(new Set(courses.slice(0,9)).size,1)
 assert.ok(Math.abs(courses[0]*180/Math.PI-270)<2)
 close(courses[9],Math.PI)
})
test('real bends without turn instructions still rotate the camera',()=>{
 const course=cameraCourses([[0,0],[0,.003],[.003,.003]],[])
 close(course[0],Math.PI/2)
 close(course[1],0)
})

test('outbound and return approaches at Deer Valley share one icon independent of load order',()=>{
 const path=[[33.687755,-112.035564],[33.687587,-112.035675],[33.687755,-112.033]]
 assert.deepEqual(signalMarkers(path,[1,2,0]),[0,2])
 assert.deepEqual(signalMarkers(path,[0,1,2]),[0,2])
})
