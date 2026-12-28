import {formats,parseCoordinates} from './coordinates.js'
import {mountMorseListener} from './morse-listener.js'
import {units,convert,fmt,point,bearing,elevation,ohm,spell,duration,morseTiming,morseLocation} from './field-math.js'
import {livePoint} from './sky.js'
import {Observer,SearchRiseSet,Equator,Horizon} from './astronomy.js'

export function daylight(p,date,now=new Date(),remainingFirst=false){
 const start=new Date(date+'T00:00:00'),end=new Date(start)
 end.setDate(end.getDate()+1)
 const observer=new Observer(...p,0)
 const event=sign=>{
  const t=SearchRiseSet('Sun',observer,sign,start,1.1)?.date
  return t&&t<end?t:null
 }
 const rise=event(1),set=event(-1)
 const clock=t=>t?t.toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'}):'None'
 const eq=Equator('Sun',start,observer,true,true)
 let lit=rise||set?!!set&&(!rise||set<rise):Horizon(start,observer,eq.ra,eq.dec).altitude>-.833
 let total=0,left=0,prev=start
 for(const t of [rise,set,end].filter(Boolean).sort((a,b)=>a-b)){
  if(lit){total+=t-prev;left+=Math.max(0,t-Math.max(prev,now))}
  lit=!lit;prev=t
 }
 const summary='Sunrise '+clock(rise)+' · Sunset '+clock(set)+'\nDaylight '+duration(total/1000)
 if(remainingFirst)return duration(left/1000)+' remaining today\n'+summary
 return summary+(now>=start&&now<end?' · Remaining '+duration(left/1000):'')
}

