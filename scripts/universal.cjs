// Electron is universal. Only Intel Macs should touch the external runtime.
if(process.arch==='arm64'){
 require('./desktop.cjs')
}else{
 const path=require('node:path')
 const fs=require('node:fs')
 const {createHash}=require('node:crypto')
 const root=path.resolve(__dirname,'../../../../Runtime/mac-x64/resources/app')
 // Keep the expected file hashes inside the signed app, including for USB auto-launch.
 function verify(){
  const expected=new Map(Object.entries(require('./mac-x64.json')))
  function visit(dir){
   for(const entry of fs.readdirSync(dir,{withFileTypes:true})){
    if(entry.name==='.DS_Store'||entry.name.startsWith('._'))continue
    const file=path.join(dir,entry.name)
    if(entry.isDirectory()){visit(file);continue}
    const name=path.relative(root,file)
    if(!entry.isFile()||!expected.has(name))throw Error('Unexpected file '+name)
    const hash=createHash('sha256').update(fs.readFileSync(file)).digest('hex')
    if(hash!==expected.get(name))throw Error('File mismatch '+name)
    expected.delete(name)
   }
  }
  visit(root)
  if(expected.size)throw Error('Missing file '+expected.keys().next().value)
 }
 try{verify()}catch(error){
  console.error(error.message)
  require('electron').dialog.showErrorBox('Fieldbook needs its Intel runtime',
   'Keep Fieldbook.app and its matching Runtime/mac-x64 folder together on the same drive. Restore both from the same Fieldbook release.')
  process.exit(1)
 }
 require(path.join(root,'desktop.cjs'))
}
