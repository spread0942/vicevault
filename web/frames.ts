import {isPhoto,loadPhoto,poseMedia} from './localMedia.ts'
export const limit=120

export function seconds(value:string){
 const parts=value.trim().split(':')
 if(parts.length>3||parts.some((s,i)=>!/^\d+$/.test(s)||i>0&&+s>=60))return NaN
 return parts.reduce((total,x)=>total*60+Number(x),0)
}

export function plan(mode:string,duration:number,from:string,to:string,count:number,step:number,manual:string){
 if(!Number.isFinite(duration)||duration<=0)return []
 if(mode==='manual'){
   const times=manual.split(/[,;\n]/).map(seconds)
   return times.length<=limit&&times.every(x=>x>=0&&x<duration)?times:[]
 }
 const a=seconds(from),b=to.trim()?seconds(to):duration
 if(!(a>=0&&a<b&&b<=duration))return []
 if(mode==='interval'){
   if(!Number.isInteger(step)||step<1)return []
   count=Math.ceil((b-a)/step)
 }
 if(!Number.isInteger(count)||count<1||count>limit)return []
 return Array.from({length:count},(_,i)=>mode==='interval'?a+i*step:a+(i+Math.random())*(b-a)/count)
}

// Single stored ZIP so the browser only needs permission for one download.
const crcTable=Uint32Array.from({length:256},(_,i)=>{
 for(let bit=0;bit<8;bit++)i=(i>>>1)^((i&1)?0xedb88320:0)
 return i
})
export async function archive(files:{blob:Blob,name:string}[],signal:AbortSignal){
 const data:BlobPart[]=[],directory:BlobPart[]=[]
 let offset=0,size=0
 for(const {blob,name} of files){
   signal.throwIfAborted()
   let crc=-1
   for(const byte of new Uint8Array(await blob.arrayBuffer()))crc=crcTable[(crc^byte)&255]^(crc>>>8)
   const label=new TextEncoder().encode(name)
   const local=new DataView(new ArrayBuffer(30)),entry=new DataView(new ArrayBuffer(46))
   local.setUint32(0,0x04034b50,true)
   local.setUint16(4,20,true)
   local.setUint16(12,33,true)
   local.setUint32(14,~crc,true)
   local.setUint32(18,blob.size,true)
   local.setUint32(22,blob.size,true)
   local.setUint16(26,label.length,true)
   entry.setUint32(0,0x02014b50,true)
   entry.setUint16(4,20,true)
   new Uint8Array(entry.buffer,6,26).set(new Uint8Array(local.buffer,4))
   entry.setUint32(42,offset,true)
   data.push(local,label,blob)
   directory.push(entry,label)
   offset+=30+label.length+blob.size
   size+=46+label.length
 }
 const end=new DataView(new ArrayBuffer(22))
 end.setUint32(0,0x06054b50,true)
 end.setUint16(8,files.length,true)
 end.setUint16(10,files.length,true)
 end.setUint32(12,size,true)
 end.setUint32(16,offset,true)
 return new Blob([...data,...directory,end],{type:'application/zip'})
}

export function waitVideo(video:HTMLVideoElement,event:string,signal:AbortSignal){
 return new Promise<void>((resolve,reject)=>{
   signal.throwIfAborted()
   const finish=()=>{
     clearTimeout(timer)
     video.removeEventListener(event,ok)
     video.removeEventListener('error',fail)
     signal.removeEventListener('abort',fail)
   }
   const ok=()=>{finish();resolve()}
   const fail=()=>{finish();reject(new Error(event))}
   const timer=setTimeout(fail,20000)
   video.addEventListener(event,ok)
   video.addEventListener('error',fail)
   signal.addEventListener('abort',fail)
 })
}

function surface(width:number,height:number){
 const canvas=document.createElement('canvas')
 canvas.width=width
 canvas.height=height
 const ctx=canvas.getContext('2d',{alpha:false,willReadFrequently:true})
 if(!ctx)throw new Error('canvas')
 return ctx
}

function jpeg(canvas:HTMLCanvasElement){
 return new Promise<Blob>((resolve,reject)=>canvas.toBlob(blob=>{
   canvas.width=0
   if(blob)resolve(blob)
   else reject(new Error('JPEG'))
 },'image/jpeg',.97))
}

// Exercise the same export path as a shot before replacing a whole gallery.
export async function checkExport(){
 const ctx=surface(128,64)
 const colors=['#ff0000','#00ff00','#0000ff','#ffffff']
 colors.forEach((color,i)=>{
   ctx.fillStyle=color
   ctx.fillRect(i*32,0,32,64)
 })
 const blob=await jpeg(ctx.canvas)
 const pixels=await sample(blob,128,64)
 return colors.every((_,i)=>{
   const offset=4*(32*128+i*32+16)
   return [0,1,2].every(c=>Math.abs(pixels[offset+c]-(c===i||i===3?255:0))<45)
 })
}