const positive=(label,value)=>({label,value}),percent=(label,value)=>({label,value,max:100})
const choice=(label,options)=>({label,options})
const location=label=>({label,type:'text',placeholder:'34.05, -118.25',gps:true})
const message={label:'Message',type:'text',placeholder:'A–Z, 0–9 or Morse code'}
const distance={label:'Distance',route:true}
const length=choice('Unit',['m','ft'])
const travel=choice('Units',['km · L/100 km','mi · US mpg','mi · Imperial mpg'])
const fuel=positive('Consumption (L/100 km or mpg)')
const dimensions=[positive('Length'),positive('Width')]
const today=()=>{const d=new Date();return new Date(+d-d.getTimezoneOffset()*60000).toISOString().slice(0,10)}
const tripUnits=choice('Units',['km · km/h','mi · mph'])
const shape=choice('Shape',['Rectangle','Triangle','Ellipse'])
const factor={'Rectangle':1,'Triangle':.5,'Ellipse':Math.PI/4}
export const catalog=[
 ['Translate','#047e84','M2 5h12M8 2v3M4 9l7 7M12 5Q10 14 2 18M12 22l5-14 5 14m-8-5h6',[
  ['Translate','Text, speech and photos']
 ]],
 ['General','#5664ce','M12 2a10 10 0 1 0 .01 0M12 6v6l4 2',[
  ['Unit converter','Length, volume, temperature and more'],
  ['Stopwatch','Measure elapsed time'],
  ['Countdown timer','Set a duration']
 ]],
 ['Navigation','#0077bb','M12 2a10 10 0 1 0 .01 0M17 7l-3 7-7 3 3-7zM10 10l4 4',[
  ['Coordinate converter','Enter latitude and longitude (DD, DDM or DMS), UTM with N/S hemisphere, MGRS or USNG.'],
  ['Bearing & distance','Straight line and initial true bearing.',[location('From'),location('To')],(a,b)=>bearing(point(a),point(b))],
  ['Pace calculator','Enter elapsed time in minutes, including fractions.',[distance,choice('Distance unit',['km','mi']),positive('Minutes')],(d,u,m)=>duration(m*60/d)+' per '+u+' · '+fmt(d*60/m)+' '+u+'/h']
 ]],
 ['Travel','#b75a20','M3 17V11l3-6h12l3 6v6H3zm0-6h18M5 17v3m14-3v3M6 14h2m8 0h2',[
  ['Fuel range','Use the fuel available after any reserve.',[travel,positive('Fuel available (L or gal)'),fuel],(u,f,c)=>fmt(u.startsWith('km')?100*f/c:f*c)+' '+u.slice(0,2)],
  ['Fuel needed','Estimate fuel needed for a trip.',[travel,distance,fuel],(u,d,c)=>u.startsWith('km')?fmt(d*c/100)+' L':fmt(d/c)+' '+u.split(' · ')[1].replace('mpg','gal')],
  ['Fuel consumption','Calculate average consumption from a measured trip.',[travel,distance,positive('Fuel used (L or gal)')],(u,d,f)=>u.startsWith('km')?fmt(f*100/d)+' L/100 km':fmt(d/f)+' '+u.split(' · ')[1]],
  ['Arrival time','Average speed includes stops. Times use your device time zone.',[tripUnits,distance,positive('Average speed'),{label:'Departure',type:'datetime-local',optional:true}],(u,d,s,t,now=new Date())=>{
   const ms=d/s*3600000
   return new Date(+(t?new Date(t):now)+ms).toLocaleString()+' · '+duration(ms/1000)
  }]
 ]],
 ['Outdoors','#278352','M1 20l8-15 4 7 3-5 7 13zM6 11l3 2 3-2M13 12l4 8',[
  ['Sunrise & sunset','Includes daylight remaining today. Device time zone, level horizon.',[location('Latitude, longitude'),{label:'Date',type:'date',value:today}],(s,date)=>daylight(point(s),date)],
  ['Daylight remaining','Today in your device time zone, assuming a level horizon.',[location('Latitude, longitude')],s=>daylight(point(s),today(),new Date(),true)],
  ['Elevation gain','Enter successive elevations separated by commas. Route terrain is a coarse estimate.',[{label:'Elevations',type:'text',terrain:true,placeholder:'50, 120, 85, 100'},length],(s,u)=>{
   const {up,down}=elevation(s.split(',').map(v=>v.trim()?Number(v):NaN))
   return fmt(up)+' '+u+' gain · '+fmt(down)+' '+u+' descent'
  }]
 ]],
 ['Electrical','#b2760b','M14 2L4 14h7l-1 8 10-13h-7z',[
  ['Ohm’s law','DC resistive load. Choose two known values.',[choice('Known values',['VI','VR','IR','VW','RW','IW']),positive('First value'),positive('Second value')],(pair,a,b)=>ohm(pair,a,b).map((v,i)=>fmt(v)+' '+['V','A','Ω','W'][i]).join(' · ')],
  ['Battery runtime','Estimated time at a constant load. Capacity in Wh equals volts × amp-hours.',[positive('Capacity (Wh)'),positive('Load (W)'),percent('Usable capacity (%)',100),percent('Efficiency (%)',90)],(c,w,u,e)=>fmt(c*u*e/10000/w)+' hours'],
  ['Solar charging','Estimate using equivalent peak sun hours per day. Assumes no other loads.',[positive('Energy needed (Wh)'),positive('Panel (W)'),percent('Efficiency (%)',80),{label:'Peak sun hours/day',value:5,max:24}],(c,w,e,h)=>fmt(c*100/w/e)+' peak sun hours · '+fmt(c*100/w/e/h)+(c*100/w/e/h===1?' day':' days')]
 ]],
 ['Construction','#94613d','M2 21V3l18 18zM6 17v-4l4 4zM7 4l13 13M10 7l2-2m2 6 2-2',[
  ['Area','Use perpendicular dimensions. For an ellipse enter both full diameters.',[shape,...dimensions,length],(s,a,b,u)=>fmt(factor[s]*a*b)+' '+u+'²'],
  ['Volume','Rectangular box or elliptical cylinder. Use equal diameters for a round cylinder.',[choice('Base',['Rectangle','Ellipse']),...dimensions,positive('Height'),length],(s,a,b,c,u)=>fmt(factor[s]*a*b*c)+' '+u+'³'],
  ['Roof pitch','Measure rise and horizontal run in the same units.',[positive('Rise'),positive('Run')],(a,b)=>fmt(12*a/b)+' in 12 · '+fmt(Math.atan(a/b)*180/Math.PI)+'° · '+fmt(a*100/b)+'%'],
  ['Material estimates','Use matching units of coverage, such as square feet per tile or liters per bag.',[positive('Total needed'),positive('Coverage per item'),{label:'Extra (%)',value:10,min:0}],(n,size,w)=>Math.ceil(n*(1+w/100)/size)+' items']
 ]],
 ['Communications','#8754bc','M12 12a1 1 0 1 0 0-2 1 1 0 0 0 0 2zm0 0-4 10m4-10 4 10M8 6q-5 5 0 10m8-10q5 5 0 10M5 3q-8 8 0 16M19 3q8 8 0 16',[
  ['Morse code','Encode, decode and play. Use spaces between letters and a slash (/) between words. Unknown symbols appear as ?.',[choice('Mode',['Encode','Decode']),message],(m,t)=>spell(t,m)],
  ['Phonetic alphabet','NATO spelling alphabet. Type a call sign or edit the example.',[{...message,value:'ABCDEFGHIJKLMNOPQRSTUVWXYZ'}],s=>spell(s)],
  ['Radio frequencies','US broadcast references for listening. Reception depends on location and equipment.',[],()=> 'NOAA Weather Radio · MHz\n162.400 · 162.425 · 162.450 · 162.475 · 162.500 · 162.525 · 162.550\n\nNIST WWV time signals · MHz\n2.5 · 5 · 10 · 15 · 20']
 ]]
]

