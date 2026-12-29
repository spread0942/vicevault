export function Migration({api,t,lib,targets,busy,refresh}){
 const [path,select]=React.useState('')
 const [plan,show]=React.useState(null)
 const [pending,wait]=React.useState(false)
 const [error,fail]=React.useState('')
 const [done,finish]=React.useState('')
 async function compare(target:string,apply=false){
   if(apply&&!confirm(t('Aggiornare il catalogo? I file mancanti resteranno registrati ma non disponibili.','Update the catalog? Missing files will remain listed as unavailable.')+'\n'+lib.path+' → '+target))return
   select(target)
   finish('')
   fail('')
   wait(true)
   try{
     const result=await api(apply?'migrate':'migrationPreview',{id:lib.id,path:target,revision:apply?plan.Revision:''})
     if(apply){
       show(null)
       finish(target)
       refresh()
     }else show(result)
   }catch(e){
     show(null)
     fail(e.message==='409'?t('Catalogo occupato, destinazione già registrata o confronto scaduto. Ripeti il confronto.','Catalog busy, destination already registered or comparison expired. Compare again.'):
       t('Verifica che la cartella sia autorizzata, collegata e leggibile.','Check that the folder is authorized, connected and readable.'))
     refresh()
   }finally{wait(false)}
 }
 return <>
   {done&&<p role="status">{t('Migrazione completata','Migration complete')} · {done}</p>}
   <details className="migration">
     <summary>{t('Migra libreria','Migrate library')}</summary>
     <p>{t('Copia prima i file mantenendo le sottocartelle. ViceVault aggiorna solo il catalogo. Confronta una cartella autorizzata senza aggiungerla come nuova libreria.','Copy the files first, keeping subfolders intact. ViceVault only updates the catalog. Compare an authorized folder without adding it as a new library.')}</p>
     {!targets.length&&<p>{t('Riavvia indicando la nuova cartella, ad esempio','Restart with the new folder, for example')} <code>./start.sh "/mnt/disco2/video"</code></p>}
     {targets.map(target=><div className="line" key={target}><b>{target}</b>
       <button disabled={pending||busy} onClick={()=>compare(target)}>{t('Confronta','Compare')}</button></div>)}
     {pending?<p role="status">{t('Verifica in corso…','Checking…')} {path}</p>:error?<p role="alert">{error}</p>:plan&&targets.includes(path)&&<>
       <h4>{lib.path} → {path}</h4>
       <p>{plan.Matched} {t('riconosciuti per percorso relativo e dimensione. Il contenuto non viene verificato.','matched by relative path and size. Contents are not verified.')}</p>
       {[[t('Mancanti','Missing'),plan.Missing],[t('Nuovi','New'),plan.Added],[t('Dubbi · dimensione diversa','Conflicts · different size'),plan.Conflicts]].map(([label,files])=>
         <details key={label}><summary>{label} ({files.length})</summary>
           {!!files.length&&<ul>{files.map(file=><li key={file}>{file}</li>)}</ul>}</details>)}
       {!plan.Matched||plan.Conflicts.length>0?<p>{t('Serve almeno una corrispondenza e nessun file dubbio. Controlla la copia e ripeti il confronto.','At least one match and no conflicts are required. Check the copy and compare again.')}</p>:
         <button className="hot" disabled={busy} onClick={()=>compare(path,true)}>{t('Conferma migrazione','Confirm migration')}</button>}
       <button onClick={()=>show(null)}>{t('Annulla','Cancel')}</button>
     </>}
   </details>
 </>
}
