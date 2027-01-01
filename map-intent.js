import {spawn} from 'node:child_process'
import {createInterface} from 'node:readline'
import {readerPath} from './runtime-paths.js'

// One request at a time. Keep the model warm between commands and release
// it after inactivity. Missing model, timeout or worker failure is a no-match.
let worker
export function closeMapIntent(){worker?.close()}
export function mapIntent(subject){
 if(typeof subject!=='string'||!/^[a-z0-9 ]{1,120}$/.test(subject)||worker?.pending)return null
 if(!worker){
  const child=spawn(readerPath,['-IB','map-intent.py'],{stdio:['pipe','pipe','ignore']})
  const state=worker={child}
  state.close=()=>{
   if(worker!==state)return
   worker=null
   clearTimeout(state.timer)
   state.pending?.(null)
   child.kill()
  }
  child.on('error',state.close)
  child.stdin.on('error',state.close)
  child.once('close',state.close)
  createInterface({input:child.stdout}).on('line',line=>{
   if(worker!==state)return
   try{state.pending?.(JSON.parse(line))}catch{return state.close()}
   state.pending=null
   clearTimeout(state.timer)
   state.timer=setTimeout(state.close,60000)
  })
 }
 return new Promise(resolve=>{
  clearTimeout(worker.timer)
  worker.pending=resolve
  worker.timer=setTimeout(worker.close,4000)
  worker.child.stdin.write(JSON.stringify(subject)+'\n')
 })
}
