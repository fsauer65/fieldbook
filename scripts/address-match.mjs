import {match,streetParts} from '../nationwide.js'
import {leg} from '../public/route.js'

export function matchesSample(p,r,state,points){
 if(p.state!==state||p.zip!==r.zip||p.kind!=='address')return false
 const [number,...street]=(p.label||'').split(' ')
 if(number!==String(r.num)||!(match(streetParts(r.street),streetParts(street.join(' ')))<10))return false
 if(!points)return p.source==='Census TIGER/Line'
 // A local point can represent a merged NAD hit within reconcile's radius.
 if(p.accuracy!=='Address point')return false
 if(p.source==='USDOT NAD'&&p.lat===r.lat&&p.lon===r.lon)return true
 return Array.isArray(p.sources)&&p.sources.includes(p.source)&&p.sources.includes('USDOT NAD')&&p.sources.length>1&&
   leg([p.lat,p.lon],[r.lat,r.lon]).meters<=100
}
