export const indicators={
 population:['Population','',/population|populous/],
 gdp:['GDP · current US dollars','$',/\bgdp\b|largest economies/],
 life:['Life expectancy at birth',' years',/life expectancy|lifespan/],
 power:['Electricity access · population','%',/electricity|electrification/],
 water:['Renewable internal freshwater',' billion m³',/fresh\s*water/],
 food:['Food share of merchandise imports','%',/food imports?|imported food/],
 energy:['Net energy imports · share of energy use','%',/energy (imports?|independence|dependence)/]
}
export function number(key,value){
 if(value==null)return '—'
 const unit=indicators[key][1]
 return (unit==='$'?'$':'')+value.toLocaleString('en-US',{maximumFractionDigits:key==='population'||key==='gdp'?0:2})+(unit==='$'?'':unit)
}
export function values(profiles,key,year){
 const series=profiles.map(p=>p.series[key]||{})
 const common=Object.keys(series[0]||{}).reverse().find(y=>series.every(s=>s[y]!=null))
 return series.map(s=>{
  const y=year||common||Object.keys(s).at(-1)
  return {year:y,value:s[y],label:s[y]==null?'—':number(key,s[y])+' ('+y+')'}
 })
}
export function ranking(profiles,key,year,ascending=false){
 const rows=profiles.filter(d=>d.id!=='xx'&&d.series[key])
 const years={}
 for(const d of rows)for(const y in d.series[key])years[y]=(years[y]||0)+1
 year=year||Object.keys(years).reverse().find(y=>years[y]>=rows.length*.65)||Object.keys(years).at(-1)
 return {year,rows:rows.filter(d=>d.series[key][year]!=null).sort((a,b)=>(ascending?1:-1)*(a.series[key][year]-b.series[key][year]))}
}
export const norm=s=>s.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim()
export function matching(list,q){
 const term=norm(q)
 return list.filter(d=>[d.name,d.alias,d.mapName,d.capital,d.region].some(v=>v&&norm(v).includes(term)))
}

// Focus on the main cluster when remote dependencies or the date line
// would otherwise shrink a country to a dot.
export function countryBounds(path){
 const rings=path.split('M').slice(1).map(r=>{
  const bounds=[Infinity,Infinity,-Infinity,-Infinity]
  for(const point of r.slice(0,-1).split(' ')){
   const [x,y]=point.split(',').map(Number)
   bounds[0]=Math.min(bounds[0],x)
   bounds[1]=Math.min(bounds[1],y)
   bounds[2]=Math.max(bounds[2],x)
   bounds[3]=Math.max(bounds[3],y)
  }
  return bounds
 })
 const area=b=>(b[2]-b[0])*(b[3]-b[1])
 const main=rings.reduce((a,b)=>area(a)>area(b)?a:b)
 const pad=Math.max(8,main[2]-main[0],main[3]-main[1])*.6
 const result=main.slice()
 for(const [x,y,u,v] of rings){
  if(u<main[0]-pad||v<main[1]-pad||x>main[2]+pad||y>main[3]+pad)continue
  result[0]=Math.min(result[0],x)
  result[1]=Math.min(result[1],y)
  result[2]=Math.max(result[2],u)
  result[3]=Math.max(result[3],v)
 }
 return result
}

export function mapPoint(value){
 const m=value?.match(/(\d+)\s+(\d+)\s+([NS]),\s*(\d+)\s+(\d+)\s+([EW])/)
 if(!m)return
 const lat=(+m[1]+m[2]/60)*(m[3]==='S'?-1:1)
 const lon=(+m[4]+m[5]/60)*(m[6]==='W'?-1:1)
 return [(lon+180)*3,(90-lat)*3]
}
