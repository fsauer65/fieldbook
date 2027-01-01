// Match signed routes in both map names and maneuver text. A bare number
// (including an exit number) or numbered city street isn't a route.
const states='AL AK AZ AR CA CO CT DE FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY DC'.split(' ')
const reference=new RegExp(String.raw`\b(Interstate|I|U\.?S\.?(?: Highway| Route)?|State (?:Route|Highway)|SR|SH|CR|County Road|Loop|${states.join('|')})[ -]?(\d{1,4}[A-Z]?)\b`,'g')
export function highwaySigns(text){
 const signs=[]
 for(const match of text.matchAll(reference)){
  const [raw,prefix,number]=match
  const kind=prefix==='I'||prefix==='Interstate'?'interstate':prefix.startsWith('US')||prefix.startsWith('U.S')?'us':
   prefix==='CR'||prefix==='County Road'?'county':'state'
  const heading=kind==='county'?'COUNTY':prefix==='State Route'?'SR':prefix==='State Highway'?'SH':prefix.toUpperCase()
  signs.push({raw,index:match.index,number,kind,heading,key:(kind==='state'?heading:kind)+number})
 }
 return signs
}

const outlines={
 interstate:'M4 13 L17 3 Q36 10 50 3 Q64 10 83 3 L96 13 C97 62 86 82 50 97 C14 82 3 62 4 13Z',
 us:'M4 17 L19 4 Q34 13 50 4 Q66 13 81 4 L96 17 Q87 30 94 52 Q101 79 71 86 Q54 89 50 96 Q46 89 29 86 Q-1 79 6 52 Q13 30 4 17Z',
 county:'M4 19 L50 3 L96 19 L87 94 H13Z',
 state:'M12 4 H88 Q96 4 96 12 V88 Q96 96 88 96 H12 Q4 96 4 88 V12 Q4 4 12 4Z'
}
const aspect=sign=>1+Math.max(0,sign.number.length-2)*.19
export function paintShield(ctx,sign,x,y,size){
 const {kind,heading,number}=sign
 const interstate=kind==='interstate',county=kind==='county',us=kind==='us'
 const width=size*aspect(sign)
 ctx.save()
 ctx.translate(x-width/2,y-size/2)
 ctx.scale(width/100,size/100)
 const outline=new Path2D(outlines[kind])
 ctx.lineJoin='round'
 ctx.lineWidth=8;ctx.strokeStyle='white';ctx.stroke(outline)
 ctx.fillStyle=interstate||county?'#06459a':'white';ctx.fill(outline)
 ctx.lineWidth=4;ctx.strokeStyle=county?'#ffdb41':'#152133';ctx.stroke(outline)
 ctx.clip(outline)
 ctx.textAlign='center';ctx.textBaseline='middle'
 if(interstate){
  ctx.fillStyle='#c52034';ctx.fillRect(0,0,100,34)
  ctx.fillStyle='white';ctx.fillRect(0,33,100,3)
 }
 ctx.fillStyle=interstate?'white':county?'#ffdb41':'#101820'
 if(!us){
  ctx.font='bold '+(interstate?16:county?18:25)+'px Arial, sans-serif'
  ctx.fillText(interstate?'INTERSTATE':heading,50,interstate?21:23,82)
 }
 ctx.font='bold '+(us?61:interstate?48:54)+'px Arial, sans-serif'
 ctx.fillText(number,50,us?51:62,interstate?75:80)
 ctx.restore()
}

// The canvas fallback keeps the original text for copying and accessibility.
export function signInstruction(el,text){
 if(el.dataset.signedText===text)return
 el.dataset.signedText=text
 const parts=[]
 let start=0
 for(const sign of highwaySigns(text)){
  const icon=document.createElement('canvas')
  icon.className='highwaySign'
  icon.width=Math.round(128*aspect(sign))
  icon.height=128
  icon.textContent=icon.title=sign.raw
  icon.setAttribute('role','img')
  icon.setAttribute('aria-label',sign.raw)
  paintShield(icon.getContext('2d'),sign,icon.width/2,64,124)
  parts.push(text.slice(start,sign.index),icon)
  start=sign.index+sign.raw.length
 }
 el.replaceChildren(...parts,text.slice(start))
}

// The road array is stable between map refreshes, including during rotation.
const candidates=new WeakMap()
export function signedRoads(roads){
 if(candidates.has(roads))return candidates.get(roads)
 const result=[]
 for(const [level,name,path,,,kind] of roads){
  if(level>3||kind==='ramp'||!name||!/[0-9]/.test(name))continue
  const signs=highwaySigns(name)
  if(signs.length&&path.length>1)result.push({path,signs})
 }
 candidates.set(roads,result)
 return result
}

// Keep one set of geographic anchors per live map. Revalidate against the
// current road segments when a refresh replaces or simplifies the geometry.
export function roadShields(roads,xy,W,H,size,place,anchors=[]){
 const placed=[],signed=new Set(),ways=signedRoads(roads)
 const free=(sign,x,y)=>!placed.some(p=>Math.hypot(x-p.x,y-p.y)<size*(p.key===sign.key?9:2.2))
 function draw(sign,x,y,anchor,retain){
  const w=size*aspect(sign)
  const l=x-w/2,r=x+w/2,top=y-size/2,bottom=y+size/2
  const visible=l>=3&&r<=W-3&&top>=3&&bottom<=H-3&&place(sign,x,y,l,top,r,bottom)
  if(visible)signed.add(sign.key)
  // A passing label or the edge of the screen can hide a shield briefly.
  // Reserve its spacing so it doesn't jump to a neighboring segment.
  if(visible||retain){
   placed.push({key:sign.key,x,y})
   anchors.push(anchor)
  }
 }
 for(const anchor of anchors.splice(0)){
  const {sign,point,start,end}=anchor
  const [x,y]=xy(point)
  if(x< -size||x>W+size||y< -size||y>H+size||!free(sign,x,y))continue
  if(anchor.roads!==roads){
   if(!ways.some(({path,signs})=>signs.some(s=>s.key===sign.key)&&
    path.some(([lon,lat],i)=>lon===start[0]&&lat===start[1]&&path[i+1]?.[0]===end[0]&&path[i+1][1]===end[1])))continue
   anchor.roads=roads
  }
  draw(sign,x,y,anchor,true)
 }
 for(const {path,signs} of ways){
  let next=xy([path[0][1],path[0][0]])
  for(let j=1;j<path.length;j++){
   const start=path[j-1],end=path[j]
   const [a,b]=next
   next=xy([end[1],end[0]])
   const dx=next[0]-a,dy=next[1]-b
   let lo=0,hi=1
   for(const [p,d,limit] of [[a,dx,W],[b,dy,H]]){
    if(!d){if(p<0||p>limit)hi=-1;continue}
    lo=Math.max(lo,((d>0?0:limit)-p)/d)
    hi=Math.min(hi,((d>0?limit:0)-p)/d)
   }
   if(hi<=lo||(!dx&&!dy))continue
   // Clip the iteration range only. Sampling the visible portion instead
   // changes every anchor whenever the viewport cuts through a segment.
   const count=Math.ceil(Math.hypot(dx,dy)/(size*2))
   for(let i=Math.floor(lo*count);i<Math.ceil(hi*count);i++){
    const t=(i+.5)/count,x=a+t*dx,y=b+t*dy
    const sign=signs.find(s=>free(s,x,y))
    if(!sign)continue
    const point=[start[1]+t*(end[1]-start[1]),start[0]+t*(end[0]-start[0])]
    draw(sign,x,y,{roads,sign,point,start,end},false)
   }
  }
 }
 return signed
}
