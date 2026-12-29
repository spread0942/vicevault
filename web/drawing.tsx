import {LocalPicker,LocalPlayer} from './localPicker'
import {isPhoto,poseMedia} from './localMedia'
import {Preview} from './preview'
import {poseAudio,warningFor} from './cues'
import {PoseSubjects} from './poseSubjects'
import {zoomControls} from './zoom'
import {gridPath} from './grid'
import {analyzePose,paintPose} from './silhouette'
import {firstStage,followingStage,school} from './practice'
import {Modal} from './shots'
import {SaveMoment} from './moments'
import {poseQueue,reviewPose,snapshot} from './frames'

const {useState:S,useEffect:E,useRef:R}=React
const clock=(s:number)=>Math.floor(s/60)+':'+String(s%60).padStart(2,'0')

function Reference({player,pose,api,t,pause}){
 const [state,set]=S('idle')
 const alive=R(true)
 E(()=>()=>{alive.current=false},[])
 async function download(){
   pause()
   set('busy')
   try{
     const blob=await snapshot(player.current)
     if(!alive.current)return
     const link=document.createElement('a')
     link.download='ViceVault-'+(String(pose.id).startsWith('blob:')?'local':pose.id)+'-'+Math.floor(pose.time*1000)+'ms.jpg'
     const url=URL.createObjectURL(blob)
     setTimeout(()=>URL.revokeObjectURL(url),30000)
     link.href=url
     link.click()
     set('idle')
   }catch{if(alive.current)set('error')}
 }
 return <>
   {!String(pose.id).startsWith('blob:')&&<SaveMoment player={player} id={pose.id} api={api} t={t} timestamp={time=>clock(Math.floor(time))} reference/>}
   <button onClick={download} disabled={state==='busy'}>{state==='error'?t('Riprova JPEG','Retry JPEG'):state==='busy'?'…':'↓ JPEG'}</button>
 </>
}

function Silhouette({player,offset,invert,t}){
 const canvas=R(null),source=R(null)
 const [failed,fail]=S(false)
 React.useLayoutEffect(()=>{
   try{
     const media=poseMedia(player.current)
     const scale=Math.min(1,1440/Math.max(media.width,media.height))
     const width=canvas.current.width=Math.max(1,Math.round(media.width*scale))
     const height=canvas.current.height=Math.max(1,Math.round(media.height*scale))
     const ctx=canvas.current.getContext('2d',{alpha:false,willReadFrequently:true})
     ctx.drawImage(media.frame,0,0,width,height)
     const image=ctx.getImageData(0,0,width,height)
     source.current={ctx,image,model:analyzePose(image.data,width,height)}
   }catch{fail(true)}
 },[player])
 React.useLayoutEffect(()=>{
   if(!source.current)return
   const {ctx,image,model}=source.current
   paintPose(model,offset,invert,image.data)
   ctx.putImageData(image,0,0)
 },[player,offset,invert])
 return failed?<p role="alert">{t('Silhouette non disponibile. Premi S per tornare alla posa.','Silhouette unavailable. Press S to return to the pose.')}</p>:
   <canvas ref={canvas} className="silhouette" aria-label={t('Silhouette della posa','Pose silhouette')}/>
}

function PoseGrid({player,layout,opacity}){
 const video=player.current
 const dimensions=()=>{const {width,height}=poseMedia(video);return [width,height]}
 const [size,resize]=S(dimensions)
 E(()=>{
   const update=()=>resize(dimensions())
   video.addEventListener('resize',update)
   return()=>video.removeEventListener('resize',update)
 },[video])
 const [width,height]=size
 const path=gridPath(width,height,layout)
 if(!path)return null
 return <svg className="pose-grid" aria-hidden="true" viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="xMidYMid meet">
   <g fill="none" opacity={opacity/100}>
     <path d={path} vectorEffect="non-scaling-stroke" stroke="black" strokeWidth="2.5" strokeOpacity=".65"/>
     <path d={path} vectorEffect="non-scaling-stroke" stroke="white" strokeWidth="1.25"/>
   </g>
 </svg>
}

