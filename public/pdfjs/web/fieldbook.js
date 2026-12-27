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
 start(app).catch(()=>status('Cannot open PDF. Reopen from Library.',true))
},{once:true})

async function start(app){
 const id=new URLSearchParams(location.search).get('doc')
 const url='/annotated/'+id+'.pdf'
 const response=await fetch(url)
 if(!response.ok)throw Error()
 let tag=response.headers.get('ETag')
 const source=response.headers.get('X-Document')
 const data=new Uint8Array(await response.arrayBuffer())
 await app.initializedPromise
 const open=app.open.bind(app)
 app.open=async()=>{} // Never let a dropped or local file replace this manual.
 await open({data,url:location.origin+url})
 const pdf=app.pdfDocument
 const hash=()=>pdf.annotationStorage.serializable.hash
 let saved='',pending=false,writing=false,conflict=false,timer
 button.title='Notes are saved unencrypted in Archives / PDF Annotations on this drive. Click to save now.'
 status(tag==='"original"'?'Autosave on':'Saved on drive')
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
    status(tag==='"original"'?'Autosave on':'Saved on drive')
    return
   }
   writing=pending=true
   status('Saving…')
   const bytes=await pdf.saveDocument()
   const result=await fetch(url,{method:'PUT',body:bytes,headers:{
    'Content-Type':'application/pdf','If-Match':tag,'X-Document':source
   }})
   if(result.status===412){
    conflict=true
    status('Changed elsewhere · download your copy',true)
    return
   }
   if(!result.ok)throw Error()
   tag=result.headers.get('ETag')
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
 button.onclick=()=>{document.activeElement?.blur();save()}
 for(const name of ['input','change','pointerup','keyup','focusout','cut','paste']){
  document.addEventListener(name,schedule,true)
 }
 document.addEventListener('visibilitychange',()=>{if(document.hidden)save()})
 window.addEventListener('blur',schedule)
 // Catch delayed editor commits, undo and deletion even when storage resets.
 setInterval(()=>{if(!pending&&!writing&&hash()!==saved)save()},3000)
}
