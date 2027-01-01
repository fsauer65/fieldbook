import {directions} from './direction-languages.js'
import {translate} from './translate.js'

// Keep road names out of translation. Verify markers and numbers before
// restoring the original names, including those written in another script.
function prepare([source,names=[]]){
 const saved=[]
 let text=source
 for(const name of [...new Set(names)].sort((a,b)=>b.length-a.length)){
  if(!name||!text.includes(name))continue
  text=text.replaceAll(name,()=>{saved.push(name);return '@'+saved.length+'@'})
 }
 function restore(line){
  const output=line.trim()
  const numbers=s=>s.match(/\d+/g)?.join('|')||''
  const markers=s=>s.match(/@\d+@/g)?.join('|')||''
  if(!output||output===text||output.length>text.length*4+40||/[\n\r<>]/.test(output)||
    numbers(output)!==numbers(text)||markers(output)!==markers(text))return null
  return output.replace(/@(\d+)@/g,(_,i)=>saved[i-1]??'')
 }
 return {text,restore}
}

async function batch(language,entries,signal,run){
 const rows=entries.map(prepare)
 const text=rows.map(({text},i)=>(rows.length===1?'':(i+1)+'. ')+text).join('\n')
 const result=await run({from:'en',to:language,text},signal,{background:true})
 if(rows.length===1)return [rows[0].restore(result.text)]
 const lines=result.text.trim().split(/\n+/)
 // Never associate one turn's translation with a different maneuver.
 if(lines.length!==rows.length||lines.some((s,i)=>!s.trim().startsWith((i+1)+'. ')))return null
 return rows.map(({restore},i)=>restore(lines[i].trim().slice(3)))
}

export async function translateCue(language,source,names,signal,run=translate){
 return (await batch(language,[[source,names]],signal,run))[0]
}

export function lookAhead({steps,language,through=[]},run=translate){
 const cache=new Map(),failed=new Set(),indexes=new Map(),updates=[]
 let first=0,cursor=0,job,closed=false,size=6
 const words=directions.en
 const rows=steps.map(({instruction,names},index)=>{
  if(!indexes.has(instruction))indexes.set(instruction,[])
  indexes.get(instruction).push(index)
  return [instruction,names]
 })
 const extras=[words.now,words.end,words.arrived,words.lost,words.offroute,words.unavailable,words.waiting,words.checking]
 if(steps.slice(0,-1).some(s=>s.arrival))extras.unshift(words.stop)
 for(const {rampCue} of steps)if(rampCue&&!extras.includes(rampCue))extras.push(rampCue)
 const arrivals=steps.flatMap(step=>[step.approach,step.reached].filter(Boolean).map(text=>[text,step.placeName?[step.placeName]:[]]))
 for(const lane of [...steps.map(s=>s.lane),...through]){
  if(lane&&!extras.includes(lane.text))extras.push(lane.text)
 }
 const all=rows.concat(arrivals,extras.map(s=>[s]))
 function missing([s]){return !cache.has(s)&&!failed.has(s)}
 function priority(){return rows.slice(first,first+6).find(missing)}
 function next(){
  while(cursor<all.length&&!missing(all[cursor]))cursor++
  const entries=new Map()
  let length=0
  function include(row){
   const [source]=row
   if(!missing(row)||entries.has(source))return true
   if(entries.size===size||length+source.length+5>1100&&entries.size)return false
   entries.set(source,row)
   length+=source.length+5
   return true
  }
  // Start at planning time. If GPS jumps ahead, backfill earlier turns later.
  for(const row of rows.slice(first,first+6))if(!include(row))break
  for(let i=cursor;i<all.length&&entries.size<size;i++)if(!include(all[i]))break
  return [...entries.values()]
 }
 async function pump(){
  if(job||closed)return
  const entries=next()
  if(!entries.length)return
  const controller=new AbortController()
  job={entries,controller}
  try{
   const results=await batch(language,entries,controller.signal,run)
   if(controller.signal.aborted)return
   // Some languages change list numbering. Retry individually in that case.
   if(!results){size=1;return}
   entries.forEach(([source],i)=>{
    const value=results[i]
    if(!value){failed.add(source);return}
    cache.set(source,value)
    for(const index of indexes.get(source)||[])updates.push([index,value])
   })
  }catch(e){
   if(!controller.signal.aborted&&e.code!=='TRANSLATOR_BUSY'){
    for(const [source] of entries)failed.add(source)
   }
  }finally{
   job=null
   if(!closed)pump()
  }
 }
 function advance(index){
  if(closed||index<0||index===first)return
  first=index
  const urgent=priority()
  if(job&&urgent&&!job.entries.some(([s])=>s===urgent[0]))job.controller.abort()
  pump()
 }
 function status(after=0){
  return {rows:updates.slice(after),count:updates.length,pending:!!job}
 }
 function close(){closed=true;job?.controller.abort()}
 pump()
 return {advance,status,close,get:source=>cache.get(source)}
}
