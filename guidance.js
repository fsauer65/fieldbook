import {speech} from './speech.cjs'
import {numberedStreet} from './nationwide.js'
import {lookAhead,translateCue} from './route-translation.js'
import {directions,directionLanguage,approachPrompt,stopReached} from './direction-languages.js'
import {leg} from './public/route.js'

const limits={
 auto:{now:15,near:65,advance:300,feet:1000,side:40,finish:22,speed:60},
 bicycle:{now:7,near:20,advance:120,feet:400,side:28,finish:14,speed:25},
 pedestrian:{now:4,near:10,advance:50,feet:150,side:22,finish:10,speed:6}
}
const mile=1609.344
const mileFractions={
 en:['a quarter of a mile','half a mile','three quarters of a mile'],
 de:['einer Viertelmeile','einer halben Meile','einer Dreiviertelmeile'],
 es:['un cuarto de milla','media milla','tres cuartos de milla'],
 fr:['un quart de mile','un demi-mile','trois quarts de mile'],
 it:['un quarto di miglio','mezzo miglio','tre quarti di miglio'],
 nl:['een kwart mijl','een halve mijl','driekwart mijl'],
 pt:['um quarto de milha','meia milha','três quartos de milha']
}
export function distance(m,units='metric',language='en',driving=false){
 const imperial=units==='imperial'
 const short=imperial?m/.3048:m
 let step=imperial?5:short>=500?100:short>=200?50:short>=50?10:5
 if(driving&&m>limits.auto.near)step=imperial||short>=500?100:50
 // Opening and delayed calls can fall between milestones. Only use a
 // fraction when it is close to the actual distance, otherwise use feet.
 if(imperial&&m<mile){
  const quarters=Math.round(m*4/mile)
  const phrase=mileFractions[language]?.[quarters-1]
  if(phrase&&Math.abs(m-quarters*mile/4)<=quarters*mile/40)return phrase
  if(short>=1200)step=short>=1800?500:100
  else if(driving&&short>=150&&short<250)step=50
 }
 const rounded=Math.max(step,Math.round(short/step)*step)
 const far=imperial?m>=mile*.95:rounded>=1000
 const unit=imperial?(far?'mile':'foot'):(far?'kilometer':'meter')
 const long=m/(imperial?mile:1000)
 const value=!far?rounded:Math.round(long*2)/2
 return new Intl.NumberFormat(directions[language]?.locale??language,{
  style:'unit',unit,unitDisplay:'long',maximumFractionDigits:far?1:0
 }).format(value)
}

