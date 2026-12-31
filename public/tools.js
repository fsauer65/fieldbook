import {languages} from './languages.js'
import {detectAll} from './vendor/tinyld.js'
import {mountDictation} from './dictation.js'
import {readImageText} from './vision.js'

export function detected(text,strict=false){
 const [best,next]=detectAll(text)
 if(!best||!Object.hasOwn(languages,best.lang))return ''
 if(strict&&(text.trim().length<7||best.accuracy<.5||next?.accuracy>best.accuracy*.65))return ''
 return best.lang
}
export function mountTools({tab,showTool,api,setQuestion,save}){
 const el=id=>document.getElementById('tr'+id)
 const from=el('From'),to=el('To'),pref=el('Preferred'),text=el('Text'),out=el('Result')
 const status=el('Status'),speak=el('Speak')
 const finish=mountDictation(window.dictation,text,true)
 new MutationObserver(()=>{
  el('askMic').querySelector('span').textContent=el('askMic').getAttribute('aria-pressed')==='true'?'Stop':'Dictate'
 }).observe(el('askMic'),{attributes:true,attributeFilter:['aria-pressed']})
 const voices=new Set()
 let manual=false,source='',operation,playing,model='',lastTarget='es'
 for(const [code,name] of Object.entries(languages)){
  for(const box of [pref,from,to])box.add(new Option(name,code))
 }
 pref.disabled=true
 pref.onchange=async()=>{
  pref.disabled=true
  if(pref.value&&pref.value!=='en')lastTarget=pref.value
  try{await api('translate',{action:'status',preference:pref.value})}
  catch{alert('Language selection applies for this session only. Check drive access.')}
  finally{pref.disabled=false}
 }
 to.value=lastTarget
 el('Save').hidden=!save
 function voice(){
  const available=voices.has(to.value)
  speak.disabled=!available||!out.textContent
  el('Voice').textContent=available?'':'No local '+languages[to.value]+' voice'
 }
 function resetPlayback(){
  playing=null
  speak.textContent='▶ Listen'
 }
 function stop(){
  if(playing)api('speech',{action:'stop'}).catch(()=>{})
  resetPlayback()
 }
 speak.onclick=async()=>{
  if(playing)return stop()
  const token=playing={}
  speak.textContent='■ Stop'
  try{
   const {message}=await api('speech',{action:'play',language:to.value,text:out.textContent})
   if(playing===token&&message)status.textContent=message
  }
  catch(e){if(playing===token)status.textContent=e.message}
  finally{if(playing===token)resetPlayback()}
 }
 function update(){
  const busy=!!operation,has=!!out.textContent
  for(const id of ['Copy','Reply','Save'])el(id).disabled=!has
  el('Ask').disabled=!has||out.textContent.length>350
  el('Cancel').hidden=!busy
  el('Go').disabled=busy||!text.value.trim()||!source||source===to.value
  el('Swap').disabled=busy||(!has&&!!text.value.trim())||!source||source===to.value
  el('Photo').disabled=busy
  el('askMic').hidden=!window.dictation||busy
  el('Guess').textContent=from.value||!text.value.trim()?'':source?'Detected '+languages[source]:'Choose a source language'
  if(source===to.value)el('Guess').textContent='Choose a different target language'
  voice()
 }
 function cancel(){
  operation?.abort()
  operation=null
  status.textContent=model
  update()
 }
 function reset(auto=false){
  stop()
  out.textContent=''
  const before=source
  source=from.value||detected(text.value)
  if(auto&&source&&source!==before&&(!manual||source===to.value)){
   to.value=source==='en'?lastTarget:'en'
  }
  cancel()
 }
 function reverse(reply){
  manual=true
  const previous=source
  text.value=reply?'':out.textContent
  from.value=to.value
  to.value=previous
  reset()
  text.focus()
 }
 text.oninput=()=>reset(true)
 from.onchange=()=>reset(true)
 to.onchange=()=>{
  manual=true
  if(to.value!=='en')lastTarget=to.value
  reset()
 }
 el('Swap').onclick=()=>reverse(false)
 el('Reply').onclick=()=>reverse(true)
 el('Clear').onclick=()=>{finish?.();manual=false;text.value='';from.value='';reset();text.focus()}
 el('Cancel').onclick=cancel
 el('Copy').onclick=async()=>{
  try{await navigator.clipboard.writeText(out.textContent);status.textContent='Copied'}
  catch{status.textContent='Select the translation and copy it manually.'}
 }
 el('Ask').onclick=()=>{tab('ask');setQuestion(out.textContent);document.getElementById('q').focus()}
 el('Save').onclick=()=>save({subject:languages[source]+' → '+languages[to.value],sources:[],answer:text.value.trim()+'\n\n'+out.textContent})
 async function work(file){
  finish?.()
  reset()
  const controller=operation=new AbortController()
  update()
  status.textContent=file?'Reading photo offline…':'Translating offline…'
  try{
   if(file){
    const recognized=await readImageText(file,controller.signal)
    if(operation!==controller)return
    if(!recognized)throw Error('No readable text. Try a clearer photo.')
    if(recognized.length>text.maxLength)throw Error('Too much text. Crop the photo to a smaller area.')
    text.value=recognized
    reset(true)
    status.textContent='Check the recognized text, then choose Translate.'
   }else{
    const body={from:source,to:to.value,text:text.value}
    const res=await fetch('/translate',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),signal:controller.signal})
    const result=await res.json()
    if(operation!==controller)return
    if(!res.ok)throw Error(result.error)
    out.textContent=result.text
    out.lang=to.value
    status.textContent=result.model+' · Offline'
   }
  }catch(e){if(operation===controller)status.textContent=e.message}
  finally{if(operation===controller){operation=null;update()}}
 }
 el('Photo').onclick=()=>el('File').click()
 el('File').onchange=e=>{
  const file=e.target.files[0]
  e.target.value=''
  if(file)work(file)
 }
 el('Go').onclick=()=>work()
 const tools=document.getElementById('tools')
 const translate=document.getElementById('ftTranslate')
 const visibility=new MutationObserver(()=>{if(tools.hidden||translate.hidden){finish?.();stop();if(operation)cancel()}})
 for(const panel of [tools,translate])visibility.observe(panel,{attributes:true,attributeFilter:['hidden']})
 window.addEventListener('pagehide',stop)
 async function refreshVoices(){
  const list=await api('speech',{action:'languages'})
  voices.clear()
  for(const code of list)voices.add(code)
  voice()
 }
 window.addEventListener('speechchange',()=>refreshVoices().catch(()=>{}))
 refreshVoices().catch(()=>{})
 api('translate',{action:'status'}).then(info=>{
  pref.value=info.preference||''
  if(pref.value&&pref.value!=='en'){
   lastTarget=pref.value
   if(!manual&&!text.value)to.value=lastTarget
   voice()
  }
  model=info.model?info.model+' · Offline':'No translation model installed'
  if(!operation&&!status.textContent)status.textContent=model
 }).catch(()=>{}).finally(()=>{pref.disabled=false})
 reset()
 function open(value,src='',target=''){
  if(value.length>text.maxLength){alert('Select up to 1,200 characters.');return}
  if(text.value&&text.value!==value&&!confirm('Replace the current text in Translate?'))return
  tab('tools')
  showTool('Translate')
  manual=false
  text.value=value
  from.value=src
  const code=src||detected(value)
  to.value=target||(code==='en'?(pref.value&&pref.value!=='en'?pref.value:lastTarget):'en')
  reset()
  text.focus()
 }
 return {open,language:q=>pref.value||detected(q,true)||'en'}
}
