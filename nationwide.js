import {DatabaseSync} from 'node:sqlite'
import {existsSync} from 'node:fs'
import {join} from 'node:path'
import {leg} from './public/route.js'

const plain=s=>String(s||'').normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim()
const aliases={north:'n',south:'s',east:'e',west:'w',northeast:'ne',northwest:'nw',southeast:'se',southwest:'sw',street:'st',str:'st',avenue:'ave',av:'ave',road:'rd',drive:'dr',boulevard:'blvd',way:'way',lane:'ln',court:'ct',highway:'hwy',parkway:'pkwy',circle:'cir',place:'pl',terrace:'ter',trail:'trl',square:'sq',crossing:'xing',freeway:'fwy',expressway:'expy',route:'rte',turnpike:'tpke',plaza:'plz',heights:'hts',center:'ctr',mount:'mt',first:'1st',second:'2nd',third:'3rd',fourth:'4th',fifth:'5th',sixth:'6th',seventh:'7th',eighth:'8th',ninth:'9th',tenth:'10th'}
const directions=new Set('n s e w ne nw se sw'.split(' '))
const types=new Set('st ave rd dr blvd way ln ct hwy pkwy cir pl ter trl sq xing fwy expy rte tpke plz hts ctr'.split(' '))
export function streetParts(text){
 const tokens=plain(text).replace(/\b(north|south) (east|west)\b/g,'$1$2').split(' ').map(x=>Object.hasOwn(aliases,x)?aliases[x]:x)
 const pre=tokens.length>1&&directions.has(tokens[0])?tokens.shift():''
 const post=tokens.length>1&&directions.has(tokens.at(-1))?tokens.pop():''
 const type=tokens.length>1&&types.has(tokens.at(-1))?tokens.pop():''
 return {name:tokens.join(' '),dir:[pre,post].filter(Boolean).join("/"),type}
}
// A single edit or adjacent transposition. Never repair a house number.
export function similar(a,b){
 if(a===b)return true
 if(Math.min(a.length,b.length)<4||Math.abs(a.length-b.length)>1||/\d/.test(a+b))return false
 if(a.length<b.length)return similar(b,a)
 let i=0
 while(a[i]===b[i])i++
 if(a.length>b.length)return a.slice(i+1)===b.slice(i)
 return a.slice(i+1)===b.slice(i+1)||(a[i]===b[i+1]&&a[i+1]===b[i]&&a.slice(i+2)===b.slice(i+2))
}
export function numberedStreet(name){
 if(!/^\d{1,4}$/.test(name))return
 const n=Number(name)
 const suffix=n%100>=11&&n%100<=13?'th':({1:'st',2:'nd',3:'rd'}[n%10]||'th')
 return name+suffix
}
export function match(a,b){
 if(a.dir&&b.dir&&a.dir!==b.dir||a.type&&b.type&&a.type!==b.type)return Infinity
 const ordinal=numberedStreet(a.name)===b.name
 if(!ordinal&&!similar(a.name,b.name))return Infinity
 return (a.name===b.name?0:ordinal?1:10)+(a.dir===b.dir?0:2)+(a.type===b.type?0:1)
}
export function interpolate(shape,a,b,num){
 const view=new DataView(shape.buffer,shape.byteOffset,shape.byteLength)
 const pts=[],lengths=[]
 let total=0
 for(let i=0;i<shape.length;i+=16){
  const p=[view.getFloat64(i+8,true),view.getFloat64(i,true)]
  if(pts.length)total+=leg(pts.at(-1),p).meters
  pts.push(p);lengths.push(total)
 }
 const offset=total*(a===b ? 0.5 : (num-a)/(b-a))
 for(let i=1;i<pts.length;i++)if(lengths[i]>=offset){
  const fraction=(offset-lengths[i-1])/(lengths[i]-lengths[i-1]||1)
  return pts[i].map((v,j)=>pts[i-1][j]+fraction*(v-pts[i-1][j]))
 }
 return pts.at(-1)
}
// Compare actual point locations only. Interpolated street positions are estimates.
export function reconcile(rows){
 const results=[]
 for(const row of rows.sort((a,b)=>a.score-b.score)){
  const parts=streetParts(row.label.replace(/^\d+ /,''))
  const candidates=results.filter(r=>r.region===row.region&&r.zip===row.zip&&
   r.label.split(' ')[0]===row.label.split(' ')[0]&&match(parts,streetParts(r.label.replace(/^\d+ /,'')))<10)
  if(row.accuracy!=='Address point'){
   if(!candidates.length)results.push(row)
   continue
  }
  const distances=candidates.filter(r=>r.accuracy==='Address point').map(r=>({
   r,d:leg([row.lat,row.lon],[r.lat,r.lon]).meters
  })).sort((a,b)=>a.d-b.d)
  const nearest=distances[0]
  if(nearest?.d<=100){
   if(!nearest.r.sources.includes(row.source)){
    nearest.r.sources.push(row.source)
   }
   continue
  }
  const result={...row,sources:[row.source]}
  if(nearest){
   for(const entry of [nearest.r,result]){
    if(entry.conflictMeters)continue
    entry.conflictMeters=Math.ceil(nearest.d)
    entry.name+=' · Check location — points differ by '+entry.conflictMeters+' m'
   }
  }
  results.push(result)
 }
 return results.slice(0,10)
}
// A prefix index is ordered by name and insertion order, never by proximity.
// Keep a bounded shortlist while scanning, computing each distance just once.
export function nearestMatches(rows,origin,limit,accept){
 const best=[]
 const rank=(a,b)=>a.meters-b.meters
 let cutoff=Infinity
 for(const row of rows){
  if(!accept(row))continue
  const meters=origin?leg(origin,[row.lat,row.lon]).meters:0
  if(meters>=cutoff)continue
  best.push({row,meters})
  if(!origin&&best.length===limit)break
  if(best.length===2*limit){
   best.sort(rank)
   best.length=limit
   cutoff=best[limit-1].meters
  }
 }
 return best.sort(rank).slice(0,limit).map(item=>item.row)
}