// Linear reference along the actual shape, including bends and repeated roads.
export function tracker({path,steps,seconds,signalsBetween,stopsBetween,through=[],language='en'},mode,getUnits=()=>'metric',translations,gpsOrigin){
 const words=directionLanguage(language)
 const cfg=limits[mode]
 if(!cfg||path.length<2||!steps.length)throw Error('Plan a road or trail route first.')
 // A live origin can be inside a building or parking lot. Allow only the
 // short gap below the map's 150 ft access warning, until the first match.
 const departureLimit=150*.3048
 let departing=gpsOrigin&&leg(gpsOrigin,path[0]).meters<departureLimit
 const at=[0]
 for(let i=1;i<path.length;i++)at.push(at[i-1]+leg(path[i-1],path[i]).meters)
 const end=at.at(-1)
 const lanePoints=through.map(lane=>({...lane,at:at[lane.shape]}))
 let lastLane,lanesQuietUntil=0,lastLaneTurn=-1
 if(!end)throw Error('Choose distinct route endpoints.')
 const turns=steps.map((step,index)=>({...step,index,at:at[step.shape]}))
 if(turns.some(t=>!Number.isFinite(t.at)))throw Error('Missing maneuver location.')
 // Keep the route geometry for matching a return through the same lot.
 // For guidance, replace the aisle maneuvers with one entrance cue.
 const lots=turns.filter(t=>t.arrival&&t.parking).map(t=>{
  const {shape,side}=t.parking,entry=at[shape]
  const lane=turns.find(s=>s.shape===shape)?.lane
  return {...t,shape,at:entry,finish:t.at,exit:at[t.parking.exitShape]??t.at,entered:entry+Math.min(5,(t.at-entry)/2),
   type:side==='right'?10:side==='left'?15:8,lane,arrival:false,entry:true,instruction:t.approach}
 })
 const lastLot=lots.find(l=>l.index===steps.length-1)
 const maneuvers=turns.filter(t=>!t.departure&&t.index<steps.length-1&&
  !lots.some(l=>t.at>=l.at&&(t.index<=l.index||t.at<l.exit))).concat(lots).sort((a,b)=>a.at-b.at)
 const completed=t=>t.parking?lots.find(l=>l.index===t.index).entered:t.at-cfg.finish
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
 let previewedStop=-1,visited=-1
 let approachTurn,approachSpeeds=[]
 let reminderTurn,shortReminder,lastDistanceCall
 let openingTurn=-1,lastNow=-1,quietUntil=0,lastApproach=-1,pairedIndex=-1
 let segmentIndex,progress,lastFixTime,previousTime,furthest=0,covered=0,announced='',state='',bad=0
 const completedCount=()=>turns.filter(t=>t.arrival&&t.index<steps.length-1&&completed(t)<=furthest).length
 function locate([lat,lon],time){
  const scale=111195*Math.cos(lat*Math.PI/180)
  // At departure GPS drift can put us closer to a return leg than the
  // outbound road. Only search locally until we have a progress anchor.
  const atDeparture=departing&&leg([lat,lon],path[0]).meters<departureLimit&&leg([lat,lon],gpsOrigin).meters<=cfg.side
  const nearStart=atDeparture||furthest<=cfg.side&&leg([lat,lon],path[0]).meters<=cfg.side
  let ahead=Infinity
  if(progress!=null){
   const gap=Math.max(0,time-previousTime)/1000
   const reach=50+cfg.speed*gap
   ahead=progress+Math.min(500,reach)
   if(gap>=30){
    // After sleep search the current leg, without jumping over an
    // unvisited stop or onto the return leg at a loop's origin.
    const stop=turns.find(t=>t.arrival&&completed(t)>furthest)
    ahead=Math.min(progress+reach,stop?.at??end)
    if(nearStart)ahead=Math.min(ahead,furthest+cfg.side)
   }
  }
  else if(nearStart&&end>2*cfg.side)ahead=cfg.side
  // A shopper may turn back from a space before ever reaching the pin.
  // Once the lot is visited, allow a match on its outbound aisle. Prefer
  // it on a retraced segment only after measurable reverse progress.
  const lot=lots.find(l=>l.exit>l.finish&&furthest>=l.entered&&furthest<=l.finish)
  if(lot)ahead=Math.max(ahead,lot.exit)
  let best=Infinity,along
  for(let i=1;i<path.length;i++){
   if(at[i]<furthest-cfg.side)continue
   if(at[i-1]>ahead)break
   const x=(path[i-1][1]-lon)*scale,y=(path[i-1][0]-lat)*111195
   const dx=(path[i][1]-path[i-1][1])*scale,dy=(path[i][0]-path[i-1][0])*111195
   const t=Math.min(1,Math.max(0,-(x*dx+y*dy)/(dx*dx+dy*dy||1)))
   const offset=at[i-1]+t*(at[i]-at[i-1])
   const gap=Math.hypot(x+t*dx,y+t*dy)
   // Filter passed segments before choosing the closest one. Otherwise
   // the outbound side of a retraced road wins ties on the return trip.
   if(offset>ahead||offset<furthest-cfg.side)continue
   // Opposite traversals of the same road differ by floating point noise.
   // Prefer the first matching leg until it would take us backwards.
   const forward=along<furthest&&offset>=furthest&&offset-furthest<=furthest-along+5
   const returning=lot&&along>=lot.at&&along<furthest-8&&offset>lot.finish&&offset<=lot.exit
   if(gap<best-.01||Math.abs(gap-best)<=.01&&(forward||returning)){
    best=gap;along=offset;segmentIndex=i-1
    // At a vertex use the outgoing segment, skipping duplicated via points.
    while(segmentIndex+1<at.length-1&&at[segmentIndex+1]<=offset)segmentIndex++
   }
  }
  if(best>cfg.side){
   if(!atDeparture)return null
   segmentIndex=0
   return 0
  }
  departing=false
  // Fractional shape index lets the map split long segments at the fix.
  if(along>=furthest){
   const length=at[segmentIndex+1]-at[segmentIndex]
   covered=segmentIndex+(length?(along-at[segmentIndex])/length:0)
  }
  return along
 }
 function cue(status,text,index,key){
  const speak=key!==announced
  announced=key;state=status
  if(translations&&status!=='tracking'){
   const translated=translations.get(text)
   return {status,text:translated||text,index,speak,covered,language:translated?language:'en'}
  }
  return {status,text,index,speak,covered,language}
 }
 return (fix,now=Date.now(),speaking=false)=>{
  if(!fix||!Number.isFinite(fix.lat)||!Number.isFinite(fix.lon)||!Number.isFinite(fix.time)||now-fix.time>=5000||fix.time>now){
   return cue('waiting',progress==null?words.waiting:words.lost,-1,'waiting')
  }
  if(fix.time===lastFixTime&&state!=='waiting')return
  lastFixTime=fix.time
  const point=[fix.lat,fix.lon]
  const pos=locate(point,fix.time)
  if(pos==null){
   if(++bad<2)return cue('checking',words.checking,-1,announced)
   const result=cue('offroute',words.offroute,-1,'offroute')
   // Keep each unvisited via and always keep the final destination,
   // even when it is also the start of a loop.
   result.completed=progress==null?0:completedCount()
   return result
  }
  const initial=progress==null
  // Prefer receiver speed over drift between positions. With position-only
  // receivers, estimate forward travel from consecutive matched fixes.
  const dt=(fix.time-previousTime)/1000
  const measured=Number.isFinite(fix.speedMps)&&fix.speedMps>=0
  const speed=measured?fix.speedMps:dt>=.1&&dt<=1.5?Math.max(0,(pos-progress)/dt):null
  const stopped=measured&&speed<(mode==='pedestrian'?0.2:0.5)
  const resumed=!initial&&dt>=30
  if(resumed||state==='waiting'||state==='offroute'){
   reminderTurn=undefined;shortReminder=undefined;lastDistanceCall=undefined
   announced='';openingTurn=lastLaneTurn=lastApproach=pairedIndex=-1;quietUntil=0
  }
  previousTime=fix.time;bad=0
  progress=pos;furthest=Math.max(furthest,pos)
  if(lastLot?furthest>=lastLot.entered:end-pos<=cfg.finish&&leg(point,path.at(-1)).meters<=cfg.finish){
   covered=path.length-1
   const arrival=cue('arrived',turns.at(-1).reached||words.arrived,steps.length-1,'arrived')
   arrival.queue=true
   return arrival
  }
  // Roadside stops used to vanish when the next maneuver advanced past
  // them. Announce the crossing once, even on a retraced shopping route.
  const parked=lots.find(l=>furthest>=l.entered&&furthest<=l.finish)
  const reached=parked||turns.find(t=>t.arrival&&!t.parking&&t.reached&&t.index>=visited&&
   t.index<steps.length-1&&furthest>=completed(t)&&furthest<=t.at+cfg.finish)
  if(reached){
   // Credit the inbound aisle without moving the GPS fix or the matching
   // window. A driver can leave from a space well short of the pin.
   if(parked)covered=turns[parked.index].shape
   const message=reached.reached||stopReached(language)
   const localized=translations?.get(message)
   const stop=cue('tracking',localized||message,reached.index,'stop-'+reached.index)
   if(translations&&!localized)stop.language='en'
   stop.speak=reached.index>visited
   stop.eta=estimate(parked?.finish??pos,fix.time)
   stop.queue=true
   stop.atStop=true
   visited=Math.max(visited,reached.index)
   return stop
  }
  const next=maneuvers.find(t=>t.entry?t.entered>furthest:t.at>furthest+(t.arrival?cfg.finish:-3))
  const remaining=Math.max(0,(next?.at??end)-pos)
  // Leave time to hear the direction before reaching the mapped turn.
  // A threshold can be crossed just after a fix. Allow a full GPS interval,
  // the age of this fix and half a second for prepared audio to start.
  // Braking should not keep moving the cue closer to the intersection.
  // Retain recent approach speeds only for this maneuver, and forget them
  // at a standstill, after a gap, or when the route match is lost.
  let velocity=speed??0
  if(mode==='auto'){
   if(approachTurn!==next||state!=='tracking'||stopped||dt>2||dt<=0)approachSpeeds=[]
   approachTurn=next
   if(next&&!next.arrival&&!stopped){
    approachSpeeds=approachSpeeds.filter(sample=>fix.time-sample.time<5000)
    if(speed!=null)approachSpeeds.push({time:fix.time,speed})
    for(const sample of approachSpeeds)velocity=Math.max(velocity,sample.speed)
   }
  }
  const interval=dt>=.1&&dt<=2?dt:1
  const latency=interval+Math.min(1,(now-fix.time)/1000)+.5
  // Allow more lead for a full left/right turn after a sustained approach.
  // One high reading or a short leg after another turn should not extend it.
  const fast=next?.streetTurn&&approachSpeeds.filter(sample=>sample.speed>=15)
  const sustained=fast?.length>=2&&fast.at(-1).time-fast[0].time>=2000
  const target=next?.ramp?Math.max(3,velocity*2):Math.max(cfg.now,velocity*(sustained?4:3.5))
  const turnWindow=mode==='auto'
   ?Math.min(next?.ramp||sustained?120:90,target+velocity*latency)
   :Math.max(cfg.now,Math.min(2*cfg.now,velocity*1.2))
  // Latch the final cue through small GPS reversals at the intersection.
  const immediate=next&&!next.arrival&&(next.index===lastNow||next.at-furthest<=turnWindow)
  const units=getUnits(),index=next?.index??steps.length-1
  // Give drivers more lane-selection time without adding another reminder.
  const imperial=units==='imperial'
  const early=mode==='auto'&&(next?.ramp||speed>=20)
  const advance=early?(imperial?mile/2:500)
   :imperial?cfg.feet*.3048:cfg.advance
  // Pick a single shorter milestone when the opening cue would crowd
  // the usual reminder. Keep it fixed as GPS readings change.
  if(reminderTurn!==next){
   reminderTurn=next
   shortReminder=undefined
   if(mode==='auto'&&!early&&next&&!next.arrival&&remaining>=150&&remaining<advance*1.6){
    shortReminder=remaining>=240?[500,150]:[200,50]
   }
  }
  const reminder=shortReminder&&!early?(imperial?shortReminder[0]*.3048:shortReminder[1]):advance
  // Crossing a threshold is monotonic even when the receiver jitters.
  const left=(next?.at??end)-furthest
  const approaching=left<=advance
  const due=left<=reminder
  // Early distance calls are independent of road class and lane timing.
  // Keep the stage latched after passing it, even across a GPS reversal.
  const first=imperial?2*mile:2000,second=first/2
  const milestone=left<=second?second:left<=first?first:0
  // Keep the same stage across GPS jitter, even if the car stops or speeds up.
  const outer=imperial?500*.3048:150,inner=imperial?200*.3048:50
  const close=mode==='auto'&&next&&!next.arrival&&due?
   (left<=inner?inner:left<=outer?outer:0):0
  const extra=close>0&&lastApproach===index
  const stage=immediate?'now':close===inner?'inner':close===outer?'outer':
   due?'advance':milestone===first?'first':milestone?'second':'far'
  // The router can phrase two closely spaced turns as one instruction.
  // Never mix its English prompts into AI-translated directions.
  const upcoming=turns[index+1]
  const thenMeters=next?.km!=null?next.km*1000:upcoming?.at-next?.at
  // Valhalla embeds a rounded metric distance in some combined cues.
  // Use the banner's original leg length before preparing or speaking it.
  let paired=!translations&&next?.paired
  if(paired&&imperial&&thenMeters>0){
   paired=paired.replace(/(,\s*(?:in|over|en|dans|tra)\s+)\d+(?:[.,]\d+)?\s*(?:meter[sn]?|m[eè]tres?|metros?|metri)\s*(?=,)/iu,
    (_,lead)=>lead+distance(thenMeters,units,language,mode==='auto'))
  }
  const approach=next?.arrival?next.approach:!next?turns.at(-1).approach:undefined
  const instruction=approach||(next?.arrival?words.stop:paired||next?.instruction||words.end)
  const leaving=(initial||resumed)&&turns.find(t=>t.departure&&Math.abs(t.at-pos)<=cfg.finish&&!lots.some(l=>l.finish===t.at))
  const departure=leaving&&!immediate&&remaining>cfg.near?leaving.instruction:''
  const translated=translations?.get(instruction)
  const start=departure&&translations?.get(departure)
  // Speak a complete cue in one language. Never wait for inference at a turn.
  const ready=translated&&(!departure||start)
  const spoken=translations&&!ready?'en':language
  const prefix=ready?'':words.prefix+' '
  const nowWord=ready?translations.get(words.now):words.now
  const threshold=close||(due?reminder:milestone)
  const callDistance=remaining>=threshold*.9&&remaining<=threshold?threshold:remaining
  const lead=immediate||remaining<6?'':prefix+distance(callDistance,units,spoken,mode==='auto')+', '
  const base=ready?translated:instruction
  function finalTurn(){
   // Keep the full exit details on screen and in the advance call. At
   // the split lead with the action, preserving closely paired turns.
   if(mode==='auto'&&next?.rampCue&&!paired){
    const cue=ready?translations.get(next.rampCue):next.rampCue
    if(cue)return cue
   }
   if(!nowWord)return base
   if(spoken==='nl'&&/^Sla /i.test(base))return base.replace(/^Sla /i,'Sla nu ')
   return nowWord+', '+base.replace(/^(Turn|Keep|Take|Continue|Head|Merge|Exit|Enter|Make)\b/,v=>v.toLowerCase())
  }
  const maneuver=immediate?finalTurn():base
  const opening=departure?(ready?start:departure)+' ':''
  const text=opening+(approach&&spoken==='en'&&lead?
   maneuver.replace(/\.$/,'')+' in '+distance(callDistance,units,spoken,true)+'.':lead+maneuver)
  const prior=announced
  const result=cue('tracking',text,index,index+'-'+stage)
  if(mode==='auto'&&immediate&&furthest>next.at){
   // Keep the three-meter map tolerance without starting a missed cue
   // on the outbound street when a GPS update skipped the turn.
   result.speak=false
  }else if(stopped&&!initial&&result.speak){
   // Still give the opening instruction when parked. Recheck anything
   // else against the current distance once the receiver reports motion.
   result.speak=false
   announced=prior
  }else if(immediate&&result.speak){
   // Let an unusually long call for this same turn finish. A different
   // imminent maneuver still takes priority over the previous turn.
   // The opening distance cue can be just one GPS tick before "now".
   // Keep the banner current without speaking that same turn twice.
   // The final cue takes priority over an optional slow-speed reminder.
   if(speaking&&lastApproach===index&&!lastDistanceCall?.extra||pairedIndex===index&&(speaking||fix.time<quietUntil)||
      openingTurn===index&&fix.time<quietUntil)result.speak=false
   if(result.speak&&paired)pairedIndex=index+1
   lastNow=index
   quietUntil=fix.time+4000
  }else if(!immediate&&result.speak){
   // Wait for the previous instruction to finish. Do not start another
   // distance call if the final turn is less than five seconds away.
   if(speaking||fix.time<quietUntil){
    result.speak=false
    announced=prior
   }else if(!due&&milestone&&lastDistanceCall?.index===index&&
     (left<milestone*.9||lastDistanceCall.meters<milestone+(imperial?mile:1000)/4)){
    // Don't catch up a missed warning or repeat a rounded opening call.
    result.speak=false
   }else if(extra){
    // Don't chase a missed milestone, repeat a short opening cue or
    // start an optional call without seven seconds before the final cue.
    result.speak=lastDistanceCall?.index===index&&lastDistanceCall.meters>=close*1.6&&
     left>=close*.9&&remaining<=close*1.1&&speed!=null&&speed>0&&
     left-turnWindow>=Math.max(speed,velocity)*7&&!paired
   }else if(!initial&&(lastApproach===index||(speed==null?remaining<=cfg.near:remaining-turnWindow<speed*5))){
    // The first matched fix needs an instruction even on a short first leg.
    // Only subsequent reminders can be skipped for lack of time.
    result.speak=false
   }
   if(result.speak){
    // A short leg's initial call replaces the usual approach reminder.
    if(initial&&leaving&&mode==='auto'&&!next?.ramp&&remaining<=cfg.near)openingTurn=index
    lastDistanceCall={index,meters:callDistance,extra}
    if(due||remaining<reminder*1.6)lastApproach=index
    quietUntil=fix.time+5000
   }
  }
  // Use lane data at the actual decision point. Never announce a distant
  // exit lane while driving through intervening motorway junctions.
  const intervening=mode==='auto'&&remaining>advance&&
   lanePoints.find(l=>l.at>furthest&&l.at<next?.at)
  const junction=remaining>advance+850&&intervening&&intervening.at-furthest<=800?intervening:undefined
  // A short leg's first call also serves as its approach reminder.
  const earlyLane=result.speak&&next?.streetTurn&&remaining<advance*1.6&&!lanePoints.some(l=>l.at>furthest&&l.at<next?.at)
  const lane=(approaching||earlyLane)&&!immediate?next?.lane:junction
  let approachHint
  if(lane){
   result.lanes=lane.active
   const hint=ready?translations.get(lane.text):lane.text
   if(hint&&junction){
    result.text=hint+' '+text
    const repeat=lastLane?.text===hint&&junction.at-lastLane.at<5000
    if(repeat)lastLane.at=junction.at
    if(!repeat&&!result.speak&&!speaking&&!stopped&&fix.time>=Math.max(quietUntil,lanesQuietUntil)&&
       junction.at-furthest>Math.max(80,(speed??0)*5)){
     result.speak=true
     result.voiceText=hint
     lastLane={text:hint,at:junction.at}
     lanesQuietUntil=fix.time+15000
     quietUntil=fix.time+4000
    }
   }else if(hint&&lastLaneTurn!==index){
    // A short leg can consume the approach reminder before the lanes
    // appear. Give just the missing advice once the prior call finishes.
    const room=remaining-turnWindow
    if(result.speak&&room>Math.max(40,(speed??0)*7)){
     approachHint=hint
     result.text=text+' '+hint
     lastLaneTurn=index
    }else if(!result.speak&&!speaking&&!stopped&&fix.time>=quietUntil&&room>Math.max(40,(speed??0)*4)){
     result.speak=true
     result.voiceText=hint
     lastLaneTurn=lastApproach=index
     quietUntil=fix.time+4000
    }
   }
  }
  let light,stop
  // Reevaluate for the banner even between spoken cues. Only describe
  // the second sign when the first is still clearly ahead.
  if(mode==='auto'&&(approaching||remaining<advance*1.6)&&!immediate&&next?.streetTurn&&!next.arrival){
   const signals=signalsBetween?.(segmentIndex,next.shape)
   if(signals?.at(-1)===next.shape){
    const groups=[]
    for(const i of signals){
     if(!groups.length||at[i]-groups.at(-1)>30)groups.push(at[i])
    }
    if(groups.length===1||groups.length===2&&groups[0]-pos>=Math.max(35,(speed??0)*3)&&
       next.at-groups[0]>=75&&remaining-turnWindow>Math.max(65,(speed??0)*9))light=groups.length===2
   }else{
    const signs=stopsBetween?.(segmentIndex,next.shape)
    if(signs?.at(-1)===next.shape){
     if(signs.length===1)stop=false
     else if(signs.length===2&&at[signs[0]]-pos>=Math.max(35,(speed??0)*3)&&
       next.at-at[signs[0]]>=75&&remaining-turnWindow>Math.max(65,(speed??0)*9))stop=true
    }
   }
  }
  const landmark=light!=null||stop!=null
  const sayLandmark=landmark&&result.speak&&!result.voiceText&&remaining-turnWindow>Math.max(45,(speed??0)*(paired?8:5))
  if(approachHint||sayLandmark){
   result.voiceText=opening+approachPrompt(spoken,maneuver,lead,sayLandmark?light:null,approachHint,sayLandmark?stop:null)
  }
  // A short approach after a turn can fit entirely inside the normal
  // voice cooldown. Include the stop in the turn cue instead of losing it.
  // Only prepare on quiet fixes. The tracker still decides whether and when to speak.
  const prepare=!immediate&&!result.speak&&!speaking&&next&&!next.arrival
  let finalText=prepare?finalTurn():''
  if((prepare||result.speak&&immediate)&&!paired&&upcoming?.arrival&&!upcoming.parking&&upcoming.approach&&
     upcoming.at-next.at>0&&upcoming.at-next.at<=180){
   const detail=ready?translations.get(upcoming.approach):upcoming.approach
   if(detail){
    const span=distance(upcoming.at-next.at,units,spoken,true)
    const phrase=spoken==='en'?detail.replace(/\.$/,'')+' in '+span+'.':prefix+span+', '+detail
    if(prepare)finalText+=' '+phrase
    else{
     result.voiceText=(result.voiceText||text)+' '+phrase
     previewedStop=upcoming.index
    }
   }
  }
  if(prepare)result.prepare={text:finalText,names:[...(next.names||[]),...(paired?turns[index+1]?.names||[]:[])]}
  // The suggested side applies after turning. Keep it visible, but save
  // the spoken advice for the turn itself, not every distance reminder.
  if(!immediate&&next?.sidewalk&&!paired&&text.endsWith(' '+next.sidewalk)){
   result.voiceText=text.slice(0,-next.sidewalk.length-1)
  }
  if(index===previewedStop)result.speak=false
  if(result.speak)result.names=[...(departure?leaving.names||[]:[]),...(next?.names||[]),...(paired?turns[index+1]?.names||[]:[])]
  result.language=spoken
  // Keep the map on the current maneuver even during paired or suppressed speech.
  const label=approach||(next?.arrival?words.stop:next?.instruction||words.end)
  // Preview the upcoming turn lanes from the first fix. A nearer
  // motorway decision takes priority without changing speech timing.
  const visualLane=intervening?junction:next?.lane
  const following=maneuvers.find(t=>t.index>index)
  const showThen=next&&!next.entry&&!next.arrival&&following&&!following.arrival&&following.index===index+1

  const translatedLabel=translations?.get(label)
  const visual=translatedLabel||label
  const visualLanguage=translations&&!translatedLabel?'en':language
  const display=landmark?approachPrompt(visualLanguage,visual,'',light,null,stop):visual
  if(display!==visual)result.displayText=result.text.replace(visual,()=>display)
  result.turn={time:fix.time,meters:remaining,instruction:display,type:next?.type,
   then:showThen?{type:following.type,meters:thenMeters,
    label:({nl:'Daarna',de:'Dann',fr:'Puis',es:'Luego',it:'Poi',pt:'Depois'})[language]||'Then',
    instruction:translations?.get(following.instruction)||following.instruction}:undefined,
   arrival:!next||next.arrival,lanes:visualLane?.active,directions:visualLane?.directions,
   hint:visualLane&&(translations?.get(visualLane.text)||visualLane.text)}
  result.completed=completedCount()
  result.eta=estimate(pos,fix.time)
  if(lastLot&&result.eta){
   result.eta.meters=Math.max(0,lastLot.at-pos)
   result.eta.seconds=Math.max(0,result.eta.seconds-estimate(lastLot.at,fix.time).seconds)
  }
  if(mode==='auto')result.segmentIndex=segmentIndex
  return result
 }
}

