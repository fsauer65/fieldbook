import {leg} from './route.js'

export function drawProfile(values,units){
 const el=document.getElementById('terrain')
 el.replaceChildren()
 const usable=values?.filter(Number.isFinite)
 if(!usable?.length){el.textContent='No terrain data for this route.';return}
 const min=Math.min(...usable),max=Math.max(...usable)
 const title=document.createElement('small')
 const elevation=m=>Math.round(units==='imperial'?m/.3048:m)
 title.textContent='Sampled terrain · '+elevation(min)+' to '+elevation(max)+(units==='imperial'?' ft':' m')+' · coarse estimate, not trail grade'+(usable.length===values.length?'':' · gaps in coverage')
 const c=document.createElement('canvas');c.width=900;c.height=110
 const ctx=c.getContext('2d')
 const dark=window.matchMedia('(prefers-color-scheme: dark)').matches
 ctx.fillStyle=dark?'#193634':'#dce8de';ctx.fillRect(0,0,900,110)
 ctx.beginPath();let pen=false
 values.forEach((v,i)=>{
  if(v===null){pen=false;return}
  const x=i/(values.length-1)*900,y=98-(v-min)/(max-min||1)*86
  if(!pen)ctx.moveTo(x,y);else ctx.lineTo(x,y)
  pen=true
 })
 ctx.lineWidth=3;ctx.strokeStyle=dark?'#85ebd0':'#185647';ctx.stroke()
 el.append(title,c)
}

// Guidance counts fractional path segments. Terrain samples are uniform in meters.
export function profileProgress(path){
 const at=[0]
 for(let i=1;i<path.length;i++)at.push(at[i-1]+leg(path[i-1],path[i]).meters)
 const total=at.at(-1)
 return covered=>{
  if(!total||!Number.isFinite(covered)||covered<=0)return 0
  if(covered>=at.length-1)return 1
  const i=Math.floor(covered)
  return (at[i]+(covered-i)*(at[i+1]-at[i]))/total
 }
}

export function profileHeight(values,fraction){
 const index=fraction*(values.length-1),i=Math.floor(index),a=values[i],b=values[i+1]
 if(!Number.isFinite(a))return null
 if(index===i)return a
 return Number.isFinite(b)?a+(b-a)*(index-i):null
}

export function navigationProfile(el){
 const line=el.querySelector('path'),marker=el.querySelector('i')
 const current=el.querySelector('strong'),range=el.querySelector('span')
 let path,values,progress,min,max,previous,unit
 const y=v=>max===min?50:88-76*(v-min)/(max-min)
 return (trip,units,covered,dark)=>{
  if(!trip?.terrain?.length||!trip.path?.length){
   el.hidden=true
   path=values=progress=undefined
   return
  }
  if(path!==trip.path||values!==trip.terrain){
   path=trip.path;values=trip.terrain
   const heights=values.filter(Number.isFinite)
   progress=heights.length?profileProgress(path):null
   if(!progress){el.hidden=true;return}
   min=Math.min(...heights);max=Math.max(...heights)
   let d='',pen=false
   values.forEach((v,i)=>{
    if(!Number.isFinite(v)){pen=false;return}
    d+=(pen?'L':'M')+1000*i/(values.length-1||1)+' '+y(v)
    pen=true
   })
   line.setAttribute('d',d)
   unit=undefined
  }
  if(!progress)return
  el.hidden=false
  el.classList.toggle('night',dark)
  const fraction=progress(covered)
  if(previous===fraction&&unit===units)return
  const height=v=>Math.round(units==='imperial'?v/.3048:v)
  const suffix=units==='imperial'?' ft':' m'
  if(unit!==units)range.textContent=height(min)+'–'+height(max)+suffix
  unit=units;previous=fraction
  const v=profileHeight(values,fraction)
  marker.style.setProperty('--x',fraction*100+'%')
  marker.classList.toggle('gap',v===null)
  if(v!==null)marker.style.setProperty('--y',y(v)+'%')
  current.textContent=v===null?'Elevation unavailable':'Elevation ≈ '+height(v)+suffix
 }
}
