import {Modal} from './shots'
import {poseQueue} from './frames'

const {useState:S,useEffect:E,useRef:R}=React
const clock=(s:number)=>Math.floor(s/60)+':'+String(s%60).padStart(2,'0')

function Session({watch,setWatch,Player,source,seconds,api,t,back,close}){
 const front=R(null),backBuffer=R(null),queue=R(undefined)
 const remaining=R(seconds*1000),deadline=R(0)
 const [pose,setPose]=S({round:0,slot:-1,name:'',id:''})
 const {round,slot,name}=pose
 const [phase,setPhase]=S('loading'),[left,display]=S(seconds)
 const next=()=>queue.current?.next()
 E(()=>{
   queue.current=poseQueue([front.current,backBuffer.current],
     id=>source?[source]:api('poses',{id}),
     (slot,current)=>{
       remaining.current=seconds*1000
       display(seconds)
       setPose(old=>({round:old.round+1,slot,name:current.name,id:current.id}))
       setPhase(document.hidden?'paused':'running')
     },setPhase)
   next()
   return()=>queue.current.close()
 },[])
 const ready=phase==='running'||phase==='paused'
 E(()=>{
   if(phase!=='running')return
   deadline.current=performance.now()+remaining.current
   const hidden=()=>{if(document.hidden)pause()}
   document.addEventListener('visibilitychange',hidden)
   const timer=setInterval(()=>{
     const ms=deadline.current-performance.now()
     if(ms<=0){clearInterval(timer);next()}
     else display(Math.ceil(ms/1000))
   },100)
   return()=>{
     clearInterval(timer)
     document.removeEventListener('visibilitychange',hidden)
   }
 },[phase,round])
 function pause(){
   if(phase==='running')remaining.current=Math.max(0,deadline.current-performance.now())
   setPhase(phase==='running'?'paused':'running')
 }
 function watchPose(){
   if(phase==='running')pause()
   setWatch({time:(slot===0?front:backBuffer).current.currentTime,id:pose.id,name})
 }
 E(()=>{
   if(watch)return
   const key=e=>{
     if(e.repeat||e.altKey||e.ctrlKey||e.metaKey)return
     if(e.code==='Space'&&ready&&e.target.tagName!=='BUTTON'){e.preventDefault();pause()}
     if(e.key==='ArrowRight'){e.preventDefault();next()}
   }
   window.addEventListener('keydown',key)
   return()=>window.removeEventListener('keydown',key)
 },[phase,watch])
 return <div className={watch?"drawing watching":"drawing"}>
   <div className="pose-bar">
     <b>{t('Posa','Pose')} {round||1}</b>
     <button className="pose-link" disabled={!ready} title={name} onClick={watchPose}>
       <strong>▶ {t('Apri video','Open video')}</strong>
       <span>{phase==='loading'?t('Caricamento posa…','Loading pose…'):name}</span>
     </button>
     <button onClick={back}>{t('Impostazioni','Settings')}</button>
     <button onClick={close}>× {t('Chiudi','Close')}</button>
   </div>
   <div className="pose-frame">
     {[front,backBuffer].map((ref,i)=><video key={i} ref={ref} muted playsInline preload="auto"
       disablePictureInPicture aria-hidden={slot!==i||phase==='error'}/>)}
     {ready&&<button className="pose-open" aria-label={t('Riproduci ','Play ')+name} onClick={watchPose}/>}
     {(phase==='error'||slot<0)&&<p role="status">{phase==='error'?t('Nessun video riproducibile trovato. Prova un’altra posa o cambia video.','No playable video found. Try another pose or change video.'):t('Caricamento posa…','Loading pose…')}</p>}
   </div>
   <div className="pose-bar">
     <time>{ready?clock(left):'–:––'}</time>
     <progress value={ready?left:0} max={seconds}/>
     <button disabled={!ready} onClick={pause}>{phase==='paused'?t('Riprendi','Resume'):t('Pausa','Pause')}</button>
     <button className="hot" onClick={next}>{t('Successiva','Next')} →</button>
   </div>
   {watch&&<section className="pose-watch">
     <div className="shot-row"><h3>{watch.name}</h3>
       <button autoFocus onClick={()=>setWatch(null)}>← {t('Torna alla posa','Back to pose')}</button>
     </div>
     <Player catalog id={watch.id} startTime={watch.time} t={t}/>
   </section>}
 </div>
}

export function Drawing({Player,initial,close,api,t}){
 const [watch,setWatch]=S(null)
 const [source,select]=S(initial),[duration,setDuration]=S('60'),[active,start]=S(false)
 const [query,search]=S(''),[results,list]=S([]),[failed,fail]=S(false)
 const label=t('Modalità Disegnatore','Drawing mode')
 E(()=>{
   if(!query.trim()||active)return
   let alive=true
   const timer=setTimeout(async()=>{
     try{
       const rows=await api('list',{view:'videos',search:query.trim()})
       if(alive)list(rows.filter(r=>r.available==='1'&&['online','scanning'].includes(r.status)))
     }catch{if(alive)fail(true)}
   },200)
   return()=>{alive=false;clearTimeout(timer)}
 },[query,active])
 function pick(video){select(video);search('');list([]);fail(false)}
 return <Modal label={label} close={watch?()=>setWatch(null):close}>
   {active?<Session watch={watch} setWatch={setWatch} Player={Player} source={source} seconds={+duration} api={api} t={t} close={close} back={()=>start(false)}/>:
   <div className="drawing-setup">
     <div className="shot-row"><h3>{label}</h3><button onClick={close}>× {t('Chiudi','Close')}</button></div>
     <p>{t('Ogni posa mostra un fotogramma casuale. Il timer parte quando l’immagine è pronta.','Each pose shows a random frame. The timer starts when the image is ready.')}</p>
     <label>{t('Secondi per posa','Seconds per pose')}
       <input type="number" min="1" max="86400" step="1" value={duration} onChange={e=>setDuration(e.target.value)}/>
     </label>
     <div className="shot-row presets">{[15,30,60,120,300,600].map(n=><button key={n} onClick={()=>setDuration(String(n))} aria-pressed={n===+duration}>{clock(n)}</button>)}</div>
     <div className="shot-row"><b>{source?source.name:t('Video casuale a ogni posa','Random video for each pose')}</b>
       {source&&<button onClick={()=>pick(null)}>× {t('Usa video casuali','Use random videos')}</button>}</div>
     <label>{t('Usa sempre lo stesso video (facoltativo)','Use one video throughout (optional)')}
       <input type="search" value={query} placeholder={t('Cerca nel catalogo…','Search catalog…')} onChange={e=>{search(e.target.value);list([]);fail(false)}}/>
     </label>
     {query.trim()&&<div className="pose-results">
       {results.map(r=><button key={r.id} onClick={()=>pick(r)}>{r.name} · {r.subject}</button>)}
       {failed?t('Ricerca non riuscita','Search failed'):!results.length&&t('Nessun video disponibile','No available videos')}
     </div>}
     <button className="hot" disabled={!Number.isInteger(+duration)||+duration<1||+duration>86400} onClick={()=>start(true)}>{t('Inizia','Start')} →</button>
   </div>}
 </Modal>
}
