import {test} from 'node:test'
import assert from 'node:assert/strict'
import {speedDial,speedReading,drawMapLayers,roadWidth,currentStreet,routeStreetLayout,placeMarkers,placeNameBox,signalMarkers,cameraCourses,northUpOffset,drivingZoom,guidanceSpan,followCenter,courseFilter,rotateMap,viewExtent,turnDelta} from '../public/atlas.js'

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

test('driving zoom widens with speed and returns to street level before a turn',()=>{
 for(const speed of [0,12,15,null,NaN])assert.equal(drivingZoom(speed,2000),1)
 assert.equal(drivingZoom(30,NaN),1)
 close(drivingZoom(22,1000),1.375)
 close(drivingZoom(40,2000),1.75)
 close(drivingZoom(30,750),1.75)
 close(drivingZoom(30,525),1.375)
 close(drivingZoom(30,300),1)
 close(drivingZoom(30,0),1)
})

test('guidance starts at street scale across latitudes and map sizes, preserving closer views',()=>{
 for(const latitude of [0,33.68,-60]){
  for(const width of [800,1440,1920]){
   const span=guidanceSpan(.35,latitude,width)
   close(span*111320*Math.cos(latitude*Math.PI/180)/width,.85)
   close(guidanceSpan(.005,latitude,width),.005)
  }
 }
 close(guidanceSpan(.35,0,320),.004)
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

test('fullscreen place names avoid nearby pins, the GPS arrow and map edges',()=>{
 const marker={x:200,y:100,radius:21}
 const right=placeNameBox(marker,100,32,400,200,[])
 assert.ok(right[0]>221)
 const left=placeNameBox(marker,100,32,400,200,[right])
 assert.ok(left[2]<179)
 const above=placeNameBox(marker,100,32,400,200,[left,right])
 assert.ok(above[3]<79)
 assert.equal(placeNameBox(marker,100,32,400,200,[left,right,above,[170,124,230,190]]),undefined)
 assert.ok(placeNameBox({...marker,x:380},100,32,400,200,[])[2]<359)
})

test('Cave Creek Road restaurants keep their markers through a quarter turn',()=>{
 const rows=[[33.679265,-112.030609],[33.678878,-112.031615],[33.678379,-112.031625],[33.677814,-112.031554]]
  .map(([lat,lon])=>({lat,lon}))
 for(let deg=0;deg<=90;deg++){
  const xy=([lat,lon])=>rotateMap(400+(lon-rows[1].lon)*800/.014,400+(rows[1].lat-lat)*800/.014/.832,800,800,deg*Math.PI/180)
  const markers=placeMarkers(rows,xy,800,800,21)
  assert.equal(markers[1].row,rows[1])
  assert.ok(placeNameBox(markers[1],92,32,800,800,markers.map(({x,y})=>[x-21,y-21,x+21,y+21])))
 }
})

test('a place name can slide past a street label and stay on that side',()=>{
 const marker={x:150,y:100,radius:21}
 const reserved=[[0,0,120,200],[120,0,300,72],[120,138,300,200],[205,72,300,82]]
 const box=placeNameBox(marker,90,32,300,200,reserved)
 assert.ok(box&&box[1]>82)
 assert.deepEqual(placeNameBox(marker,90,32,300,200,[]),box)
})

test('Crest Lane cannot label the route line while driving along North 22nd Street',()=>{
 const trip={path:[[400,700],[400,100],[700,100]],covered:.5,steps:[
  {shape:0,names:['North 22nd Street']},{shape:1,names:['East Deer Valley Road']},{shape:2,arrival:true}]}
 for(let degrees=0;degrees<=180;degrees+=5){
  const layout=routeStreetLayout(trip,([x,y])=>rotateMap(x,y,800,800,degrees*Math.PI/180),800,800)
  assert.equal(layout.name,'North 22nd Street')
  assert.ok(layout.anchors.length)
  assert.ok(layout.overlaps(330,380,470,420))
 }
 const layout=routeStreetLayout(trip,p=>p,800,800)
 assert.equal(layout.overlaps(430,380,580,420),false)
 trip.covered=1
 assert.equal(routeStreetLayout(trip,p=>p,800,800).name,'East Deer Valley Road')
 trip.covered=2
 assert.equal(routeStreetLayout(trip,p=>p,800,800).name,undefined)
})

test('the pointer keeps one street name through bends and changes at the turn',()=>{
 const trip={path:[[0,0],[1,3],[3,5],[8,6]],steps:[
  {shape:0,names:['North 22nd Street']},{shape:2,names:['East Deer Valley Road']},{shape:3,arrival:true}]}
 for(const covered of [0,.25,1,1.9,1.999]){
  trip.covered=covered
  assert.equal(currentStreet(trip),'North 22nd Street')
  assert.deepEqual(routeStreetLayout(trip,p=>p,800,800,true).anchors,[])
 }
 assert.equal(currentStreet(trip,2),'East Deer Valley Road')
 assert.equal(currentStreet(trip,3),undefined)
})

test('base roads reflect class, lanes and zoom with readable legacy widths',()=>{
 const width=(level,lanes,kind)=>roadWidth(level,lanes,kind,90000)
 for(let i=1;i<=5;i++)assert.ok(width(i-1)>width(i))
 assert.ok(width(0,1,'ramp')<width(0,3))
 assert.ok(width(2,4)>width(2,2))
 assert.ok(width(5,undefined,'path')<width(5))
 assert.ok(roadWidth(1,2,null,10000)<width(1,2))
 assert.ok(roadWidth(4,null,null,100)>0)
})

test('opacity blends imagery and outdoor layers without fading guidance',()=>{
 const stack=[],seen=[]
 const ctx={canvas:{width:900,height:600},globalAlpha:1,angle:0,
  save(){stack.push([this.globalAlpha,this.angle])},
  restore(){[this.globalAlpha,this.angle]=stack.pop()},
  translate(){},rotate(a){this.angle=a}}
 const project=()=>[100,200]
 const layer={draw(){seen.push([ctx.globalAlpha,ctx.angle])},drawLabels(xy){
  assert.equal(xy,project)
  seen.push(['contours',ctx.globalAlpha,ctx.angle])
 }}
 for(const opacity of [0,.65,1]){
  drawMapLayers(ctx,opacity,.5,layer,layer,project)
  assert.equal(ctx.globalAlpha,1)
  assert.equal(ctx.angle,0)
 }
 assert.deepEqual(seen,[[.65,.5],['contours',.65,0],[.65,0],[1,.5],['contours',1,0],[1,0]])
})

test('speedometer rounds live receiver units and distinguishes missing speed from stopped',()=>{
 assert.equal(speedReading(20,1000,'imperial',1200),'45')
 assert.equal(speedReading(20,1000,'metric',1200),'72')
 assert.equal(speedReading(0,1000,'imperial',1200),'0')
 for(const speed of [undefined,null,NaN,-1])assert.equal(speedReading(speed,1000,'metric',1200),'—')
 assert.equal(speedReading(20,1000,'imperial',6000),'—')
})

test('dial zones follow the posted limit and stay neutral without reliable data',()=>{
 for(const [imperial,limit,margin] of [[true,45,5],[false,80,8]]){
  const dial=v=>speedDial(v,limit,imperial)
  assert.equal(dial(0).angle,-125)
  assert.equal(dial(limit).zone,'green')
  assert.equal(dial(limit+1).zone,'amber')
  assert.equal(dial(limit+margin).zone,'amber')
  assert.equal(dial(limit+margin+1).zone,'red')
  assert.equal(dial(400).angle,125)
  assert.equal(dial(NaN).angle,null)
  assert.equal(speedDial(40,null,imperial).zone,'neutral')
 }
})

test('North Up leaves three quarters ahead on cardinal roads and tracks diagonal travel',()=>{
 const point=[33.7,-112]
 assert.deepEqual(northUpOffset(undefined,.5),[0,0])
 for(const aspect of [.5,1,1.5])for(const span of [.004,.04]){
  for(const [bearing,x,y] of [[0,.5,.75],[90,.25,.5],[180,.5,.25],[270,.75,.5],[45],[210]]){
   const course=bearing*Math.PI/180
   const offset=northUpOffset(course,aspect)
   const [lat,lon]=followCenter(point,span,aspect,0,offset)
   const u=(point[1]-lon)/span,v=(lat-point[0])/(span*aspect*Math.cos(lat*Math.PI/180))
   if(x!=null){close(.5+u,x);close(.5+v,y)}
   close(Math.hypot(u,v),.25)
   close(u*Math.cos(course)+aspect*v*Math.sin(course),0)
   assert.ok(-u*Math.sin(course)+aspect*v*Math.cos(course)>0)
  }
 }
})

test('road styles preserve explicit decks, restricted access and trail detail',async()=>{
 const {roadPaint}=await import('../public/atlas.js')
 assert.equal(roadPaint({bridge:1}).layer,1)
 assert.equal(roadPaint({tunnel:1}).layer,-1)
 assert.equal(roadPaint({bridge:1,layer:3}).layer,3)
 assert.equal(roadPaint({restricted:1,dirt:1}).surface,'private')
 assert.equal(roadPaint({trail:1},'path',true).surface,'trail')
 assert.equal(roadPaint({aisle:1}).surface,'aisle')
})

test('building address matches exclude courtyards and neighbors, deduplicate and sort by number',async()=>{
 const {buildingFootprints,buildingMatches,inBuilding}=await import('../public/atlas.js')
 const square=(x,y)=>[[x,x],[x,y],[y,y],[y,x],[x,x]]
 const [building]=buildingFootprints([['park',[square(0,9)]],['building',[square(0,8),square(2,5),square(10,11)]]])
 const point=(label,v)=>({lat:v,lon:v,label,city:'Phoenix',state:'AZ'})
 assert.deepEqual(building.box,[0,0,11,11])
 assert.equal(inBuilding(building,[3,3]),false)
 assert.equal(inBuilding(building,[9,9]),false)
 assert.equal(inBuilding(building,[10.5,10.5]),true)
 assert.deepEqual(buildingMatches(building,[point('10 Main',6),point('2 Main',1),point('2 MAIN',1),
  point('3 Main',3),point('9 Main',9)]).map(r=>r.label.toLowerCase()),['2 main','10 main'])
 assert.deepEqual(buildingMatches(building,[]),[])
})

import {profileProgress,profileHeight} from '../public/profile.js'

test('elevation pointer follows distance even on unequal segments and a loop',()=>{
 const progress=profileProgress([[0,0],[0,1],[0,1],[0,10],[0,0]])
 close(progress(-1),0)
 close(progress(1),.05)
 close(progress(2.5),.275)
 close(progress(3.5),.75)
 close(progress(4),1)
 close(progress(5),1)
 close(profileProgress([[0,0],[0,0]])(1),0)
})
test('terrain readout interpolates neighboring samples without bridging gaps',()=>{
 const values=[0,100,null,200,160]
 assert.equal(profileHeight(values,0),0)
 assert.equal(profileHeight(values,.125),50)
 assert.equal(profileHeight(values,.25),100)
 for(const f of [.375,.5,.625])assert.equal(profileHeight(values,f),null)
 assert.equal(profileHeight(values,1),160)
})
