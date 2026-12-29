import {sequenceTimes} from './sequence'
import {burstTimes,rankBurst,measureDetail,candidates,seconds,seekShot,archive,checkExport,limit,plan,snapshot,waitVideo} from './frames'
const {useState:S,useEffect:E,useRef:R}=React

function stamp(time:number){
 return [Math.floor(time/3600),Math.floor(time/60)%60,Math.floor(time)%60].map(n=>String(n).padStart(2,'0')).join(':')
}

export function Modal({children,close,label,keys=undefined}){
 const ref=R(null)
 E(()=>{
   const dialog=ref.current
   dialog.showModal()
   return()=>dialog.close()
 },[])
 return <dialog className="studio" aria-label={label} ref={ref} onKeyDown={keys}
   onCancel={e=>{e.preventDefault();e.stopPropagation();close()}}>{children}</dialog>
}

function shotTime(frame){
 if(!frame.burst&&!frame.sequence)return stamp(frame.time)
 const ms=Math.round(frame.time*1000)
 return stamp(ms/1000)+'.'+String(ms%1000).padStart(3,'0')
}

export function Shots({player,src,duration,t,close,initialBurst,burstButton,sequence=false}){
 const [sharp,preferSharp]=S(true)
 const [mode,choose]=S(sequence?'sequence':'random'),[count,quantity]=S('12'),[step,interval]=S(sequence?'10':'30')
 const [from,start]=S('00:00:00'),[to,end]=S(''),[manual,times]=S('')
 const [frames,set]=S([]),[index,open]=S(-1),[error,warn]=S('')
 const [progress,report]=S(null),[saving,save]=S(false)
 const urls=R(new Set<string>()),job=R(null),life=R(new AbortController())
 E(()=>()=>{
   life.current.abort()
   job.current?.abort()
   urls.current.forEach(url=>URL.revokeObjectURL(url))
   urls.current.clear()
 },[])
 function release(url){
   URL.revokeObjectURL(url)
   urls.current.delete(url)
 }
 function keep(blob){
   const url=URL.createObjectURL(blob)
   urls.current.add(url)
   return url
 }
 function remove(frame){
   release(frame.url)
   set(list=>list.filter(f=>f!==frame))
 }
 function jump(frame){
   open(-1)
   player.current.currentTime=frame.time
   player.current.scrollIntoView({block:'center'})
 }
 E(()=>{
   if(initialBurst!==undefined)generate(false,initialBurst)
 },[])
 function photograph(){
   player.current.pause()
   generate(false,player.current.currentTime)
 }
 async function generate(now=false,center?:number){
   if(job.current||saving)return
   const burst=center!==undefined
   const batch=[]
   const sequential=!burst&&!now&&mode==='sequence'
   if(sequential)player.current.pause()
   const schedule=sequential?sequenceTimes(player.current.currentTime,duration,+step,+count):
     burst?burstTimes(center,duration):now?[player.current.currentTime]:plan(mode,duration,from,to,+count,+step,manual)
   warn('')
   if(burst&&frames.length+schedule.length>limit){
     warn(t('Spazio insufficiente per la raffica. Elimina qualche scatto prima di riprovare.','Not enough room for a burst. Remove some shots and try again.'))
     return
   }
   if(!schedule.length||now&&frames.length>=limit){
     warn(t('Controlla i tempi e la quantità. Massimo 120 scatti.','Check times and count. Maximum 120 shots.'))
     return
   }
   const controller=new AbortController()
   job.current=controller
   const signal=controller.signal
   const video=now?player.current:document.createElement('video')
   report({done:0,total:schedule.length,burst})
   try{
     const first=now?await snapshot(video):null
     signal.throwIfAborted()
     if(!await checkExport().catch(()=>false)){
       if(!signal.aborted)warn(t('Il browser ha alterato o bloccato l’immagine di prova. Controlla il permesso di estrazione canvas per questo sito e riprova.','The browser changed or blocked the test image. Check canvas extraction permissions for this site and retry.'))
       return
     }
     signal.throwIfAborted()
     if(!now){
       video.muted=true
       video.playsInline=true
       video.preload='auto'
       const ready=waitVideo(video,'loadeddata',signal)
       video.src=src
       await ready
     }
     const measure=burst?measureDetail(video):null
     const a=seconds(from),b=to.trim()?seconds(to):duration
     for(const [i,requested] of schedule.entries()){
       signal.throwIfAborted()
       const low=a+i*(b-a)/schedule.length
       const high=a+(i+1)*(b-a)/schedule.length
       const options=!burst&&mode==='random'&&sharp&&!now?candidates(requested,low,high):[requested]
       const time=now?requested:await seekShot(video,options,signal)
       const score=measure?.()
       const blob=first||await snapshot(video)
       signal.throwIfAborted()
       if(!burst&&!now&&i===0){
         open(-1)
         frames.forEach(f=>release(f.url))
         set([])
       }
       const frame={url:keep(blob),blob,time,sequence:sequential,selected:false}
       if(burst)batch.push({...frame,score,burst:true})
       else set(list=>[...list,frame])
       report({done:i+1,total:schedule.length,burst})
     }
   }catch(err){
     if(!signal.aborted&&err.message==='stripes'){
       warn(t('Lo scatto contiene righe verticali. Prova lo stesso video in un altro browser.','Vertical stripes detected. Try the same video in another browser.'))
     }else if(!signal.aborted)warn(t('Scatto non riuscito. Verifica che il video sia riproducibile e riprova.','Capture failed. Check playback and retry.'))
   }finally{
     if(!now){video.removeAttribute('src');video.load()}
     job.current=null
     if(!life.current.signal.aborted){
       if(batch.length){
         const ranked=rankBurst(batch,center)
         set(list=>[...ranked,...list])
       }
       report(null)
     }
   }
 }
 const selected=frames.filter(f=>f.selected)
 async function download(){
   save(true)
   warn('')
   try{
     const files=selected.map((f,i)=>({blob:f.blob,name:'ViceVault-'+(i+1)+'-'+shotTime(f).replaceAll(':','-')+'.jpg'}))
     const one=files.length===1
     const blob=one?files[0].blob:await archive(files,life.current.signal)
     if(life.current.signal.aborted)return
     const link=document.createElement('a')
     link.download=one?files[0].name:'ViceVault.zip'
     link.href=keep(blob)
     link.click()
     const url=link.href
     setTimeout(()=>release(url),30000)
   }catch{
     if(!life.current.signal.aborted)warn(t('Download non riuscito','Download failed'))
   }finally{if(!life.current.signal.aborted)save(false)}
 }
 const current=frames[index],busy=!!progress||saving
 const move=n=>open(i=>(i+n+frames.length)%frames.length)
 const mark=frame=>set(list=>list.map(f=>f===frame?{...f,selected:!f.selected}:f))
 const select=frame=><button aria-pressed={frame.selected} onClick={()=>mark(frame)}>{frame.selected?'✓ ':''}{frame.selected?t('Selezionato','Selected'):t('Seleziona','Select')}</button>
 return <section className="shots">
   <div className="shot-row"><h3>{t('Modalità Scatti','Frame capture')}</h3>
   <button onClick={close}>× {t('Chiudi','Close')}</button></div>
   <p>{t('Galleria temporanea. Chiudendo la modalità o cambiando video perderai gli scatti non scaricati.','Temporary gallery. Closing this mode or changing video clears unsaved shots.')}</p>
   <div className="shot-row burst-tools">
     <button ref={burstButton} aria-keyshortcuts="F" className="capture" disabled={busy||!duration} onClick={photograph}>▣ {t('Fotografo','Photographer')} <kbd>F</kbd></button>
     <span>{t('Raffica di 1 secondo. I 3 scatti più nitidi sono preselezionati.','One-second burst. The 3 sharpest shots are preselected.')}</span>
   </div>
   {mode==='sequence'&&<>
     <p>{t('Sposta il video sul primo fotogramma e premi Genera scatti. La sequenza si ferma alla fine del video.','Seek to the first frame and press Generate shots. The sequence stops at the end of the video.')}</p>
     <div className="shot-row presets">{[.1,.25,.5,1,5,10].map(n=>
       <button key={n} disabled={busy} aria-pressed={+step===n} onClick={()=>interval(String(n))}>{n} s</button>)}</div>
   </>}
   <fieldset disabled={busy}>
     <label>{t('Modalità','Mode')}<select value={mode} onChange={e=>choose(e.target.value)}>
       {sequence&&<option value="sequence">{t('Sequenza dal punto attuale','Sequence from playhead')}</option>}
       <option value="random">{t('Casuale','Random')}</option><option value="interval">{t('Intervallo','Interval')}</option><option value="manual">{t('Manuale','Manual')}</option>
     </select></label>
     {(mode==='random'||mode==='sequence')&&<label>{t('Numero foto','Count')}<input type="number" min="1" max={limit} value={count} onChange={e=>quantity(e.target.value)}/>
</label>}
     {(mode==='interval'||mode==='sequence')&&<label>{t('Ogni (secondi)','Every (seconds)')}<input type="number" min={mode==='sequence'?.01:1} step={mode==='sequence'?'any':1} value={step} onChange={e=>interval(e.target.value)}/></label>}
     {mode==='sequence'?null:mode==='manual'?<label className="shot-times">{t('Minutaggi separati da virgole','Comma-separated timestamps')}
       <input value={manual} placeholder="00:05, 01:25, 01:10:30" onChange={e=>times(e.target.value)}/></label>:<>
       <label>{t('Da','From')}<input value={from} placeholder="00:00:00" onChange={e=>start(e.target.value)}/></label>
       <label>{t('A','To')}<input value={to} placeholder={stamp(duration)} onChange={e=>end(e.target.value)}/></label>
     </>}
   </fieldset>
   {mode==='random'&&<div className="shot-row presets">
     {[12,24,48,96].map(n=><button key={n} disabled={busy} aria-pressed={+count===n} onClick={()=>quantity(String(n))}>{n}</button>)}
     <label><input type="checkbox" checked={sharp} disabled={busy} onChange={e=>preferSharp(e.target.checked)}/>
       {t('Preferisci fotogrammi nitidi (più lento)','Prefer sharper frames (slower)')}</label>
   </div>}
   <div className="shot-row">
     {progress?<><progress value={progress.done} max={progress.total}/><span role="status">{progress.done} / {progress.total}</span>
       <button onClick={()=>job.current?.abort()}>{t('Interrompi','Stop')}</button></>:
       <button className="hot" disabled={saving||!duration} onClick={()=>generate()}>{frames.length?t('Rigenera e sostituisci','Regenerate and replace'):t('Genera scatti','Generate shots')}</button>}
     <button disabled={busy||!duration} onClick={()=>generate(true)}>+ {t('Scatta ora','Capture now')}</button>
   </div>
   {error&&<p role="alert">{error}</p>}
   {!!frames.length&&<>
     <div className="shot-row"><b>{frames.length} {t('scatti','shots')}</b>
       <button onClick={()=>set(list=>list.map(f=>({...f,selected:selected.length!==frames.length})))}>
         {selected.length===frames.length?t('Deseleziona tutti','Clear selection'):t('Seleziona tutti','Select all')}</button>
       <button disabled={busy||!selected.length} onClick={download}>↓ {t('Scarica','Download')} ({selected.length})</button>
     </div>
     <div className="shot-grid">{frames.map((f,i)=><div key={f.url}>
       <button className="shot-image" disabled={!!progress&&(progress.done===0||progress.burst)} onClick={()=>open(i)}><img loading="lazy" src={f.url} alt={shotTime(f)}/>
         {f.rank>0&&<span className="burst-pick">★ {t('Nitidezza','Sharpness')} #{f.rank}</span>}</button>
       <div className="shot-row"><button onClick={()=>jump(f)}>▶ {shotTime(f)}</button>{select(f)}
       <button aria-label={t('Elimina','Delete')} onClick={()=>remove(f)}>×</button></div>
     </div>)}</div>
   </>}
   {current&&<Modal label={shotTime(current)} close={()=>open(-1)} keys={e=>{
     if(e.key==='ArrowRight'||e.key==='ArrowLeft'){e.preventDefault();move(e.key==='ArrowLeft'?-1:1)}
   }}>
     <img className="shot-large" src={current.url} alt={shotTime(current)}/>
     <div className="shot-row">
       <button onClick={()=>move(-1)} aria-label={t('Precedente','Previous')}>←</button>
       <button onClick={()=>jump(current)}>▶ {shotTime(current)}</button>
       {select(current)}
       <button onClick={()=>move(1)} aria-label={t('Successivo','Next')}>→</button>
       <button onClick={()=>open(-1)}>× {t('Chiudi','Close')}</button>
     </div>
   </Modal>}
 </section>
}
