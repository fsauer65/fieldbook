import Mgrs,{LatLon,Utm} from './vendor/geodesy/mgrs.js'

function angles(text){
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
 return [p.map(v=>v.toFixed(8).replace(/\.?0+$/,'')).join(', '),...[false,true].map(mode=>p.map((v,i)=>angle(v,i,mode)).join(', '))].join('\n')
}

const bands='CDEFGHJKLMNPQRSTUVWX'
const invalid='Check the grid zone, letters, easting and northing.'
function unproject(utm,tolerance=.00001){
 const {lat,lon}=utm.toLatLon()
 if(!Number.isFinite(lat)||!Number.isFinite(lon)||lat< -80-tolerance||lat>84+tolerance)throw Error(invalid)
 return [Math.max(-80,Math.min(84,lat)),lon]
}
function readGrid(match){
 const [,zone,band,col,row,digits,second]=match
 const half=second?digits.length:digits.length/2
 if(!Number.isInteger(half)||half>5||(second&&second.length!==half))throw Error('Use equal numbers of easting and northing digits.')
 const size=10**(5-half)
 const easting=Number(digits.slice(0,half))*size+size/2
 const north=Number(second||digits.slice(half))*size+size/2
 const utm=new Mgrs(Number(zone),band,col,row,easting,north).toUtm()
 const p=unproject(utm,size/150000)
 const base=bands.indexOf(band)*8-80
 const allowance=size/150000
 if(p[0]<base-allowance||p[0]>(band==='X'?84:base+8)+allowance)throw Error(invalid)
 // Reject grid squares outside their zone, including Norway and Svalbard exceptions.
 let west=+zone*6-186,east=west+6
 if(band==='V'&&+zone===31)east=3
 if(band==='V'&&+zone===32)west=3
 if(band==='X'&&+zone>=31&&+zone<=37){
  if(+zone%2===0)throw Error(invalid)
  if(+zone>31)west-=3
  if(+zone<37)east+=3
 }
 const lonMargin=allowance/Math.cos(p[0]*Math.PI/180)
 const lon=p[1]+360*Math.round(((west+east)/2-p[1])/360)
 if(lon<west-lonMargin||lon>east+lonMargin)throw Error(invalid)
 return {p,size}
}

export function parseCoordinates(input){
 const text=input.trim().toUpperCase().replace(/−/g,'-')
 if(text.length>160)throw Error('Enter one coordinate pair.')
 const grid=text.replace(/^(?:MGRS|USNG|UTM)\s*:?\s*/,'')
 const military=grid.match(/^(\d{1,2})\s*([C-HJ-NP-X])\s*([A-HJ-NP-Z])([A-HJ-NP-V])\s*(\d{0,10})(?:\s+(\d{1,5}))?$/)
 // UTM uses the hemisphere, while grid references include a latitude band.
 const utm=grid.match(/^(\d{1,2})\s*(NORTH|SOUTH|[NS])[,\s]+(\d{5,6}(?:\.\d+)?)\s*(?:M?E)?[,\s]+(\d{1,8}(?:\.\d+)?)\s*(?:M?N)?$/)
 try{
  if(military&&(military[5]||grid!==text||/^\d{1,2}[A-Z]/.test(grid)))return readGrid(military)
  if(utm){
   const [,zone,h,e,n]=utm
   if(+e<100000||+e>=900000)throw Error(invalid)
   return {p:unproject(new Utm(+zone,h[0],+e,+n)),hemisphere:h[0]}
  }
 }catch{throw Error(invalid)}
 const pair=text
  .replace(/^([NS])\s*([\d.°′'″"\s]+?)\s*,?\s*([EW])\s*(.+)$/,'$2 $1, $4 $3')
  .replace(/([NS])\s+(?=\d)/,'$1, ')
  .replace(/^([+-]?\d+(?:\.\d+)?)\s+([+-]?\d+(?:\.\d+)?)$/,'$1, $2')
 return {p:angles(pair)}
}
export function point(text){return parseCoordinates(text).p}

export function formats(p){
 const values=coordinates(p).split('\n')
 const rows=['Decimal degrees (DD)','Degrees and decimal minutes (DDM)','Degrees, minutes and seconds (DMS)'].map((label,i)=>[label,values[i]])
 const [lat,lon]=p
 if(lat>=-80&&lat<=84){
  const utm=new LatLon(lat,lon).toUtm(lon===180?60:undefined)
  const grid=utm.toMgrs(lat).toString()
  rows.push(['UTM · zone, hemisphere, easting, northing',utm.toString(2)],['Military Grid (MGRS)',grid.replaceAll(' ','')],['U.S. National Grid (USNG)',grid])
 }
 return rows
}
