// Loaded before the stock PDF.js viewer. Keep one document per window.
const button=document.getElementById('fbSave')
function status(text,error=false){
 button.textContent=text
 button.classList.toggle('failed',error)
}
document.addEventListener('webviewerloaded',()=>{
 const app=window.PDFViewerApplication
 window.PDFViewerApplicationOptions.setAll({
  disablePreferences:true,defaultUrl:'',enableScripting:false,isEvalSupported:false,
  enableSignatureEditor:false,viewOnLoad:1
 })
 start(app).catch(()=>status('Cannot open PDF. Try reopening it.',true))
},{once:true})

async function start(app){
 const id=new URLSearchParams(location.search).get('doc')
 const personal=id==='personal'
 const url=personal?'/personal.pdf':'/annotated/'+id+'.pdf'
 let data,tag,source
 if(personal){
  const result=await window.personalPDF.read()
  data=result.data
  tag=result.tag
 }else{
  const response=await fetch(url)
  if(!response.ok)throw Error()
  tag=response.headers.get('ETag')
  source=response.headers.get('X-Document')
  data=new Uint8Array(await response.arrayBuffer())
 }
 await app.initializedPromise
 const open=app.open.bind(app)
 app.open=async()=>{} // Never let a dropped or local file replace this manual.
 await open({data,url:location.origin+url})
 const pdf=app.pdfDocument
 if(!personal)import('/read-aloud.js').then(({listen,stopReading})=>{
  const control=listen(button.parentElement,async()=>{
   const page=await pdf.getPage(app.page)
   const {items}=await page.getTextContent()
   return items.map(item=>item.str||'').join(' ')
  },{root:document.getElementById('viewer'),label:'▶ Listen to page'})
  button.before(control)
  app.eventBus.on('pagechanging',stopReading)
 }).catch(()=>{})
 const hash=()=>pdf.annotationStorage.serializable.hash
 let saved='',pending=false,writing=false,conflict=false,timer
 button.title=personal?'Annotations are saved with the attachment in Personal. Click to save now.':'Notes are saved unencrypted in Archives / PDF Annotations on this drive. Click to save now.'
 status(personal?'Autosave in Personal':tag==='"original"'?'Autosave on':'Saved on drive')
 let editing=false
 document.addEventListener('input',event=>{
  if(event.target.isContentEditable&&!conflict){
   editing=true
   status('Click outside text to save')
  }
 },true)
 document.addEventListener('focusout',event=>{
  if(event.target.isContentEditable)editing=false
 },true)
 function warn(event){
  const draft=editing
  if(document.activeElement?.isContentEditable)document.activeElement.blur()
  if(draft||pending||writing||hash()!==saved){
   event.preventDefault()
   event.returnValue=true
  }
 }
 window.addEventListener('beforeunload',warn)
 async function save(){
  if(writing||conflict||editing)return
  try{
   const current=hash()
   if(current===saved){
    pending=false
    status(personal?'Autosave in Personal':tag==='"original"'?'Autosave on':'Saved on drive')
    return
   }
   writing=pending=true
   status('Saving…')
   const bytes=await pdf.saveDocument()
   if(personal){
    const result=await window.personalPDF.save(tag,bytes)
    if(result.conflict)conflict=true
    else tag=result.tag
   }else{
    const result=await fetch(url,{method:'PUT',body:bytes,headers:{
     'Content-Type':'application/pdf','If-Match':tag,'X-Document':source
    }})
    if(result.status===412)conflict=true
    else if(!result.ok)throw Error()
    else tag=result.headers.get('ETag')
   }
   if(conflict){
    status('Changed elsewhere · download your copy',true)
    return
   }
   saved=current
   pending=hash()!==saved
   if(pending)schedule()
   else if(!editing)status('Saved on drive')
  }catch{
   pending=true
   status('Not saved · retry',true)
  }finally{writing=false}
 }
 function schedule(){
  clearTimeout(timer)
  timer=setTimeout(save,650)
 }
 if(personal)window.flushPersonalPDF=async()=>{
  document.activeElement?.blur()
  clearTimeout(timer)
  if(writing||editing||conflict)return false
  await save()
  return !pending&&!writing&&!conflict
 }
 button.onclick=()=>{document.activeElement?.blur();save()}
 for(const name of ['input','change','pointerup','keyup','focusout','cut','paste']){
  document.addEventListener(name,schedule,true)
 }
 document.addEventListener('visibilitychange',()=>{if(document.hidden)save()})
 window.addEventListener('blur',schedule)
 // Catch delayed editor commits, undo and deletion even when storage resets.
 setInterval(()=>{if(!pending&&!writing&&hash()!==saved)save()},3000)
}