function add(parent,tag,text='',cls=''){
 const el=document.createElement(tag)
 el.textContent=text
 el.className=cls
 parent.append(el)
 return el
}
function button(parent,text,action,cls){
 const b=add(parent,'button',text,cls)
 b.onclick=action
 return b
}
function input(parent,field){
 const label=add(parent,'label')
 add(label,'span',field.label)
 const el=add(label,field.options?'select':'input')
 if(field.options)for(const item of field.options)el.add(new Option(item,item))
 else{
  el.type=field.type||'number'
  el.step='any'
  el.placeholder=field.placeholder||''
  el.value=typeof field.value==='function'?field.value():field.value??''
 }
 return el
}
function converter(panel){
 const grid=add(panel,'div','','ftGrid')
 const group=input(grid,choice('Measurement',Object.keys(units))),value=input(grid,{label:'Amount',value:1})
 const from=input(grid,choice('From',[])),to=input(grid,choice('To',[]))
 const out=add(panel,'output')
 function update(){
  out.textContent=value.value?fmt(convert(+value.value,from.value,to.value))+' '+to.value:'Enter an amount.'
 }
 function populate(){
  for(const select of [from,to]){
   select.replaceChildren()
   for(const u of Object.keys(units[group.value]))select.add(new Option(u,u))
  }
  to.selectedIndex=1
 }
 button(panel,'Swap units',()=>{[from.value,to.value]=[to.value,from.value];update()})
 grid.oninput=e=>{if(e.target===group)populate();update()}
 populate();update()
 return data=>{
  group.value=data.group;populate()
  value.value=data.value;from.value=data.from;to.value=data.to;update()
 }
}

