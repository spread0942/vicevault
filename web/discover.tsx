import {trackPlayback} from './history'
const {useState:S,useEffect:E}=React

export const History=React.createContext(null)

export function usePlayback(player,id,api,automatic){
 const history=React.useContext(History)
 React.useLayoutEffect(()=>{
   if(automatic||!id||history?.enabled!=='1')return
   let pending=Promise.resolve()
   return trackPlayback(player.current,(point,final)=>{
     pending=pending.then(()=>api('progress',{id,revision:history.revision,...point}))
       .then(saved=>{
         if(saved&&final)window.dispatchEvent(new Event('playback-saved'))
       }).catch(()=>window.dispatchEvent(new Event('playback-error')))
   })
 },[id,automatic,history?.enabled,history?.revision])
}

export function HistorySettings({history,t,act}){
 if(!history)return null
 const enabled=history.enabled==='1'
 return <section className="box">
   <h3>{t('Cronologia di visione','Viewing history')}</h3>
   <p>{t('Il catalogo conserva sul PC l’ultima posizione, la durata e la data per ogni video. Chi usa questo catalogo può vederle. Disattivando la cronologia nascondi le sezioni personali e interrompi i salvataggi.','The catalog stores the last position, duration and date for each video on this PC. Anyone using this catalog can see them. Turning history off hides personalized sections and stops recording.')}</p>
   <div className="line">
     <label><input type="checkbox" checked={enabled} onChange={()=>act('history',{enabled:!enabled})}/> {t('Registra le visualizzazioni','Record playback')}</label>
     <button onClick={()=>{
       if(confirm(t('Cancellare tutta la cronologia del catalogo? Momenti e preferiti resteranno salvati.','Clear viewing history for the entire catalog? Saved moments and favorites will remain.')))act('clearHistory')
     }}>{t('Cancella cronologia','Clear history')}</button>
   </div>
 </section>
}

export function Discover({api,t,open,go,history,rev,busy,timestamp,Cover}){
 const [data,set]=S(null),[round,shuffle]=S(0),[failed,fail]=S(false)
 const enabled=history?.enabled==='1'
 E(()=>{
   if(busy||!history)return
   let alive=true,seq=0,timer
   async function load(keep=false){
     const request=++seq
     try{
       const result=await api('discover')
       if(!alive||seq!==request)return
       fail(false)
       set(old=>keep&&old?{...result,random:old.random}:result)
     }catch{if(alive&&seq===request)fail(true)}
   }
   function daily(){
     load()
     const midnight=new Date()
     midnight.setHours(24,0,0,0)
     timer=setTimeout(daily,midnight.getTime()-Date.now()+100)
   }
   daily()
   const changed=()=>load(true)
   window.addEventListener('playback-saved',changed)
   return()=>{alive=false;clearTimeout(timer);window.removeEventListener('playback-saved',changed)}
 },[rev,round,busy,history?.revision])
 const retry=()=>shuffle(n=>n+1)
 if(failed)return <button onClick={retry}>{t('Suggerimenti non disponibili. Riprova','Suggestions unavailable. Retry')}</button>
 if(!data?.random?.length)return null
 const subject=data.subject
 function shelf(key,title){
   const rows=data[key]||[]
   if(!rows.length)return null
   const resume=key==='resume'
   return <section className="shelf">
     <div className="line"><h2>{title}</h2>
       {key==='random'&&<button onClick={retry}>↻ {t('Rimescola','Shuffle')}</button>}
     </div>
     <div className="shelf-list">{rows.map((r,i)=>
       <button key={r.id} title={r.name} onClick={()=>open({...r,time:resume?+r.ms/1000:0})}>
         <span className={'cover c'+i%4}>▶</span>
         <b>{r.name}</b>
         {resume?<><progress max={+r.duration} value={+r.ms}/><span>{timestamp(+r.ms/1000)} / {timestamp(+r.duration/1000)}</span></>:
          <span>{r.watched?new Date(+r.watched*1000).toLocaleDateString(t('it','en')):r.subject}</span>}
       </button>)}</div>
   </section>
 }
 return <>
   {enabled&&shelf('resume',t('Continua a guardare','Continue watching'))}
   {subject&&<button className="subject-day" onClick={()=>go('videos',{subject:subject.subject,library:subject.library,cover:subject.cover})}>
     <Cover key={subject.cover} id={subject.cover}/>
     <span><small>{t('Soggetto del giorno','Subject of the day')}</small><b>{subject.subject}</b>{subject.total} video</span>
   </button>}
   {shelf('random',t('Dieci video casuali','Ten random videos'))}
   {enabled&&shelf('unseen',t('Mai guardati','Never watched'))}
   {enabled&&shelf('forgotten',t('Dimenticati da tempo','Long forgotten'))}
   {enabled&&shelf('favorites',t('Preferiti che non guardi da mesi','Favorites you haven’t watched in months'))}
   <div className="line history-note">
     <span>{enabled?t('Cronologia attiva per questo catalogo.','History is on for this catalog.'):t('Attiva la cronologia per riprendere i video e scoprire quelli mai guardati.','Enable history to resume videos and discover unwatched ones.')}</span>
     <button onClick={()=>go('libraries')}>{t('Gestisci cronologia','Manage history')} →</button>
   </div>
 </>
}
