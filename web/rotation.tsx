import {roulette} from './roulette'

export function Roulette({Player,api,t,manage,suspended}){
 const [seconds,choose]=React.useState(30)
 const [state,set]=React.useState(null)
 const control=React.useRef(null)
 const player=React.useRef(null)
 React.useLayoutEffect(()=>{
   if(!player.current)return
   const session=roulette(player.current,id=>api('poses',{id}),seconds,set)
   control.current=session
   session.next()
   return()=>session.close()
 },[!!state])
 React.useLayoutEffect(()=>{control.current?.suspend(suspended)},[suspended,!!state])
 const intervals=<div className="rotation-options" role="group" aria-label={t('Intervallo','Interval')}>
   {[15,30,60].map(n=><button key={n} aria-pressed={seconds===n} onClick={()=>{
     choose(n)
     control.current?.resize(n)
   }}>{n} s</button>)}
 </div>
 if(!state)return <section className="box">
   <h3>{t('Quanto vuoi guardare di ogni video?','How long should each clip play?')}</h3>
   <p>{t('Parti da un punto casuale. Quando trovi una scena interessante, premi “Resta qui” per continuare a guardarla.','Start at a random point. When you find a scene you like, choose “Stay here” to keep watching.')}</p>
   <div className="line">{intervals}<button className="hot" onClick={()=>set({status:'loading'})}>▶ {t('Avvia Roulette','Start Roulette')}</button></div>
 </section>
 const {status,clip,held,left}=state
 const ready=status==='ready'||status==='blocked'
 const controls=<div className="rotation">
   {ready?<><strong title={clip.name}>{clip.name}</strong>
     {intervals}
     <button className="capture" onClick={()=>control.current.toggle()}>
       {held?t('Riprendi rotazione','Resume rotation'):t('Resta qui','Stay here')}
     </button>
     <button className="hot" onClick={()=>control.current.next()}>{t('Successivo','Next')} {held?'':left+' s'} →</button>
     {status==='blocked'&&<span role="status">{t('Premi ▶ per riprodurre.','Press ▶ to play.')}</span>}
   </>:<>
     <span role="status">{status==='loading'?t('Cerco una scena…','Finding a scene…'):
       status==='empty'?t('Nessun video disponibile.','No available videos.'):
       t('Non riesco a riprodurre questi video.','Could not play these videos.')}</span>
     {status==='empty'&&manage}
     {status!=='loading'&&<button onClick={()=>control.current.next()}>{t('Riprova','Retry')}</button>}
   </>}
 </div>
 return <Player id={clip?.id} catalog t={t} rotation={{player,controls,ready,held}}/>
}
