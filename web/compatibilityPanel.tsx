import {probe,scanVideos} from './compatibility'

export function CompatibilityPanel({api,t,libs,busy}){
 const [status,setStatus]=React.useState('idle')
 const [count,setCount]=React.useState(0)
 const [issues,setIssues]=React.useState([])
 const active=React.useRef(null)
 React.useEffect(()=>()=>active.current?.abort(),[])
 const labels={
   empty:t('File vuoto','Empty file'),
   noVideo:t('Nessuna immagine video','No video image'),
   decode:t('Errore di decodifica','Decoding error'),
   source:t('Formato non supportato o sorgente non disponibile','Unsupported format or unavailable source'),
   read:t('Errore di lettura','Read error'),
   timeout:t('Tempo scaduto, da riprovare','Timed out, retry later')
 }
 async function start(){
   const controller=new AbortController()
   active.current=controller
   setStatus('running')
   setCount(0)
   setIssues([])
   try{
     await scanVideos(api,controller.signal,(item,signal)=>probe(document.createElement('video'),item,signal),(item,reason)=>{
       setCount(n=>n+1)
       if(reason)setIssues(list=>[...list,{...item,reason}])
     })
     if(!controller.signal.aborted)setStatus('done')
   }catch{
     if(!controller.signal.aborted)setStatus('failed')
   }
 }
 return <section className="box">
   <h3>{t('Compatibilità video','Video compatibility')}</h3>
   <p>{t('Verifica il primo fotogramma dei video disponibili in questo browser. Resta in Librerie per conservare i risultati.','Check the first frame of available videos in this browser. Stay in Libraries to keep results.')}</p>
   {status==='running'?<button onClick={()=>{active.current.abort();setStatus('stopped')}}>{t('Interrompi','Stop')}</button>:
     <button className="hot" disabled={busy||!libs.length} onClick={start}>{t('Verifica video','Check videos')}</button>}
   {status!=='idle'&&<p role="status">
     {{running:t('Verifica in corso','Checking'),done:t('Completata','Completed'),stopped:t('Interrotta','Stopped'),failed:t('Errore di catalogo, risultati parziali','Catalog error, partial results')}[status]}
     {' · '}{count} {t('verificati','checked')} · {issues.length} {t('con problemi','with issues')}
   </p>}
   {issues.map(item=><div className="line" key={item.id}>
     <span style={{overflowWrap:'anywhere'}}><b>{item.name}</b><br/>{libs.find(l=>l.id===item.library)?.path} · {item.subject} #{item.id}</span>
     <span>{labels[item.reason]}</span>
   </div>)}
 </section>
}
