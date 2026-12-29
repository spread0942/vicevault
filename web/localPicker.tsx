import {Modal,Shots} from './shots'
import {localSelection,photos} from './localMedia'

export function LocalPicker({pick,t,source}){
 const [watch,view]=React.useState(null)
 const [pending,ask]=React.useState(null)
 const [error,fail]=React.useState('')
 const video=React.useRef(null),images=React.useRef(null),folder=React.useRef(null)
 function read(input,kind){
   const files=Array.from(input.files) as File[]
   input.value=''
   if(!files.length)return
   fail('')
   if(kind==='video')return pick(localSelection(files,false,files[0].name))
   const all=photos(files,true)
   const top=kind==='folder'?photos(files,false):all
   if(!all.length)return fail(t('Nessuna immagine trovata nella selezione.','No images found in selection.'))
   if(kind==='folder')ask({top,all,name:files[0].webkitRelativePath.split('/')[0]})
   else choose(all)
 }
 function choose(files){
   const prefix=pending?pending.name+' · ':''
   ask(null)
   pick(localSelection(files,true,prefix+files.length+t(' immagini',' images')))
 }
 return <fieldset className="local-picker">
   <legend>{t('Dal dispositivo','From device')}</legend>
   <div className="shot-row">
     <button onClick={()=>video.current.click()}>{t('Video locale','Local video')}</button>
     <button onClick={()=>images.current.click()}>{t('Immagini','Images')}</button>
     <button onClick={()=>folder.current.click()}>{t('Cartella di immagini','Image folder')}</button>
   </div>
   <input hidden ref={video} type="file" accept="video/*" onChange={e=>read(e.target,'video')}/>
   <input hidden ref={images} type="file" accept="image/*" multiple onChange={e=>read(e.target,'images')}/>
   <input hidden ref={folder} type="file" webkitdirectory="" multiple onChange={e=>read(e.target,'folder')}/>
   <small>{t('I file restano sul dispositivo e non vengono aggiunti al catalogo.','Files stay on your device and are never added to the catalog.')}</small>
   {source?.video&&<button className="hot" onClick={()=>view({id:source.video(),name:source.name,time:0})}>
     ▣ {t('Scatti in sequenza','Sequence capture')}
   </button>}
   {watch&&<Modal label={watch.name} close={()=>view(null)}>
     <div className="shot-row"><h3>{watch.name}</h3>
       <button onClick={()=>view(null)}>← {t('Disegnatore','Drawing mode')}</button>
     </div>
     <LocalPlayer {...{watch,t}} direct/>
   </Modal>}
   {pending&&<Modal label={pending.name} close={()=>ask(null)}>
     <h3>{pending.name}</h3>
     <p>{t('Includere anche le immagini nelle sottocartelle?','Include images in subfolders?')}</p>
     <div className="shot-row">
       <button disabled={!pending.top.length} onClick={()=>choose(pending.top)}>{t('Solo questa cartella','This folder only')} · {pending.top.length}</button>
       <button onClick={()=>choose(pending.all)}>{t('Includi sottocartelle','Include subfolders')} · {pending.all.length}</button>
       <button onClick={()=>ask(null)}>{t('Annulla','Cancel')}</button>
     </div>
   </Modal>}
   {error&&<div role="alert">{error}</div>}
 </fieldset>
}

export function LocalPlayer({watch,t,direct=false}){
 const player=React.useRef(null),burstButton=React.useRef(null)
 const [duration,setDuration]=React.useState(0),[shots,open]=React.useState(direct)
 const [failed,fail]=React.useState(false)
 return <>
   <video ref={player} className="local-play" controls autoPlay={!direct} playsInline onError={()=>fail(true)} src={watch.id}
     onLoadedMetadata={e=>{
       e.currentTarget.currentTime=watch.time
       setDuration(e.currentTarget.duration)
     }}/>
   {failed?<p role="alert">{t('Video non riproducibile nel browser.','This browser cannot play the video.')}</p>:
    shots?<Shots sequence {...{player,burstButton,duration,t}} src={watch.id} initialBurst={undefined} close={()=>open(false)}/>:
     <button disabled={!duration} onClick={()=>{player.current.pause();open(true)}}>▣ {t('Modalità Scatti','Frame capture')}</button>}
 </>
}
