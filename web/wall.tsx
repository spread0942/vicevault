import {wallLoader,qualitySample,smoothPlayback} from './wallPlayback'

const {useState:S,useEffect:E,useRef:R}=React

function Tile({index,load,paused,open,t}){
 const ref=R(null)
 const [clip,show]=S(undefined),[blocked,block]=S(false)
 E(()=>load(ref.current,index,show),[load,index])
 E(()=>{
   const video=ref.current
   if(!clip||paused){video.pause();return}
   let alive=true
   video.muted=true
   video.play().then(()=>{if(alive)block(false)}).catch(()=>{if(alive)block(true)})
   return()=>{alive=false;video.pause()}
 },[clip,paused])
 function select(){
   const video=ref.current
   if(blocked){
     video.play().then(()=>block(false)).catch(()=>show(null))
     return
   }
   open({...clip,time:video.currentTime,startMuted:true})
 }
 const label=clip?clip.name:clip===null?t('Non disponibile','Unavailable'):t('Caricamento…','Loading…')
 return <button className="wall-tile" disabled={!clip} title={label} onClick={select}
   data-state={blocked||clip===null?'failed':clip?'ready':'loading'}>
   <video ref={ref} muted playsInline loop preload="auto" disablePictureInPicture
     onError={()=>{if(clip)show(null)}} aria-hidden="true"/>
   <span>{blocked?t('▶ Riproduci','▶ Play'):label}</span>
 </button>
}

function Grid({sources,t,open,suspended,shuffle}){
 const grid=R(null)
 const load=React.useMemo(()=>wallLoader(sources),[sources])
 const [size,resize]=S(4),[stopped,stop]=S(false),[hidden,hide]=S(document.hidden)
 const [health,report]=S('checking'),[reduced,warn]=S(false)
 const paused=suspended||stopped||hidden
 E(()=>{
   const visibility=()=>hide(document.hidden)
   document.addEventListener('visibilitychange',visibility)
   return()=>document.removeEventListener('visibilitychange',visibility)
 },[])
 function change(n,automatic=false){
   report('checking')
   warn(automatic)
   resize(n)
 }
 E(()=>{
   if(paused)return
   report('checking')
   let frame,paints=0,start=0,before=null,poor=0
   const timeout=setTimeout(()=>{
     if(size>4&&grid.current?.querySelector('[data-state=loading]'))change(size===16?9:4,true)
   },20000)
   function result(ok){
     poor=ok?0:poor+1
     report(ok?'smooth':'slow')
     if(size>4&&poor>=2){
       change(size===16?9:4,true)
       return false
     }
     return true
   }
   function check(now){
     const root=grid.current
     if(!root||document.hidden)return
     if(!before){
       if(!root.querySelector('[data-state=loading]')){
         before=qualitySample(Array.from(root.querySelectorAll('video')))
         start=now
         paints=0
       }
     }else if(now-start>=3000){
       const after=qualitySample(Array.from(root.querySelectorAll('video')))
       if(!result(smoothPlayback(before,after,paints,now-start)))return
       before=null
     }else paints++
     frame=requestAnimationFrame(check)
   }
   frame=requestAnimationFrame(check)
   return()=>{clearTimeout(timeout);cancelAnimationFrame(frame)}
 },[size,paused])
 return <>
   <div className="line wall-tools">
     <div className="rotation-options" role="group" aria-label={t('Griglia','Grid')}>
       {[4,9,16].map(n=><button key={n} aria-pressed={size===n}
         disabled={n>size&&(paused||health!=='smooth'||n===16&&size===4)}
         onClick={()=>{if(n!==size)change(n)}}>{Math.sqrt(n)} × {Math.sqrt(n)}</button>)}
     </div>
     <button onClick={()=>stop(!stopped)}>{stopped?t('▶ Riprendi','▶ Resume'):t('Ⅱ Pausa','Ⅱ Pause')}</button>
     <button className="hot" onClick={shuffle}>↻ {t('Rimescola','Shuffle')}</button>
   </div>
   <div className={'wall wall-'+size} ref={grid}>
     {Array.from({length:size},(_,index)=><Tile key={index} {...{index,load,paused,open,t}}/>)}
   </div>
   <p className="wall-note" role="status">
     {reduced&&t('Griglia ridotta per migliorare la fluidità. ','Grid reduced for smoother playback. ')}
     {paused?t('In pausa.','Paused.'):health==='checking'?t('Verifica della fluidità in corso…','Checking playback…'):
       health==='slow'?t('Riproduzione irregolare. Le griglie più grandi restano disattivate.','Uneven playback. Larger grids remain disabled.'):
       size<16?t('Puoi aumentare la griglia.','You can enlarge the grid.'):t('Riproduzione fluida.','Smooth playback.')}
   </p>
   <p>{t('Scegli un video per aprirlo nel lettore.','Select a video to open it in the player.')}</p>
 </>
}

export function VideoWall({api,t,open,suspended,manage}){
 const [round,shuffle]=S(0),[sources,set]=S(null)
 E(()=>{
   let alive=true
   api('wall').then(rows=>{if(alive)set(rows)}).catch(()=>{if(alive)set(false)})
   return()=>{alive=false}
 },[round])
 const refresh=()=>{set(null);shuffle(n=>n+1)}
 if(sources===null)return <p role="status">{t('Caricamento…','Loading…')}</p>
 if(!sources||!sources.length)return <section className="empty">
   <h3>{sources?t('Nessun video disponibile','No available videos'):t('Caricamento non riuscito','Loading failed')}</h3>
   <button onClick={refresh}>{t('Riprova','Retry')}</button>{manage}
 </section>
 return <Grid {...{sources,t,open,suspended}} shuffle={refresh}/>
}
