import {checkExport} from './frames'

async function jpeg(file:File,max:number){
 const image=await createImageBitmap(file)
 try{
   if(file.type==='image/jpeg'&&file.size<=8*1024*1024&&Math.max(image.width,image.height)<=max)return file
   if(!await checkExport())throw new Error('canvas')
   const scale=Math.min(1,max/Math.max(image.width,image.height))
   const canvas=document.createElement('canvas')
   canvas.width=Math.max(1,Math.round(image.width*scale))
   canvas.height=Math.max(1,Math.round(image.height*scale))
   const context=canvas.getContext('2d')
   context.fillStyle='#16141b'
   context.fillRect(0,0,canvas.width,canvas.height)
   context.drawImage(image,0,0,canvas.width,canvas.height)
   return await new Promise<Blob>((resolve,reject)=>canvas.toBlob(
     blob=>blob?resolve(blob):reject(new Error()),'image/jpeg',.91))
 }finally{image.close()}
}

export function SubjectProfile({id,name,t}){
 const [revision,update]=React.useState({cover:0,banner:0})
 const [busy,saving]=React.useState(false),[message,report]=React.useState('')
 const url=kind=>'/api/cover?id='+id+'&kind='+kind
 async function upload(kind,file){
   if(!file)return
   saving(true)
   report(t('Salvataggio…','Saving…'))
   try{
     const body=await jpeg(file,kind==='cover'?1200:2560)
     const result=await fetch(url(kind),{method:'POST',headers:{'X-Vault':'1','Content-Type':'image/jpeg'},body})
     if(result.status===404)return report(t('Verifica che il disco e la cartella del soggetto siano disponibili.','Check that the drive and subject folder are available.'))
     if(!result.ok)throw Error()
     update(prev=>({...prev,[kind]:prev[kind]+1}))
     report(kind+'.jpg '+t('salvato nella cartella del soggetto','saved in the subject folder'))
   }catch(e){
     report(e.message==='canvas'?t('Consenti l’estrazione canvas nel browser oppure scegli un JPEG più piccolo.','Allow canvas extraction or choose a smaller JPEG.'):t('Salvataggio non riuscito. Verifica il formato, i permessi e lo spazio su disco.','Could not save. Check the image format, permissions and disk space.'))
   }finally{saving(false)}
 }
 function photo(kind){
   const src=url(kind)+'&v='+revision[kind]
   return <img key={src} src={src} alt="" onError={e=>e.currentTarget.hidden=true}/>
 }
 return <section className="subject-profile">
   {photo('banner')}
   <div className="subject-portrait">{photo('cover')}<span>{Array.from(name)[0]}</span></div>
   <div className="subject-info">
     <h2>{name}</h2>
     <div className="shot-row">
       {['cover','banner'].map(kind=><label key={kind}>
         {kind==='cover'?t('Carica foto','Upload photo'):t('Carica banner','Upload banner')}
         <input type="file" disabled={busy} accept="image/jpeg,image/png,image/webp,image/avif"
           onChange={e=>{const file=e.target.files[0];e.target.value='';upload(kind,file)}}/>
       </label>)}
       <small role="status">{message}</small>
     </div>
   </div>
 </section>
}