// Normalize only the audio sent to the voice. Keep original street names
// in the route, on the map and in the text passed to translation.
const numbers='zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen'.split(' ')
const ordinals='zeroth first second third fourth fifth sixth seventh eighth ninth tenth eleventh twelfth thirteenth fourteenth fifteenth sixteenth seventeenth eighteenth nineteenth'.split(' ')
const tens=['','','twenty','thirty','forty','fifty','sixty','seventy','eighty','ninety']
function englishOrdinal(n){
 if(n<20)return ordinals[n]
 if(n<100){
  const word=tens[Math.floor(n/10)]
  return n%10?word+'-'+ordinals[n%10]:word.slice(0,-1)+'ieth'
 }
 const base=n>=1000?1000:100
 const word=numbers[Math.floor(n/base)]+(base===1000?' thousand':' hundred')
 return word+(n%base?' '+englishOrdinal(n%base):'th')
}
function spokenDirections(text,names){
 // Expand only numbered streets identified by the router. Deliver one
 // complete utterance so the selected voice can phrase the entire turn.
 return text.replace(/\b([1-9]\d{0,3})(?:st|nd|rd|th)\b/gi,(word,digits,at)=>{
  if(numberedStreet(digits)!==word.toLowerCase())return word
  for(const name of names){
   let i=name.indexOf(word)
   while(i>=0){
    if(at>=i&&text.startsWith(name,at-i))return englishOrdinal(Number(digits))
    i=name.indexOf(word,i+1)
   }
  }
  return word
 })
}

