import {laneAdvice} from '../direction-languages.js'
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {existsSync} from 'node:fs'
import {join} from 'node:path'
import {area,data,mapsRoot} from '../data-paths.js'
import {maps,plan,motorwayThroughAdvice,routerFailure,dedicatedLeft,valid,bikeOptions,driveOptions,walkingRoute,ascent} from '../regional.js'
import {profile,declination} from '../terrain.js'
import {memoryTier} from '../library.js'
import {collections} from '../collections.js'
import {geocoder} from '../geocode.js'
import {storefrontPoint,storefrontSide} from '../business.js'
import {parsePoint,laneArrows,spokenPlace} from '../public/atlas.js'
const phoenix=[33.4484,-112.074], flagstaff=[35.1983,-111.6513]
const states=area?.states??[]
const hasAZ=states.includes('AZ')
const missingAZ=!hasAZ&&'Arizona map unavailable'
const regional={skip:missingAZ||(!existsSync('runtime/roads/router')&&'Missing runtime/roads/router')}
const shoppingSkip=regional.skip||(!existsSync(join(process.env.FIELD_ARCHIVES||'runtime/archives','Businesses','AZ.sqlite'))&&'Missing Businesses/AZ.sqlite')
test('coordinate range and order',()=>{
 assert.deepEqual(parsePoint('33.4484, -112.074'),phoenix)
 assert.ok(!valid([-112,33])&&!parsePoint('30,')&&!parsePoint('90.01,10'))
})
test('model limits fall with memory pressure',()=>{
 assert.equal(memoryTier(8,1),4)
 assert.equal(memoryTier(8,2),1.5)
 assert.equal(memoryTier(8,4),.5)
})
test('declination outside supported dates is unavailable',()=>{
 assert.equal(declination([phoenix],new Date('2031-01-01')),null)
})
test('southwest terrain and declination',{skip:missingAZ||(!existsSync(join(mapsRoot,'elevation'))&&'Missing elevation data')},()=>{
 const [first,last]=profile([phoenix,flagstaff],1)
 assert.ok(first>270&&first<460&&last>1900&&last<2300)
 const [dec]=declination([phoenix],new Date('2026-12-23'))
 assert.ok(dec>8&&dec<12)
})
test('indexed original PDFs resolve to exact paragraphs',{skip:!existsSync(join(data,'library'))&&'Missing PDF library'},()=>{
 const db=collections()
 const hit=db.search('bowline knot').find(r=>r.page)
 assert.ok(hit)
 assert.ok(existsSync(db.pdf(hit.doc)))
 const section=db.document(hit.doc).body[hit.para]
 const fragment=hit.heading&&hit.body.startsWith(hit.heading+' — ')?hit.body.slice(hit.heading.length+3):hit.body
 assert.ok(section.includes(fragment))
 assert.ok(!db.pdf('../a'))
})
test('regional tile and town lookup',{skip:missingAZ||(!existsSync(join(mapsRoot,area?.nationwide?'AZ/map.sqlite':'map.sqlite'))&&'Missing Arizona map database')},()=>{
 const db=maps()
 assert.equal(db.places('phoenix')[0].name,'Phoenix')
 assert.ok(db.draw({box:[-112.08,33.445,-112.069,33.454]}).roads.length)
})
test('cross state routes reach Utah and New Mexico',{skip:regional.skip||(!states.includes('UT')&&'Utah map unavailable')||(!states.includes('NM')&&'New Mexico map unavailable')},async()=>{
 for(const [end,min,max] of [[[40.76,-111.89],950,1300],[[35.0853,-106.6056],600,850]]){
  const trip=await plan({points:[phoenix,end],mode:'auto'})
  assert.ok(trip.km>min&&trip.km<max)
  assert.ok(Math.max(...trip.snaps)<100)
  assert.ok(trip.steps.length>1&&trip.path.every(valid))
 }
})
test('walk and bicycle trip, invalid profile rejection',regional,async()=>{
 for(const mode of ['pedestrian','bicycle']){
  const t=await plan({points:[phoenix,[33.461,-112.073]],mode})
  assert.ok(t.km>1&&t.km<3)
 }
 await assert.rejects(plan({points:[phoenix,flagstaff],mode:'unknown'}))
})

