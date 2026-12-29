import {loadPose} from './frames'

export function SaveMoment({player,id,api,t,timestamp,reference=false}){
 const [status,setStatus]=React.useState(null)
 React.useEffect(()=>{
   if(!status||status.pending)return
   const timeout=setTimeout(()=>setStatus(null),3000)
   return()=>clearTimeout(timeout)
 },[status])
 async function save(){
   const video=player.current
   if(!video||video.readyState<2||video.seeking){
     setStatus({failed:true})
     return
   }
   const ms=Math.floor(video.currentTime*1000)
   setStatus({pending:true})
   try{
     await api('saveMoment',{id,ms})
     setStatus({ms})
     window.dispatchEvent(new Event('moment-saved'))
   }catch{setStatus({failed:true})}
 }
 return <button className="capture" disabled={status?.pending} onClick={save} aria-live="polite">
   {status?.pending?t('Salvataggio…','Saving…'):status?.failed?t('Non salvato · Riprova','Not saved · Retry'):
    status?'✓ '+t('Salvato a ','Saved at ')+timestamp(status.ms/1000):'★ '+(reference?t('Salva riferimento','Save reference'):t('Salva momento','Save moment'))}
 </button>
}

export function Moments({rows,t,canPlay,open,remove,timestamp,paused}){
 const grid=React.useRef(null)
 const [failed,setFailed]=React.useState({})
 React.useEffect(()=>{
   if(paused)return
   const video=document.createElement('video')
   video.muted=true
   const controller=new AbortController(),signal=controller.signal
   async function preview(){
     for(const row of rows.slice(0,36)){
       if(!canPlay(row))continue
       const canvas=grid.current.querySelector('[data-moment="'+row.moment+'"]')
       if(!canvas||canvas.width!==0)continue
       try{
         await loadPose(video,[row],signal,+row.ms/1000)
         signal.throwIfAborted()
         if(canvas.hidden)setFailed(previous=>({...previous,[row.moment]:false}))
         canvas.width=480
         canvas.height=270
         const scale=Math.min(480/video.videoWidth,270/video.videoHeight)
         const w=video.videoWidth*scale,h=video.videoHeight*scale
         canvas.getContext('2d').drawImage(video,(480-w)/2,(270-h)/2,w,h)
       }catch{
         if(signal.aborted)return
         setFailed(previous=>({...previous,[row.moment]:true}))
       }
     }
   }
   function release(){video.removeAttribute('src');video.load()}
   preview().finally(release)
   return()=>controller.abort()
 },[rows,paused])
 return <div className="grid" ref={grid}>
   {rows.slice(0,36).map(row=>{
     const time=+row.ms/1000,ready=canPlay(row)
     const label=timestamp(time)+'.'+String(+row.ms%1000).padStart(3,'0')
     return <section className="saved" key={row.moment}>
       <button className="moment" disabled={!ready} title={row.name} onClick={()=>open({...row,time})}>
         {ready&&<canvas hidden={!!failed[row.moment]} width="0" data-moment={row.moment}/>}
         <small hidden={ready&&!failed[row.moment]}>{ready?t('Anteprima non disponibile','Preview unavailable'):row.status==='offline'?t('Disco scollegato · Video non disponibile','Drive offline · Video unavailable'):t('Video non disponibile','Video unavailable')}</small>
         <span>{row.name}</span><b>{label}</b>
       </button>
       <button className="forget" onClick={()=>remove(row)}>{t('Rimuovi momento','Remove moment')}</button>
     </section>
   })}</div>
}