function calculator(panel,[name,,fields,compute],context){
 const grid=add(panel,'div','','ftGrid')
 const inputs=fields.map(field=>input(grid,field))
 if(context.imperial())fields.forEach((field,i)=>{
  if([travel,tripUnits,length].includes(field)||field.label==='Distance unit')inputs[i].selectedIndex=1
 })
 const actions=add(panel,'div','','trActions')
 const out=add(panel,'output')
 const morse=name==='Morse code'
 if(morse){
  grid.classList.add('ftMorse')
  inputs[1].dataset.initialFocus=''
  inputs[1].spellcheck=false
 }
 const symbols={V:'Voltage (V)',I:'Current (A)',R:'Resistance (Ω)',W:'Power (W)'}
 function update(){
  if(morse){
   const [mode,field]=inputs
   field.placeholder=mode.value==='Encode'?'Enter message, e.g. SOS':'Enter Morse code, e.g. ... --- ...'
   if(!field.value.trim()){out.textContent='';return}
  }
  const unit=inputs.find(el=>el.tagName==='SELECT'&&/^(mi|km)\b/.test(el.value))?.value
  if(unit)fields.forEach((field,i)=>{
   const label=inputs[i].previousElementSibling
   if(field.route)label.textContent='Distance ('+unit.slice(0,2)+')'
   if(field===fuel)label.textContent='Consumption ('+unit.split(' · ')[1]+')'
   if(field.label==='Average speed')label.textContent='Average speed ('+unit.split(' · ')[1]+')'
   if(field.label.includes('L or gal'))label.textContent=field.label.replace('L or gal',unit.startsWith('km')?'L':unit.split(' · ')[1].replace('mpg','gal'))
  })
  if(name==='Ohm’s law')for(let i=1;i<=2;i++)inputs[i].previousElementSibling.textContent=symbols[inputs[0].value[i-1]]
  try{
   const args=inputs.map((el,i)=>{
    const v=el.value.trim(),field=fields[i]
    if(!v&&!field.optional)throw Error('Enter '+el.previousElementSibling.textContent.toLowerCase()+'.')
    if(el.type!=='number')return v
    if((field.min===0?+v<0:+v<=0)||+v>field.max)throw Error('Check '+field.label.toLowerCase()+(field.max?' (maximum '+field.max+')':'')+'.')
    return +v
   })
   const answer=compute(...args)
   if(/Infinity|NaN|Invalid Date/.test(answer))throw Error('Check the range of your inputs.')
   out.textContent=answer
   out.classList.remove('ftHint')
  }catch(e){out.textContent=e.message;out.classList.add('ftHint')}
 }
 fields.forEach((field,i)=>{
  if(field.gps)button(inputs[i].parentNode,'Use GPS',()=>{
   const p=livePoint(context.gps())
   if(!p){out.textContent='No live GPS fix. Enter coordinates or check Routes.';return}
   inputs[i].value=p.join(', ');update()
  })
  if(field.route||field.terrain)button(actions,'Use planned route',()=>{
   const trip=context.route()
   if(field.terrain){
    if(!trip?.terrain?.length||!trip.terrain.every(Number.isFinite)){out.textContent='Plan a route with continuous terrain coverage first.';return}
    inputs[i].value=trip.terrain.map(m=>fmt(inputs[1].value==='ft'?m/.3048:m)).join(', ')
   }else{
    if(!trip?.km||trip.direct){out.textContent='Plan a road, bike or walking route in Routes first.';return}
    const miles=inputs.some(el=>el.tagName==='SELECT'&&el.value.startsWith('mi'))
    inputs[i].value=fmt(trip.km/(miles?1.609344:1))
   }
   update()
  })
 })
 const openMorse=morse&&morsePlayer(panel,inputs,actions,context)
 grid.oninput=update
 update()
 if(['Sunrise & sunset','Daylight remaining','Arrival time'].includes(name))setInterval(()=>{if(!panel.hidden)update()},15000)
 return openMorse||update
}