async function sample(blob:Blob,width:number,height:number){
 const url=URL.createObjectURL(blob)
 try{
   const img=new Image()
   img.src=url
   await img.decode()
   const check=surface(width,height)
   check.drawImage(img,0,0,width,height)
   return check.getImageData(0,0,width,height).data
 }finally{URL.revokeObjectURL(url)}
}

// Only flag strong horizontal variation repeated across almost identical rows.
export function striped(pixels:Uint8ClampedArray,width:number,height:number){
 let horizontal=0,vertical=0
 for(let y=1;y<height;y++)for(let x=1;x<width;x++){
   const offset=4*(y*width+x)
   for(let c=offset;c<offset+3;c++){
     horizontal+=Math.abs(pixels[c]-pixels[c-4])
     vertical+=Math.abs(pixels[c]-pixels[c-width*4])
   }
 }
 return horizontal>12*3*(width-1)*(height-1)&&vertical*12<horizontal
}

export async function snapshot(video:HTMLVideoElement,direct=false){
 const media=poseMedia(video)
 const scale=Math.min(1,4096/Math.max(media.width,media.height))
 const width=Math.max(1,Math.round(media.width*scale))
 const height=Math.max(1,Math.round(media.height*scale))
 const ctx=surface(width,height)
 // Freeze the decoded frame before scaling, without advancing playback.
 let frame:ImageBitmap|undefined
 if(!direct&&typeof createImageBitmap==='function'){
   try{frame=await createImageBitmap(media.frame)}catch{/* Some decoders only support direct drawing. */}
 }
 try{ctx.drawImage(frame||media.frame,0,0,width,height)}
 finally{frame?.close()}
 const blob=await jpeg(ctx.canvas)
 if(striped(await sample(blob,96,48),96,48)){
   if(frame&&video.paused)return snapshot(video,true)
   throw new Error('stripes')
 }
 return blob
}

// Mean absolute luminance Laplacian. Ignore the outer edge and letterboxing.
export function detail(pixels:Uint8ClampedArray,w:number,h:number){
 const gray=new Uint8Array(w*h)
 for(let i=0;i<gray.length;i++){
   gray[i]=(77*pixels[i*4]+150*pixels[i*4+1]+29*pixels[i*4+2])>>8
 }
 let sum=0
 const dx=Math.ceil(w*.08),dy=Math.ceil(h*.12)
 for(let y=dy;y<h-dy;y++)for(let x=dx;x<w-dx;x++){
   const i=y*w+x
   sum+=Math.abs(4*gray[i]-gray[i-1]-gray[i+1]-gray[i-w]-gray[i+w])
 }
 return sum/Math.max(1,(w-2*dx)*(h-2*dy))
}

export function candidates(time:number,start:number,end:number){
 return [time,...[time-.15,time+.15].filter(t=>t>=start&&t<end)]
}

export function burstTimes(center:number,duration:number){
 if(!Number.isFinite(center)||!Number.isFinite(duration)||duration<=0||center<0||center>duration)return []
 // At end of playback seek just inside the last frame.
 const at=center===duration?Math.max(0,duration-.001):center
 const times=[]
 for(let offset=-5;offset<=5;offset++){
   const time=at+offset/10
   if(time>=0&&time<duration)times.push(time)
 }
 return times
}

export function rankBurst(frames,center:number){
 const ranked=[...frames].sort((a,b)=>b.score-a.score||Math.abs(a.time-center)-Math.abs(b.time-center))
 const picks=ranked.slice(0,3)
 return frames.map(frame=>{
   const rank=picks.indexOf(frame)+1
   return {...frame,rank,selected:rank>0}
 })
}

export function measureDetail(video:HTMLVideoElement){
 const ratio=Math.min(1,640/Math.max(video.videoWidth,video.videoHeight))
 const w=Math.max(1,Math.round(video.videoWidth*ratio)),h=Math.max(1,Math.round(video.videoHeight*ratio))
 const ctx=surface(w,h)
 return ()=>{
   ctx.drawImage(video,0,0,w,h)
   return detail(ctx.getImageData(0,0,w,h).data,w,h)
 }
}

