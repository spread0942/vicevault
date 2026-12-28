export function PoseSubjects({api,t,selected,change}){
 const [rows,set]=React.useState(null),[query,search]=React.useState('')
 const [retry,refresh]=React.useState(0)
 React.useEffect(()=>{
   let alive=true
   api('poseSubjects').then(data=>{if(alive)set(data)}).catch(()=>{if(alive)set(false)})
   return()=>{alive=false}
 },[retry])
 const matches=rows&&rows.filter(r=>(r.name+' '+r.path).toLowerCase().includes(query.trim().toLowerCase()))
 const same=(a,b)=>a.library===b.library&&a.name===b.name
 function toggle(row){
   change(selected.some(item=>same(item,row))?selected.filter(item=>!same(item,row)):[...selected,row])
 }
 return <details className="pose-subjects">
   <summary>{t('Filtro soggetti','Subject filter')} · {selected.length||t('Tutti','All')}</summary>
   {selected.length>0&&<div className="shot-row">
     {selected.map(row=><button key={row.id} title={row.path} onClick={()=>toggle(row)}>× {row.name}</button>)}
     <button onClick={()=>change([])}>{t('Azzera filtro','Clear filter')}</button>
   </div>}
   {rows===false?<button onClick={()=>refresh(retry+1)}>{t('Caricamento non riuscito. Riprova','Loading failed. Retry')}</button>:
    rows===null?<p>{t('Caricamento…','Loading…')}</p>:<>
     <input type="search" aria-label={t('Cerca soggetti','Search subjects')} placeholder={t('Cerca soggetto o libreria…','Search subject or library…')} value={query} onChange={e=>search(e.target.value)}/>
     <div className="pose-results">
       {matches.map(row=><label key={row.id}>
         <input type="checkbox" checked={selected.some(item=>same(item,row))} onChange={()=>toggle(row)}/>
         <span>{row.name} · {row.total}<small>{row.path}</small></span>
       </label>)}
       {!matches.length&&<p>{t('Nessun soggetto disponibile','No available subjects')}</p>}
     </div>
   </>}
 </details>
}
