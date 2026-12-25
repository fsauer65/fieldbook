// Run with Node 24, passing an app bundle and an Archives directory.
const {spawn}=require('node:child_process')
const path=require('node:path')
const assert=require('node:assert/strict')
const core=path.resolve(process.argv[2],'Contents/Resources/app/core')
const server=spawn(path.join(core,'node'),['server.js'],{cwd:core,env:{...process.env,FIELD_ARCHIVES:path.resolve(process.argv[3]),PORT:'0',FIELD_AUTO_NAIP:'0'},stdio:['ignore','pipe','inherit']})
const timer=setTimeout(()=>{server.kill();process.exit(2)},180000)
server.stdout.once('data',async chunk=>{
 try{
  const origin=String(chunk).trim()
  async function post(route,data={}){
   const r=await fetch(origin+'/'+route,{method:'POST',headers:{origin,'Content-Type':'application/json'},body:JSON.stringify(data)})
   const value=await r.json()
   assert.ok(r.ok,JSON.stringify(value.error))
   return value
  }
  const {data}=await post('updates')
  assert.ok(data.dailymed.date && data.wikimed)
  const results=await post('medicines',{q:'colchicine'})
  const label=results.find(x=>x.id[0]==='DailyMed'&&/colchicine/i.test(x.title))
  assert.ok(label?.ingredient)
  const doc=await post('doc',{id:label.id})
  assert.ok(doc.labels.length&&doc.blocks.length===doc.labels.length)
  assert.ok(doc.labels.some(h=>/indications|warnings|contraindications/i.test(h)))
  const source=await fetch(origin+'/spl/'+doc.labelKey+'.xml')
  assert.ok(source.ok && (await source.text()).includes('urn:hl7-org:v3'))
  console.log(label.title,doc.labels.length,'sections, XML verified')
  if(data.wikimed.date){
   const wiki=results.find(x=>x.id[0].startsWith('wikipedia_en_medicine')&&/colchicine/i.test(x.title))
   assert.ok(wiki)
   assert.ok((await post('doc',{id:wiki.id})).body.length)
   console.log(wiki.title,'verified')
  }
 }catch(error){console.error(error);process.exitCode=1}
 finally{clearTimeout(timer);server.kill()}
})
