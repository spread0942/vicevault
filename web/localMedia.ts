export function photos(files:File[],recursive:boolean){
 return files.filter(file=>(recursive||(file.webkitRelativePath||'').split('/').length<=2)&&
   (/^image\/(jpeg|png|webp|avif|bmp|gif|heic|heif)$/i.test(file.type)||
    /\.(jpe?g|jfif|png|webp|avif|bmp|gif|heic|heif)$/i.test(file.name)))
}

export function localSelection(files:File[],images:boolean,name:string){
 const urls=new Map<File,string>()
 function candidate(file:File){
   return {name:file.name,get id(){
     if(!urls.has(file))urls.set(file,URL.createObjectURL(file)+(images?'#photo':''))
     return urls.get(file)!
   }}
 }
 let bag:File[]=[]
 function* choices(previous:string){
   // Try each file at most once per request, including after a corrupt file.
   const tried=new Set<File>()
   while(tried.size<files.length){
     if(!bag.length)bag=files.slice()
     let i=Math.floor(Math.random()*bag.length)
     if(bag.length>1&&urls.get(bag[i])===previous)i=(i+1)%bag.length
     const file=bag[i]
     bag[i]=bag[bag.length-1]
     bag.pop()
     if(tried.has(file))continue
     tried.add(file)
     yield candidate(file)
   }
 }
 return {name,choices,video:images?null:()=>candidate(files[0]).id,close(){
   for(const url of urls.values())URL.revokeObjectURL(url.split('#')[0])
   urls.clear()
 }}
}

export const isPhoto=id=>typeof id==='string'&&id.startsWith('blob:')&&id.endsWith('#photo')
const decoded=new WeakMap<HTMLVideoElement,HTMLImageElement>()
export function poseMedia(video:HTMLVideoElement){
 const image=decoded.get(video)
 return image?{frame:image,width:image.naturalWidth,height:image.naturalHeight}:
   {frame:video,width:video.videoWidth,height:video.videoHeight}
}

// Keep the same three display slots for photos, video frames and history.
export async function loadPhoto(video:HTMLVideoElement,url:string,signal:AbortSignal){
 const image=new Image()
 const cancel=()=>image.removeAttribute('src')
 signal.addEventListener('abort',cancel)
 try{
   image.src=url
   await image.decode()
   signal.throwIfAborted()
   decoded.set(video,image)
   video.poster=url
 }finally{signal.removeEventListener('abort',cancel)}
}
