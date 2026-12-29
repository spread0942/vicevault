export function probe(video:HTMLVideoElement,item,signal:AbortSignal,timeout=12000):Promise<string>{
 if(signal.aborted)return Promise.resolve('cancelled')
 if(item.bytes==='0')return Promise.resolve('empty')
 return new Promise(resolve=>{
   const timer=setTimeout(()=>finish('timeout'),timeout)
   const cancel=()=>finish('cancelled')
   function finish(reason:string){
     clearTimeout(timer)
     signal.removeEventListener('abort',cancel)
     video.onloadeddata=video.onerror=null
     video.removeAttribute('src')
     video.load()
     resolve(reason)
   }
   signal.addEventListener('abort',cancel)
   video.onloadeddata=()=>finish(video.videoWidth&&video.videoHeight?'':'noVideo')
   video.onerror=()=>finish(video.error?.code===3?'decode':video.error?.code===4?'source':'read')
   video.muted=true
   video.preload='auto'
   video.src='/api/source?id='+item.id
 })
}

export async function scanVideos(api,signal,check,report){
 for(let page=0;!signal.aborted;page++){
   const rows=await api('list',{view:'videos',page})
   // The extra row indicates another page and appears again on that page.
   for(const item of rows.slice(0,36)){
     if(signal.aborted)return
     const reason=await check(item,signal)
     if(signal.aborted)return
     report(item,reason)
   }
   if(rows.length<=36)return
 }
}