export function nationwide(root=join(process.env.FIELD_ARCHIVES||'runtime/archives','US')){
 if(!existsSync(join(root,'places.sqlite')))return
 const cache=new Map()
 function open(name){
  if(cache.has(name))return cache.get(name)
  const overlay=join(root,'..','Updates',name+'.sqlite')
  const path=['stores','places'].includes(name)&&existsSync(overlay)?overlay:join(root,name+'.sqlite')
  if(!existsSync(path))return
  const db=new DatabaseSync(path,{readOnly:true})
  db.exec('pragma cache_size=-1024')
  cache.set(name,db)
  return db
 }
 const local=open('places'),stores=open('stores')
 const states=new Map(local.prepare('select * from states').all().flatMap(r=>[[r.state.toLowerCase(),r.state],[r.name,r.state]]))
 const byZip=local.prepare('select * from zip where zip=?')
 const byCity=local.prepare("select * from zip where k=? and (?='' or state=?)")
 const cities=(name,state)=>byCity.all(name,state,state)
 function parse(raw){
  let input=raw.trim().slice(0,180).replace(/\s+in\s+(?=[^,]+,)/i,', ').replace(/\s+/g,' ')
  const z=input.match(/(?:^|[ ,])(\d{5})(?:-\d{4})?$/)
  const zip=z?.[1]||''
  if(z)input=input.slice(0,z.index).replace(/[, ]+$/,'')
  let state=''
  for(const n of [3,2,1]){
   const words=plain(input).split(' ')
   if(words.length<n)continue
   const suffix=words.slice(-n).join(' ')
   if(!states.has(suffix)||words.length===n)continue
   if(suffix.length>2&&!zip&&!input.includes(',')&&!/^\d+ /.test(input))continue
   state=states.get(suffix)
   input=input.replace(new RegExp('[ ,]+'+suffix+'$','i'),'').trim()
   break
  }
  const parts=input.split(/\s*,\s*/).filter(Boolean)
  let street=parts[0]||'',city=plain(parts[1])
  let loc=zip?byZip.all(zip):[]
  if(state&&loc.length&&!loc.some(p=>p.state===state))return {invalid:true}
  if(zip&&loc.some(p=>p.k===plain(street)))street=''
  if(!city&&!cities(plain(street),state).length){
   const words=street.split(' ')
   for(let i=Math.min(5,words.length-1);i>=1;i--){
    // A town name can also be the street name. Keep a street after the number.
    const remaining=words.slice(1,-i)
    if(/^\d+ /.test(street)&&remaining.every(w=>directions.has(aliases[w.toLowerCase()]||w.toLowerCase())))continue
    const candidate=plain(words.slice(-i).join(' '))
    if((zip?loc.some(p=>p.k===candidate):cities(candidate,state).length)&&(!/^\d+ /.test(street)||words.length-i>=2)){
     city=candidate;street=words.slice(0,-i).join(' ');break
    }
   }
  }
  let corrected=false
  if(!zip&&city)loc=cities(city,state)
  if(city&&state&&city.length>=5&&!loc.some(r=>r.k===city)&&!cities(city,state).length){
   const choices=(zip?loc:local.prepare('select * from zip where state=? and k>=? and k<?').all(state,city[0],city[0]+'~')).filter(p=>similar(city,p.k))
   if(new Set(choices.map(r=>r.k)).size===1){loc=choices;city=loc[0].k;corrected=true}
  }
  if(zip&&city&&loc.length&&!loc.some(p=>p.k===city)&&cities(city,state).length)return {invalid:true}
  if(!state&&loc.length&&loc.every(r=>r.state===loc[0].state))state=loc[0].state
  return {street,city,state,zip,loc,corrected}
 }
 function search(raw,query=parse(raw),estimate=true,origin=null){
  if(query.invalid)return []
  const {street,city,state,zip,loc}=query
  const rows=[]
  const house=street.match(/^(\d+)\s+(.+)$/)
  if(!house){
   if(!street)return loc.map(p=>({...p,name:p.city+' '+p.zip+' · ZIP center',kind:'zip',region:p.state}))
   const key=plain(street)
   if(key.length<3||street.includes('&'))return []
   const sql='select * from places where k>=? and k<?'+(state?' and state=?':'')+' limit 60'
   const marks=local.prepare(sql).all(key,key+'~',...(state?[state]:[]))
   // A large city often shares a name with many small towns. ZIP counts
   // are a local tie-breaker, never a replacement for a specified state.
   const size=new Map()
   for(const z of cities(key,state))size.set(z.state,(size.get(z.state)||0)+1)
   const priority=p=>p.kind==='Town'&&(p.k===key||p.k===key+' city')?1+(size.get(p.state)||0):0
   for(const city of local.prepare("select * from places where k=? and kind='Town'").all(key+' city')){
    if((!state||state===city.state)&&!marks.some(p=>p.k===city.k&&p.state===city.state))marks.push(city)
   }
   const retail=[]
   if(stores){
    const filter=zip?'zip=? and ':state&&city?'state=? and city=? collate nocase and ':state?'state=? and ':''
    const args=zip?[zip]:state&&city?[state,city]:state?[state]:[]
    const matches=stores.prepare('select * from stores where '+filter+'k>=? and k<?').iterate(...args,key,key+'~')
    for(const r of nearestMatches(matches,origin,10,r=>!city||plain(r.city)===city)){
     retail.push({...r,business:r.name,region:r.state,name:[r.name,r.address,r.city,r.zip].filter(Boolean).join(', '),kind:'retailer',source:'USDA retailer'})
    }
   }
   const nearby=marks.filter(r=>!loc.length||loc.some(p=>leg([r.lat,r.lon],[p.lat,p.lon]).meters<40000))
    .sort((a,b)=>priority(b)-priority(a)||a.name.length-b.name.length).slice(0,8).map(r=>({...r,region:r.state,name:r.name+' · '+r.kind,source:'GeoNames'}))
   return [...nearby.slice(0,4),...retail,...nearby.slice(4)].slice(0,10)
  }
  const num=Number(house[1]),target=streetParts(house[2])
  if(!Number.isSafeInteger(num)||!target.name)return []

  function add(r,source,region,estimate=false){
   const score=match(target,streetParts(r.street))+(query.corrected?10:0)
   if(!Number.isFinite(score))return
   const place=loc.find(p=>p.zip===r.zip&&p.state===region)||byZip.get(r.zip)
   const town=city&&place?.k===city?place.city:r.city||place?.city||''
   if(city&&plain(town)!==city&&place?.k!==city)return
   const locality=r.city&&plain(town)!==plain(r.city)?' · Source locality '+r.city:''
   const label=num+' '+r.street
   const [lat,lon]=estimate?interpolate(r.shape,r.a,r.b,num):[r.lat,r.lon]
   const accuracy=estimate?'Estimated street location':'Address point'
   const note=(score>=10?'Similar spelling · ':'')+accuracy
   rows.push({label,lat,lon,city:town,state:region,region,zip:r.zip,source,kind:'address',accuracy,
    name:[label,town,region+' '+r.zip].filter(Boolean).join(', ')+' · '+note+locality,score:(score>=10?10:0)+(estimate?4:2)+(score%10)/10})
  }
  const areas=loc.length?loc:zip&&state?[{state,zip}]:[]
  for(const place of areas){
   const pts=open('points-'+place.state)
   if(pts)for(const r of pts.prepare('select distinct * from points where zip=? and num=?').all(place.zip,num))add(r,'USDOT NAD',place.state)
  }
  // Skip scanning ranges when there is already an unambiguous exact result.
  if(!estimate||rows.some(r=>r.score<10))return reconcile(rows)
  for(const place of areas){
   const db=open(place.state)
   if(!db)continue
   const results=db.prepare(`select * from ranges where zip=? and ((a<=? and b>=?) or (b<=? and a>=?)) and parity<>?`).all(place.zip,num,num,num,num,num%2?'E':'O')
   for(const row of results)add(row,'Census TIGER/Line',place.state,true)
  }
  return reconcile(rows)
 }
 return {search,parse,close(){for(const db of cache.values())db.close();cache.clear()}}
}
