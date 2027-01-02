import elevationAreas from './scripts/elevation-areas.json' with {type:'json'}
import {readerPath} from './runtime-paths.js'
import {existsSync,statSync,readFileSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {spawn} from 'node:child_process'
import {createInterface} from 'node:readline'

const states='AL AK AZ AR CA CO CT DE DC FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY'.split(' ')
import {outdoorDirectory} from './outdoors.js'
const foods={
 usda:['BrandedFoods.sqlite','USDA branded foods'],
 'world-foods':['OpenFoodFacts.sqlite','Open Food Facts'],
 'food-images':['FoodImages.sqlite','Product photos']
}
const names=[...Object.keys(foods),'overture','elevation','outdoors','ifixit','factbook','business','stores','places','dailymed','wikimed']
export function updates(reload,root=resolve(process.env.FIELD_ARCHIVES||'runtime/archives'),launch=spawn,device=process.env.FIELD_DEVICE_ID){
 let worker,active='',message='',pausing=false,building='',coverage,nextScan=0
 const job=join(root,'Updates','business-job.json')
 function pending(){
  if(!existsSync(job))return ''
  try{return JSON.parse(readFileSync(job,'utf8')).scope}catch{return ''}
 }
 function localJob(){
  try{return !!device&&JSON.parse(readFileSync(job,'utf8')).device===device}catch{return false}
 }
 function status(){
  const data={}
  for(const name of names){
   if(foods[name]){
    const stat=statSync(join(root,foods[name][0]),{throwIfNoEntry:false})
    data[name]={updated:!!stat?.size,date:stat?.mtimeMs||0}
    continue
   }
   if(name==='elevation'){
    const maps=join(root,'Maps'),folder=join(maps,'elevation')
    if(existsSync(join(maps,'ready'))&&existsSync(join(maps,'region.json'))){
     const installed=statSync(join(folder,'terrain.sqlite'),{throwIfNoEntry:false})
     if(Date.now()>=nextScan){
      nextScan=Date.now()+60000
      const saved=[],paused=[]
      for(const code of states){
       if(existsSync(join(folder,'terrain-'+code+'.sqlite')))saved.push(code)
       else if(existsSync(join(folder,'terrain-'+code+'.building')))paused.push(code)
      }
      coverage={saved,paused}
     }
     const nationwide=!!installed?.size
     data.elevation={...coverage,areas:elevationAreas,building,
      ready:nationwide||coverage.saved.length===states.length,date:installed?.mtimeMs||0,
      pending:existsSync(join(folder,'terrain.building'))}
    }
    continue
   }
   if(name==='ifixit'){
    const file='ifixit_en_all_2026-12.zim'
    const present=!!statSync(join(root,file),{throwIfNoEntry:false})?.size
    let ready=false
    if(present)try{
     const dir=join(root,'Vectors',file)
     const s=JSON.parse(readFileSync(join(dir,'state.json'),'utf8'))
     ready=s.source===file&&s.count>0&&s.cursor===s.total&&['ids','vectors','signs'].every(f=>existsSync(join(dir,f)))&&(s.count<100000||existsSync(join(dir,'clusters')))
    }catch{}
    data.ifixit={present,ready}
    continue
   }
   if(name==='outdoors'){
    const stat=statSync(join(outdoorDirectory(root),'index.json'),{throwIfNoEntry:false})
    data.outdoors={updated:!!stat,date:stat?.mtimeMs||0}
    continue
   }
   if(name==='factbook'){
    const stat=statSync(join(root,'Factbook.sqlite'),{throwIfNoEntry:false})
    data.factbook={updated:!!stat,date:stat?.mtimeMs||0}
    continue
   }
   if(name==='overture'){
    if(existsSync(join(root,'Businesses'))&&existsSync(join(root,'US','stores.sqlite'))){
     const dates=states.map(st=>statSync(join(root,'Overture',st+'.sqlite'),{throwIfNoEntry:false})?.mtimeMs).filter(Boolean)
     data.overture={count:dates.length,date:Math.max(0,...dates)}
    }
    continue
   }
   if(name==='business'){
    if(existsSync(join(root,'Businesses'))){
     const dates={}
     for(const key of states){
      const file=join(root,'Updates','business-'+key+'.sqlite')
      const date=statSync(file,{throwIfNoEntry:false})?.mtimeMs
      if(date)dates[key]=date
     }
     data.business={states,dates,pending:pending(),confirmResume:!!pending()&&!localJob()}
    }
    continue
   }
   if(name==='dailymed'||name==='wikimed'){
    const file=join(root,name==='dailymed'?'DailyMed.sqlite':'WikiMed.sqlite')
    data[name]={updated:existsSync(file),date:statSync(file,{throwIfNoEntry:false})?.mtimeMs||0}
    continue
   }
   const base=join(root,'US',name+'.sqlite'),fresh=join(root,'Updates',name+'.sqlite')
   const updated=existsSync(fresh)
   if(existsSync(base))data[name]={updated,date:statSync(updated?fresh:base).mtimeMs}
  }
  return {active,message,data}
 }
 function start(name,scope,done){
  if(name==='elevation'&&scope==='pause'){
   if(active==='elevation'&&worker&&!pausing){
    pausing=worker.kill()
    if(pausing)message='Pausing elevation build…'
   }
   return status()
  }
  if(!names.includes(name)||!status().data[name])throw Error('Unavailable dataset')
  if(worker)throw Error('An update is already running.')
  if(name==='business'){
   if(!['US',...states].includes(scope))throw Error('Choose a state or nationwide')
   if(pending()&&pending()!==scope)throw Error('Resume the pending area first.')
  }
  if(name==='elevation'){
   scope??='US'
   if(typeof scope!=='string'||!Object.hasOwn(elevationAreas,scope))throw Error('Choose an elevation area')
  }
  if(['ifixit','elevation'].includes(name)&&(status().data[name].ready||
     (name==='elevation'&&coverage.saved.includes(scope)))){
   if(done)queueMicrotask(()=>done(true))
   return status()
  }
  const args=['-IB','scripts/importers.py',name,root]
  if(name==='business'||(name==='elevation'&&scope!=='US'))args.push(scope)
  const importPython=join(resolve('runtime/reader/bin'),'python-import')
  const exe=['food-images','overture','elevation'].includes(name)&&process.platform==='darwin'&&existsSync(importPython)?importPython:readerPath
  const child=launch(exe,args,{stdio:['ignore','pipe','ignore']})
  worker=child
  active=name
  if(name==='elevation')building=scope
  message='Downloading… Keep the drive connected.'
  let elevationFailure=''
  let rejected=false,space=false,busy=false,current=false
  let prefix='',eta='',remaining=0,started=0,base=0
  createInterface({input:child.stdout}).on('line',line=>{
   if(worker!==child||pausing)return
   if(name==='business'){
    const step=line.match(/^progress ([A-Z]{2}) (\d+) (\d+) (\d+) (.+)$/)
    if(step){
     prefix=step[1]+' · '+step[2]+' of '+step[3]+' · '
     eta=+step[4]?' · about '+step[4]+' min left':''
     message=prefix+step[5]+eta
    }
    if(line==='rejected')rejected=true
    if(line.startsWith('checkpoint '))base=Number(line.split(' ')[1])
    const pendingCount=line.match(/pending vectors (\d+)/)
    if(pendingCount){
     remaining=Number(pendingCount[1])
     started=Date.now()
     message=prefix+remaining.toLocaleString()+' listings to index'+eta
    }
    const batch=line.match(/(\d+) vectors refreshed/)
    if(batch){
     const count=Number(batch[1])-base
     const minutes=Math.ceil((Date.now()-started)*(remaining-count)/count/60000)
     message=prefix+count.toLocaleString()+' listings indexed'+(eta||(minutes>0?' · about '+minutes+' min left in state':''))
    }
   }
   if(name==='elevation'){
    if(line.startsWith('Elevation '))message=line.slice(10)
    if(line.startsWith('Paused '))elevationFailure=line.slice(7)
   }
   if(name==='overture'&&line.startsWith('Directory '))message=line.slice(10)
   if(foods[name]&&line.startsWith('Food '))message=line.slice(5)
   if(name==='food-images'&&/^\d+ processed;/.test(line))message=Number(line.split(' ')[0]).toLocaleString()+' product photo records checked…'
   if(name==='ifixit'&&/^(iFixit |ifixit_)/.test(line))message=line.replace(/^ifixit_\S+/, 'Indexing iFixit')
   if(name==='outdoors'&&line.startsWith('Outdoor maps'))message=line
   if(name==='factbook'&&line.startsWith('Factbook '))message=line
   if(line==='Current release already installed')current=true
   if(name==='dailymed'&&/^(Downloading|Importing|Imported|Checked labels|dm_spl_|Medication vectors|Vectors ready)/.test(line))message=line.replace('dm_spl_release_human_','DailyMed ').replace('.zip','').replaceAll('_',' ')
   if(line==='busy')busy=true
   if(line==='space')space=true
   if(line==='embedding')message='Building offline place search…'
   if(/^(stores|places) [0-9]+ of [0-9]+/.test(line))message='Indexing places · '+line.split(' ').slice(1,4).join(' ')
   if(line==='checking')message='Checking database integrity and coverage…'
   if(line==='indexing')message=name==='wikimed'?'Indexing WikiMed…':name==='dailymed'?'Creating medication vectors…':'Indexing places and ZIP codes…'
   if(/^records \d+$/.test(line))message='Downloaded '+Number(line.slice(8)).toLocaleString()+' retailer records…'
  })
  child.on('error',()=>{})
  child.once('close',code=>{
   worker=null
   active=''
   if(name==='elevation'){
    nextScan=0
    building=''
    const info=status().data.elevation
    const ready=code===0&&(info?.ready||info?.saved.includes(scope))
    message=ready?elevationAreas[scope].name+' elevation installed. Reopen Fieldbook to use it immediately.':
     pausing?'Elevation build paused. Resume to continue from completed files.':
     busy?'An elevation build is already running on this drive.':
     elevationFailure||'Elevation build interrupted. Completed tiles are saved. Check the connection and drive space, then resume.'
    pausing=false
    if(done)queueMicrotask(()=>done(!!ready))
    return
   }
   if(done)queueMicrotask(()=>done(code===0))
   if(name==='ifixit'){
    message=code===0&&status().data.ifixit.ready?'iFixit is ready. Reopen Fieldbook to refresh the library.':'iFixit setup incomplete. Check your connection and drive space, then retry to resume.'
    return
   }
   if(name==='overture'){
    reload(name)
    if(code!==0)message=busy?'Another directory update is running.':space?'Free more space and retry.':'Directory update interrupted. Verified states are saved. Retry to resume.'
    else if(!message.startsWith('Already up to date'))message='Overture places and addresses updated.'
    return
   }
   if(foods[name]&&!busy){
    const label=foods[name][1]
    if(code!==0){
     message=(space?'Insufficient free space. ':label+' update interrupted. ')+(name==='food-images'?'Completed batches are saved. Retry to resume.':'Existing catalog preserved. Check your connection and free space, then retry.')
    }else{
     if(!current)reload(name)
     message=label+(current?' already up to date.':' updated. Reopen the shopping list to see changes.')
    }
    return
   }
   if(code!==0){
    if(name==='business'&&!busy&&!space){
     message=rejected?'State validation failed. Current listings are still available. Retry to download a fresh copy.':'Business update paused. Completed states are saved. Check your connection and resume in Settings.'
     return
    }
    message=busy?'Another Fieldbook window is updating this drive. Try again later.':space?'Insufficient space on the drive. Free space and retry.':'Update failed. Your existing data is unchanged. Check internet access and drive permissions, then retry.'
    return
   }
   if(current){message=name==='wikimed'?'The current WikiMed edition is already installed.':'The current DailyMed full release is already installed.';return}
   if(name==='business'){message='Business and landmark update complete. Find nearby is ready.';return}
   if(name==='outdoors'){message='Outdoor maps and guides updated. Quit and reopen Fieldbook to use the new edition.';return}
   if(name==='factbook'){message='World Factbook updated. Reopen the collection to see the latest snapshot.';return}
   try{reload(name);message='Update complete. Search is using the new data.'}
   catch{message='Update saved. Reopen Fieldbook to reload search.'}
  })
  return status()
 }
 if(localJob()&&pending()&&status().data.business){
  try{start('business',pending())}catch{message='Could not resume the business update.'}
 }
 return {start,status,stop(){worker?.kill()}}
}
