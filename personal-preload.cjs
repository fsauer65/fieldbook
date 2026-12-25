const {contextBridge,ipcRenderer}=require('electron')
contextBridge.exposeInMainWorld('personal',{
 search:q=>ipcRenderer.invoke('personal','search',q),
 add:()=>ipcRenderer.invoke('personal','add'),
 folder:()=>ipcRenderer.invoke('personal','folder'),
 preview:name=>ipcRenderer.invoke('personal','preview',name)
})
