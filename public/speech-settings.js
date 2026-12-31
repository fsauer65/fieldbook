import {languages} from './languages.js'

// Preview without depending on the translation model or a GPS fix.
export const samples={
 en:'In a quarter mile, turn right onto North Main Street.',ar:'بعد مئتي متر، انعطف يمينًا.',bn:'দুইশো মিটার পরে ডান দিকে ঘুরুন।',
 bg:'След двеста метра завийте надясно.',ca:'D’aquí a dos-cents metres, gira a la dreta.',zh:'两百米后向右转。',hr:'Za dvjesto metara skrenite desno.',
 cs:'Po dvou stech metrech odbočte vpravo.',da:'Drej til højre om to hundrede meter.',nl:'Sla over tweehonderd meter rechtsaf.',
 et:'Kahesaja meetri pärast pöörake paremale.',tl:'Pagkalipas ng dalawang daang metro, lumiko sa kanan.',fi:'Käänny oikealle kahdensadan metrin kuluttua.',
 fr:'Dans deux cents mètres, tournez à droite.',de:'In zweihundert Metern rechts abbiegen.',el:'Σε διακόσια μέτρα στρίψτε δεξιά.',
 gu:'બસો મીટર પછી જમણે વળો.',he:'בעוד מאתיים מטרים פנו ימינה.',hi:'दो सौ मीटर बाद दाएँ मुड़ें।',hu:'Kétszáz méter múlva forduljon jobbra.',
 is:'Beygðu til hægri eftir tvö hundruð metra.',id:'Dalam dua ratus meter, belok kanan.',it:'Tra duecento metri, svolta a destra.',
 ja:'二百メートル先を右折してください。',kn:'ಇನ್ನೂರು ಮೀಟರ್ ನಂತರ ಬಲಕ್ಕೆ ತಿರುಗಿ.',ko:'이백 미터 앞에서 우회전하세요.',
 lv:'Pēc divsimt metriem pagriezieties pa labi.',lt:'Už dviejų šimtų metrų pasukite į dešinę.',ml:'ഇരുനൂറ് മീറ്റർ കഴിഞ്ഞ് വലത്തേക്ക് തിരിയുക.',
 mr:'दोनशे मीटरनंतर उजवीकडे वळा.',no:'Sving til høyre om to hundre meter.',fa:'دویست متر جلوتر به راست بپیچید.',
 pl:'Za dwieście metrów skręć w prawo.',pt:'Daqui a duzentos metros, vire à direita.',pa:'ਦੋ ਸੌ ਮੀਟਰ ਬਾਅਦ ਸੱਜੇ ਮੁੜੋ।',
 ro:'Peste două sute de metri, virați la dreapta.',ru:'Через двести метров поверните направо.',sr:'За двеста метара скрените десно.',
 sk:'O dvesto metrov odbočte doprava.',sl:'Čez dvesto metrov zavijte desno.',es:'En doscientos metros, gira a la derecha.',
 sw:'Baada ya mita mia mbili, geuka kulia.',sv:'Sväng höger om tvåhundra meter.',ta:'இருநூறு மீட்டர் கழித்து வலதுபுறம் திரும்பவும்.',
 te:'రెండు వందల మీటర్ల తర్వాత కుడివైపు తిరగండి.',th:'อีกสองร้อยเมตรเลี้ยวขวา',tr:'İki yüz metre sonra sağa dönün.',
 uk:'Через двісті метрів поверніть праворуч.',ur:'دو سو میٹر کے بعد دائیں مڑیں۔',vi:'Sau hai trăm mét, rẽ phải.',zu:'Ngemva kwamamitha angamakhulu amabili, jikela kwesokudla.'
}
const regions=new Intl.DisplayNames(['en'],{type:'region'})
function region(locale){
 const code=locale.split(/[-_]/)[1]?.toUpperCase()
 return code==='US'?'American':code==='GB'?'British':code==='IE'?'Irish':code==='IN'?'Indian':
  /^[A-Z]{2}$/.test(code)?regions.of(code):'Other'
}
const size=bytes=>Math.ceil(bytes/1e6)+' MB'
export function voiceGroups(info,piper){
 const groups=new Map()
 function add(accent,item){
  if(!groups.has(accent))groups.set(accent,[])
  groups.get(accent).push(item)
 }
 if(!piper){
  if(info.voices.length)add('All accents',{label:'Automatic',key:''})
  for(const {locale,name,label} of info.voices){
   const row={key:name,label:label+' · '+locale}
   add('All accents',row)
   add(region(locale),row)
  }
 }else for(const model of info.models){
  const [locale,name,quality]=model.key.split('-')
  const label=(name==='vctk'?'VCTK':name.replaceAll('_',' ').replace(/\b\w/g,c=>c.toUpperCase()))+' · '+quality
  if(model.accents){
   for(const [accent,ids] of Object.entries(model.accents))add(accent,{...model,label,ids})
  }else add(region(locale),{...model,label,ids:Array.from({length:model.speakers},(_,i)=>i)})
 }
 return groups
}

