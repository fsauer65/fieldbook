import {spawn} from 'node:child_process'
import {leg,lengthText} from './public/route.js'

const limits={
 auto:{near:45,advance:350,side:40,finish:22,speed:60},
 bicycle:{near:20,advance:120,side:28,finish:14,speed:25},
 pedestrian:{near:10,advance:50,side:22,finish:10,speed:6}
}
export function distance(m,units='metric'){
 return lengthText(m,units,true)
}

// Linear reference along the actual shape, including bends and repeated roads.
export function tracker({path,steps,seconds},mode,getUnits=()=>'metric'){
 const cfg=limits[mode]
 if(!cfg||path.length<2||!steps.length)throw Error('Plan a road or trail route first.')
 const at=[0]
 for(let i=1;i<path.length;i++)at.push(at[i-1]+leg(path[i-1],path[i]).meters)
 const end=at.at(-1)
 if(!end)throw Error('Choose distinct route endpoints.')
 const turns=steps.map((step,index)=>({...step,index,at:at[step.shape]}))
 if(turns.some(t=>!Number.isFinite(t.at)))throw Error('Missing maneuver location.')
 // Weight progress by each maneuver's planned travel time. A mile on
 // a local street can take much longer than a mile on a highway.
 const segments=[]
 let elapsed=0
 for(const [i,turn] of turns.entries()){
  const finish=turns[i+1]?.at??end
  if(finish<=turn.at)continue
  if(!Number.isFinite(turn.seconds)||turn.seconds<0){elapsed=0;break}
  segments.push({start:turn.at,finish,elapsed,duration:turn.seconds})
  elapsed+=turn.seconds
 }
 function estimate(pos,time){
  if(!Number.isFinite(seconds)||seconds<=0)return
  const segment=elapsed&&segments.find(s=>pos<s.finish)
  const fraction=segment?
   (segment.elapsed+segment.duration*(pos-segment.start)/(segment.finish-segment.start))/elapsed:pos/end
  return {meters:end-pos,seconds:Math.max(0,seconds*(1-fraction)),time}
 }
 let segmentIndex,progress,lastFixTime,previousTime,furthest=0,announced='',state='',bad=0
 function locate([lat,lon],time){
  const scale=111195*Math.cos(lat*Math.PI/180)
  const reach=progress==null?Infinity:Math.min(500,50+cfg.speed*Math.max(0,time-previousTime)/1000)
  let best=Infinity,along
  for(let i=1;i<path.length;i++){
   if(progress!=null&&at[i]<progress-100)continue
   if(progress!=null&&at[i-1]>progress+reach)break
   const x=(path[i-1][1]-lon)*scale,y=(path[i-1][0]-lat)*111195
   const dx=(path[i][1]-path[i-1][1])*scale,dy=(path[i][0]-path[i-1][0])*111195
   const t=Math.min(1,Math.max(0,-(x*dx+y*dy)/(dx*dx+dy*dy||1)))
   const offset=at[i-1]+t*(at[i]-at[i-1])
   const gap=Math.hypot(x+t*dx,y+t*dy)
   if(progress!=null&&(offset>progress+reach||offset<progress-100))continue
   if(gap<best){
    best=gap;along=offset;segmentIndex=i-1
    // At a vertex use the outgoing segment, skipping duplicated via points.
    while(segmentIndex+1<at.length-1&&at[segmentIndex+1]<=offset)segmentIndex++
   }
  }
  return best<=cfg.side?along:null
 }
 function cue(status,text,index,key){
  const speak=key!==announced
  announced=key;state=status
  return {status,text,index,speak}
 }
 return (fix,now=Date.now())=>{
  if(!fix||!Number.isFinite(fix.time)||now-fix.time>=5000||fix.time>now){
   return cue('waiting',progress==null?'Waiting for GPS. Connect a receiver in the Receiver tab.':'GPS signal lost. Guidance paused.',-1,'waiting')
  }
  if(fix.time===lastFixTime&&state!=='waiting')return
  lastFixTime=fix.time
  const point=[fix.lat,fix.lon]
  const pos=locate(point,fix.time)
  if(pos==null||pos<furthest-cfg.side){
   if(++bad<2&&state==='tracking')return cue('checking','Checking position…',-1,announced)
   return cue('offroute','Off route. Guidance paused. Check your position and replan if needed.',-1,'offroute')
  }
  const initial=progress==null
  previousTime=fix.time;bad=0
  progress=pos;furthest=Math.max(furthest,pos)
  if(end-pos<=cfg.finish&&leg(point,path.at(-1)).meters<=cfg.finish){
   return cue('arrived','You have reached the end of the planned route.',steps.length-1,'arrived')
  }
  // A via stop is a waypoint, not the final arrival.
  const next=turns.find(t=>t.at>furthest-3&&!t.departure&&t.index<steps.length-1)
  const remaining=Math.max(0,(next?.at??end)-pos)
  const stage=remaining<=cfg.near?'near':remaining<=cfg.advance?'advance':'far'
  const instruction=next?.arrival?'You will reach your next stop.':next?.instruction||'You will reach the end of the planned route.'
  const departure=initial&&pos<15&&turns[0].departure&&stage!=='near'?turns[0].instruction+' ':''
  const text=departure+(remaining<6?instruction:'In '+distance(remaining,getUnits())+', '+instruction)
  const result=cue('tracking',text,next?.index??steps.length-1,(next?.index??'end')+'-'+stage)
  result.eta=estimate(pos,fix.time)
  if(mode==='auto')result.segmentIndex=segmentIndex
  return result
 }
}

