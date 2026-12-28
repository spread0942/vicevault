import {exploreFrames} from './frames'

async function thumbnail(video:HTMLVideoElement){
 const canvas=document.createElement('canvas')
 const scale=Math.min(1,480/video.videoWidth,360/video.videoHeight)
 canvas.width=Math.max(1,Math.round(video.videoWidth*scale))
 canvas.height=Math.max(1,Math.round(video.videoHeight*scale))
 canvas.getContext('2d')!.drawImage(video,0,0,canvas.width,canvas.height)
 return new Promise<Blob>((resolve,reject)=>canvas.toBlob(
   blob=>blob?resolve(blob):reject(new Error('JPEG')), 'image/jpeg',.82))
}

export function Explore({api,open,t,timestamp,paused,manage}){
 const [round,shuffle]=React.useState(0)
 return <>
   <div className="line">
     <span>{t('Scegli un fotogramma per iniziare da lì.','Choose a frame to start there.')}</span>
     <button className="hot" onClick={()=>shuffle(n=>n+1)}>↻ {t('Rimescola','Shuffle')}</button>
   </div>
   <Gallery key={round} {...{api,open,t,timestamp,paused,manage}}/>
 </>
}

function Gallery({api,open,t,timestamp,paused,manage}){
 const [frames,setFrames]=React.useState([])
 const [phase,setPhase]=React.useState('ready')
 const end=React.useRef(null)
 const urls=React.useRef<string[]>([])
 const last=React.useRef('')
 React.useEffect(()=>()=>{urls.current.forEach(url=>URL.revokeObjectURL(url))},[])
 React.useEffect(()=>{
   if(paused||phase!=='ready'||!window.IntersectionObserver)return
   const observer=new IntersectionObserver(entries=>{
     if(entries.some(entry=>entry.isIntersecting))setPhase('loading')
   },{rootMargin:'400px'})
   observer.observe(end.current)
   return()=>observer.disconnect()
 },[phase,paused])
 React.useEffect(()=>{
   if(paused||phase!=='loading')return
   const controller=new AbortController(),signal=controller.signal
   const video=document.createElement('video')
   video.muted=true
   video.preload='auto'
   async function batch(){
     const sources=await api('poses',{id:last.current})
     signal.throwIfAborted()
     if(!sources.length)return setPhase('empty')
     for await(const {source,time} of exploreFrames(video,sources,signal)){
       const blob=await thumbnail(video)
       signal.throwIfAborted()
       const url=URL.createObjectURL(blob)
       urls.current.push(url)
       last.current=source.id
       setFrames(rows=>[...rows,{...source,time,url}])
     }
     setPhase('ready')
   }
   batch().catch(()=>{if(!signal.aborted)setPhase('failed')})
   return()=>{
     controller.abort()
     video.removeAttribute('src')
     video.load()
   }
 },[phase,paused])
 return <>
   <div className="grid">{frames.map(frame=>
     <button className="moment" key={frame.url} onClick={()=>open(frame)} title={frame.name}>
       <img loading="lazy" src={frame.url} alt=""/>
       <span>{frame.name}</span><b>{timestamp(frame.time)}</b>
     </button>)}</div>
   <div className="line" ref={end} role="status">
     {phase==='loading'&&t('Cerco fotogrammi…','Finding frames…')}
     {phase==='empty'&&<>{t('Nessun video disponibile per Esplora.','No videos available to explore.')}{manage}</>}
     {phase==='failed'&&t('Impossibile estrarre altri fotogrammi. Verifica i file e i codec del browser.','Could not extract more frames. Check files and browser codecs.')}
     {(phase==='ready'||phase==='failed')&&<button onClick={()=>setPhase('loading')}>
       {phase==='failed'?t('Riprova','Retry'):t('Carica altri','Load more')}
     </button>}
   </div>
 </>
}