import {exclusions,intersectsBox} from '../regional.js'
test('rectangles catch segment crossings, boundaries and invalid inputs',()=>{
 const box=[[1,1],[0,0]]
 assert.equal(intersectsBox([.5,-1],[.5,2],box),true)
 assert.equal(intersectsBox([1,-1],[1,2],box),true)
 assert.equal(intersectsBox([2,-1],[2,2],box),false)
 assert.throws(()=>exclusions([[[0,0],[.001,.001]]],[[.0005,.0005]]),/outside/)
 assert.throws(()=>exclusions([box],[]),/perimeter/)
 assert.throws(()=>exclusions([[[0,0],[0,1]]],[]),/rectangle|outline/)
})
test('detour around a drawn area and preserve multiple intermediate stops',regional,async()=>{
 const q={mode:'auto',points:[phoenix,[33.4484,-112.05]]}
 const original=await plan(q)
 const [x,y]=original.path[Math.floor(original.path.length/2)]
 const box=[[x-.0005,y-.0005],[x+.0005,y+.0005]]
 const detour=await plan({...q,boxes:[box]})
 assert.ok(!detour.path.some((p,i)=>i&&intersectsBox(detour.path[i-1],p,box)))
 const points=[phoenix,[33.447,-112.069],[33.448,-112.06],q.points[1]]
 const trip=await plan({points,mode:'auto'})
 assert.equal(trip.snaps.length,4)
 assert.equal(trip.steps.filter(s=>s.arrival).length,3)
})
import {simplifyStroke,checkAreas,hitsArea} from '../public/route.js'
test('freehand shapes simplify and concave areas retain their opening',()=>{
 const circle=Array.from({length:360},(_,i)=>[300+200*Math.sin(i*Math.PI/180),300+200*Math.cos(i*Math.PI/180)])
 const ring=simplifyStroke(circle)
 assert.ok(ring.length>=8&&ring.length<=40)
 const area=[[0,0],[.01,0],[.01,.01],[.005,.005],[0,.01]]
 checkAreas([area])
 assert.ok(hitsArea([.005,.002],[.005,.002],area))
 assert.ok(!hitsArea([.005,.009],[.005,.009],area))
 assert.ok(hitsArea([-.001,.002],[.02,.002],area))
 assert.throws(()=>checkAreas([[[0,0],[.01,.01],[.01,0],[0,.01]]]),/crosses/)
})
test('router excludes a nonrectangular polygon',regional,async()=>{
 const q={mode:'auto',points:[phoenix,[33.4484,-112.05]]}
 const original=await plan(q)
 const [x,y]=original.path[Math.floor(original.path.length/2)]
 const shape=[[x-.0005,y-.0005],[x+.0005,y-.0005],[x,y+.0006]]
 const trip=await plan({...q,boxes:[shape]})
 assert.ok(!trip.path.some((p,i)=>i&&hitsArea(trip.path[i-1],p,shape)))
})

test('bicycle preferences are restricted to the three offered profiles',()=>{
 assert.deepEqual(bikeOptions(),{use_roads:0.7})
 assert.deepEqual(bikeOptions('direct'),bikeOptions())
 assert.deepEqual(bikeOptions('quiet'),{})
 assert.deepEqual(bikeOptions('shortest'),{shortest:true})
 assert.throws(()=>bikeOptions('unknown'))
})

