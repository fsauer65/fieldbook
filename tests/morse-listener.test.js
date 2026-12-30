import test from 'node:test'
import assert from 'node:assert/strict'
import {morseDecoder} from '../public/morse-listener.js'
import {spell,morseTiming} from '../public/field-math.js'

function samples(text,wpm,hz){
 const tones=morseTiming(spell(text,'Encode'))
 const unit=16000*1.2/wpm
 const pcm=new Int16Array(Math.ceil((tones.at(-1)[1]+4)*unit)+77)
 let seed=29
 for(let i=0;i<pcm.length;i++){
  seed=seed*16807%2147483647
  pcm[i]=(seed/2147483647-.5)*1700
 }
 for(const [start,end] of tones){
  for(let i=Math.round(start*unit)+77;i<Math.round(end*unit)+77;i++){
   pcm[i]+=6500*Math.sin(2*Math.PI*i*hz/16000)
  }
 }
 return pcm
}
for(const [wpm,hz] of [[5,300],[8,487],[12,650],[15,725],[20,998],[25,1200]]){
 test('live Morse at '+wpm+' WPM and '+hz+' Hz with background noise',()=>{
  const decoder=morseDecoder(wpm)
  const pcm=samples('SOS 3.2N',wpm,hz)
  let live
  for(let offset=0;offset<pcm.length;offset+=2048){
   live=decoder.push(pcm.subarray(offset,offset+2048))
  }
  assert.equal(spell(live.code,'Decode'),'SOS 3.2N')
  assert.equal(decoder.finish(),live.code)
 })
}
test('silence, sustained tones and out-of-band audio do not produce letters',()=>{
 const decoder=morseDecoder(12)
 decoder.push(new Int16Array(16000))
 decoder.push(samples('SOS',12,2000))
 decoder.push(Int16Array.from({length:16000},(_,i)=>5000*Math.sin(2*Math.PI*i*650/16000)))
 assert.equal(decoder.finish(),'')
})
test('stop commits final letter before trailing silence',()=>{
 const decoder=morseDecoder(12)
 decoder.push(samples('E',12,650).slice(0,1600))
 assert.equal(decoder.finish(),'.')
})
test('a word separator appears only when the next letter is ready',()=>{
 const decoder=morseDecoder(12)
 const pcm=samples('E E',12,650)
 const partial=decoder.push(pcm.subarray(0,16000))
 assert.equal(partial.code,'.')
 assert.equal(partial.pending,'.')
 assert.equal(decoder.push(pcm.subarray(16000)).code,'. / .')
})

function receive(pcm){
 const decoder=morseDecoder()
 let live
 for(let i=0;i<pcm.length;i+=2048)live=decoder.push(pcm.subarray(i,i+2048))
 return {live,text:spell(decoder.finish(),'Decode')}
}

test('automatic reception of 20 WPM, 600 Hz with unrelated playback speed',()=>{
 const {live,text}=receive(samples('come rescue us',20,600))
 assert.equal(live.wpm,20)
 assert.equal(live.hz,600)
 assert.equal(spell(live.code,'Decode'),'COME RESCUE US')
 assert.equal(text,'COME RESCUE US')
})
test('automatic timing tolerates reflections and short interruptions',()=>{
 const source=samples('COME RESCUE US',20,600)
 const room=source.map((v,i)=>v+.42*(source[i-320]||0)+.19*(source[i-640]||0))
 room.fill(0,1120,1280)
 room.fill(0,5280,5440)
 assert.equal(receive(room).text,'COME RESCUE US')
})
test('estimate timing across pitches and speeds without an initial WPM hint',()=>{
 for(const wpm of [5,8,12,15,18,20,22,25,28,30]){
  const {live,text}=receive(samples('CQ TEST 123',wpm,487))
  assert.equal(text,'CQ TEST 123',wpm+' WPM')
  assert.ok(Math.abs(live.wpm-wpm)<=1)
 }
})
test('retry last capture from timings after stopping with a mismatched manual speed',()=>{
 const decoder=morseDecoder(12)
 decoder.push(samples('COME RESCUE US',20,600))
 assert.notEqual(spell(decoder.finish(),'Decode'),'COME RESCUE US')
 for(const rate of [20,0])assert.equal(spell(decoder.finish(rate),'Decode'),'COME RESCUE US')
})
