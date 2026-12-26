import {Drawing} from './drawing'
import {Modal,Shots} from './shots'
type Item=Record<string,string>
const {useState:S,useEffect:E}=React
const names={home:['Home','Home'],videos:['Tutti i video','All videos'],subjects:['Soggetti','Subjects'],tags:['Tag','Tags'],likes:['Preferiti','Favorites'],dislikes:['Non mi piace','Disliked'],libraries:['Librerie','Libraries']}
const paths={
 home:'M3 11 12 3 21 11V21H15V14H9V21H3Z',videos:'M2 5H22V19H2Z M10 9L15 12 10 15Z',subjects:'M16 8A4 4 0 1 1 8 8A4 4 0 1 1 16 8 M4 21Q4 14 12 14T20 21',tags:'M3 3H12L22 13 13 22 3 12Z M8 8h.1',likes:'M12 21 3 12C-2 5 7 0 12 7C17 0 26 5 21 12Z',dislikes:'M21 12A9 9 0 1 1 3 12A9 9 0 1 1 21 12 M6 6L18 18',libraries:'M3 16 6 4H18L21 16V20H3Z M3 14H21 M16 17H17',privacy:'M2 12Q12 -3 22 12Q12 27 2 12 M15 12A3 3 0 1 1 9 12A3 3 0 1 1 15 12 M3 3L21 21',search:'M17 10A7 7 0 1 1 3 10A7 7 0 1 1 17 10 M15 15L21 21',menu:'M3 6H21 M3 12H21 M3 18H21'}