function timer(panel,countdown,badge){
 const grid=add(panel,'div','','ftGrid')
 const fields=countdown?['Hours','Minutes','Seconds'].map((label,i)=>input(grid,{label,value:i===1?5:0})):[]
 const out=add(panel,'output','','ftClock')
 const status=add(panel,'p')
 status.role='status'
 let interval,start,elapsed=0,limit=0
 function pause(){
  if(interval)elapsed+=Date.now()-start
  clearInterval(interval);interval=null
  run.textContent='Resume'
 }
 function tick(){
  const ms=elapsed+(interval?Date.now()-start:0)
  const remaining=countdown?Math.max(0,limit-ms):ms
  out.textContent=duration((countdown?Math.ceil:Math.floor)(remaining/1000))+(countdown?'':'.'+Math.floor(remaining%1000/100))
  badge.textContent=interval?' · '+out.textContent:''
  if(countdown&&interval&&remaining===0){
   pause();run.disabled=true;status.textContent='Time’s up!'
   badge.textContent=' · Done'
   document.getElementById('ftAlert').hidden=false
  }
 }
 const run=button(panel,'Start',()=>{
  if(interval){pause();tick();return}
  if(countdown){
   const values=fields.map(el=>+el.value)
   limit=(values[0]*3600+values[1]*60+values[2])*1000
   if(!Number.isSafeInteger(limit)||limit<=0||values.some((v,i)=>!Number.isInteger(v)||v<0||(i&&v>59))){
    status.textContent='Set a positive duration. Minutes and seconds must be 0–59.';return
   }
   fields.forEach(el=>el.disabled=true)
  }
  status.textContent='';start=Date.now();run.textContent='Pause'
  interval=setInterval(tick,countdown?200:75);tick()
 },'primary')
 button(panel,'Reset',()=>{
  pause();elapsed=0;limit=0;run.disabled=false;run.textContent='Start';status.textContent=''
  fields.forEach(el=>el.disabled=false)
  if(countdown)document.getElementById('ftAlert').hidden=true
  tick()
 })
 tick()
}

export function toolRequest(q){
 const match=q.trim().match(/^open (?:the )?(.+?)\.?$/i)
 if(!match)return
 const normalize=s=>s.toLowerCase().replace(/’/g,"'").replace('&','and')
 return catalog.flatMap(group=>group[3]).find(([name])=>normalize(name)===normalize(match[1]))?.[0]
}

export function mountFieldTools(context){
 const $=id=>document.getElementById(id)
 const home=$('ftHome'),grid=$('ftCards'),filter=$('ftFilter'),back=$('ftBack')
 const panels=new Map(),links=new Map()
 function show(name,data){
  const item=links.get(name)
  if(item&&!panels.has(name)){
   const panel=name==='Translate'?$('ftTranslate'):add($('tools'),'article','','ftPanel')
   let refresh
   if(name!=='Translate'){
    add(panel,'h1',name)
    add(panel,'p',item.tool[1])
    if(name==='Unit converter')refresh=converter(panel)
    else if(name==='Coordinate converter')refresh=coordinateConverter(panel,context,show)
    else if(name==='Stopwatch'||name==='Countdown timer')timer(panel,name==='Countdown timer',add(item.link,'span'))
    else refresh=calculator(panel,item.tool,context)
   }
   panels.set(name,{panel,refresh})
  }
  for(const [key,{panel}] of panels)panel.hidden=key!==name
  home.hidden=!!item;back.hidden=!item
  if(!item){filter.value='';filter.oninput()}
  if(item){
   if(data||name!=='Unit converter')panels.get(name).refresh?.(data)
   const target=panels.get(name).panel.querySelector('[data-initial-focus]')||back
   target.focus()
  }
  window.scrollTo(0,0)
 }
 for(const [category,color,path,tools] of catalog){
  const card=add(grid,'article')
  const icon=add(card,'div','','ftIcon')
  icon.style.setProperty('--accent',color)
  icon.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.7"><path d="'+path+'"/></svg>'
  const body=add(card,'div')
  add(body,'h2',category)
  for(const tool of tools){
   const link=button(body,tool[0]==='Translate'?'Text, speech & photos':tool[0]==='Morse code'?'Morse code · Encode & decode':tool[0],()=>show(tool[0]))
   links.set(tool[0],{tool,link,card,category})
  }
  if(tools.length===1){card.className='ftSingle';card.onclick=e=>{if(!e.target.closest('button'))show(category)}}
 }
 filter.oninput=()=>{
  const term=filter.value.trim().toLowerCase()
  for(const {tool,category,link} of links.values())link.hidden=![category,...tool.slice(0,2)].join(' ').toLowerCase().includes(term)
  for(const card of grid.children)card.hidden=!card.querySelector('button:not([hidden])')
  $('ftEmpty').hidden=!!grid.querySelector('article:not([hidden])')
 }
 back.onclick=()=>{
  const previous=[...panels].find(([,v])=>!v.panel.hidden)
  show()
  links.get(previous?.[0])?.link.focus({preventScroll:true})
 }
 $('ftAlert').onclick=()=>{context.tab('tools');show('Countdown timer');$('ftAlert').hidden=true}
 return show
}

