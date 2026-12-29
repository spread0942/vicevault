import {loadPose} from './frames'

// Keep compressed frames across page changes. Only mounted cards own blob URLs.
const cache=new Map<string,Blob[]>()
type Job={
 id:string,key:string,frames:Blob[],start:number,hover:boolean,
 show:(frames:Blob[])=>void,controller?:AbortController
}
const waiting=new Set<Job>()
let active:Job|null=null,timer:number|undefined
function schedule(){
 if(active||timer||!waiting.size)return
 timer=setTimeout(async()=>{
   timer=undefined
   if(document.hidden)return
   const job=Array.from(waiting).find(j=>j.hover)||waiting.values().next().value
   if(!job)return
   waiting.delete(job)
   active=job
   const video=document.createElement('video')
   video.muted=true
   video.preload='metadata'
   const {signal}=job.controller=new AbortController()
   const timeout=setTimeout(()=>job.controller?.abort(),8000)
   try{
     const index=job.frames.length
     // Space successive samples a quarter of the video apart.
     await loadPose(video,[job],signal,undefined,d=>d*(.05+.9*((job.start+index/4)%1)))
     const canvas=document.createElement('canvas')
     const scale=Math.min(1,384/video.videoWidth,240/video.videoHeight)
     canvas.width=Math.max(1,Math.round(video.videoWidth*scale))
     canvas.height=Math.max(1,Math.round(video.videoHeight*scale))
     canvas.getContext('2d').drawImage(video,0,0,canvas.width,canvas.height)
     const blob=await new Promise<Blob|null>(resolve=>canvas.toBlob(resolve,'image/webp',.75))
     if(blob&&!signal.aborted){
       job.frames.push(blob)
       cache.delete(job.key)
       cache.set(job.key,job.frames)
       if(cache.size>108)cache.delete(cache.keys().next().value)
       job.show(job.frames.slice())
       if(job.hover&&job.frames.length<4)waiting.add(job)
     }
   }catch{
     // Leave the placeholder or last good frame on unavailable media.
   }finally{
     clearTimeout(timeout)
     video.removeAttribute('src')
     video.load()
     active=null
     schedule()
   }
 },120)
}
function cancel(job:Job){
 waiting.delete(job)
 if(active===job)job.controller?.abort()
}

export function CardPreview({id,cacheKey,paused}){
 const ref=React.useRef(null)
 const [frames,show]=React.useState(()=>cache.get(cacheKey)||[])
 const [hover,setHover]=React.useState(false)
 const [index,select]=React.useState(0)
 React.useEffect(()=>{
   if(paused){setHover(false);select(0);return}
   const button=ref.current.closest('button')
   const job={id,key:cacheKey,frames:frames.slice(),start:Math.random(),hover:false,show}
   let near=false,delay
   function update(){
     if(document.hidden||!near||job.frames.length>=(job.hover?4:1))cancel(job)
     else if(active!==job){waiting.add(job);schedule()}
   }
   function enter(){
     delay=setTimeout(()=>{job.hover=true;setHover(true);update()},300)
   }
   function leave(){
     clearTimeout(delay)
     job.hover=false
     setHover(false)
     select(0)
     update()
   }
   const observer=new IntersectionObserver(([entry])=>{
     near=entry.isIntersecting
     update()
   },{rootMargin:'240px'})
   observer.observe(button)
   button.addEventListener('mouseenter',enter)
   button.addEventListener('mouseleave',leave)
   document.addEventListener('visibilitychange',update)
   return()=>{
     observer.disconnect()
     button.removeEventListener('mouseenter',enter)
     button.removeEventListener('mouseleave',leave)
     document.removeEventListener('visibilitychange',update)
     clearTimeout(delay)
     cancel(job)
   }
 },[paused])
 React.useEffect(()=>{
   if(!hover||frames.length<2)return
   const interval=setInterval(()=>select(i=>(i+1)%frames.length),950)
   return()=>clearInterval(interval)
 },[hover,frames.length])
 const frame=frames[hover?index:0]
 React.useEffect(()=>{
   if(!frame)return
   const url=URL.createObjectURL(frame)
   ref.current.src=url
   return()=>URL.revokeObjectURL(url)
 },[frame])
 return <img ref={ref} alt="" hidden={!frame} decoding="async"/>
}
