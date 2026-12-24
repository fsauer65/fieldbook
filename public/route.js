const rad=Math.PI/180
export function leg([a,b],[c,d]){
 const y=Math.sin((d-b)*rad)*Math.cos(c*rad)
 const x=Math.cos(a*rad)*Math.sin(c*rad)-Math.sin(a*rad)*Math.cos(c*rad)*Math.cos((d-b)*rad)
 const h=Math.sin((c-a)*rad/2)**2+Math.cos(a*rad)*Math.cos(c*rad)*Math.sin((d-b)*rad/2)**2
 return {meters:12742000*Math.asin(Math.sqrt(Math.min(h,1))),bearing:(Math.atan2(y,x)/rad+360)%360}
}
