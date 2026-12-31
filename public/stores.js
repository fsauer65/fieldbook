// Keep store identities separate even when several chains sell a shared label.
export const chains=[
 'Walmart',"Sam's Club",'Walgreens','Target','Costco','Whole Foods','Wegmans','Food Lion','Publix',
 'Kroger',"Fry's",'Ralphs',"Smith's",'King Soopers','Fred Meyer','QFC','Dillons',
 'Harris Teeter','Mariano’s','City Market','Safeway','Albertsons','Vons','Jewel-Osco',
 'Acme Markets',"Shaw's",'Pavilions','Tom Thumb','Randalls','Aldi','Lidl',"Trader Joe's",
 'H-E-B','Meijer','Sprouts Farmers Market','WinCo','Hannaford','Giant Eagle','Giant Food',
 'ShopRite','Stop & Shop','Hy-Vee','Winn-Dixie','Save A Lot','Dollar General','Family Dollar',
 'Dollar Tree',"BJ's Wholesale Club",'Best Choice Market','Lowes Foods','Fresh Thyme','Food City',
 'Market Basket','Brookshire’s','Price Chopper','Ingles','Food 4 Less','Bashas’','Smart & Final'
]
const kroger=['Kroger',"Fry's",'Ralphs',"Smith's",'King Soopers','Fred Meyer','QFC','Dillons','City Market','Food 4 Less','Mariano’s']
const safeway=['Safeway','Albertsons','Vons','Jewel-Osco','Acme Markets',"Shaw's",'Pavilions','Tom Thumb','Randalls']
const aliases={
 'Walmart':['wal mart'],'Whole Foods':['wholefoods'],"Sam's Club":['samsclub'],
 'Sprouts Farmers Market':['sprouts'],'H-E-B':['heb'],'Hy-Vee':['hyvee'],
 'ShopRite':['shop rite'],'Jewel-Osco':['jewel osco'],'Save A Lot':['savealot'],
 "BJ's Wholesale Club":['bjs wholesale'],'Giant Food':['giant foods','giant supermarket']
}
const ahold=['Stop & Shop','Giant Food','Food Lion','Hannaford']
const brands=[
 [['nice'],['Walgreens']],
 [['ahold','foodhold','natures promise','simply enjoy','delhaize','my essentials','natures place','taste of inspirations','dza brands','cha ching','adusa distribution'],ahold],[['good graces','gustare vita','midwest country fare','thats smart'],['Hy-Vee']],[['greenwise','green wise'],['Publix']],
 [['great value','equate','sams choice','marketside','freshness guaranteed','price first'],['Walmart']],[['members mark','daily chef'],["Sam's Club"]],
 [['good and gather','market pantry','favorite day','archer farms','simply balanced','wondershop'],['Target']],
 [['kirkland signature','kirkland'],['Costco']],[['365','365 everyday value'],['Whole Foods']],
 [['simple truth','private selection','kroger','hemis fares','hemisfares'],kroger],
 [['signature select','signature kitchens','signature farms','signature reserve','value corner','waterfront bistro','o organics','open nature'],safeway],
 [['millville','simply nature','friendly farms','happy farms','bakers corner'],['Aldi']],
 [['natures basket','market district'],['Giant Eagle']],
 [['bowl and basket'],['ShopRite']]
]
const key=s=>String(s||'').toLowerCase().replace(/['’]/g,'').replace(/&/g,' and ').replace(/[^a-z0-9]+/g,' ').trim()
const names=chains.flatMap(c=>[key(c),...(aliases[c]||[])].map(n=>[n,c])).sort((a,b)=>b[0].length-a[0].length)
const starts=(s,n)=>s===n||s.startsWith(n+' ')
export function chainFor(name){
 const s=key(name)
 return names.find(([n])=>starts(s,n))?.[1]
}
// Use the address rather than a row number, which changes on directory refresh.
export function branchKey(row){
 const address=key(row.address)
 return address?[address,key(row.city),key(row.state)].join('|'):row.lat+','+row.lon
}
export function branchFor(group,preferred={},overrides={}){
 const wanted=overrides?.[group.chain]||preferred[group.chain]?.key
 return group.locations.find(b=>b.key===wanted)||group.locations[0]
}
export function storeHints(p){
 const brand=key(p.brand),name=key(p.name)
 const privateLabel=brands.find(([labels])=>labels.some(n=>starts(brand,n)||(n!=='365'&&starts(name,n))))
 const direct=chainFor(p.brand)||names.find(([n])=>n!=='sprouts'&&(' '+name+' ').includes(' '+n+' '))?.[1]
 const owner=chainFor(p.owner)
 const parent=key(p.owner)
 const stores=privateLabel?.[1]||(direct?[direct]:brand==='giant'||starts(parent,'ahold')||starts(parent,'delhaize')?ahold:owner?[owner]:[])
 const reported=[...new Set(String(p.stores||'').split(/[,;]/).map(chainFor).filter(Boolean))]
 return {stores,reported}
}

// Older dialogs saved selected stores without activating their filter.
// New preferences always include a preferred-branch map, even if empty.
export function effectiveStores(prefs){
 if(!prefs.preferred&&prefs.mode==='nearby'&&prefs.favorites?.length)return {...prefs,mode:'favorites'}
 return prefs
}

export function storeProducts(items,{mode='avoid',favorites=[]},nearby=[]){
 const eligible=nearby.filter(s=>mode!=='favorites'||favorites.includes(s.chain))
 const result=[]
 for(const item of items){
  const chains=item.stores||[]
  const match=eligible.find(s=>chains.includes(s.chain))
  if(chains.length&&mode!=='all'&&(mode==='avoid'||!match))continue
  const shop=mode==='all'?chains[0]:match?.chain
  // Reports are positive hints only. A missing report never implies exclusivity.
  const reported=mode==='all'||mode==='avoid'?null:eligible.find(s=>item.reported?.includes(s.chain))
  result.push({...item,store:shop||reported?.chain||'',reportedOnly:!!(!shop&&reported)})
 }
 return result
}

import {leg} from './route.js'
const distance=(a,b)=>leg([a.lat,a.lon],[b.lat,b.lon]).meters
// Estimate the visit order offline. Navigation computes actual roads and travel times.
export function shoppingStops(start,stores,roundTrip){
 const left=[...new Map(stores.map(s=>[s.chain,s])).values()]
 const route=[start]
 while(left.length){
  const last=route.at(-1)
  left.sort((a,b)=>distance(last,a)-distance(last,b))
  route.push(left.shift())
 }
 if(roundTrip&&route.length>1)route.push({...start,live:false,name:'Return to start'})
 // Reverse crossed segments when doing so shortens the straight-line path.
 for(let pass=0;pass<route.length;pass++){
  let changed=false
  for(let i=1;i<route.length-1;i++)for(let j=i+1;j<route.length-(roundTrip?1:0);j++){
   const a=route[i-1],b=route[i],c=route[j],d=route[j+1]
   if(distance(a,c)+(d?distance(b,d):0)+1<distance(a,b)+(d?distance(c,d):0)){
    route.splice(i,j-i+1,...route.slice(i,j+1).reverse())
    changed=true
   }
  }
  if(!changed)break
 }
 return route
}
export function tripParts(stops){
 const parts=[]
 for(let i=0;i<stops.length-1;i+=9)parts.push(stops.slice(i,i+10))
 return parts
}
