// One warning per timed phase, even when the countdown is paused and resumed.
export function warningFor(seconds:number){
 let pending=seconds>5
 return (remaining:number)=>{
   if(!pending||remaining>5000)return false
   pending=false
   return remaining>0
 }
}

export function poseAudio(unavailable){
 let context:AudioContext|null=null
 function stop(){
   const current=context
   context=null
   current?.close().catch(()=>{})
 }
 function fail(){
   stop()
   unavailable()
 }
 function enable(){
   try{
     const current=context??new AudioContext()
     context=current
     current.resume().catch(()=>{if(context===current)fail()})
   }catch{fail()}
 }
 function play(change:boolean){
   if(!context||context.state!=='running'||document.hidden)return
   try{
     const now=context.currentTime
     const tones=change?[660,880]:[440]
     for(const [i,hz] of tones.entries()){
       const at=now+i*.14
       const tone=context.createOscillator(),gain=context.createGain()
       tone.frequency.value=hz
       gain.gain.setValueAtTime(0,at)
       gain.gain.linearRampToValueAtTime(.075,at+.012)
       gain.gain.exponentialRampToValueAtTime(.0001,at+.12)
       tone.connect(gain)
       gain.connect(context.destination)
       tone.start(at)
       tone.stop(at+.13)
     }
   }catch{fail()}
 }
 return {enable,stop,play}
}
