// Use public test fixtures only. Report printed to stdout includes model responses.
import {spawn} from 'node:child_process'
import {mkdtempSync,rmSync,writeFileSync,copyFileSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {args,prompt} from '../vision.js'
const [bin,models,sizes,...images]=process.argv.slice(2)
if(!images.length)throw Error('Usage: node scripts/vision-benchmark.mjs RUNNER MODEL_DIR 2,4,8 IMAGE.jpg ...')
const dir=mkdtempSync(join(tmpdir(),'fb-benchmark-'))
try{
 for(const n of sizes.split(','))for(const file of images){
  copyFileSync(file,join(dir,'photo.jpg'))
  writeFileSync(join(dir,'task.txt'),prompt(''))
  const start=performance.now(),mac=process.platform==='darwin'
  const child=spawn(mac?'/usr/bin/time':bin,[...mac?['-l',bin]:[],...args(n,dir,models)],{timeout:240000})
  let first,out='',err=''
  child.stdout.on('data',v=>{out+=v;if(out.trim())first??=Math.round(performance.now()-start)})
  child.stderr.on('data',v=>err+=v)
  const code=await new Promise((ok,fail)=>child.on('error',fail).on('close',ok))
  console.log(JSON.stringify({n,file,code,first,ms:Math.round(performance.now()-start),rssBytes:Number(err.match(/(\d+) +maximum resident/)?.[1])||null,out:out.trim(),error:code===0?'':err.slice(-1200)}))
 }
}finally{rmSync(dir,{recursive:true,force:true})}
