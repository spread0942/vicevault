import {loadPose,thumbnail} from './frames.ts'
import {school} from './practice.ts'

// When locked to one video, avoid replacing a pose with almost the same instant.
export function previewTime(duration:number,previous?:number){
 const end=Math.max(0,duration-.05)
 if(previous===undefined)return Math.random()*end
 const gap=Math.min(2,end/4)
 const left=Math.max(0,previous-gap),right=Math.min(end,previous+gap)
 const t=Math.random()*(left+end-right)
 return t<left?t:right+(t-left)
}

// Only one decoder is needed. A manual replacement goes ahead of pending previews.
export function schoolPreview(video:HTMLVideoElement,sources,update,capture=thumbnail){
 const controller=new AbortController(),signal=controller.signal
 const slots=school.map(()=>({pose:null,pending:true,failed:false}))
 const waiting=school.map((_,i)=>i)
 let running=false
 function publish(){update(slots.slice())}
 async function process(){
   if(running||signal.aborted)return
   running=true
   while(waiting.length&&!signal.aborted){
     const index=waiting.shift()
     const old=slots[index].pose
     try{
       const choices=await sources(old?.id||slots[index-1]?.pose?.id||'')
       signal.throwIfAborted()
       const source=await loadPose(video,choices,signal,undefined,(duration,candidate)=>
         previewTime(duration,candidate.id===old?.id?old.time:undefined))
       signal.throwIfAborted()
       const time=video.currentTime
       const blob=await capture(video,960,960)
       signal.throwIfAborted()
       const pose={id:source.id,name:source.name,time,url:URL.createObjectURL(blob)}
       slots[index]={pose,pending:false,failed:false}
       if(old)URL.revokeObjectURL(old.url)
     }catch{
       if(signal.aborted)return
       slots[index]={pose:old,pending:false,failed:true}
     }
     publish()
   }
   running=false
 }
 function replace(index:number){
   if(signal.aborted||slots[index].pending)return
   slots[index]={...slots[index],pending:true,failed:false}
   waiting.unshift(index)
   publish()
   process()
 }
 function close(){
   controller.abort()
   video.removeAttribute('src')
   video.load()
   for(const {pose} of slots)if(pose)URL.revokeObjectURL(pose.url)
 }
 publish()
 process()
 return {replace,close}
}

export function approvedPoses(slots){
 if(slots.length!==school.length||slots.some(s=>s.pending||!s.pose))return null
 return slots.map(({pose:{id,name,time}})=>({id,name,time}))
}
