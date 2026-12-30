import {execFile} from 'node:child_process'
import {promisify} from 'node:util'
import {existsSync} from 'node:fs'
import {join} from 'node:path'
import {data} from './data-paths.js'
import {completionPath} from './runtime-paths.js'
import {languages} from './public/languages.js'
const run=promisify(execFile)
const models=[['TranslateGemma 4B','translategemma-4b-it-Q4_K_M.gguf'],['Qwen 2.5 1.5B','qwen-1.5b.gguf']]
function model(){
 return models.find(([,file])=>existsSync(join(data,'models',file)))
}
export function translator(){return model()?.[0]||null}
export function translationPrompt(from,to,text,gemma){
 if(!Object.hasOwn(languages,from)||!Object.hasOwn(languages,to)||from===to)throw Error('Choose two different languages.')
 if(typeof text!=='string'||!text.trim()||text.length>1200)throw Error('Enter up to 1,200 characters.')
 const s=languages[from],t=languages[to]
 const clean=text.trim().replaceAll('<','＜').replaceAll('\0','')
 if(gemma)return '<start_of_turn>user\nYou are a professional '+s+' ('+from+') to '+t+' ('+to+') translator. Your goal is to accurately convey the meaning and nuances of the original '+s+' text while adhering to '+t+' grammar, vocabulary, and cultural sensitivities.\nProduce only the '+t+' translation, without any additional explanations or commentary. Please translate the following '+s+' text into '+t+':\n\n\n'+clean+'<end_of_turn>\n<start_of_turn>model\n'
 return '<|im_start|>system\nTranslate from '+s+' into '+t+'. Return only the translation.<|im_end|>\n<|im_start|>user\n'+clean+'<|im_end|>\n<|im_start|>assistant\n'
}
// Apply a glossary only when the source contains the corresponding term.
export function terminology(from,to,input,out){
 if(from==='de'&&to==='en'&&/\bPalstek\b/i.test(input))return out.replace(/\bpalstek(?: knot)?\b/gi,'bowline knot')
 if(from==='en'&&to==='de'&&/\bbowline\b/i.test(input))return out.replace(/\b(?:Bowline(?:[- ](?:Knoten|Schlinge))?|Bogenknoten)\b/gi,'Palstek').replace(/\beine Palstek/g,'einen Palstek')
 return out
}
let active
// A foreground translation can interrupt a speculative route translation.
// Keep one inference process at a time, including during cancellation.
export function translationQueue(run){
 let current
 return async function request(input,signal,{background=false}={}){
  while(current){
   if(!background){
    if(!current.background)throw Error('A translation is already running.')
    current.cancel.abort()
   }
   await current.promise.catch(()=>{})
   signal.throwIfAborted()
  }
  const cancel=new AbortController()
  const combined=AbortSignal.any([signal,cancel.signal])
  combined.throwIfAborted()
  const job=current={background,cancel,promise:run(input,combined,background)}
  try{return await job.promise}
  catch(e){
   if(cancel.signal.aborted)throw Object.assign(Error('Translation interrupted'),{code:'TRANSLATOR_BUSY'})
   throw e
  }finally{if(current===job)current=null}
 }
}
export const translate=translationQueue(infer)
async function infer({from,to,text},signal,background){
 const selected=model()
 if(!selected||!existsSync(completionPath))throw Error('Offline translation requires TranslateGemma or Qwen 2.5 1.5B.')
 const [name,file]=selected
 const prompt=translationPrompt(from,to,text,name.startsWith('TranslateGemma'))
 const args=['-m',join(data,'models',file),'-no-cnv','-t','4','-n',background?'512':'768','-c','4096','--temp','0','--no-display-prompt','-p',prompt]
 try{
  for(const flags of [[],['--device','none','-ngl','0']]){
   if(signal.aborted)throw Error('Canceled')
   let stdout
   try{
    const task=run(completionPath,[...flags,...args],{signal,windowsHide:true,timeout:background?90000:120000,killSignal:'SIGKILL'})
    active=task.child
    ;({stdout}=await task)
   }catch(e){
    if(!flags.length&&!signal.aborted&&!e.killed)continue
    throw Error('Could not translate offline. Try a shorter passage.')
   }
   const result=stdout.split(/\[end of text\]|<end_of_turn>|<\|im_end\|>/)[0].trim()
   if(!result||result===text.trim())throw Error('No translation returned. Check the languages or rephrase.')
   return {text:terminology(from,to,text,result),model:name}
  }
 }finally{active=null}
}
export function stopTranslation(){active?.kill()}