function Session({watch,setWatch,Player,sources,approved,mode,seconds,api,t,back,close,audio,soundToggle}){
 const warning=R(warningFor(0))
 const front=R(null),backBuffer=R(null),queue=R(undefined)
 const [stage,setStage]=S(()=>firstStage(mode,0,seconds))
 const remaining=R(0),deadline=R(0),count=R(0)
 const [history,record]=S([])
 const [grid,setGrid]=S(false),[layout,setLayout]=S('3'),[opacity,setOpacity]=S(65)
 const toggleGrid=()=>setGrid(value=>!value)
 const [mirrored,setMirrored]=S(false)
 const toggleMirror=()=>setMirrored(value=>!value)
 const [monochrome,setMonochrome]=S(false)
 const [silhouette,setSilhouette]=S(false)
 const [offset,adjust]=S(0),[invert,reverse]=S(false)
 const toggleSilhouette=()=>setSilhouette(value=>!value)
 function toggleColor(){
   setSilhouette(false)
   setMonochrome(value=>silhouette||!value)
 }
 const [missed,setMissed]=S(false)
 const review=R(null),[index,browse]=S(null),[loaded,mark]=S(null)
 const live=history.length-1,reviewing=index!==null
 const cursor=reviewing?index:live,round=cursor+1
 const pose=history[cursor],name=pose?.name||''
 const slot=reviewing?2:pose?.slot??-1
 const player=[front,backBuffer,review][slot]
 const [phase,setPhase]=S('loading'),[left,display]=S(seconds)
 const next=()=>queue.current?.next()
 const recall=!reviewing&&stage.kind==='recall'
 const timed=stage.duration>0
 const done=stage.kind==='done'
 function begin(step){
   warning.current=warningFor(step.duration)
   if(count.current>1||step.kind==='recall'||step.kind==='compare'||step.kind==='done')audio.play(true)
   remaining.current=step.duration*1000
   display(step.duration)
   setStage(step)
   setPhase(document.hidden||!step.duration?'paused':'running')
 }
 E(()=>{
   queue.current=poseQueue([front.current,backBuffer.current],
     sources,
     (slot,current)=>{
       setMissed(false)
       const time=(slot===0?front:backBuffer).current.currentTime
       record(rows=>[...rows,{slot,name:current.name,id:current.id,time}])
       begin(firstStage(mode,count.current++,seconds))
     },state=>{
       if(state==='error'&&count.current){
         setMissed(true)
         const step=firstStage(mode,count.current-1,seconds)
         if(mode!=='memory'){
           warning.current=warningFor(step.duration)
           remaining.current=step.duration*1000
           display(step.duration)
         }
         setPhase('paused')
       }else setPhase(state)
     },mode==='school'?school.length:Infinity,approved)
   next()
   return()=>queue.current.close()
 },[])
 const ready=reviewing?loaded==='ready':phase==='running'||phase==='paused'
 const surface=R(null),layer=R(null),zoom=R(null)
 const [scale,showScale]=S(1)
 React.useLayoutEffect(()=>{
   showScale(1)
   if(!ready||recall)return
   const controls=zoomControls(surface.current,layer.current,player.current,showScale)
   zoom.current=controls
   return()=>{controls.close();zoom.current=null}
 },[round,ready,recall,player])
 const failed=reviewing?loaded==='error':phase==='error'
 function visit(target){
   if(recall||target<0||target>live||target===cursor||phase==='loading')return
   if(phase==='running')pause()
   mark(null)
   browse(target===live?null:target)
 }
 function advance(){
   if(reviewing)return visit(cursor+1)
   if(done)return
   const step=ready&&followingStage(mode,live,stage.kind)
   if(step)begin(step)
   else next()
 }
 E(()=>{
   if(!reviewing)return
   return reviewPose(review.current,pose,mark)
 },[index])
 React.useLayoutEffect(()=>{
   if(phase!=='running')return
   deadline.current=performance.now()+remaining.current
   const hidden=()=>{if(document.hidden)pause()}
   document.addEventListener('visibilitychange',hidden)
   const timer=setInterval(()=>{
     const ms=deadline.current-performance.now()
     if(ms<=0){clearInterval(timer);advance()}
     else{
       if(warning.current(ms))audio.play(false)
       display(Math.ceil(ms/1000))
     }
   },100)
   return()=>{
     clearInterval(timer)
     document.removeEventListener('visibilitychange',hidden)
   }
 },[phase,live,stage])
 function pause(){
   if(phase==='running')remaining.current=Math.max(0,deadline.current-performance.now())
   setPhase(phase==='running'?'paused':'running')
 }
 function watchPose(){
   if(isPhoto(pose.id))return
   if(phase==='running')pause()
   setWatch({time:pose.time,id:pose.id,name})
 }
 E(()=>{
   if(watch)return
   const key=e=>{
     if(e.repeat||e.altKey||e.ctrlKey||e.metaKey)return
     if(e.key.toLowerCase()==='m'){e.preventDefault();toggleMirror();return}
     if(e.key.toLowerCase()==='g'){e.preventDefault();toggleGrid();return}
     if(e.target.tagName==='SELECT')return
     if(e.key.toLowerCase()==='b'){e.preventDefault();toggleColor()}
     if(e.key.toLowerCase()==='s'){e.preventDefault();toggleSilhouette()}
     if(e.target.tagName==='INPUT')return
     if(e.key==='+'||e.key==='='){e.preventDefault();zoom.current?.step(1.25)}
     if(e.key==='-'){e.preventDefault();zoom.current?.step(.8)}
     if(e.key==='0'){e.preventDefault();zoom.current?.reset()}
     if(e.code==='Space'&&!reviewing&&timed&&ready&&e.target.tagName!=='BUTTON'){e.preventDefault();pause()}
     if(e.key==='ArrowLeft'){e.preventDefault();visit(cursor-1)}
     if(e.key==='ArrowRight'){e.preventDefault();advance()}
   }
   window.addEventListener('keydown',key)
   return()=>window.removeEventListener('keydown',key)
 },[phase,watch,cursor,live,stage,silhouette])
 return <div className={watch?"drawing watching":"drawing"}>
   <div className="pose-bar">
     <select title={t('Cronologia pose','Pose history')} aria-label={t('Cronologia pose','Pose history')} disabled={recall||live<1||phase==='loading'} value={cursor} onChange={e=>visit(+e.target.value)}>
       {history.map((item,i)=><option key={i} value={i}>{t('Posa','Pose')} {i+1} · {clock(Math.floor(item.time))} · {item.name}</option>)}
     </select>
     <button className="pose-link" disabled={isPhoto(pose?.id)||recall||!ready} title={name} onClick={watchPose}>
       <strong>{isPhoto(pose?.id)?t('Immagine','Image'):'▶ '+t('Apri video','Open video')}</strong>
       <span>{!ready&&!failed?t('Caricamento posa…','Loading pose…'):name}</span>
     </button>
     <button onClick={back}>{t('Impostazioni','Settings')}</button>
     <button onClick={close}>× {t('Chiudi','Close')}</button>
   </div>
   <div data-mirrored={mirrored} className={monochrome?'pose-frame monochrome':'pose-frame'}>
     <div className="pose-layer" ref={layer}>
       {[front,backBuffer,review].map((ref,i)=><video key={i} ref={ref} muted playsInline preload="auto"
       disablePictureInPicture aria-hidden={silhouette||recall||slot!==i||failed||(reviewing&&!ready)}/>)}
     {silhouette&&ready&&!recall&&!watch&&<Silhouette key={round} {...{player,offset,invert,t}}/>}
     {grid&&ready&&!recall&&!watch&&<PoseGrid key={round} {...{player,layout,opacity}}/>}
     </div>
     {recall&&<p role="status">{t('Disegna a memoria','Draw from memory')}</p>}
     {ready&&!recall&&<button ref={surface} data-zoomed={scale>1} className="pose-open" aria-label={(isPhoto(pose.id)?'Zoom ':t('Riproduci ','Play '))+name} onClick={watchPose}/>}
     {reviewing&&!ready&&<p role="status">{failed?t('Posa non disponibile','Pose unavailable'):t('Caricamento posa…','Loading pose…')}</p>}
     {!reviewing&&(phase==='error'||slot<0)&&<p role="status">{phase==='error'?t('Nessun file leggibile. Prova un’altra posa o cambia selezione.','No readable file. Try another pose or change selection.'):t('Caricamento posa…','Loading pose…')}</p>}
   </div>
   <div className="pose-bar pose-controls">
     {missed&&!reviewing&&phase==='paused'&&<span role="status">{t('Nuova posa non disponibile. Riprova.','Next pose unavailable. Try again.')}</span>}
     {!reviewing&&ready&&mode!=='free'&&<b className="practice-stage" role="status">
       {mode==='school'?(done?t('Sessione completata','Session complete'):t('Posa','Pose')+' '+round+' / '+school.length+' · '+clock(stage.duration)):
        stage.kind==='observe'?t('Osserva','Observe'):recall?t('Disegna a memoria','Draw from memory'):t('Confronta','Compare')}
     </b>}
     {reviewing?<button onClick={()=>visit(live)}>{t('Torna alla posa','Back to pose')} {live+1}</button>:timed&&<>
       <time>{ready?clock(left):'–:––'}</time>
       <progress value={ready?left:0} max={stage.duration}/>
       <button disabled={!ready} onClick={pause}>{phase==='paused'?t('Riprendi','Resume'):t('Pausa','Pause')}</button>
     </>}
     {soundToggle}
     <button className="pose-color" aria-pressed={monochrome&&!silhouette} aria-keyshortcuts="B" onClick={toggleColor}>
       {t('Bianco e nero','Black and white')} <kbd>B</kbd>
     </button>
     <button className="pose-mask" aria-pressed={silhouette} aria-keyshortcuts="S" onClick={toggleSilhouette}>
       Silhouette <kbd>S</kbd>
     </button>
     {silhouette&&<div className="mask-tools">
       <label>{t('Soglia','Threshold')} <input type="range" min="-255" max="255" value={offset}
         onChange={e=>adjust(+e.target.value)}/></label>
       <button aria-pressed={invert} onClick={()=>reverse(v=>!v)}>{t('Inverti','Invert')}</button>
       <button onClick={()=>{adjust(0);reverse(false)}}>Auto</button>
     </div>}
     <button className="grid-toggle" aria-pressed={grid} aria-keyshortcuts="G" onClick={toggleGrid}>
       {t('Griglia','Grid')} <kbd>G</kbd>
     </button>
     {grid&&<div className="grid-tools">
       <select aria-label={t('Tipo di griglia','Grid layout')} value={layout} onChange={e=>setLayout(e.target.value)}>
         {['3','4','8'].map(n=><option key={n} value={n}>{n} × {n}</option>)}
         <option value="squares">{t('Quadretti','Squares')}</option>
       </select>
       <label>{t('Opacità','Opacity')} <input type="range" min="10" max="100" step="5" value={opacity}
         aria-valuetext={opacity+'%'} onChange={e=>setOpacity(+e.target.value)}/></label>
     </div>}
     <button aria-pressed={mirrored} aria-keyshortcuts="M" onClick={toggleMirror}>
       {t('Specchio','Mirror')} <kbd>M</kbd>
     </button>
     {ready&&!recall&&<div className="pose-zoom" role="group" aria-label="Zoom">
       <button disabled={scale<=1} aria-label={t('Riduci','Zoom out')} onClick={()=>zoom.current?.step(.8)}>−</button>
       <button title={t('Vista intera (0)','Fit image (0)')} aria-label={t('Vista intera','Fit image')} onClick={()=>zoom.current?.reset()}>{Math.round(scale*100)}%</button>
       <button disabled={scale>=8} aria-label={t('Ingrandisci','Zoom in')} onClick={()=>zoom.current?.step(1.25)}>+</button>
     </div>}
     {ready&&!recall&&<Reference key={round} {...{player,pose,api,t}} pause={()=>{if(phase==='running')pause()}}/>}
     <button disabled={recall||cursor<1||phase==='loading'} onClick={()=>visit(cursor-1)}>← {t('Precedente','Previous')}</button>
     {done&&!reviewing?<button className="hot" onClick={back}>{t('Nuova sessione','New session')}</button>:
       <button className="hot" onClick={advance}>
         {!reviewing&&ready&&mode==='memory'&&timed?(recall?t('Confronta','Compare'):t('Nascondi posa','Hide pose')):
          !reviewing&&mode==='school'&&round===school.length?t('Concludi','Finish'):t('Successiva','Next')} →
       </button>}
   </div>
   {watch&&<section className="pose-watch">
     <div className="shot-row"><h3>{watch.name}</h3>
       <button autoFocus onClick={()=>setWatch(null)}>← {t('Torna alla posa','Back to pose')}</button>
     </div>
     {String(watch.id).startsWith('blob:')?<LocalPlayer {...{watch,t}}/>:
       <Player catalog id={watch.id} startTime={watch.time} t={t}/>}
   </section>}
 </div>
}

