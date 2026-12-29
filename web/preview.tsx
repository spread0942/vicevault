import {Modal} from './shots'
import {school} from './practice'
import {approvedPoses,schoolPreview} from './schoolPreview'

const duration=i=>Math.floor(school[i]/60)+':'+String(school[i]%60).padStart(2,'0')

export function Preview({sources,t,start,back,close}){
 const queue=React.useRef(null)
 const [slots,update]=React.useState([])
 const [index,open]=React.useState(-1)
 React.useEffect(()=>{
   const video=document.createElement('video')
   video.muted=true
   video.playsInline=true
   video.preload='auto'
   queue.current=schoolPreview(video,sources,update)
   return()=>queue.current.close()
 },[])
 const approved=approvedPoses(slots)
 const ready=slots.filter(s=>s.pose&&!s.pending).length
 const current=slots[index]
 function replace(i){
   const slot=slots[i]
   return <button disabled={slot.pending} onClick={()=>queue.current.replace(i)}>
     {slot.pending?t('Carico…','Loading…'):slot.failed?t('↻ Riprova','↻ Retry'):t('↻ Sostituisci','↻ Replace')}
   </button>
 }
 function move(step){
   if(slots[index+step]?.pose)open(index+step)
 }
 return <div className="school-preview">
   <div className="shot-row">
     <h3>{t('Anteprima delle pose','Pose preview')}</h3>
     <button onClick={back}>← {t('Impostazioni','Settings')}</button>
     <button onClick={close}>× {t('Chiudi','Close')}</button>
   </div>
   <p>{t('Apri una foto per ingrandirla. Sostituisci solo quelle che non ti convincono. Il timer parte quando inizi la sessione.','Open a photo to enlarge it. Replace any you dislike. The timer starts when you begin the session.')}</p>
   <div className="preview-list">
     {slots.map(({pose,pending,failed},i)=><section key={i}>
       <button className="preview-photo" disabled={!pose} title={pose?.name} onClick={()=>open(i)}>
         {pose?<img src={pose.url} alt={pose.name}/>:<span>{pending?t('Carico…','Loading…'):t('Non disponibile','Unavailable')}</span>}
         <b>{i+1} · {duration(i)}</b>
       </button>
       {failed&&pose&&<small>{t('Sostituzione non riuscita','Replacement failed')}</small>}
       {replace(i)}
     </section>)}
   </div>
   <div className="shot-row preview-start">
     <b role="status">{ready} / {school.length} {t('pose pronte','poses ready')} · 35 min</b>
     {slots.some(s=>s.failed&&!s.pose)&&<button onClick={()=>slots.forEach((s,i)=>{if(!s.pose&&s.failed)queue.current.replace(i)})}>{t('Riprova mancanti','Retry missing')}</button>}
     <button className="hot" disabled={!approved} onClick={()=>start(approved)}>{t('Inizia sessione','Start session')} →</button>
   </div>
   {current?.pose&&<Modal label={current.pose.name} close={()=>open(-1)} keys={e=>{
     if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();move(e.key==='ArrowLeft'?-1:1)}
   }}>
     <img className="shot-large" src={current.pose.url} alt={current.pose.name}/>
     <div className="shot-row">
       <button disabled={!slots[index-1]?.pose} onClick={()=>move(-1)} aria-label={t('Precedente','Previous')}>←</button>
       <b>{t('Posa','Pose')} {index+1} · {duration(index)}</b>
       {current.failed&&<small>{t('Foto originale mantenuta','Original kept')}</small>}
       {replace(index)}
       <button onClick={()=>slots[index+1]?.pose?move(1):open(-1)}>{t('Tieni','Keep')} →</button>
       <button onClick={()=>open(-1)}>× {t('Griglia','Grid')}</button>
     </div>
   </Modal>}
 </div>
}
