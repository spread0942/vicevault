import {poseMedia} from './localMedia.ts'
type Point={x:number,y:number}
type View=Point & {scale:number}
const center={x:0,y:0}
const initial={...center,scale:1}
const clamp=(value:number,max:number)=>Math.max(-max,Math.min(max,value))

// Coordinates are relative to the center of the untransformed viewport.
// Clamp against the fitted image, excluding the margins introduced by contain.
export function moveView(view:View,scale:number,from:Point,to:Point,width:number,height:number,aspect:number){
 if(!width||!height||!(aspect>0))return view
 scale=Math.max(1,Math.min(8,scale))
 if(scale===1)return initial
 const ratio=scale/view.scale
 const maxX=Math.max(0,(Math.min(width,height*aspect)*scale-width)/2)
 const maxY=Math.max(0,(Math.min(height,width/aspect)*scale-height)/2)
 return {scale,x:clamp(to.x+(view.x-from.x)*ratio,maxX),y:clamp(to.y+(view.y-from.y)*ratio,maxY)}
}

export function zoomControls(button:HTMLButtonElement,layer:HTMLElement,video:HTMLVideoElement,display){
 let view=initial,dragged=false
 const points=new Map<number,Point>()
 function move(scale:number,from=center,to=from){
   const {width,height}=button.getBoundingClientRect()
   const media=poseMedia(video)
   const next=moveView(view,scale,from,to,width,height,media.width/media.height)
   layer.style.transform=next.scale===1?'':`translate(${next.x}px,${next.y}px) scale(${next.scale})`
   if(next.scale!==view.scale)display(next.scale)
   view=next
 }
 function point(e:MouseEvent){
   const rect=button.getBoundingClientRect()
   return {x:e.clientX-rect.left-rect.width/2,y:e.clientY-rect.top-rect.height/2}
 }
 function wheel(e:WheelEvent){
   if(!e.deltaY||e.ctrlKey||e.metaKey)return
   e.preventDefault()
   const delta=e.deltaMode===0?e.deltaY:e.deltaY*32
   move(view.scale*Math.exp(-clamp(delta,160)*.0025),point(e))
 }
 function down(e:PointerEvent){
   if(e.button!==0||points.size>=2)return
   dragged=points.size>0
   button.setPointerCapture(e.pointerId)
   points.set(e.pointerId,point(e))
 }
 function gesture(e:PointerEvent){
   const from=points.get(e.pointerId)
   if(!from)return
   const to=point(e)
   if(!dragged&&Math.hypot(to.x-from.x,to.y-from.y)<5)return
   dragged=true
   points.set(e.pointerId,to)
   if(points.size===1){move(view.scale,from,to);return}
   const [other]=Array.from(points.values()).filter(p=>p!==to)
   const distance=p=>Math.max(1,Math.hypot(p.x-other.x,p.y-other.y))
   const midpoint=p=>({x:(p.x+other.x)/2,y:(p.y+other.y)/2})
   move(view.scale*distance(to)/distance(from),midpoint(from),midpoint(to))
 }
 function up(e:PointerEvent){points.delete(e.pointerId)}
 function click(e:MouseEvent){
   if(dragged&&e.detail!==0){e.preventDefault();e.stopPropagation()}
 }
 const resize=()=>move(view.scale)
 const observer=new ResizeObserver(resize)
 observer.observe(button)
 video.addEventListener('resize',resize)
 button.addEventListener('wheel',wheel,{passive:false})
 button.addEventListener('pointerdown',down)
 button.addEventListener('pointermove',gesture)
 button.addEventListener('pointerup',up)
 button.addEventListener('pointercancel',up)
 button.addEventListener('lostpointercapture',up)
 button.addEventListener('click',click)
 function close(){
   observer.disconnect()
   video.removeEventListener('resize',resize)
   button.removeEventListener('wheel',wheel)
   button.removeEventListener('pointerdown',down)
   button.removeEventListener('pointermove',gesture)
   button.removeEventListener('pointerup',up)
   button.removeEventListener('pointercancel',up)
   button.removeEventListener('lostpointercapture',up)
   button.removeEventListener('click',click)
   layer.style.transform=''
 }
 return {step:factor=>move(view.scale*factor),reset:()=>move(1),close}
}
