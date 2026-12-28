import {loadPose} from './frames.ts'

// Share two loading slots across tiles. Existing tiles keep playing on resize.
export function wallLoader(sources){
 let active=0
 const pending=[]
 const rejected=new Set()
 const assigned=new Map()
 function pump(){
   while(active<2&&pending.length){
     const job=pending.shift()
     if(job.signal.aborted)continue
     active++
     run(job).finally(()=>{active--;pump()})
   }
 }
 async function run({video,index,signal,show}){
   const start=index%sources.length
   const candidates=sources.slice(start).concat(sources.slice(0,start))
   assigned.delete(video)
   while(!signal.aborted){
     const viable=candidates.filter(source=>!rejected.has(source.id))
     if(!viable.length)break
     const used=new Set(assigned.values())
     const source=viable.find(candidate=>!used.has(candidate.id))||viable[0]
     assigned.set(video,source.id)
     try{
       await loadPose(video,[source],signal)
     }catch{
       if(signal.aborted)return
       assigned.delete(video)
       rejected.add(source.id)
       continue
     }
     if(!signal.aborted)show(source)
     return
   }
   if(!signal.aborted)show(null)
 }
 return (video,index,show)=>{
   const controller=new AbortController()
   // Reserve queued tiles too, so replacements prefer an unused video.
   assigned.set(video,sources[index%sources.length].id)
   pending.push({video,index,show,signal:controller.signal})
   pump()
   return ()=>{
     assigned.delete(video)
     controller.abort()
     video.pause()
     video.removeAttribute('src')
     video.load()
   }
 }
}

export function qualitySample(videos){
 return videos.map(v=>{
   const quality=v.getVideoPlaybackQuality?.()
   return {frames:quality?.totalVideoFrames,dropped:quality?.droppedVideoFrames,
     time:v.currentTime,playing:!v.paused&&v.readyState>=2}
 })
}

// Use deltas so startup costs and earlier seeks do not bias later measurements.
export function smoothPlayback(before,after,paints:number,ms:number){
 if(!before.length||before.length!==after.length||ms<2500||paints*1000/ms<24)return false
 return after.every((v,i)=>{
   if(!v.playing)return false
   const frames=v.frames-before[i].frames,dropped=v.dropped-before[i].dropped
   if(Number.isFinite(frames)&&Number.isFinite(dropped))
     return frames>=ms/200&&dropped>=0&&dropped<=frames*.08
   return v.time-before[i].time>=ms/1000*.85
 })
}
