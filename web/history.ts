// Only a playing event starts a viewing. Metadata loads and paused seeks are previews.
export function trackPlayback(video:HTMLVideoElement,save){
 let playing=false,last=0,dirty=false
 function start(){
   playing=true
   dirty=true
   last=performance.now()
 }
 function write(final:boolean){
   if(!dirty||video.seeking||!Number.isFinite(video.duration)||video.duration<=0)return
   const duration=Math.round(video.duration*1000)
   if(!duration)return
   const ms=video.ended?duration:Math.min(duration,Math.max(0,Math.round(video.currentTime*1000)))
   dirty=false
   save({ms,duration},final)
 }
 function update(){
   if(!playing||video.seeking)return
   dirty=true
   const now=performance.now()
   if(now-last>=10000){last=now;write(false)}
 }
 function finish(){
   if(!playing)return
   playing=false
   dirty=true
   write(true)
 }
 function flush(){if(playing)write(true)}
 const events={playing:start,timeupdate:update,pause:finish,ended:finish}
 for(const [event,callback] of Object.entries(events))video.addEventListener(event,callback)
 window.addEventListener('pagehide',flush)
 if(!video.paused&&video.readyState>=3)start()
 return ()=>{
   finish()
   for(const [event,callback] of Object.entries(events))video.removeEventListener(event,callback)
   window.removeEventListener('pagehide',flush)
 }
}