export async function seekShot(video:HTMLVideoElement,times:number[],signal:AbortSignal){
 async function seek(time:number){
   signal.throwIfAborted()
   if(video.currentTime!==time){
     video.currentTime=time
     await waitVideo(video,'seeked',signal)
   }
   if(video.readyState<2||!video.videoWidth)throw new Error('frame')
 }
 let best=times[0]
 if(times.length>1){
   const measure=measureDetail(video)
   let score=-1
   for(const time of times){
     await seek(time)
     const value=measure()
     if(value>score){best=time;score=value}
   }
 }
 await seek(best)
 return best
}

export async function thumbnail(video:HTMLVideoElement,maxWidth=480,maxHeight=360){
 const media=poseMedia(video)
 const canvas=document.createElement('canvas')
 const scale=Math.min(1,maxWidth/media.width,maxHeight/media.height)
 canvas.width=Math.max(1,Math.round(media.width*scale))
 canvas.height=Math.max(1,Math.round(media.height*scale))
 canvas.getContext('2d')!.drawImage(media.frame,0,0,canvas.width,canvas.height)
 return new Promise<Blob>((resolve,reject)=>canvas.toBlob(
   blob=>blob?resolve(blob):reject(new Error('JPEG')), 'image/jpeg',.82))
}

export async function loadPose(video:HTMLVideoElement,sources,signal:AbortSignal,at?:number,pick?:(duration:number,source:any)=>number){
 for(const source of sources){
   signal.throwIfAborted()
   try{
     if(isPhoto(source.id)){
       await loadPhoto(video,source.id,signal)
       return source
     }
     const url=String(source.id).startsWith('blob:')?source.id:'/api/source?id='+source.id
     if(video.getAttribute('src')!==url||video.error||video.readyState<2||video.seeking){
       const ready=waitVideo(video,'loadedmetadata',signal)
       video.src=url
       await ready
     }
     if(!Number.isFinite(video.duration)||video.duration<=0||!video.videoWidth)continue
     const time=at??pick?.(video.duration,source)??Math.random()*Math.max(0,video.duration-.05)
     if(time<0||time>=video.duration)continue
     if(time!==video.currentTime){
       video.currentTime=time
       await waitVideo(video,'seeked',signal)
     }
     if(video.readyState<2)await waitVideo(video,'loadeddata',signal)
     if(video.readyState>=2)return source
   }catch{signal.throwIfAborted()}
 }
 throw new Error('No playable video')
}


// Exactly one pending pose. Only the inactive video may be loaded or seeked.
export function poseQueue(videos:HTMLVideoElement[],sources,show,status,maxPoses=Infinity,approved=null){
 let presented=0,active=-1,previous='',pending=null,waiting=false,closed=false
 function prepare(){
   const slot=active===0?1:0
   const controller=new AbortController()
   const task={slot,controller,result:null,failed:false}
   pending=task
   async function load(){
     try{
       const fixed=approved?.[presented]
       const choices=approved?[fixed]:await sources(previous)
       controller.signal.throwIfAborted()
       task.result=await loadPose(videos[slot],choices,controller.signal,fixed?.time)
     }catch{
       if(controller.signal.aborted)return
       task.failed=true
     }
     if(waiting&&pending===task)present()
   }
   load()
 }
 function present(){
   const task=pending
   pending=null
   waiting=false
   if(task.failed){
     status('error')
     return
   }
   active=task.slot
   previous=task.result.id
   presented++
   show(active,task.result)
   if(!closed&&presented<maxPoses)prepare()
 }
 function next(){
   if(closed||presented>=maxPoses)return
   if(waiting){
     pending.controller.abort()
     pending=null
   }
   if(!pending)prepare()
   if(pending.result||pending.failed)present()
   else{
     waiting=true
     status('loading')
   }
 }
 function close(){
   closed=true
   pending?.controller.abort()
   pending=null
   for(const video of videos){
     video.removeAttribute('src')
     video.load()
   }
 }
 return {next,close}
}

// Keep the video on the selected frame until the caller finishes capturing it.
export async function* exploreFrames(video:HTMLVideoElement,sources,signal:AbortSignal){
 const queue=[...sources]
 for(let i=0;i<8;i++){
   const source=await loadPose(video,queue,signal)
   signal.throwIfAborted()
   yield {source,time:video.currentTime}
   // Drop failed candidates and reuse playable clips in small libraries.
   queue.splice(0,queue.indexOf(source)+1)
   queue.push(source)
 }
}

// History uses a separate video so browsing never consumes the queued pose.
export function reviewPose(video:HTMLVideoElement,pose,status){
 const controller=new AbortController()
 const report=state=>{if(!controller.signal.aborted)status(state)}
 loadPose(video,[pose],controller.signal,pose.time).then(
   ()=>report('ready'),()=>report('error'))
 return ()=>{
   controller.abort()
   video.removeAttribute('src')
   video.load()
 }
}
