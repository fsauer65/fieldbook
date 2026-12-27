// The language model can suggest text to look up, never coordinates or route geometry.
const clean=s=>s.trim().replace(/[?.!]+$/,'').trim()
const modeOf=q=>/\b(walk(?:ing)?|on foot)\b/i.test(q)?'pedestrian':/\b(bike|biking|cycle|cycling|bicycle)\b/i.test(q)?'bicycle':'auto'
const current=/^(?:here|me|my (?:current )?location|current location)$/i
export function parseNavigation(text){
 const q=clean(text).replace(/^please\s+/i,'')
 const mode=modeOf(q)
 const nearby=q.match(/^(?:find|show me|locate|where is|how far is)\s+(.+?)\s+(?:near me|nearby)$/i)
 if(nearby&&!/^how far/i.test(q))return {kind:'nearby',to:nearby[1]}
 const nearest=q.match(/^(?:find|show me|where is|how far is) (?:the )?(?:closest|nearest) (.+)$/i)
 if(nearest&&!/^how far/i.test(q))return {kind:'nearby',to:nearest[1]}
 const m=q.match(/^(?:(?:how|hod) (?:do|can|would|should) (?:i|we) |(?:can|could) you )?(?:(?:get|go|drive|ride|walk|bike|cycle|navigate|travel)|(?:take|guide|direct|route) me|(?:(?:walking|driving|cycling|bike) )?directions|(?:plan |show me )?(?:a )?route|how far is) (.+)$/i)
 if(!m)return null
 let rest=m[1],via=[]
 const pieces=rest.split(/\s+via\s+/i)
 rest=pieces.shift()
 via=pieces
 const pair=rest.match(/^from (.+?) to (.+)$/i)
 const reverse=rest.match(/^(?:to )?(.+?) from (.+)$/i)
 const to=pair?.[2]||reverse?.[1]||rest.match(/^to (.+)$/i)?.[1]||(/^home$/i.test(rest)||/^how far is (?:the )?(nearest|closest) /i.test(q)?rest:'')
 if(!to||via.length>8||/\b(?:then|before|after|avoiding|stopping|through|pick up|on the way|by (?:bike|car))\b/i.test(rest))return null
 const from=pair?.[1]||reverse?.[2]||''
 return {kind:'route',mode,from:current.test(from)?'':from,to,via}
}
export async function navigation(text,infer){
 if(typeof text!=='string'||text.length>350)return null
 const q=clean(text.replace(/\s+/g,' '))
 const simple=parseNavigation(q)
 if(simple)return simple
 if(!/\b(?:drive|driving|walk|walking|ride|cycling|biking|bike|navigate|directions|route|trip|travel|headed|heading|way to|on foot|near me|nearest|closest|take me|get to|stop at|swing by|go to)\b/i.test(q)||/^(?:what is|explain|how (?:do|does) .{0,40}work|how do i plan a route$)/i.test(q))return null
 const result=await infer(q)
 if(!result||!['route','nearby'].includes(result.kind))return null
 const {kind,from='',to,via=[]}=result
 if(!Array.isArray(via)||via.length>8||!to||[from,to,...via].some(s=>typeof s!=='string'||s.length>160||!q.toLowerCase().includes(s.toLowerCase()))||via.some(s=>!s.trim())||!to.trim())return null
 return {kind,from:current.test(from)?'':from,to,via,mode:modeOf(q),review:true}
}
