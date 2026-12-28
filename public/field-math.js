import {leg} from './route.js'

export const units={
 Length:{m:1,km:1000,mi:1609.344,ft:.3048,in:.0254,yd:.9144,nmi:1852,cm:.01,mm:.001},
 Volume:{L:1,mL:.001,'US gal':3.785411784,'Imperial gal':4.54609,'US qt':.946352946,'US fl oz':.0295735295625,'m³':1000,'ft³':28.316846592},
 Mass:{kg:1,g:.001,lb:.45359237,oz:.028349523125},
 Temperature:{'°C':1,'°F':5/9,K:1},
 Area:{'m²':1,'ft²':.09290304,acres:4046.8564224,ha:10000,'km²':1e6},
 Speed:{'km/h':1,mph:1.609344,'m/s':3.6,knots:1.852},
 Pressure:{kPa:1,psi:6.894757293,bar:100,atm:101.325},
 Energy:{Wh:1,kWh:1000,J:1/3600,kJ:1/3.6}
}
const offset={'°F':32,K:273.15}
export function convert(value,from,to){
 const set=Object.values(units).find(group=>Object.hasOwn(group,from)&&Object.hasOwn(group,to))
 if(!set)throw Error('Choose compatible units.')
 return (value-(offset[from]||0))*set[from]/set[to]+(offset[to]||0)
}
const aliases=new Map(Object.values(units).flatMap(group=>Object.keys(group).map(k=>[k.toLowerCase(),k])))
for(const [unit,names] of Object.entries({
 m:'meter metre',km:'kilometer kilometre',mi:'mile',ft:'foot feet',in:'inch inches',yd:'yard',cm:'centimeter centimetre',mm:'millimeter millimetre',
 L:'liter litre',mL:'milliliter millilitre','US gal':'gal gallon us-gallon','Imperial gal':'imperial-gallon',
 lb:'pound',kg:'kilogram',oz:'ounce',g:'gram','°C':'c celsius','°F':'f fahrenheit',K:'kelvin','km/h':'kph'
}))for(const name of names.split(' '))aliases.set(name.replace('-',' '),unit)
function resolve(s){
 const key=s.toLowerCase().replace(/^degrees? /,'')
 return aliases.get(key)||aliases.get(key.replace(/s$/,''))
}
export function conversionQuery(q){
 const match=q.trim().match(/^(?:convert\s+)?([+-]?(?:\d+\.?\d*|\.\d+))\s*(.+?)\s+(?:to|in|into)\s+(.+?)\??$/i)
 if(!match)return
 const value=Number(match[1]),from=resolve(match[2]),to=resolve(match[3])
 const group=Object.keys(units).find(k=>Object.hasOwn(units[k],from)&&Object.hasOwn(units[k],to))
 if(group&&Number.isFinite(value))return {group,value,from,to,result:convert(value,from,to)}
}
export const fmt=n=>Number(n.toPrecision(9)).toString()
export function point(text){
 const parts=text.trim().toUpperCase().split(/\s*,\s*/)
 if(parts.length!==2)throw Error('Separate latitude and longitude with a comma.')
 return parts.map((part,i)=>{
  const match=part.match(/^([+-]?)(\d+(?:\.\d+)?)(?:[°\s]+(\d+(?:\.\d+)?)(?:['′\s]+(\d+(?:\.\d+)?))?)?\s*[°'′"″]?\s*([NSEW]?)$/)
  if(!match)throw Error('Use decimal degrees or degrees, minutes and seconds.')
  const [,sign,deg,min=0,sec=0,dir]=match
  const value=+deg+min/60+sec/3600
  if((dir&&(sign||!(i?'EW':'NS').includes(dir)))||min>=60||sec>=60||value>(i?180:90)||(min&&deg.includes('.'))||(sec&&min.includes('.')))throw Error('Check coordinate ranges and directions.')
  return (sign==='-'||/[SW]/.test(dir))?-value:value
 })
}
export function coordinates(p){
 function angle(v,i,dms){
  const scale=dms?360000:6000000,n=Math.round(Math.abs(v)*scale),r=n%scale
  return Math.floor(n/scale)+'° '+(dms?Math.floor(r/6000)+'′ '+(r%6000)/100+'″':r/100000+'′')+' '+(i?'EW':'NS')[Number(v<0)]
 }
 return [p.map(fmt).join(', '),...[false,true].map(mode=>p.map((v,i)=>angle(v,i,mode)).join(', '))].join('\n')
}
export function bearing(a,b){
 const {meters,bearing}=leg(a,b)
 const ambiguous=meters<.001||Math.abs(meters-Math.PI*6371000)<.01||Math.abs(a[0])===90
 return (ambiguous?'No unique bearing':Math.round(bearing*10)%3600/10+'° true')+' · '+fmt(meters/1000)+' km · '+fmt(meters/1609.344)+' mi'
}
export function elevation(values){
 if(values.length<2||!values.every(Number.isFinite))throw Error('Enter two or more elevations, separated by commas.')
 let up=0,down=0
 for(let i=1;i<values.length;i++){
  const d=values[i]-values[i-1]
  if(d>0)up+=d
  else down-=d
 }
 return {up,down}
}
export function ohm(pair,a,b){
 const inputs={ [pair[0]]:a,[pair[1]]:b }
 const v=inputs.V??(inputs.I?inputs.W?inputs.W/inputs.I:inputs.I*inputs.R:Math.sqrt(inputs.W*inputs.R))
 const i=inputs.I??(inputs.R?v/inputs.R:inputs.W/v)
 return [v,i,v/i,v*i]
}
export function morseLocation(p){
 if(!Array.isArray(p)||p.length!==2||!p.every((v,i)=>Number.isFinite(v)&&Math.abs(v)<=(i?180:90)))return
 return p.map((v,i)=>Math.abs(v).toFixed(5)+(i?'EW':'NS')[Number(v<0)]).join(' ')
}
const alphabet='ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789.'
const codes='.- -... -.-. -.. . ..-. --. .... .. .--- -.- .-.. -- -. --- .--. --.- .-. ... - ..- ...- .-- -..- -.-- --.. ----- .---- ..--- ...-- ....- ..... -.... --... ---.. ----. .-.-.-'.split(' ')
const words='Alfa Bravo Charlie Delta Echo Foxtrot Golf Hotel India Juliett Kilo Lima Mike November Oscar Papa Quebec Romeo Sierra Tango Uniform Victor Whiskey X-ray Yankee Zulu Zero One Two Three Four Five Six Seven Eight Nine'.split(' ')
export function spell(text,mode){
 if(mode==='Decode')return text.trim().split(/\s*\/\s*|\s{3,}/).map(w=>w.split(/\s+/).map(c=>alphabet[codes.indexOf(c)]||'?').join('')).join(' ')
 const table=mode==='Encode'?codes:words
 return text.trim().toUpperCase().split(/\s+/).map(w=>Array.from(w,c=>table[alphabet.indexOf(c)]||'?').join(' ')).join(' / ')
}
export function duration(seconds){
 const n=Math.round(seconds)
 return [Math.floor(n/3600),Math.floor(n/60)%60,n%60].map(x=>String(x).padStart(2,'0')).join(':')
}

// Durations in dot units. Spaces between characters include the full gap.
export function morseTiming(code){
 if(!/^[.-]+(?:(?:\s*\/\s*|\s+)[.-]+)*$/.test(code))throw Error('Enter valid Morse or letters and digits to play.')
 const tones=[]
 let cursor=0
 for(const token of code.match(/[.-]|\s*\/\s*|\s+/g)){
  if(token==='.'||token==='-'){
   const end=cursor+(token==='.'?1:3)
   tones.push([cursor,end])
   cursor=end+1
  }else cursor+=token.includes('/')||token.length>=3?6:2
 }
 return tones
}