test('highway preferences compose with rough road avoidance',async()=>{
 assert.deepEqual(driveOptions(),{})
 assert.deepEqual(driveOptions('least',true),{use_highways:0,use_tracks:0,exclude_unpaved:true})
 assert.deepEqual(driveOptions('most'),{use_highways:1})
 assert.throws(()=>driveOptions('other'))
 await assert.rejects(plan({points:[phoenix,flagstaff],mode:'pedestrian',walkPreference:'other'}),/walking preference/)
})

test('walk ascent sums uphill sections and never counts missing terrain as flat',async()=>{
 assert.equal(ascent([100,80,105,104,110]),31)
 assert.equal(ascent([3,3,2]),0)
 assert.equal(ascent([3,null,5]),null)
 const trip={legs:[{}]}
 assert.deepEqual(await walkingRoute(trip,{},true,assert.fail,[],()=>null),{gainStatus:'missing'})
})

test('least climb compares each leg, retains exclusions and uses the selected directions and totals',async()=>{
 const segment=(shape,gain,length)=>({shape,gain,summary:{length,time:length*600},maneuvers:[shape]})
 const base=segment('??C?',30,1),flat=segment('??A?A?',10,2)
 const trip={legs:[base,base],summary:{}}
 const req={locations:[1,2,3],exclude_locations:[4],exclude_polygons:[5]}
 const calculate=async(input,final)=>{
  assert.deepEqual(input.locations,final?[2,3]:[1,2])
  assert.deepEqual(input.exclude_locations,[4])
  assert.deepEqual(input.exclude_polygons,[5])
  assert.equal(input.costing_options.pedestrian.use_hills,0)
  assert.equal(input.alternates,2)
  return {stdout:JSON.stringify({trip:{legs:[base]},alternates:[{trip:{legs:[final?{...flat,gain:40}:flat]}}]})}
 }
 const result=await walkingRoute(trip,req,true,calculate,[],s=>s.gain)
 assert.deepEqual(result,{gainMeters:40,gainStatus:'compared'})
 assert.deepEqual(trip.legs,[flat,base])
 assert.deepEqual(trip.summary,{length:3,time:1800})
})

test('offline driving identifies the I-17 exit at its maneuver point',regional,async()=>{
 const trip=await plan({mode:'auto',points:[phoenix,[33.6406,-112.116]]})
 const exit=trip.steps.find(step=>/exit 214A/i.test(step.instruction))
 assert.ok(exit?.ramp)
 assert.ok(trip.steps.some(step=>step.type===23&&/Keep right to take exit 214A/i.test(step.instruction)))
 assert.equal(exit.lane?.text,"Use the right lane.")
 assert.ok(trip.through.length)
 assert.deepEqual(exit.point,trip.path[exit.shape])
 assert.ok(trip.steps.some(step=>/Turn (left|right) onto/.test(step.instruction)&&!step.ramp))
})

test('show every lane in order, including both arrows for a shared lane',()=>{
 const markings=[['left'],['straight'],['straight'],['right']]
 const advice=laneAdvice(markings.map((indications,i)=>({indications,active:i===3,valid:i===3})))
 assert.deepEqual(advice.directions,markings)
 assert.deepEqual(advice.active,[false,false,false,true])
 assert.ok(advice.directions.every(laneArrows))
 assert.notEqual(laneArrows(['left']),laneArrows(['right']))
 assert.equal(laneArrows(['straight','right']).match(/<path /g).length,2)
 assert.equal(laneArrows(['none']),'')
})
test('eastbound Deer Valley to southbound Cave Creek preserves the shared through lane',regional,async()=>{
 const trip=await plan({mode:'auto',points:[[33.68759,-112.038],[33.678,-112.0312]]})
 const turn=trip.steps.find(step=>/turn right onto north cave creek/i.test(step.instruction))
 assert.deepEqual(turn?.lane?.directions,[['left'],['left'],['straight'],['straight','right'],['right']])
 assert.deepEqual(turn.lane.active,[false,false,false,true,true])
})