function morsePlayer(panel,inputs,actions,context){
 const [mode,field]=inputs
 const locations=add(panel,'div','','ftLocations')
 actions.before(locations)
 function insertText(text){
  const {value,selectionStart:a,selectionEnd:b}=field
  const before=a&&/\S/.test(value[a-1])?' ':''
  const after=b<value.length&&/\S/.test(value[b])?' ':''
  field.setRangeText(before+text+after,a,b,'end')
  field.focus()
  field.dispatchEvent(new Event('input',{bubbles:true}))
 }
 function source(label,read){
  const insert=button(locations,label,()=>{
   const text=morseLocation(read())
   if(!text){refresh();return}
   insertText(text)
  })
  const caption=add(insert,'small')
  function refresh(){
   const text=morseLocation(read())
   insert.disabled=!text
   const preview=text||'Unavailable'
   if(caption.textContent!==preview)caption.textContent=preview
  }
  return refresh
 }
 const gps=source('Insert live GPS',()=>livePoint(context.gps()))
 const map=source('Insert map center',context.mapCenter)
 function refreshLocations(){
  locations.hidden=mode.value!=='Encode'
  if(!locations.hidden){gps();map()}
 }
 const drafts={Encode:'',Decode:''}
 field.addEventListener('input',()=>{drafts[mode.value]=field.value})
 mode.addEventListener('input',()=>{
  field.value=drafts[mode.value]
  refreshLocations()
 })
 refreshLocations()
 const speed=input(actions,choice('Playback (WPM)',[12,5,8,15,20,25]))
 const status=add(panel,'small')
 status.role='status'
 const label=add(actions,'label','','ftRepeat')
 const repeat=add(label,'input')
 repeat.type='checkbox'
 label.append('Repeat until stopped')
 let audio,tone,started=false
 function stop(){
  if(tone){tone.onended=null;if(started)tone.stop();tone.disconnect();tone=null}
  play.textContent='▶ Play'
  status.textContent=''
 }
 const play=button(actions,'▶ Play',()=>tone?stop():playMessage(false),'primary')
 async function playMessage(replaying){
  try{
   const [mode,text]=inputs.map(el=>el.value.trim())
   const code=mode==='Encode'?spell(text,mode):text
   const tones=morseTiming(code)
   if(tones.length>2000)throw Error('Use a shorter message for playback.')
   audio??=new AudioContext()
   started=false
   const osc=tone=audio.createOscillator()
   play.textContent='■ Stop'
   await audio.resume()
   if(tone!==osc)return
   const gain=audio.createGain(),unit=1.2/Number(speed.value),start=audio.currentTime+(replaying?7*unit:.04)
   osc.frequency.value=650
   osc.connect(gain).connect(audio.destination)
   gain.gain.setValueAtTime(0,start)
   for(const [a,b] of tones){
    const on=start+a*unit,off=start+b*unit
    gain.gain.setValueAtTime(0,on)
    gain.gain.linearRampToValueAtTime(.16,on+.005)
    gain.gain.setValueAtTime(.16,off-.005)
    gain.gain.linearRampToValueAtTime(0,off)
   }
   osc.onended=()=>{
    if(tone!==osc)return
    tone=null
    if(repeat.checked&&!panel.hidden&&!tools.hidden)playMessage(true)
    else play.textContent='▶ Play'
   }
   osc.start(start)
   started=true
   osc.stop(start+tones.at(-1)[1]*unit)
  }catch(e){tone=null;play.textContent='▶ Play';status.textContent=e.message}
 }
 function reset(){
  stop()
  play.disabled=!inputs[1].value.trim()
 }
 reset()
 for(const el of [...inputs,speed])el.addEventListener('input',reset)
 const endListening=mountMorseListener({panel,mode,field,speed,play,stopPlayback:stop})
 const tools=document.getElementById('tools')
 let refreshTimer
 function syncVisibility(){
  clearInterval(refreshTimer)
  if(panel.hidden||tools.hidden){endListening();stop();return}
  refreshLocations()
  refreshTimer=setInterval(refreshLocations,1000)
 }
 const visibility=new MutationObserver(syncVisibility)
 for(const el of [panel,tools])visibility.observe(el,{attributeFilter:['hidden']})
 return data=>{
  syncVisibility()
  const text=morseLocation(data?.pin)
  if(!text)return
  if(mode.value!=='Encode'){
   mode.value='Encode'
   mode.dispatchEvent(new Event('input',{bubbles:true}))
  }
  field.setSelectionRange(field.value.length,field.value.length)
  insertText(text)
 }
}

