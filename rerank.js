import {readerPath} from './runtime-paths.js'
import {spawn} from 'node:child_process'
import {createInterface} from 'node:readline'

let worker, pending, idle
function stop(child=worker){
 if(!child||child!==worker)return
 worker=null
 clearTimeout(idle)
 child.kill()
 const fail=pending?.reject
 pending=null
 fail?.(Error('Local reranker unavailable'))
}
export function closeReranker(){stop()}
process.once('exit',closeReranker)

export function score(q,hits){
 if(pending)return Promise.reject(Error('Local reranker busy'))
 const texts=hits.slice(0,16).map(h=>h.title.slice(0,180)+'\n'+h.body.slice(0,2000))
 if(!texts.length)return Promise.resolve({scores:[],load:0})
 return new Promise((resolve,reject)=>{
  const started=performance.now()
  clearTimeout(idle)
  const cold=!worker
  if(cold){
   worker=spawn(readerPath,['-IB','rerank.py'],{stdio:['pipe','pipe','ignore']})
   const child=worker
   child.on('error',()=>stop(child))
   child.stdin.on('error',()=>stop(child))
   child.once('exit',()=>stop(child))
   createInterface({input:child.stdout}).on('line',line=>{
    if(child!==worker||!pending)return
    if(line==='ready'){pending.load=performance.now()-pending.started;return}
    let scores
    try{scores=JSON.parse(line)}catch{}
    if(!Array.isArray(scores)||scores.length!==pending.size||!scores.every(Number.isFinite))return stop(child)
    clearTimeout(idle)
    const done=pending
    pending=null
    done.resolve({scores,load:done.load})
    idle=setTimeout(()=>stop(child),60000)
    idle.unref()
    child.unref();child.stdin.unref();child.stdout.unref()
   })
  }
  worker.ref();worker.stdin.ref();worker.stdout.ref()
  pending={resolve,reject,size:texts.length,started,load:0}
  idle=setTimeout(closeReranker,10000)
  worker.stdin.write(JSON.stringify({q,texts})+'\n')
 })
}

// Rank fusion avoids interpreting the model's uncalibrated logits as probabilities.
export function order(pool,scores,policy='blend'){
 const rows=pool.slice(0,scores.length).map((hit,i)=>({hit,i,logit:scores[i]}))
 rows.sort((a,b)=>b.logit-a.logit||a.i-b.i)
 if(policy==='blend'){
  rows.forEach((r,j)=>{r.weight=1/(6+r.i)+1/(6+j)})
  rows.sort((a,b)=>b.weight-a.weight||a.i-b.i)
 }
 return rows.map(r=>r.hit)
}