export function speaker(launch=spawn){
 let child,error=''
 function stop(){
  if(child)child.kill()
  child=null
 }
 function say(text){
  stop();error=''
  const proc=child=launch(...(process.platform==='win32'?['powershell.exe',['-NoProfile','-NonInteractive','-Command',"$voice = New-Object -ComObject SAPI.SpVoice; $voice.Speak([Console]::In.ReadToEnd())"]]:process.platform==='linux'?['/usr/bin/espeak-ng',['--stdin']]:['/usr/bin/say',[]]),{stdio:['pipe','ignore','ignore']})
  function failed(){if(child===proc)error='Speech unavailable. Check the voices installed on this computer.'}
  proc.on('error',failed)
  proc.stdin.on('error',failed)
  proc.once('close',code=>{if(code!==0)failed();if(child===proc)child=null})
  proc.stdin.end(text.replace(/\[\[|\]\]/g,' ').slice(0,500)+'\n')
 }
 return {stop,say,get error(){return error}}
}

export function guidance(audio=speaker(),getUnits=()=>'metric'){
 let track,muted=false,current,route,id=0
 function stop(){
  audio.stop();track=null;current=null;muted=false
 }
 function status(){
  const limitKph=current?.segmentIndex==null?undefined:route.result.speedLimit?.(current.segmentIndex)
  return {active:!!track,muted,eta:current?.eta,limitKph,text:current?.text||'',index:current?.index??-1,error:audio.error||'',id}
 }
 function update(fix,now){
  if(!track)return
  const next=track(fix,now)
  if(!next)return
  current=next
  if(next.status==='checking')audio.stop()
  if(next.speak&&!muted)audio.say(next.text)
  if(next.status==='arrived')track=null
 }
 function setRoute(result,mode){
  stop();route=result?{result,mode}:null;return ++id
 }
 function command(action,key,fix){
  if(action==='test'&&!track){audio.say('Voice guidance test. In '+distance(200,getUnits())+', turn right onto Main Street.');return status()}
  if(key!==id)throw Error('Route changed. Plan the route again.')
  if(action==='stop')stop()
  else if(action==='start'&&route){
   stop();track=tracker(route.result,route.mode,getUnits);update(fix)
  }else if(track){
   if(action==='mute'){muted=true;audio.stop()}
   else if(action==='unmute'||action==='repeat'){
    muted=false
    const before=current
    update(fix)
    if(current&&(before===current||!current.speak)&&current.status!=='checking')audio.say(current.text)
   }else throw Error('Unknown voice control.')
  }else throw Error('Plan a road or trail route first.')
  return status()
 }
 return {status,update,setRoute,command,stop}
}
