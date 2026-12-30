// Batch samples so the audio thread never waits on the UI or a network request.
class QuestionRecorder extends AudioWorkletProcessor {
 constructor(){
  super()
  this.buffer=new Int16Array(2048)
  this.used=0
  this.port.onmessage=()=>{
   this.port.postMessage(this.buffer.slice(0,this.used))
   this.port.postMessage(null)
   this.finished=true
  }
 }
 process(inputs){
  if(this.finished)return false
  const mono=inputs[0][0]
  if(mono)for(const sample of mono){
   this.buffer[this.used++]=Math.round(Math.max(-1,Math.min(1,sample))*32767)
   if(this.used===this.buffer.length){
    this.port.postMessage(this.buffer,[this.buffer.buffer])
    this.buffer=new Int16Array(2048)
    this.used=0
   }
  }
  return true
 }
}
registerProcessor('question-recorder',QuestionRecorder)