export function speaker(player=speech(undefined,undefined,{navigation:true})){
 let generation=0,error='',speaking=false,playback
 function stop(){
  generation++
  speaking=false
  player.stop()
  error=''
 }
 function say(text,language='en',names=[],queue=false){
  if(queue&&speaking){
   const id=generation
   return playback.then(()=>{if(id===generation)return say(text,language,names)})
  }
  return playback=play(text,language,names)
 }
 async function play(text,language,names){
  stop()
  const id=generation
  speaking=true
  try{
   // Wait for voice discovery before playback so a canceled cue stays canceled.
   await player.handle('languages')
   if(id!==generation)return
   const message=await player.handle('play',language,spokenDirections(text,names).slice(0,500))
   if(id===generation&&typeof message==='string')error=message
  }catch{
   if(id===generation)error='Selected voice unavailable. Check Settings → Speech.'
  }finally{if(id===generation)speaking=false}
 }
 function prepare(language,text='',names=[]){
  if(!speaking)player.prepare?.(language,spokenDirections(text,names).slice(0,500))
 }
 return {stop,say,prepare,get speaking(){return speaking},get error(){return error}}
}

export function guidance(audio=speaker(),getUnits=()=>'metric',run){
 const delay=10000,retryDelay=30000
 let translations,testController,request,lastFix,offSince,retryAt=0,revision=0
 function cancelReroute(){
  request?.abort();request=null
  offSince=undefined;retryAt=0
 }
 let started=false,track,current,route,parking,id=0,rerouteRevision=0
 function cancelParking(){
  parking?.abort()
  parking=null
 }
 function optimize(){
  if(!route?.improve)return
  const job=parking=new AbortController(),base=route
  // Yield to the initial response before comparing entrances and exits.
  setImmediate(async()=>{
   try{
    if(job.signal.aborted)return
    const result=await base.plan(base.points,job.signal,true)
    if(job!==parking||base!==route||!track||request)return
    if(JSON.stringify(result.path)===JSON.stringify(base.result.path))return
    const local=result.language&&!directions[result.language]?lookAhead(result,run):null
    const replacement=tracker(result,base.mode,getUnits,local,base.gpsOrigin)
    translations?.close()
    translations=local
    track=replacement
    route={...base,result}
    revision++
    const previous=current?.status==='tracking'?base.result.steps[current.index]:null
    current=null
    if(lastFix)update(lastFix,Date.now(),previous)
   }catch{
    // The displayed route remains usable if parking comparisons fail.
   }finally{if(job===parking)parking=null}
  })
 }
 function stop(){
  cancelParking();cancelReroute();testController?.abort();audio.stop();track=null;current=null;lastFix=null;started=false
 }
 function status(after,key=id,seen=0,signalBox){
  const limitKph=current?.segmentIndex==null?undefined:route.result.speedLimit?.(current.segmentIndex)
  const changed=key===id&&revision>seen
  const visible=key===id&&Array.isArray(signalBox)&&signalBox.length===4&&signalBox.every(Number.isFinite)
  const signals=visible?route?.result.trafficSignals?.(signalBox):undefined
  const stopSigns=visible?route?.result.stopSigns?.(signalBox):undefined
  const speedMps=lastFix?.speedMps,speedTime=lastFix?.speedTime??lastFix?.time
  const arrived=current?.status==='arrived'
  return {revision,signals,stopSigns,speedMps,speedTime,arrived,navigating:!!track&&started,optimizing:!!parking,rerouting:!!request,replacement:changed?{route:route.result,origin:route.points[0],parkingOnly:seen>=rerouteRevision}:undefined,
   translation:after==null?undefined:translations?.status(!changed&&key===id&&Number.isSafeInteger(after)&&after>=0?after:0),active:!!track,atStop:current?.atStop||arrived,live:!!current&&current.status!=='waiting',covered:current?.covered,eta:current?.eta,turn:current?.turn,limitKph,lanes:current?.lanes,text:current?.displayText||current?.text||'',index:current?.index??-1,error:audio.error||'',id}
 }
 function announce(next){
  current=next
  if(next.status==='checking')audio.stop()
  else if(next.speak){
   testController?.abort()
   audio.say(next.voiceText??next.text,next.language,next.names,next.queue)
  }else if(next.prepare)audio.prepare?.(next.language,next.prepare.text,next.prepare.names)
 }
 async function reroute(next,fix){
  const controller=request=new AbortController()
  const points=[[fix.lat,fix.lon],...route.points.slice(1+next.completed)]
  try{
   const result=await route.plan(points,controller.signal)
   if(controller.signal.aborted)return
   // Destinations may deliberately be off-road. Only the new GPS start
   // has to be close enough to guide from the matched road.
   if(result.snaps[0]>limits[route.mode].side)throw Error('Unmatched road')
   const local=result.language&&!directions[result.language]?lookAhead(result,run):null
   const replacement=tracker(result,route.mode,getUnits,local)
   translations?.close()
   translations=local
   track=replacement
   route={...route,result,points}
   rerouteRevision=++revision
   request=null
   optimize()
   offSince=undefined;retryAt=0
   current=null
   update(lastFix)
  }catch{
   if(controller.signal.aborted)return
   retryAt=Date.now()+retryDelay
   if(current?.status==='offroute'){
    const words=directionLanguage(route.result.language||'en')
    const translated=translations?.get(words.unavailable)
    announce({...next,text:translated||words.unavailable,language:translated?route.result.language:translations?'en':route.result.language||'en',speak:true})
   }
  }finally{if(request===controller)request=null}
 }
 // Only trust a recent receiver speed. Position-only fixes and explicit
 // simulator moves must still exercise the normal route matcher.
 function stationary(fix){
  const age=fix?.time-(fix?.speedTime??fix?.time)
  return fix?.rate==null&&age>=0&&age<2000&&Number.isFinite(fix?.speedMps)&&fix.speedMps>=0&&fix.speedMps<.5
 }
 function update(fix,now=Date.now(),previousTurn=null){
  if(!track)return
  // Hold the last matched position through a continuous stop. Feed fresh
  // timestamps to the tracker so a long stop doesn't look like GPS loss.
  const stopped=stationary(fix)
  if(stopped&&current?.status==='tracking'&&stationary(lastFix)&&
     fix.time>=lastFix.time&&fix.time-lastFix.time<5000&&Number.isFinite(fix.lat)&&Number.isFinite(fix.lon)){
   fix={...fix,lat:lastFix.lat,lon:lastFix.lon,speedMps:0}
  }
  // On a refresh, consume the opening cue even if the original is still
  // playing. Deferring it here would replay it on the next GPS sample.
  const next=track(fix,now,!previousTurn&&audio.speaking)
  if(!next)return
  // A parking optimization rematches the same fix with a fresh tracker.
  // Match the maneuver by its location and type, independent of how the
  // router abbreviates the street name in each version.
  if(previousTurn?.point&&next.status==='tracking'){
   const step=route.result.steps[next.index]
   if(step?.point&&step.type===previousTurn.type&&step.streetTurn&&
      leg(previousTurn.point,step.point).meters<5&&step.paired===previousTurn.paired&&
      step.lane?.text===previousTurn.lane?.text)next.speak=false
  }
  if(next.status!=='waiting')started=true
  const gap=fix?.time-lastFix?.time
  lastFix=fix
  // Never change the first maneuver underneath a moving driver.
  if(parking&&next.status!=='waiting'&&(next.status==='checking'||next.status==='offroute'||
     next.status==='arrived'||fix.speedMps>1||leg([fix.lat,fix.lon],route.result.path[0]).meters>45))cancelParking()
  if(route.plan&&(next.status==='checking'||next.status==='offroute')){
   // Count consecutive fresh GPS time, never repeated polls or laptop sleep.
   if(gap>=5000||gap<0)cancelReroute()
   // A route can also open while the first stationary fix is outside
   // the matching corridor. Don't start or retry a detour from drift.
   if(stopped&&!request){
    offSince=undefined
    if(!current||current.status==='waiting')announce({...next,status:'checking',speak:false})
    return
   }
   offSince??=fix.time
   if(request)return
   if(fix.time<Math.max(offSince+delay,retryAt)){
    if(current?.status!=='checking'&&current?.status!=='offroute'){
     const words=directionLanguage(route.result.language||'en')
     announce({...next,status:'checking',text:translations?.get(words.checking)||words.checking,speak:false})
    }
    return
   }
   if(next.status==='offroute'){
    announce({...next,speak:true})
    reroute(next,fix)
   }
   return
  }
  cancelReroute()
  if(next.status==='waiting'&&!current)next.speak=false
  translations?.advance(next.index)
  announce(next)
  if(next.status==='arrived')track=null
 }
 function setRoute(result,mode,plan,points,improve=false,gpsStart=false){
  rerouteRevision=revision=0
  stop();translations?.close()
  translations=result?.language&&!directions[result.language]?lookAhead(result,run):null
  route=result?{result,mode,plan,improve,gpsOrigin:gpsStart?points?.[0]:undefined,points:points??result.matchedStops??[result.path[0],...result.steps.filter(t=>t.arrival).map(t=>result.path[t.shape])]}:null
  if(result){
   track=tracker(result,mode,getUnits,translations,route.gpsOrigin)
   audio.prepare?.(result.language||'en')
  }
  optimize()
  return ++id
 }
 function command(action,key,fix,language='en'){
  if(action==='test'&&(!track||!current||current.status==='waiting')){
   const words=directionLanguage(language)
   if(!directions[language]){
    testController?.abort()
    const controller=testController=new AbortController()
    return translateCue(language,words.test,['Main Street'],controller.signal,run).then(async text=>{
     if(controller.signal.aborted)return status()
     if(!text)throw Error('Voice test translation unavailable.')
     await audio.say(distance(200,getUnits(),language)+', '+text,language,['Main Street'])
     return status()
    })
   }
   const pending=audio.say(words.prefix+' '+distance(200,getUnits(),language)+', '+words.test,language,['Main Street'])
   return pending?.then?pending.then(status):status()
  }
  if(key!==id)throw Error('Route changed. Plan the route again.')
  if(action==='status')return status()
  if(action!=='discard')throw Error('Unknown guidance action.')
  setRoute(null)
  return status()
 }
 function fuelContext(key,seen){
  if(key!==id||seen!==revision||!track||route.mode!=='auto'||request||!current?.eta||current.atStop||
     Date.now()-lastFix.time>=5000)throw Error('Wait for live driving guidance and try again.')
  const {path,steps}=route.result
  const remaining=route.points.slice(1+current.completed)
  const end=steps.filter(t=>t.arrival)[current.completed]?.shape??path.length-1
  return {origin:[lastFix.lat,lastFix.lon],path,covered:current.covered,end,remaining,meters:current.eta.meters}
 }
 return {status,update,setRoute,command,stop,fuelContext}
}
