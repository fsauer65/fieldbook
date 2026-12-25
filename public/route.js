const rad=Math.PI/180
export function leg([a,b],[c,d]){
 const y=Math.sin((d-b)*rad)*Math.cos(c*rad)
 const x=Math.cos(a*rad)*Math.sin(c*rad)-Math.sin(a*rad)*Math.cos(c*rad)*Math.cos((d-b)*rad)
 const h=Math.sin((c-a)*rad/2)**2+Math.cos(a*rad)*Math.cos(c*rad)*Math.sin((d-b)*rad/2)**2
 return {meters:12742000*Math.asin(Math.sqrt(Math.min(h,1))),bearing:(Math.atan2(y,x)/rad+360)%360}
}

// Areas store two opposite rectangle corners or an unclosed polygon.
export function outline(area){
 if(area.length!==2)return area
 const [[y,x],[v,u]]=area
 return [[y,x],[y,u],[v,u],[v,x]]
}
function side(a,b,p){
 return (b[0]-a[0])*(p[1]-a[1])-(b[1]-a[1])*(p[0]-a[0])
}
function crosses(a,b,c,d){
 for(const i of [0,1]){
  if(Math.max(a[i],b[i])<Math.min(c[i],d[i])||Math.max(c[i],d[i])<Math.min(a[i],b[i]))return false
 }
 return side(a,b,c)*side(a,b,d)<=0&&side(c,d,a)*side(c,d,b)<=0
}
export function hitsArea(a,b,area){
 const ring=outline(area)
 let inside=false
 for(let i=0,j=ring.length-1;i<ring.length;j=i++){
  const p=ring[i],q=ring[j]
  if(crosses(a,b,p,q))return true
  if((p[0]>a[0])!==(q[0]>a[0])&&a[1]<p[1]+(a[0]-p[0])*(q[1]-p[1])/(q[0]-p[0]))inside=!inside
 }
 return inside
}
export function checkAreas(areas){
 if(!Array.isArray(areas)||areas.length>10)throw Error('Maximum ten blocked areas.')
 let vertices=0,length=0
 for(const area of areas){
  if(!Array.isArray(area)||area.length<2||area.length>99||!area.every(p=>Array.isArray(p)&&p.length===2&&p.every(Number.isFinite)&&Math.abs(p[0])<=90&&Math.abs(p[1])<=180))throw Error('Invalid blocked area.')
  const ring=outline(area),n=ring.length
  vertices+=n+1
  if(vertices>100)throw Error('Too many corners. Simplify or remove a blocked area.')
  let size=0
  for(let i=0;i<n;i++){
   const p=ring[i],q=ring[(i+1)%n]
   if(Math.abs(p[1]-q[1])>180||leg(p,q).meters<.2)throw Error('Draw a larger rectangle or outline.')
   length+=leg(p,q).meters
   size+=side(ring[0],p,q)
   for(let j=i+2;j<n;j++){
    if(i===0&&j===n-1)continue
    if(crosses(p,q,ring[j],ring[(j+1)%n]))throw Error('The outline crosses itself. Draw it again.')
   }
  }
  if(Math.abs(size)<1e-11)throw Error('Draw a wider area.')
 }
 if(length>10000)throw Error('Reduce blocked areas to 10 km of combined perimeter.')
}
// Reduce the least significant bends first, in canvas coordinates.
export function simplifyStroke(samples,limit=40){
 const pts=samples.slice()
 const distance=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1])
 if(pts.length>2&&distance(pts[0],pts.at(-1))<12)pts.pop()
 while(pts.length>3){
  let min=Infinity,index=0
  for(let i=0;i<pts.length;i++){
   const a=pts[(i+pts.length-1)%pts.length],b=pts[(i+1)%pts.length]
   const error=Math.abs(side(a,b,pts[i]))/(distance(a,b)||1)
   if(error<min){min=error;index=i}
  }
  if(pts.length<=limit&&min>=3)break
  pts.splice(index,1)
 }
 return pts
}

// Keep route geometry and GPS thresholds in meters. Convert only for presentation.
export function lengthText(meters,units='imperial',spoken=false){
 const imperial=units==='imperial'
 const short=imperial?meters/.3048:meters
 const long=imperial?meters/1609.344:meters/1000
 if(long>=(imperial ? .25 : 1)){
  const value=Number(long.toFixed(long<2?2:1))
  const unit=imperial?'mile':'kilometer'
  return value+' '+(spoken?unit+(value===1?'':'s'):imperial?'mi':'km')
 }
 const value=spoken?Math.max(5,Math.round(short/5)*5):Math.round(short)
 return value+' '+(spoken?(imperial?'feet':'meters'):imperial?'ft':'m')
}
