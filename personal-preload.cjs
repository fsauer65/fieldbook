const {contextBridge,ipcRenderer}=require('electron')
if(location.pathname==='/original/pdfjs/web/viewer.html'&&location.search==='?doc=personal'){
 contextBridge.exposeInMainWorld('personalPDF',{
  read:()=>ipcRenderer.invoke('personal-pdf','read'),
  save:(tag,bytes)=>ipcRenderer.invoke('personal-pdf','save',tag,bytes)
 })
}else if(location.pathname==='/'){
 contextBridge.exposeInMainWorld('playback',{
  languages:()=>ipcRenderer.invoke('speech','languages'),
  play:(lang,text)=>ipcRenderer.invoke('speech','play',lang,text),
  stop:()=>ipcRenderer.invoke('speech','stop')
 })
 contextBridge.exposeInMainWorld('dictation',{
  ready:()=>ipcRenderer.invoke('dictation','ready'),
  startMap:()=>ipcRenderer.invoke('dictation','map-start'),
  stopMap:()=>ipcRenderer.invoke('dictation','map-stop'),
  mapCommand:samples=>ipcRenderer.invoke('dictation','map-command',samples),
  transcribe:samples=>ipcRenderer.invoke('dictation','transcribe',samples),
  cancel:()=>ipcRenderer.invoke('dictation','cancel')
 })
 contextBridge.exposeInMainWorld('personal',{
  openPDF:name=>ipcRenderer.invoke('personal','openPDF',name),
  status:()=>ipcRenderer.invoke('personal','status'),
  inventory:update=>ipcRenderer.invoke('personal','inventory',update),
  product:code=>ipcRenderer.invoke('personal','product',code),
  folder:value=>ipcRenderer.invoke('personal','folder',value),
  lock:()=>ipcRenderer.invoke('personal','lock'),
  cancelSummary:()=>ipcRenderer.invoke('personal','cancelSummary'),
  summary:async(name,update)=>{
   const listener=(_,data)=>update(data)
   ipcRenderer.on('personal-summary-progress',listener)
   try{return await ipcRenderer.invoke('personal','summary',name)}
   finally{ipcRenderer.removeListener('personal-summary-progress',listener)}
  },
  session:value=>ipcRenderer.invoke('personal','session',value),
  pages:()=>ipcRenderer.invoke('personal','pages'),
  rename:(name,next)=>ipcRenderer.invoke('personal','rename',{name,next}),
  addImage:photo=>ipcRenderer.invoke('personal','addImage',photo),
  savePhoto:value=>ipcRenderer.invoke('personal','savePhoto',value),
  save:page=>ipcRenderer.invoke('personal','save',page),
  download:async(url,update)=>{
   const listener=(_,data)=>update?.(data)
   ipcRenderer.on('personal-download-progress',listener)
   try{return await ipcRenderer.invoke('personal','download',url)}
   finally{ipcRenderer.removeListener('personal-download-progress',listener)}
  },
  media:name=>ipcRenderer.invoke('personal','media',name),
  guide:key=>ipcRenderer.invoke('personal','guide',key),
  search:q=>ipcRenderer.invoke('personal','search',q),
  add:()=>ipcRenderer.invoke('personal','add'),
  exportFile:name=>ipcRenderer.invoke('personal','export',name),
  preview:name=>ipcRenderer.invoke('personal','preview',name)
 })
 contextBridge.exposeInMainWorld('fieldbookAppearance',value=>ipcRenderer.invoke('appearance',value))
}