test('a close second turn breaks ties only inside the recommended turn lanes',()=>{
 const lanes=['left','straight','straight','right','right'].map((valid_indication,i)=>({
  valid_indication,valid:i>=3,active:i>=3
 }))
 const choose=(type,length=.08,time=7)=>laneAdvice(lanes,'en',{type:10,length,time},{type})
 assert.deepEqual(choose(15).active,[false,false,false,true,false])
 assert.equal(choose(15).text,'Use the second lane from the right.')
 assert.equal(choose(23).text,'Use the right lane.')
 for(const result of [choose(15,.3),choose(15,.12,21),choose(4)])assert.equal(result.text,'Stay in the right 2 lanes.')
 lanes[4].active=false
 assert.deepEqual(choose(10).active,[false,false,false,true,false])
})
test('lane guidance requires unambiguous mapped lanes, including middle groups',()=>{
 const advice=(pattern,lang)=>laneAdvice([...pattern].map(c=>({active:c==='1',valid:c==='1'})),lang)?.text
 assert.equal(advice('01110'),'Stay in the middle 3 lanes.')
 assert.equal(advice('0011'),'Stay in the right 2 lanes.')
 assert.equal(advice('100','nl'),'Neem de linkerrijstrook.')
 for(const pattern of ['101','0100','000','111','1'])assert.equal(advice(pattern),undefined)
})

test('Cave Creek shopping route uses the Albertsons entrance and keeps the roadside destination side',regional,async()=>{
 const trip=await plan({mode:'auto',points:[[33.6601,-112.031],[33.653481,-112.02964],[33.646,-112.031]]})
 const [stop,end]=trip.steps.filter(s=>s.arrival)
 assert.equal(stop.approach,'Enter the parking lot for your stop on your left.')
 assert.ok(stop.parking.shape<stop.shape&&stop.parking.exitShape>stop.shape)
 assert.equal(end.approach,'Your destination is on your right.')
})

test('spoken stops omit coordinate and GPS placeholders',()=>{
 for(const name of ['GPS pin · 33, -112','My Location','Return to start','33.456, -112.123'])assert.equal(spokenPlace(name),undefined)
 assert.equal(spokenPlace('Trailhead · Arizona').name,'Trailhead')
 assert.equal(spokenPlace('Costco · 2450 E Beardsley Rd','Costco').name,'Costco')
})
test('address stops use the street or a trip nickname without losing business matching data',()=>{
 const address='501 W Deer Valley Rd, Phoenix, AZ 85027'
 const label=address+' · Estimated street location'
 assert.equal(spokenPlace(label).name,'501 W Deer Valley Rd')
 assert.equal(spokenPlace('Phoenix, AZ',undefined,address).name,'501 W Deer Valley Rd')
 assert.equal(spokenPlace(label,undefined,address,'Emissions station').name,'Emissions station')
 assert.deepEqual(spokenPlace(label,'ADEQ',address,'Car test'),{name:'Car test',address,storeName:'ADEQ'})
 assert.equal(spokenPlace(label,'Smith, Jones & Co.',address).name,'Smith, Jones & Co.')
 assert.equal(spokenPlace('33.68374, -112.08037'),undefined)
})

test('named shopping stops keep their pins and use verified storefront sides', {
 skip:shoppingSkip
},async()=>{
 const geo=geocoder()
 try{
  const points=[[33.679,-112.031],[33.669586,-112.02971],[33.653481,-112.02964]]
  const places=[null,{name:'Costco',address:'2450 E Beardsley Rd, Phoenix'},{name:'Albertsons'}]
  const trip=await plan({mode:'auto',points,places,resolveSide:(path,p)=>storefrontSide(path,p,geo)})
  const [costco,albertsons]=trip.steps.filter(s=>s.arrival)
  assert.equal(costco.approach,'Costco is on your left.')
  assert.equal(costco.reached,'You have arrived at Costco.')
  assert.ok(trip.snaps[1]<10)
  assert.equal(albertsons.approach,'Enter the Albertsons parking lot on your left.')
  assert.equal(albertsons.reached,'You have arrived at Albertsons.')
 }finally{geo.close?.()}
})

