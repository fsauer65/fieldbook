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