function coordinateConverter(panel,context,show){
 const grid=add(panel,'div','','ftGrid')
 const field=input(grid,{label:'Coordinates',type:'text',placeholder:'33° 30′ N, 112° 5′ W or 12S UC 99371 07244'})
 field.dataset.initialFocus=''
 field.spellcheck=false
 const sources=add(panel,'div','','ftSources')
 const gps=button(sources,'Use GPS',()=>{
  const fix=livePoint(context.gps())
  if(fix)use(fix)
  else status.textContent='No live GPS fix. Check the receiver in Settings.'
 })
 const picker=add(sources,'select')
 picker.setAttribute('aria-label','Use map pin')
 let pins=[]
 picker.onchange=()=>{
  const pin=pins[picker.selectedIndex-1]
  if(pin)use(pin.p)
  picker.selectedIndex=0
 }
 button(sources,'Use map center',()=>use(context.mapCenter()))
 const status=add(panel,'small','','ftCoordStatus')
 status.role='status'
 const actions=add(panel,'div','','ftCoordActions')
 const rows=add(panel,'div','','ftCoords')
 function use(p){
  field.value=formats(p)[0][1]
  update()
 }
 function update(){
  actions.replaceChildren()
  rows.replaceChildren()
  status.textContent=''
  if(!field.value.trim())return
  try{
   const {p,size}=parseCoordinates(field.value)
   const results=formats(p)
   status.textContent=results.length===3?'Outside the UTM grid (80°S to 84°N). Angular formats only.':
    size?'Center of a '+size.toLocaleString()+' m grid square. Extra digits do not increase accuracy.':'WGS 84 · UTM distances in meters'
   for(const [key,label] of [['map','Show on map'],['route','Route to'],['save','Save location']]){
    button(actions,label,()=>{
     try{context.coordinateAction(key,p.slice())}catch(e){status.textContent=e.message}
    },key==='map'?'primary':'')
   }
   button(actions,'Send to Morse',()=>show('Morse code',{pin:p}))
   for(const [label,value] of results){
    const row=add(rows,'div'),body=add(row,'div')
    add(body,'small',label)
    add(body,'strong',value)
    const copy=button(row,'Copy',async()=>{
     try{
      await navigator.clipboard.writeText(value)
      copy.textContent='Copied'
      setTimeout(()=>copy.textContent='Copy',1600)
     }catch{status.textContent='Select the coordinate text and copy it manually.'}
    })
    copy.setAttribute('aria-label','Copy '+label)
   }
  }catch(e){status.textContent=e.message}
 }
 field.oninput=update
 return ()=>{
  pins=context.pins()
  picker.replaceChildren(new Option(pins.length?'Use map pin…':'No pins in Routes',''))
  picker.disabled=!pins.length
  for(const {label} of pins)picker.add(new Option(label,label))
  gps.title='Use a fresh GPS fix'
  update()
 }
}