export function Drawing({Player,initial,close,api,t}){
 const [watch,setWatch]=S(null),[mode,choose]=S('free')
 const [source,select]=S(initial),[duration,setDuration]=S('60')
 const [active,start]=S(false),[approved,accept]=S(null)
 const [query,search]=S(''),[results,list]=S([]),[failed,fail]=S(false)
 const [subjects,filter]=S([])
 const [sounds,setSounds]=S(false),[audioFailed,setAudioFailed]=S(false)
 const [audio]=S(()=>poseAudio(()=>{setSounds(false);setAudioFailed(true)}))
 E(()=>()=>audio.stop(),[audio])
 function toggleSound(){
   setSounds(!sounds)
   setAudioFailed(false)
   if(sounds)audio.stop()
   else audio.enable()
 }
 const soundToggle=<>
   <button className="pose-sound" aria-pressed={sounds} onClick={toggleSound}>
     <span aria-hidden="true">{sounds?'🔔':'🔕'}</span> {t('Avvisi sonori','Sound cues')}
   </button>
   {audioFailed&&<small role="alert">{t('Audio non disponibile','Audio unavailable')}</small>}
 </>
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
 const sources=id=>source?.choices?source.choices(id):source?[source]:api('poses',{id,subjects:subjects.map(row=>row.id)})
 function settings(){start(false);accept(null)}
 E(()=>()=>source?.choices&&source.close(),[source])
 function pick(video){if(video)filter([]);select(video);search('');list([]);fail(false)}
 return <Modal label={label} close={watch?()=>setWatch(null):close}>
   {active&&mode==='school'&&!approved?<Preview {...{sources,t,close}} back={settings} start={accept}/>:
    active?<Session {...{audio,soundToggle,sources,approved}} watch={watch} setWatch={setWatch} Player={Player} mode={mode} seconds={+duration} api={api} t={t} close={close} back={settings}/>:

   <div className="drawing-setup">
     <div className="shot-row"><h3>{label}</h3><button onClick={close}>× {t('Chiudi','Close')}</button></div>
     <p>{t('Ogni posa mostra una foto o un fotogramma casuale. Il timer parte quando l’immagine è pronta.','Each pose shows a photo or a random frame. The timer starts when the image is ready.')}</p>
     <div className="practice-modes">{[
       ['free',t('Libera','Free')],['school',t('Scuola di disegno','Drawing school')],['memory',t('Memoria','Memory')]
     ].map(([key,title])=><button key={key} aria-pressed={mode===key} onClick={()=>choose(key)}>{title}</button>)}</div>
     {mode==='school'?<p><b>{t('18 pose in 35 minuti','18 poses in 35 minutes')}</b><br/>10 × 0:30 · 5 × 2:00 · 2 × 5:00 · 1 × 10:00</p>:
      mode==='memory'?<p>{t('Osserva per 15 secondi, poi disegna a memoria per 60 secondi. Confronta il disegno con la posa e passa alla successiva quando vuoi.','Observe for 15 seconds, then draw from memory for 60 seconds. Compare with the original and continue when ready.')}</p>:<>
     <label>{t('Secondi per posa','Seconds per pose')}
       <input type="number" min="1" max="86400" step="1" value={duration} onChange={e=>setDuration(e.target.value)}/>
     </label>
     <div className="shot-row presets">{[15,30,60,120,300,600].map(n=><button key={n} onClick={()=>setDuration(String(n))} aria-pressed={n===+duration}>{clock(n)}</button>)}</div></>}
     <div className="shot-row sound-setting">{soundToggle}
       <span>{t('Un tono a 5 secondi dalla fine, due al cambio.','One tone with 5 seconds left, two at the change.')}</span>
     </div>
     <LocalPicker {...{pick,t,source}}/>
     {!source&&<PoseSubjects api={api} t={t} selected={subjects} change={filter}/>}
     <div className="shot-row"><b>{source?source.name:t('Video casuale a ogni posa','Random video for each pose')}</b>
       {source&&<button onClick={()=>pick(null)}>× {t('Usa video casuali','Use random videos')}</button>}</div>
     {!source?.choices&&(subjects.length>0?<p>{t('Azzera il filtro per scegliere un singolo video.','Clear the filter to choose a single video.')}</p>:<>
     <label>{t('Usa sempre lo stesso video (facoltativo)','Use one video throughout (optional)')}
       <input type="search" value={query} placeholder={t('Cerca nel catalogo…','Search catalog…')} onChange={e=>{search(e.target.value);list([]);fail(false)}}/>
     </label>
     {query.trim()&&<div className="pose-results">
       {results.map(r=><button key={r.id} onClick={()=>pick(r)}>{r.name} · {r.subject}</button>)}
       {failed?t('Ricerca non riuscita','Search failed'):!results.length&&t('Nessun video disponibile','No available videos')}
     </div>}</>)}
     <button className="hot" disabled={mode==='free'&&(!Number.isInteger(+duration)||+duration<1||+duration>86400)} onClick={()=>start(true)}>{mode==='school'?t('Anteprima delle 18 pose','Preview 18 poses'):t('Inizia','Start')} →</button>
   </div>}
 </Modal>
}
