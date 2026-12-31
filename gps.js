import {readdirSync,readFileSync,writeFileSync,renameSync,mkdirSync} from 'node:fs'
import {dirname} from 'node:path'
import {spawn,execFileSync} from 'node:child_process'
export function parse(line){
 const m=line.trim().match(/^\$([^*]+)\*([a-f0-9]{2})$/i)
 if(!m||[...m[1]].reduce((n,c)=>n^c.charCodeAt(0),0)!==parseInt(m[2],16))return
 const f=m[1].split(','),type=f[0].slice(-3)
 if(!['RMC','GGA'].includes(type))return
 if(type==='RMC'?f[2]!=='A'||['E','M','N','S'].includes(f[12]):!['1','2','4','5'].includes(f[6]))return null
 function coord(v,h,axis){
  if(!v||v.split('.')[0].length!==(axis==='NS'?4:5)||!/^\d{4,5}(\.\d+)?$/.test(v)||!h||h.length!==1||!axis.includes(h)||Number(v)%100>=60)return NaN
  const n=Math.floor(v/100)+Number(v)%100/60
  return axis[0]===h?n:-n
 }
 const i=type==='RMC'?3:2,lat=coord(f[i],f[i+1],'NS'),lon=coord(f[i+2],f[i+3],'EW')
 if(Math.abs(lat)<=90&&Math.abs(lon)<=180){
  const point={lat,lon}
  if(type==='RMC'&&/^\d+(?:\.\d+)?$/.test(f[7])&&Number.isFinite(Number(f[7])))point.speedMps=Number(f[7])*1852/3600
  if(point.speedMps>=1&&/^\d+(?:\.\d+)?$/.test(f[8])&&Number(f[8])<360)point.course=Number(f[8])
  return point
 }
 return null
}
import {readerPath} from './runtime-paths.js'
const useSerial=process.platform!=='darwin'
export function devices(){
 if(useSerial)return JSON.parse(execFileSync(readerPath,['-IB','scripts/serial-port.py'],{windowsHide:true,timeout:5000}))
 return readdirSync('/dev').filter(x=>/^cu\.(usb|SLAB_USB|wchusb)/i.test(x))}
// GGA has position only. It often follows RMC in the same receiver cycle.
// Never refresh the speed timestamp just because a new position arrived.
export function gpsFix(previous,point,time){
 if(!point)return null
 const fix={...point,time}
 if(point.speedMps!=null)fix.speedTime=time
 else if(previous?.speedTime!=null&&time>=previous.speedTime&&time-previous.speedTime<2000){
  fix.speedMps=previous.speedMps
  fix.speedTime=previous.speedTime
  if(previous.course!=null)fix.course=previous.course
 }
 return fix
}
// Use receiver timestamps, not poll counts. Position-only messages and
// a disconnected receiver must never turn motion into a confirmed stop.
export function mapEditGuard(){
 let moving=false,stillSince,last
 return (connected,fix,now=Date.now())=>{
  const time=fix?.speedTime??fix?.time
  if(!Number.isFinite(fix?.speedMps)||!Number.isFinite(time)||time>now||now-time>=2000){
   stillSince=last=undefined
   return connected||moving?'Wait for GPS to confirm you’re stopped before editing the map.':''
  }
  if(fix.speedMps>=.5){
   moving=true
   stillSince=undefined
   return 'Stop moving before editing the map.'
  }
  if(last==null||time<last||time-last>=2000)stillSince=undefined
  last=time
  stillSince??=time
  if(time-stillSince<2000)return 'Waiting for GPS to confirm you’re stopped.'
  moving=false
  return ''
 }
}
const rates=['9600','4800','38400','115200']
export function receiver(){
 const guard=mapEditGuard()
 const editLock=()=>guard(!!port,fix)
 let child,fix,port='',error='',nmea=false
 function connect(name,baud){
  if(name&&(!devices().includes(name)||!rates.includes(baud)))throw Error('Choose a connected USB serial port and baud rate.')
  child?.kill();child=null;fix=null;port='';error='';nmea=false
  if(!name)return
  const path='/dev/'+name
  if(!useSerial)execFileSync('/bin/stty',['-f',path,baud,'raw','-echo'],{timeout:2500})
  port=name
  const c=child=useSerial?spawn(readerPath,['-IBu','scripts/serial-port.py',name,baud],{windowsHide:true}):spawn('/bin/cat',[path]);let buf=''
  c.stdout.on('data',data=>{
   if(c!==child)return
   const lines=(buf+data).split('\n');buf=lines.pop().slice(-256)
   for(const line of lines){
    const result=parse(line)
    if(result!==undefined){nmea=true;fix=gpsFix(fix,result,Date.now());editLock()}
   }
  })
  function closed(){if(child===c){error='Receiver disconnected';port='';fix=null;nmea=false}}
  c.on('close',closed);c.on('error',closed)
 }
 return {connect,editLock,position:()=>fix,status:()=>({devices:devices(),port,error,nmea,fix,live:!!fix&&Date.now()-fix.time<10000})}
}