test('only a valid dedicated left lane exempts a parking entrance from comparison',()=>{
 assert.equal(dedicatedLeft(undefined),false)
 assert.equal(dedicatedLeft([{valid:true,indications:['straight','left']}]),false)
 assert.equal(dedicatedLeft([{valid:false,indications:['left']}]),false)
 assert.equal(dedicatedLeft([{valid:true,indications:['left']}]),true)
})
test('prefer Union Hills into Albertsons and a right exit onto Cave Creek',regional,async()=>{
 const points=[[33.669586,-112.02971],[33.653481,-112.02964],[33.640339,-112.07873]]
 const trip=await plan({mode:'auto',points,preferEasyParking:true})
 const stop=trip.steps.find(s=>s.arrival)
 assert.equal(stop.parking.side,'right')
 assert.ok(trip.steps.some(s=>s.instruction.includes('Turn left onto East Union Hills Drive')&&s.shape<stop.parking.shape))
 assert.ok(trip.steps.some(s=>s.type===9&&s.instruction.includes('North Cave Creek Road')&&s.shape===stop.parking.exitShape))
 assert.deepEqual(trip.snaps,[2,9,3])
 assert.ok(trip.seconds>570&&trip.seconds<620)
})

test('WinCo on Bell Road uses a mapped parking exit instead of a median U-turn',{
 skip:shoppingSkip
},async()=>{
 const geo=geocoder(),pin=[33.640339,-112.07873],place={name:'WinCo',address:'330 W Bell Rd, Phoenix'}
 try{
  const resolveStore=(p,row)=>storefrontPoint(p,row,geo)
  assert.equal(resolveStore(pin,{...place,address:'331 W Bell Rd'}),undefined)
  const options={mode:'auto',points:[[33.653481,-112.02964],pin,[33.681,-112.035]],places:[null,place,null],resolveStore}
  const original=await plan(options)
  assert.ok(original.steps.some(s=>[12,13].includes(s.type)))
  const trip=await plan({...options,preferEasyParking:true})
  const stop=trip.steps.find(s=>s.arrival)
  assert.deepEqual(trip.parkingPins[1],trip.matchedStops[1])
  assert.deepEqual(pin,[33.640339,-112.07873])
  assert.ok(trip.steps.some(s=>s.shape===stop.parking.exitShape&&s.type===10&&s.instruction.includes('North 3rd Avenue')))
  assert.ok(!trip.steps.some(s=>[12,13].includes(s.type)))
 }finally{geo.close?.()}
})

test('a failed router launch is distinct from a disconnected road network',()=>{
 const stderr='dyld[42]: Symbol not found: __ZNSt3__13pmr19new_delete_resourceEv\nExpected in: /usr/lib/libc++.1.dylib'
 assert.match(routerFailure({signal:'SIGABRT',stderr}),/required library/)
 assert.match(routerFailure({stderr:'dyld: Library not loaded: @rpath/libc++.1.dylib'}),/required library/)
 for(const code of [0xc000007b,0xc0000135,0xc0000138,0xc0000139]){
  assert.match(routerFailure({code}),/required library/)
  assert.match(routerFailure({code:code|0}),/required library/)
 }
 assert.match(routerFailure({code:'EACCES'}),/permissions/)
 assert.match(routerFailure({signal:'SIGILL'}),/unexpectedly/)
 assert.match(routerFailure({signal:'SIGTERM',killed:true}),/timed out/)
 assert.match(routerFailure({code:1,stdout:'{"error_code":442}'}),/No connected route/)
})

