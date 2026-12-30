import test from 'node:test'
import assert from 'node:assert/strict'
import {wav,dictation} from '../dictation.cjs'
import {insertSpeech} from '../public/dictation.js'
import {transform} from '../public/image-viewer.js'

test('dictation passes bounded 16 kHz mono PCM as an in-memory WAV',()=>{
 const bytes=wav(new Int16Array([-32768,0,32767]))
 assert.equal(bytes.toString('ascii',0,4),'RIFF')
 assert.equal(bytes.readUInt32LE(4),bytes.length-8)
 assert.equal(bytes.readUInt16LE(22),1)
 assert.equal(bytes.readUInt32LE(24),16000)
 assert.equal(bytes.readUInt16LE(34),16)
 assert.equal(bytes.readUInt32LE(40),6)
 assert.deepEqual([...bytes.subarray(44)],[0,128,0,0,255,127])
 for(const bad of [null,new Uint8Array(200),new Int16Array(),new Int16Array(960001)])assert.throws(()=>wav(bad))
})
test('missing dictation runtime does not accept audio',async()=>{
 const speech=dictation('missing-whisper-cli','missing-base.bin')
 assert.equal(speech.available(),false)
 await assert.rejects(speech.transcribe(new Int16Array(16000)),/Missing/)
})
test('speech appends to a typed question without silently truncating it',()=>{
 assert.equal(insertSpeech('', '  Test  ',350),'Test')
 assert.equal(insertSpeech('How do I  ','tie a knot?',350),'How do I tie a knot?')
 assert.equal(insertSpeech('Existing','dictation',9),null)
})
const frame={width:800,height:600,image:{width:800,height:600}}
const initial={scale:1,x:0,y:0}
test('zoom anchors the pointer and follows a moving pinch center',()=>{
 const from={x:100,y:-50}
 const view=transform(initial,frame,from,from,2)
 assert.deepEqual(view,{scale:2,x:-100,y:50})
 const to={x:40,y:10}
 const pinch=transform(view,frame,from,to,1.5)
 assert.deepEqual(pinch,{scale:3,x:-260,y:160})
 assert.deepEqual(transform(pinch,frame,to,to,.01),initial)
})
test('drag stays bounded at the edges and an image smaller than the frame stays centered',()=>{
 const center={x:0,y:0},end={x:2000,y:-2000}
 assert.deepEqual(transform(initial,frame,center,end,2),{x:400,y:-300,scale:2})
 assert.deepEqual(transform(initial,{...frame,image:{width:50,height:50}},center,end,2),{x:0,y:0,scale:2})
 assert.equal(transform(initial,frame,center,center,1000).scale,16)
})
