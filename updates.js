import {existsSync,statSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {spawn} from 'node:child_process'
import {createInterface} from 'node:readline'

const names=['stores','places','dailymed','wikimed']
export function updates(reload,root=resolve(process.env.FIELD_ARCHIVES||'runtime/archives'),launch=spawn){
 let worker,active='',message=''
 function status(){
  const data={}
  for(const name of names){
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
 function start(name){
  if(!names.includes(name)||!status().data[name])throw Error('Unavailable dataset')
  if(worker)throw Error('An update is already running.')
  const args=name==='wikimed'?['-IB','medications.py',root,'--update-wiki']:name==='dailymed'?['-IB','scripts/dailymed.py',root]:['-IB','scripts/update-data.py',root,name]
  const child=launch('runtime/reader/bin/python3',args,{stdio:['ignore','pipe','ignore']})
  worker=child
  active=name
  message='Downloading… Keep the drive connected.'
  let space=false,busy=false,current=false
  createInterface({input:child.stdout}).on('line',line=>{
   if(worker!==child)return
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
   if(code!==0){
    message=busy?'Another Fieldbook window is updating this drive. Try again later.':space?'Insufficient space on the drive. Free space and retry.':'Update failed. Your existing data is unchanged. Check internet access and drive permissions, then retry.'
    return
   }
   if(current){message=name==='wikimed'?'The current WikiMed edition is already installed.':'The current DailyMed full release is already installed.';return}
   try{reload(name);message='Update complete. Search is using the new data.'}
   catch{message='Update saved. Reopen Fieldbook to reload search.'}
  })
  return status()
 }
 return {start,status,stop(){worker?.kill()}}
}