// A saved null is an explicit Disconnect. A missing preference enables discovery.
export function receiverPoll(gps,file,clock=Date.now){
 let saved,probe
 if(file)try{saved=JSON.parse(readFileSync(file,'utf8'))}catch{}
 function remember(value){
  saved=value
  if(!file)return
  mkdirSync(dirname(file),{recursive:true})
  const temp=file+'.'+process.pid
  writeFileSync(temp,JSON.stringify(saved),{mode:0o600})
  renameSync(temp,file)
 }
 return (device,baud)=>{
  if(device!==undefined){
   gps.connect(device,baud)
   probe=null
   remember(device?{device,baud}:null)
  }
  let current=gps.status()
  const result=(message='')=>({...current,remembered:saved?.device,baud:probe?.baud??saved?.baud,message})
  if(saved===null)return {...result('Disconnected · Choose Connect to resume automatic GPS'),paused:true}
  if(!file&&!saved)return result()
  if(current.port&&!probe)return result()
  const now=clock()
  if(probe&&current.port){
   // A checksum-valid no-fix sentence also identifies a receiver indoors.
   if(current.nmea){
    const {device,baud}=probe
    probe=null
    if(device!==saved?.device||baud!==saved?.baud){
     try{remember({device,baud})}catch{return result('GPS detected · Could not save receiver settings')}
    }
    return result()
   }
   if(now<probe.until)return result('Checking for GPS data…')
   gps.connect('')
   current=gps.status()
  }
  const ports=current.devices
  const candidate=ports.includes(saved?.device)?saved.device:ports.length===1?ports[0]:null
  if(!candidate){
   probe=null
   return result(ports.length?'Multiple USB ports · Choose your GPS in Troubleshooting':'No USB serial receiver detected')
  }
  if(probe?.device===candidate&&current.error&&!probe.failure){
   probe.remaining=[]
   probe.retryAt=now+30000
   probe.failure='Receiver disconnected · Retrying shortly'
  }
  if(candidate!==probe?.device||now>=probe.retryAt&&!probe.remaining.length){
   const first=rates.includes(saved?.baud)?saved.baud:rates[0]
   probe={device:candidate,remaining:[first,...rates.filter(rate=>rate!==first)]}
  }
  if(!probe.remaining.length)return result(probe.failure||'No GPS data · Check the receiver or use Troubleshooting')
  probe.baud=probe.remaining.shift()
  probe.until=now+4000
  probe.retryAt=candidate===saved?.device?probe.until+60000:Infinity
  try{
   gps.connect(candidate,probe.baud)
   current=gps.status()
   return result('Checking for GPS data…')
  }catch{
   probe.remaining=[]
   probe.retryAt=now+30000
   probe.failure='Cannot open the GPS port · Check the receiver or use Troubleshooting'
   return result(probe.failure)
  }
 }
}
