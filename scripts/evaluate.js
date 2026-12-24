import {retrieve} from '../archives.js'
import {collections} from '../collections.js'
const examples=[
 ['GPS satellite position and time','How GPS works'],
 ['flash floods','Before a flood'],
 ['USB GPS receiver','Field station guide'],
 ['standard bowline','Knots for Mountaineering',8],
 ['running bowline','Knots',102],
 ['home distillation','Water Treatment',17],
 ['Giardia drinking water','Giardia: Drinking Water Factsheet']
]
const lib=collections(),times=[]
let correct=0
for(const [q,title,page] of examples){
 const start=performance.now()
 const {hits,mode}=await retrieve(q,lib)
 const ms=Math.round(performance.now()-start)
 times.push(ms)
 const position=hits.findIndex(h=>h.title===title&&(!page||page===h.page))+1
 if(position&&position<=3)correct++
 console.log(q,mode,ms+' ms',position?'reference rank '+position:'reference missed',hits.slice(0,3).map(h=>h.title+' '+(h.page||'')))
}
times.sort((a,b)=>a-b)
console.log('Top three',correct,'/',examples.length,'median',times[Math.floor(times.length/2)],'ms')
