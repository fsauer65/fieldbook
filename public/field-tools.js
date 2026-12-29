import {mountMorseListener} from './morse-listener.js'
import {units,convert,fmt,spell,morseTiming,morseLocation} from './field-math.js'
import {livePoint} from './sky.js'

export const catalog=[
 {name:'Translate',description:'Translate text, speech or photos',color:'#047e84',path:'M2 5h12M8 2v3M4 9l7 7M12 5Q10 14 2 18M12 22l5-14 5 14m-8-5h6'},
 {name:'Morse code',description:'Encode, play or listen and decode',color:'#8754bc',path:'M12 12a1 1 0 1 0 0-2 1 1 0 0 0 0 2zm0 0-4 10m4-10 4 10M8 6q-5 5 0 10m8-10q5 5 0 10M5 3q-8 8 0 16M19 3q8 8 0 16'},
 {name:'Unit converter',description:'Convert measurements and temperatures',color:'#5866c2',path:'M3 16L16 3l5 5L8 21zM6 13l3 3m0-6 2 2m1-5 3 3'},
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
const choice=(label,options)=>({label,options})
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

export function toolRequest(q){
 const match=q.trim().match(/^open (?:the )?(.+?)\.?$/i)
 return catalog.find(tool=>tool.name.toLowerCase()===match?.[1].toLowerCase())?.name
}

export function mountFieldTools(context){
 const $=id=>document.getElementById(id)
 const home=$('ftHome'),back=$('ftBack'),links=new Map()
 let active,refresh,convertInput
 function show(name,data){
  active=name
  home.hidden=!!name
  back.hidden=!name
  $('ftTranslate').hidden=name!=='Translate'
  $('ftMorse').hidden=name!=='Morse code'
  $('ftUnits').hidden=name!=='Unit converter'
  if(name==='Unit converter'){
   convertInput??=converter($('ftUnits'))
   if(data)convertInput(data)
   $('ftUnits').querySelector('input').focus()
  }else if(name==='Morse code'){
   refresh??=mountMorse($('ftMorse'),context)
   refresh(data)
   $('ftMorse').querySelector('input').focus()
  }else if(name)back.focus()
  window.scrollTo(0,0)
 }
 for(const {name,description,color,path} of catalog){
  const card=button($('ftCards'),'',()=>show(name))
  const icon=add(card,'span','','ftIcon')
  icon.style.setProperty('--accent',color)
  icon.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.7"><path d="'+path+'"/></svg>'
  const body=add(card,'span')
  add(body,'strong',name)
  add(body,'small',description)
  links.set(name,card)
 }
 back.onclick=()=>{
  const previous=links.get(active)
  show()
  previous?.focus({preventScroll:true})
 }
 return show
}

function mountMorse(panel,context){
 const grid=add(panel,'div','','ftGrid ftMorse')
 const mode=input(grid,{label:'Mode',options:['Encode','Decode']})
 const field=input(grid,{label:'Message',type:'text'})
 field.spellcheck=false
 const actions=add(panel,'div','','trActions')
 const out=add(panel,'output')
 const refresh=morsePlayer(panel,[mode,field],actions,context)
 grid.oninput=()=>{
  field.placeholder=mode.value==='Encode'?'Enter message, e.g. SOS':'Enter Morse code, e.g. ... --- ...'
  out.textContent=field.value.trim()?spell(field.value.trim(),mode.value):''
 }
 grid.oninput()
 return refresh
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
 const speed=input(actions,{label:'Playback (WPM)',options:[12,5,8,15,20,25]})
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