test('North 22nd Street stops at Rose Garden Lane, but the cross street does not',regional,async()=>{
 const north=[33.67726,-112.035411],east=[33.676823,-112.0344]
 const box=[-112.04,33.67,-112.03,33.68]
 const southbound=await plan({mode:'auto',points:[north,east]})
 const turn=southbound.steps[1].shape
 assert.deepEqual(southbound.stopSigns(box),[turn])
 assert.deepEqual(southbound.stopsBetween(0,turn),[turn])
 assert.deepEqual(southbound.stopSigns([0,0,1,1]),[])
 const westbound=await plan({mode:'auto',points:[east,north]})
 assert.deepEqual(westbound.stopSigns(box),[])
})

test('recommended lane shows the routed U-turn even when lane paint says left or right',()=>{
 for(const [type,side,symbol] of [[13,'left','uturn'],[12,'right','uturn right']]){
  const lanes=[{active:true,valid:true,indications:[side]},{active:false,valid:false,indications:['straight']}]
  if(type===12)lanes.reverse()
  const advice=laneAdvice(lanes,'en',{type})
  assert.deepEqual(advice.directions[advice.active.indexOf(true)],[symbol])
  assert.deepEqual(advice.directions[advice.active.indexOf(false)],['straight'])
  assert.ok(laneArrows([symbol]))
  assert.notEqual(laneArrows([symbol]),laneArrows([side]))
 }
})

test('westbound Deer Valley approach to the emissions station calls out the median U-turn',regional,async()=>{
 const trip=await plan({mode:'auto',points:[[33.68759,-112.038],[33.68374053,-112.08036745]],
  places:[null,spokenPlace('501 W Deer Valley Rd, Phoenix, AZ',undefined,undefined,'Emissions station')]})
 assert.equal(trip.steps.at(-1).reached,'You have arrived at Emissions station.')
 const turn=trip.steps.find(s=>s.type===13)
 assert.match(turn.instruction,/U-turn onto West Deer Valley Road/)
 assert.deepEqual(turn.lane.directions[0],['uturn'])
})

test('Loop 101 parallel left split produces no through lane arrow or spoken lane change',()=>{
 const lanes=[{indications:['slight left'],active:false,valid:false},
  ...Array.from({length:3},()=>({indications:['straight'],valid_indication:'straight',active:true,valid:true}))]
 const split={classes:['motorway'],entry:[true,true,false],out:1,in:2,bearings:[70,78,258],lanes}
 assert.equal(motorwayThroughAdvice(split,'en'),undefined)
 assert.equal(motorwayThroughAdvice({...split,bearings:[356,4,184]},'en'),undefined)
 assert.equal(motorwayThroughAdvice({...split,bearings:[40,78,258]},'en').text,'Stay in the right 3 lanes.')
 const right={...split,lanes:[...lanes.slice(1),{indications:['slight right'],active:false,valid:false}],bearings:[86,78,258]}
 assert.equal(motorwayThroughAdvice(right,'en').text,'Stay in the left 3 lanes.')
 const exit=laneAdvice(lanes.map((l,i)=>({...l,active:i===0,valid:i===0})), 'en',{type:21})
 assert.equal(exit.text,'Use the left lane.')
 assert.deepEqual(exit.directions[0],['slight left'])
})

test('southbound Cave Creek takes the Beardsley left before the Costco ATM, then rejoins Loop 101',regional,async()=>{
 const points=[[33.676953,-112.03115],[33.670891,-112.028633],[33.658262,-111.963608]]
 const trip=await plan({mode:'auto',points,places:[null,{name:'ATM Costco'},null]})
 const stop=trip.steps.find(s=>s.arrival)
 const left=trip.steps.find(s=>s.instruction.includes('East Beardsley Road'))
 assert.equal(left.type,15)
 assert.ok(left.shape<stop.parking.shape)
 assert.equal(stop.parking.side,'left')
 assert.ok(!trip.steps.some(s=>s.shape<stop.shape&&[12,13].includes(s.type)))
 assert.ok(!left.lane.directions.flat().includes('uturn'))
 assert.ok(trip.steps.some(s=>s.shape>stop.shape&&s.instruction.includes('AZ 101 Loop East')))
})