export function voiceLabel(info,value){
 if(!value)return 'System · Automatic'
 if(!value.startsWith('piper:'))return 'System · '+(info.voices.find(v=>v.name===value)?.label||value)
 const [,key,id]=value.split(':')
 for(const [accent,rows] of voiceGroups(info,true)){
  const model=rows.find(row=>row.key===key&&row.ids.includes(Number(id)))
  if(model)return 'Piper · '+accent+' · '+model.label+(model.speakers>1?' · Speaker '+id:'')
 }
 return 'Piper · '+key+' · Speaker '+id
}

export function mountSpeechSettings(api,initial='en',routeLanguages={}){
 const el=id=>document.getElementById('speech'+id)
 const language=el('Language'),engine=el('Engine'),accent=el('Accent'),voice=el('Voice'),speaker=el('Speaker')
 const use=el('Use'),status=el('Status'),preview=el('Preview'),download=el('Download'),cancel=el('Cancel')
 const send=(action,extra)=>api('speech',{action,language:language.value,...extra})
 for(const [code,label] of Object.entries(languages)){
  language.add(new Option(label+(routeLanguages[code]?.endsWith(' · AI')?' · AI':''),code))
 }
 language.value=initial
 let info,groups,busy=false,navigationBusy=false,request=0
 const piper=()=>engine.value==='piper'
 const item=()=>groups.get(accent.value)?.find(v=>v.key===voice.value)
 const name=()=>piper()?'piper:'+voice.value+':'+speaker.value:voice.value
 function lock(value){
  busy=value
  language.disabled=busy||navigationBusy
  for(const control of [engine,accent,voice,speaker,preview,download,use])control.disabled=value
 }
 function render(){
  const current=item(),unavailable=piper()&&!info.ready
  el('Options').hidden=!current
  const pending=current&&name()!==info.saved
  const playable=current&&!unavailable&&(!piper()||current.installed)
  download.hidden=!piper()||unavailable||!current||current.installed
  if(!download.hidden)download.textContent='Download pack · '+size(current.size)
  preview.disabled=!playable
  preview.hidden=!playable
  use.hidden=!pending||!playable
  el('VoiceLabel').textContent=piper()?'Voice pack':'Voice'
  el('Hint').textContent=!piper()?'Automatic picks an available system voice on this computer.':
   unavailable?'Bundled Piper could not start. Check your Fieldbook runtime.':
   current?.speakers>1?'This pack contains multiple voices. Each speaker number identifies one voice within this pack.':
   'This pack contains one named voice. Packs with multiple voices also show a speaker number.'
  el('Current').textContent='Saved for '+languages[language.value]+' · '+voiceLabel(info,info.saved)
  el('Availability').textContent=info.saved!==info.selected||(!info.saved&&!info.voices.length)?
   'Unavailable here. Speech needs this voice installed or a new choice.':
   'Browsing and downloading keep this choice. Select “Use this voice” to change it.'
  el('Candidate').textContent=pending?'Preview only · '+voiceLabel(info,name()):''
  status.textContent=!current?'No voices available for this language.':
   !download.hidden?'Download this pack to hear a sample.':
   playable?'Samples play automatically. Navigation prompts interrupt previews.':''
 }
 function speakers(id){
  const ids=item()?.ids||[]
  document.getElementById('speakerField').hidden=!piper()||!(item()?.speakers>1)
  speaker.replaceChildren(...ids.map(i=>new Option(accent.value+' · Speaker '+i,i)))
  if(ids.includes(id))speaker.value=id
 }
 function voices(key,id){
  const rows=groups.get(accent.value)||[]
  voice.replaceChildren(...rows.map(v=>new Option(v.label+(piper()?(v.speakers>1?' · '+v.speakers+' speakers':'')+' · '+(v.installed?'Installed':size(v.size)):''),v.key)))
  if(rows.some(v=>v.key===key))voice.value=key
  speakers(id)
 }
 function populate(key,id){
  groups=voiceGroups(info,piper())
  const names=[...groups.keys()]
  const chosen=names.find(a=>a!=='All accents'&&groups.get(a).some(v=>v.key===key&&(!piper()||v.ids.includes(id))))
  accent.replaceChildren(...names.map(a=>new Option(a,a)))
  if(chosen)accent.value=chosen
  voices(key,id)
  render()
 }
 function restore(){
  const selected=info.saved.startsWith('piper:')&&info.models.some(m=>m.key===info.saved.split(':')[1])?info.saved:info.selected
  engine.value=selected.startsWith('piper:')?'piper':'system'
  const [,key,id]=selected.split(':')
  populate(piper()?key:selected,Number(id))
 }
 async function load(code){
  if(info)send('stopPreview').catch(()=>{})
  language.value=code
  request++
  lock(true)
  try{
   info=await send('options')
   lock(false)
   engine.querySelector('option[value=piper]').disabled=!info.models.length
   restore()
  }catch(e){
   busy=false
   language.disabled=navigationBusy
   for(const id of ['Current','Availability','Candidate'])el(id).textContent=''
   status.textContent=e.message
  }
 }
 async function sample(){
  const id=++request
  status.textContent='Playing sample…'
  try{
   const result=await send('preview',{name:name(),text:samples[language.value]})
   if(id===request)status.textContent=result.message||'Preview complete.'
  }catch(e){if(id===request)status.textContent=e.message}
 }
 function browse(){
  request++
  render()
  if(!preview.disabled)sample()
  else send('stopPreview').catch(()=>{})
 }
 use.onclick=async()=>{
  if(busy||use.hidden)return
  request++
  lock(true)
  try{
   info=await send('select',{name:name()})
   lock(false)
   render()
   status.textContent='Voice saved for Navigation and Translate.'
   window.dispatchEvent(new Event('speechchange'))
  }catch(e){lock(false);render();status.textContent=e.message}
 }
 async function downloadPack(){
  const key=voice.value,id=Number(speaker.value)
  const downloadId=++request
  lock(true)
  cancel.hidden=false
  status.textContent='Downloading voice pack…'
  const timer=setInterval(async()=>{
   try{
    const {bytes,busy}=await send('progress')
    if(busy&&!cancel.hidden&&request===downloadId)status.textContent='Downloaded '+size(bytes)+' of '+size(item().size)
   }catch{}
  },800)
  try{
   await send('download',{key})
   info=await send('options')
   lock(false)
   populate(key,id)
   browse()
  }catch(e){lock(false);render();status.textContent=e.message}
  finally{clearInterval(timer);cancel.hidden=true}
 }
 engine.onchange=()=>{
  const installed=info.models.find(m=>m.installed)
  const [,savedKey,savedId]=info.saved.split(':')
  if(piper())populate(savedKey||installed?.key,Number(savedId||0))
  else populate(info.selected)
  browse()
 }
 accent.onchange=()=>{voices();browse()}
 voice.onchange=()=>{speakers();browse()}
 speaker.onchange=browse
 preview.onclick=sample
 download.onclick=downloadPack
 cancel.onclick=()=>send('cancel').catch(e=>status.textContent=e.message)
 load(initial)
 return {
  setNavigationBusy(value){
   navigationBusy=value
   language.disabled=busy||navigationBusy
  },
  onLanguageChange(save){
   let current=initial
   language.onchange=async()=>{
    if(language.value===current)return
    lock(true)
    request++
    try{
     current=await save(language.value)
    }catch(e){
     language.value=current
     lock(false)
     if(info)render()
     status.textContent=e.message
     return
    }
    await load(current)
   }
  }
 }

}
