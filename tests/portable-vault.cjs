// Run from the repository with a staged app directory and disposable folder.
const {join,resolve}=require('node:path')
const {Readable}=require('node:stream')
const assert=require('node:assert/strict')
const [app,folder,mode]=process.argv.slice(2)
const {vault}=require(resolve(app,'vault.cjs'))
const {notebook}=require(resolve(app,'notebook.cjs'))
const key='fixture only, never use as a password'
async function check(){
 const v=vault(folder)
 try{
  if(mode==='create'){
   await v.enable(key)
   const docs=v.documents()
   await docs.importStream('fixture.rtf',Readable.from(['{\\rtf1\\ansi Portable text}']))
   await notebook(docs).save({title:'Shared page',body:'Example',files:['fixture.rtf']})
  }else await v.unlock(key)
  const docs=v.documents()
  assert.equal((await notebook(docs).pages())[0].title,'Shared page')
  assert.match(await docs.text('fixture.rtf'),/Portable text/)
  console.log(process.platform,process.arch,'opened and previewed encrypted fixture')
 }finally{v.lock()}
}
check().catch(error=>{console.error(error);process.exitCode=1})