function I({n}:{n:string}){return <svg aria-hidden="true" width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" strokeLinecap="round"><path d={paths[n]}/></svg>}
function Brand(){return <strong><img src="vault.svg" alt=""/>VICE<span>VAULT</span></strong>}
async function api(action:string,body:object={}){
 const r=await fetch('/api/'+action,{method:'POST',headers:{'Content-Type':'application/json','X-Vault':'1'},body:JSON.stringify(body)})
 if(!r.ok)throw Error(String(r.status))
 return r.json()
}
function size(n:string){let b=+n,i=0;while(b>=1024&&i<4){i++;b/=1024}return b.toFixed(i?1:0)+' '+['B','KiB','MiB','GiB','TiB'][i]}
const initial={view:'home',page:0,search:'',tag:'',subject:'',library:'',sort:''}
function SubjectCover({id}){
 const [failed,setFailed]=S(false)
 return <span className="subject-cover">{failed?<I n="subjects"/>:
   <img src={'/api/cover?id='+id} alt="" loading="lazy" decoding="async" onError={()=>setFailed(true)}/>}</span>
}
function timestamp(seconds:number){
 const n=Math.floor(seconds),pad=(v:number)=>String(v).padStart(2,'0')
 return (n>=3600?Math.floor(n/3600)+':':'')+pad(Math.floor(n/60)%60)+':'+pad(n%60)
}

function Timeline({player,src,duration,position,t}){
 const [hover,setHover]=S(null),[ready,show]=S(false)
 const preview=React.useRef(null)
 const target=hover===null?null:Math.min(hover*duration,Math.max(0,duration-0.05))
 E(()=>{
   const video=preview.current
   if(!video||target===null)return
   const timer=setTimeout(()=>{
     if(!video.src)video.src=src
     if(video.readyState>=2&&!video.seeking&&Math.abs(video.currentTime-target)<.01){show(true);return}
     if(video.readyState>=1)video.currentTime=target
   },65)
   return()=>clearTimeout(timer)
 },[target,src])
 E(()=>{
   const video=preview.current
   return()=>{video.removeAttribute('src');video.load()}
 },[])
 function inspect(e){
   if(!duration||e.pointerType==='touch')return
   const rect=e.currentTarget.getBoundingClientRect()
   const ratio=Math.max(0,Math.min(1,(e.clientX-rect.left)/rect.width))
   setHover(ratio)
   if(Math.abs(preview.current.currentTime-ratio*duration)>.2)show(false)
 }
 function rendered(e){
   const v=e.currentTarget
   if(target!==null&&!v.seeking&&Math.abs(v.currentTime-target)<.2)show(true)
 }
 const leave=()=>{setHover(null);show(false)}
 return <div className="timeline">
   <input type="range" min="0" max={duration} step="any" value={position} disabled={!duration}
     aria-label={t('Posizione video','Video position')} aria-valuetext={timestamp(position)}
     onPointerMove={inspect} onPointerLeave={leave} onPointerCancel={leave}
     onChange={e=>{player.current.currentTime=+e.target.value}}/>
   <div className="frame-tip" hidden={hover===null} aria-hidden="true"
     style={{left:'clamp(min(50%, 96px), '+(hover||0)*100+'%, max(50%, 100% - 96px))'}}>
     <video ref={preview} muted playsInline preload="auto" hidden={!ready}
       onLoadedMetadata={e=>{if(target!==null)e.currentTarget.currentTime=target}} onSeeked={rendered} onLoadedData={rendered} onError={()=>show(false)}/>
     <time>{timestamp(target||0)}</time>
   </div>
 </div>
}

function VideoPlayer({id,t,startTime=0,catalog=false,startShots=false,close=undefined}){
 const [shots,enable]=S(startShots)
 const [failed,setFailed]=S(false),[playing,play]=S(false),[duration,length]=S(0),[position,seek]=S(0)
 const [volume,level]=S(1),[muted,mute]=S(false),[full,expand]=S(false)
 const player=React.useRef(null),box=React.useRef(null)
 const src=(catalog?'/api/source?id=':'/api/play?id=')+id
 React.useLayoutEffect(()=>{
   if(catalog&&!startShots){
     player.current.play().catch(e=>{
       if(!['AbortError','NotAllowedError'].includes(e.name))setFailed(true)
     })
   }
 },[catalog,startShots,startTime])
 const custom=window.matchMedia('(any-hover: hover)').matches
 E(()=>{
   const video=player.current
   const changed=()=>expand(document.fullscreenElement===box.current)
   document.addEventListener('fullscreenchange',changed)
   return()=>{
     document.removeEventListener('fullscreenchange',changed)
     video.pause();video.removeAttribute('src');video.load()
   }
 },[])
 function toggle(){
   const v=player.current
   if(v.paused)v.play().catch(e=>{if(e.name!=='AbortError')setFailed(true)})
   else v.pause()
 }
 function fullscreen(){
   if(full)document.exitFullscreen()
   else if(document.fullscreenEnabled)box.current.requestFullscreen()
   else player.current.webkitEnterFullscreen?.()
 }
 const action=playing?t('Pausa','Pause'):t('Riproduci','Play')
 const audio=muted||!volume?t('Attiva audio','Unmute'):t('Disattiva audio','Mute')
 return <div className="daily-player" ref={box}>
   <video ref={player} src={src} controls={!custom} playsInline preload="metadata"
     onClick={custom?toggle:undefined} onDoubleClick={custom?fullscreen:undefined}
     onPlay={()=>play(true)} onPause={()=>play(false)}
     onDurationChange={e=>length(Number.isFinite(e.currentTarget.duration)?e.currentTarget.duration:0)}
     onTimeUpdate={e=>seek(e.currentTarget.currentTime)}
     onVolumeChange={e=>{level(e.currentTarget.volume);mute(e.currentTarget.muted)}}
     onError={()=>setFailed(true)} onLoadedMetadata={e=>{
       const video=e.currentTarget
       if(startTime>0)video.currentTime=startTime
       setFailed(false)
     }}
     aria-label={catalog?'Video':t('Video del giorno','Video of the day')}/>
   {custom&&<div className="play-controls">
     <Timeline player={player} src={src} duration={duration} position={position} t={t}/>
     <button title={action} aria-label={action} onClick={toggle}>{playing?'Ⅱ':'▶'}</button>
     <time>{timestamp(position)} / {timestamp(duration)}</time>
     <button title={audio} aria-label={audio} onClick={()=>{
       const v=player.current
       if(!v.volume){v.volume=1;v.muted=false}else v.muted=!v.muted
     }}>{muted||!volume?'🔇':'🔊'}</button>
     <input aria-label={t('Volume','Volume')} type="range" min="0" max="1" step=".01" value={muted?0:volume}
       onChange={e=>{player.current.volume=+e.target.value;player.current.muted=false}}/>
     <button aria-label={full?t('Esci da schermo intero','Exit fullscreen'):t('Schermo intero','Fullscreen')} onClick={fullscreen}>⛶</button>
   </div>}
   {!failed&&(shots?<Shots src={src} duration={duration} player={player} t={t} close={close||(()=>enable(false))}/>:
     <button className="capture" onClick={()=>enable(true)}>▣ {t('Modalità Scatti','Frame capture')}</button>)}
   {failed&&<p role="alert">{t('File non disponibile o formato non supportato dal browser. Prova un altro video.','File unavailable or unsupported by your browser. Try another video.')}</p>}
 </div>
}
function canPlay(video:Item){
 return video.available==='1'&&['online','scanning'].includes(video.status)
}
function App(){
 const [drawing,draw]=S(null)
 const [studio,inspect]=S(null)
 function poses(source=null){
   document.querySelectorAll('.daily-player>video').forEach((v:HTMLVideoElement)=>v.pause())
   toggle(false)
   draw({source})
 }
 function openStudio(video,startShots=false){
   document.querySelectorAll('.daily-player>video').forEach((v:HTMLVideoElement)=>v.pause())
   inspect({...video,startShots})
 }
 const [lang,setLang]=S(localStorage.lang==='en'?1:0),t=(it:string,en:string)=>lang?en:it
 const [privacy,hide]=S(localStorage.privacy==='1'),[menu,toggle]=S(false),[state,set]=S(null),[err,error]=S(''),[q,query]=S(initial),[rows,items]=S([]),[rev,reload]=S(0)
 const [daily,setDaily]=S(null),[changing,setChanging]=S(false)
 async function shuffle(){
   setChanging(true)
   try{await act('shuffle')}finally{setChanging(false)}
 }
 E(()=>{
   if(privacy||q.view!=='home'||state?.busy)return
   let alive=true,timer
   async function loadDaily(){
     const midnight=new Date()
     midnight.setHours(24,0,0,0)
     timer=setTimeout(loadDaily,midnight.getTime()-Date.now()+100)
     try{const pick=await api('daily');if(alive)setDaily(pick)}
     catch(e){if(alive)fail(e)}
   }
   loadDaily()
   return()=>{alive=false;clearTimeout(timer)}
 },[q.view,privacy,rev,state?.busy])
 const refresh=()=>reload(n=>n+1)
 function go(view:string,extra={}){inspect(null);query({...initial,view,...extra});items([]);toggle(false);error('')}
 const update=(patch:object)=>query({...q,page:0,...patch})
 function fail(e:Error){error(t('Operazione non riuscita. Controlla i dati o riprova tra poco.','Request failed. Check your input or retry shortly.'))}
 async function act(action:string,body={}){try{error('');await api(action,body);refresh()}catch(e){fail(e)}}
 E(()=>{
 const key=(e:KeyboardEvent)=>{if(e.altKey&&e.code==='KeyP'){e.preventDefault();inspect(null);draw(null);hide(v=>!v)}}
 window.addEventListener('keydown',key);return ()=>window.removeEventListener('keydown',key)},[])
 E(()=>{document.documentElement.lang=lang?'en':'it';localStorage.lang=lang?'en':'it'},[lang])
 E(()=>{
 let alive=true,timer
 async function sync(){try{const s=await api('state');if(!alive)return;set(s);if(s.busy)timer=setTimeout(sync,1000)}catch(e){if(alive)fail(e)}}
 sync();return()=>{alive=false;clearTimeout(timer)}},[rev])
 E(()=>{if(privacy||q.view==='libraries')return
 let alive=true;const id=setTimeout(()=>api('list',q).then(data=>{if(alive)items(data)}).catch(e=>{if(alive)fail(e)}),150)
 return()=>{alive=false;clearTimeout(id)}},[q,rev,privacy,state?.busy])
 const language=<button onClick={()=>setLang(1-lang)}>{lang?'IT':'EN'}</button>
 const alert=err&&<p role="alert">{err}</p>
 const v=q.view,libs=state?.libraries||[],stats=state?.stats
 if(privacy)return <main className="privacy"><section><Brand/><h1>Privacy Mode</h1><p>{t('Protezione visiva. Il catalogo resta accessibile.','Visual protection. The catalog remains accessible.')}</p><button className="hot" onClick={()=>hide(false)}>{t('Mostra catalogo','Show catalog')} · Alt P</button></section></main>
 const manage=<button className="hot" onClick={()=>go('libraries')}><I n="libraries"/>{t('Gestisci librerie','Manage libraries')}</button>
 return <div className="shell">
 {drawing&&<Drawing Player={VideoPlayer} initial={drawing.source} close={()=>draw(null)} api={api} t={t}/>}
 {studio&&<Modal label={studio.name} close={()=>inspect(null)}>
   <div className="shot-row"><h3>{studio.name}</h3><button onClick={()=>inspect(null)}>× {t('Chiudi','Close')}</button></div>
   <VideoPlayer key={studio.id} id={studio.id} t={t} catalog startShots={studio.startShots} close={studio.startShots?()=>inspect(null):undefined}/>
 </Modal>}
 <aside className={menu?'open':''}><Brand/><small>{t('ESPLORA','EXPLORE')}</small>{Object.keys(names).map((n,i)=><React.Fragment key={n}>{i===4&&<small>{t('PERSONALE','PERSONAL')}</small>}<button className={v===n?'on':''} onClick={()=>go(n)}><I n={n}/>{names[n][lang]}</button></React.Fragment>)}<button onClick={()=>poses()}>✎ {t('Disegnatore','Drawing mode')}</button><footer>● LOCAL ONLY<br/>127.0.0.1</footer></aside>
 <main><header><button className="mobile" aria-label="Menu" onClick={()=>toggle(!menu)}><I n="menu"/></button>
 <label className="search"><I n="search"/><input type="search" value={q.search} placeholder={t('Cerca video, soggetti, tag…','Search videos, subjects, tags…')} onChange={e=>{const search=e.target.value;if(v==='home'||v==='libraries')go('videos',{search});else update({search})}}/></label>
 {language}<button title="Privacy Mode · Alt P" aria-label="Privacy Mode" onClick={()=>hide(true)}><I n="privacy"/></button></header>
 <article>{alert}{state?.busy&&<p role="status">{t('Scansione in corso…','Scanning…')}</p>}
 {v==='home'&&<section className="hero"><div className="dial"><img src="vault.svg" alt=""/></div><small>VICEVAULT &nbsp; / &nbsp; 01</small><h1>{t('Il tuo archivio','Your archive')}<em>.</em></h1><p>{stats?.total||0} video · {size(stats?.bytes||'0')} · {stats?.likes||0} {t('preferiti','favorites')}</p>{manage}</section>}
 {v==='home'&&daily&&<section className="line daily" aria-live="polite">
   <div><small>{t('Video del giorno','Video of the day')}</small>
   <h2>{daily.name}</h2>
   <span>{daily.subject||t('Senza soggetto','Unassigned')} · {size(daily.bytes)}</span></div>
   <button onClick={()=>poses(daily)}>✎ {t('Disegnatore','Drawing mode')}</button>
   {daily.another&&<button className="hot" disabled={changing||state?.busy} onClick={shuffle}>↻ {t('Mostra un altro','Show another')}</button>}
   {!studio&&<VideoPlayer key={daily.id} id={daily.id} t={t}/>}
 </section>}
 <div className="line"><h2>{v==='home'?t('Aggiunti di recente','Recently added'):q.tag||q.subject||names[v][lang]}</h2>
 {v==='home'?<button onClick={()=>go('videos')}>{t('Vedi tutti','View all')} →</button>:['videos','likes','dislikes'].includes(v)&&<select aria-label="Sort" value={q.sort} onChange={e=>update({sort:e.target.value})}><option value="">{t('Recenti','Recent')}</option><option value="name">A – Z</option><option value="size">{t('Dimensione','Size')}</option><option value="mtime">{t('Modifica','Modified')}</option></select>}</div>
 {(q.subject||q.tag)&&<button onClick={()=>go('videos')}>× {t('Rimuovi filtro','Clear filter')}</button>}
 {v==='libraries'?<>
 <section className="box"><h3>{t('Directory autorizzate','Authorized directories')}</h3><p>{t('Indica le directory all’avvio. Esempio','Specify directories at startup. Example')}</p><code>./start.sh "/mnt/disco1/video"</code>
 {state?.allowed.filter(path=>!libs.some(l=>l.path===path)).map(path=><div key={path} className="line"><b>{path}</b><button disabled={state.busy} className="hot" onClick={()=>act('add',{path})}>+ {t('Aggiungi','Add')}</button></div>)}</section>
 {libs.map(l=><section key={l.id} className="box"><h3>{l.path}</h3><p>{l.total} video · {l.status}</p><div className="line">{l.status==='offline'&&<button className="hot" disabled={state.busy} onClick={()=>confirm(t('Confermi che è la stessa libreria? I file con lo stesso percorso erediteranno tag e preferenze.','Confirm this is the same library. Files at matching paths will inherit tags and ratings.')+'\n'+l.path)&&act('reconnect',{id:l.id,path:l.path})}>{t('Ricollega','Reconnect')}</button>}<button disabled={state.busy} onClick={()=>act('scan',{id:l.id})}>{t('Riscansiona','Rescan')}</button><button disabled={state.busy} onClick={()=>confirm(t('Rimuovere libreria e preferenze dal catalogo? I file restano sul disco.','Remove library and preferences from catalog? Files stay on disk.'))&&act('remove',{id:l.id})}>{t('Rimuovi dal catalogo','Remove from catalog')}</button></div></section>)}
 <label><input type="checkbox" defaultChecked={localStorage.privacy==='1'} onChange={e=>localStorage.privacy=e.target.checked?'1':'0'}/> Privacy Mode {t('all’apertura','at startup')}</label></>:<>
 {!rows.length&&<section className="empty"><I n="videos"/><h3>{libs.length?t('Nessun risultato','No results'):t('La cassaforte è vuota','The vault is empty')}</h3>{!libs.length&&manage}</section>}
 <div className="grid">{rows.slice(0,v==='home'?8:36).map((r:Item,i:number)=>v==='tags'||v==='subjects'?<button key={i} className="group" onClick={()=>go('videos',v==='tags'?{tag:r.name}:{subject:r.name,library:r.library})}>{v==='subjects'?<SubjectCover key={r.cover} id={r.cover}/>:<I n={v}/>}<b>{r.name}</b> {r.total}<small>{r.path}</small></button>:
 <section className="card" key={r.id}>
 <button className="card-play" disabled={!canPlay(r)} aria-label={t('Riproduci ','Play ')+r.name} title={r.name} onClick={()=>openStudio(r)}>
   <span className={'cover c'+(+r.id%4)}><I n="videos"/><small>{canPlay(r)?r.name.split('.').pop():'OFFLINE'} · {size(r.bytes)}</small></span>
   <span className="card-title">{r.name}</span>
 </button>
 <p>{r.subject||t('Senza soggetto','Unassigned')}</p>
 <button className="capture" disabled={!canPlay(r)} onClick={()=>openStudio(r,true)}>▣ {t('Modalità Scatti','Frame capture')}</button>
 <button className="capture" disabled={!canPlay(r)} onClick={()=>poses(r)}>✎ {t('Disegnatore','Drawing mode')}</button>
 <div className="actions">{[1,-1].map(n=><button key={n} className={+r.rating===n?'on':''} title={names[n===1?'likes':'dislikes'][lang]} onClick={()=>act('rate',{id:r.id,rating:+r.rating===n?0:n})}><I n={n===1?'likes':'dislikes'}/></button>)}<button title="Tag" onClick={()=>{const s=prompt(t('Tag manuali separati da virgole','Comma-separated manual tags'),r.manual);if(s!==null)act('tags',{id:r.id,tags:s.split(',')})}}><I n="tags"/> +</button></div>
 {[r.manual,r.auto].map((s,k)=>s&&s.split(',').map(tag=><button className={'tag t'+k} key={k+tag} onClick={()=>go('videos',{tag})}>{k?'#':'+'}{tag}</button>))}
 </section>)}</div>
 {v!=='home'&&(q.page>0||rows.length>36)&&<div className="line"><button disabled={!q.page} onClick={()=>update({page:q.page-1})}>←</button>{q.page+1}<button disabled={rows.length<=36} onClick={()=>update({page:q.page+1})}>→</button></div>}</>}
 </article></main></div>
}
ReactDOM.render(<App/>,document.getElementById('root'))
