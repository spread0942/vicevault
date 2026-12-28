import {loadPose} from './frames.ts'

// Leave room for the interval on long videos. Short clips advance on ended.
export function randomStart(duration:number,seconds:number){
 return Math.random()*(duration>seconds?duration-seconds:duration/2)
}

export function roulette(video:HTMLVideoElement,sources,seconds:number,update){
 let active=null,clip=null,held=false,closed=false,ready=false
 let elapsed=0,previous=0,seeking=false,suspended=false
 // Ignore sub-microsecond drift when subtracting fractional media times.
 function remaining(){return Math.max(0,Math.ceil(seconds-elapsed-1e-6))}
 function publish(status:string){
   if(!closed)update({status,clip,held,left:remaining()})
 }
 function reset(){previous=video.currentTime}
 function onSeek(){seeking=true}
 function onSeeked(){seeking=false;reset()}
 function tick(){
   if(!ready||seeking||video.seeking||suspended)return
   if(!held)elapsed+=Math.max(0,video.currentTime-previous)
   reset()
   if(!held&&remaining()===0)next()
   else publish('ready')
 }
 function ended(){if(ready&&!held)next()}
 function failed(){
   if(!ready)return
   ready=false
   publish('failed')
 }
 async function next(){
   if(closed||active)return
   const controller=new AbortController()
   active=controller
   const signal=controller.signal
   ready=false
   held=false
   elapsed=0
   video.pause()
   publish('loading')
   try{
     const choices=await sources(clip?.id||'')
     signal.throwIfAborted()
     if(!choices.length)return publish('empty')
     const selected=await loadPose(video,choices,signal,undefined,d=>randomStart(d,seconds))
     signal.throwIfAborted()
     clip=selected
     ready=true
     onSeeked()
     publish('ready')
     if(suspended)return
     video.play().catch(error=>{
       if(closed||signal.aborted||clip!==selected||!ready)return
       if(error.name==='NotAllowedError')publish('blocked')
       else if(error.name!=='AbortError')failed()
     })
   }catch{if(!signal.aborted)publish('failed')}
   finally{active=null}
 }
 function toggle(){
   if(!ready)return
   held=!held
   reset()
   if(!held){
     if(video.ended)return next()
     elapsed=0
   }
   publish('ready')
 }
 function resize(value:number){
   seconds=value
   elapsed=0
   reset()
   if(ready)publish('ready')
 }
 function suspend(value:boolean){
   suspended=value
   if(value)video.pause()
   reset()
 }
 const handlers={timeupdate:tick,seeking:onSeek,seeked:onSeeked,ended,error:failed}
 for(const [event,handler] of Object.entries(handlers))video.addEventListener(event,handler)
 function close(){
   closed=true
   active?.abort()
   for(const [event,handler] of Object.entries(handlers))video.removeEventListener(event,handler)
   video.pause()
   video.removeAttribute('src')
   video.load()
 }
 return {next,toggle,resize,suspend,close}
}
