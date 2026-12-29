import {schoolPreview,approvedPoses} from './schoolPreview.ts'
import {poseAudio,warningFor} from './cues.ts'
import {moveView,zoomControls} from './zoom.ts'
import {gridPath} from './grid.ts'
import {analyzePose,paintPose} from './silhouette.ts'
import {trackPlayback} from './history.ts'
import {wallLoader,qualitySample,smoothPlayback} from './wallPlayback.ts'
import {roulette,randomStart} from './roulette.ts'
import {firstStage,followingStage,school} from './practice.ts'
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {burstTimes,rankBurst,reviewPose,exploreFrames,poseQueue,loadPose,candidates,detail,seekShot,archive,checkExport,striped,plan,seconds,waitVideo,snapshot} from './frames.ts'

test('timestamps and bounded schedules',()=>{
 assert.equal(seconds('1:02:03'),3723)
 assert.equal(seconds('12:04'),724)
 for(const x of ['','01:60','1::2','-1','1.5','2:3:4:5'])assert(Number.isNaN(seconds(x)))
 assert.deepEqual(plan('manual',90,'','',0,0,'0, 0:30, 01:29'),[0,30,89])
 assert.deepEqual(plan('manual',90,'','',0,0,'90'),[])
 assert.deepEqual(plan('interval',100,'10','',0,30,''),[10,40,70])
 assert.deepEqual(plan('interval',100,'10','01:10',0,30,''),[10,40])
 assert.deepEqual(plan('interval',121,'0','',0,1,''),[])
 for(const count of [12,24,48,96,7,120]){
   const shots=plan('random',100,'00:03','1:20',count,0,'')
   assert.equal(shots.length,count)
   assert(shots.every((x,i)=>x>=3&&x<80&&(!i||shots[i-1]<x)))
 }
 for(const count of [0,121,1.1])assert.deepEqual(plan('random',100,'0','',count,0,''),[])
 assert.deepEqual(plan('random',100,'80','70',12,0,''),[])
})

test('seek completion, cancellation and errors',async()=>{
 const v=new EventTarget(),c=new AbortController()
 const loaded=waitVideo(v,'seeked',c.signal)
 v.dispatchEvent(new Event('seeked'))
 await loaded
 const error=waitVideo(v,'seeked',c.signal)
 v.dispatchEvent(new Event('error'))
 await assert.rejects(error)
 const stopped=waitVideo(v,'seeked',c.signal)
 c.abort()
 await assert.rejects(stopped)
 await assert.rejects(waitVideo(v,'seeked',c.signal))
})

test('ZIP directory and CRC for selected files',async()=>{
 const files=['1.jpg','2.jpg'].map(name=>({name,blob:new Blob(['123456789'])}))
 const data=new DataView(await (await archive(files,new AbortController().signal)).arrayBuffer())
 assert.equal(data.getUint32(14,true),0xcbf43926)
 assert.equal(data.getUint16(data.byteLength-12,true),2)
 const offset=data.getUint32(data.byteLength-6,true)
 assert.equal(data.getUint32(offset,true),0x02014b50)
 assert.equal(data.getUint32(offset+51+42,true),44)
})
test('capture preserves aspect ratio and does not seek the player',async()=>{
 const video={currentTime:42,videoWidth:2160,videoHeight:3840}
 globalThis.Image=class{async decode(){}}
 let drawn
 globalThis.document={createElement:()=>({
   getContext(){return {canvas:this,getImageData(){return {data:new Uint8ClampedArray(96*48*4)}},drawImage:(...args)=>{if(!drawn)drawn=args}}},
   toBlob:(done,type)=>done(new Blob(['frame'],{type}))
 })}
 try{
   assert.equal((await snapshot(video)).type,'image/jpeg')
   assert.deepEqual(drawn,[video,0,0,2160,3840])
   assert.equal(video.currentTime,42)
 }finally{delete globalThis.Image;delete globalThis.document}
})
test('export test detects corrupted color channels',async()=>{
 const data=new Uint8ClampedArray(128*64*4)
 for(let i=0;i<4;i++){
   for(let c=0;c<3;c++)data[4*(128*32+32*i+16)+c]=i===c||i===3?252:2
 }
 globalThis.Image=class{async decode(){}}
 globalThis.document={createElement:()=>({
   getContext(){return {canvas:this,drawImage(){},fillRect(){},getImageData(){return {data}}}},
   toBlob(done){done(new Blob(['test']))}
 })}
 try{
   assert.equal(await checkExport(),true)
   data.fill(128)
   assert.equal(await checkExport(),false)
 }finally{delete globalThis.Image;delete globalThis.document}
})
test('vertical bands are flagged but horizontal bands and flat frames pass',()=>{
 const pixels=new Uint8ClampedArray(96*48*4)
 assert.equal(striped(pixels,96,48),false)
 for(let i=0;i<96*48;i++)pixels[4*i]=i%2*200
 assert.equal(striped(pixels,96,48),true)
 for(let i=0;i<96*48;i++)pixels[4*i]=Math.floor(i/96)%2*200
 assert.equal(striped(pixels,96,48),false)
})
test('sharpest frame stays in the requested segment and exact seeks stay exact',async()=>{
 const crisp=new Uint8ClampedArray(32*32*4),soft=crisp.slice()
 for(let i=0;i<32*32;i++){
   crisp.fill(i%32<16?0:255,i*4,i*4+3)
   soft.fill((i%32-8)*16,i*4,i*4+3)
 }
 assert(detail(crisp,32,32)>detail(soft,32,32))
 assert.deepEqual(candidates(1,1,1.1),[1])
 const video=new EventTarget()
 let time=0
 Object.assign(video,{videoWidth:32,videoHeight:32,readyState:4})
 Object.defineProperty(video,'currentTime',{get:()=>time,set:t=>{
   time=t
   queueMicrotask(()=>video.dispatchEvent(new Event('seeked')))
 }})
 globalThis.document={createElement:()=>({getContext:()=>({drawImage(){},getImageData(){return {data:time===1.85?crisp:soft}}})})}
 try{
   const signal=new AbortController().signal
   assert.equal(await seekShot(video,candidates(2,1,3),signal),1.85)
   assert.equal(video.currentTime,1.85)
   assert.equal(await seekShot(video,[2],signal),2)
 }finally{delete globalThis.document}
})
test('drawing mode seeks a muted still, skips errors and supports a locked source',async()=>{
 const v=new EventTarget()
 const loads=[],seeks=[]
 Object.assign(v,{getAttribute:()=>loads.at(-1),duration:120,videoWidth:1080,readyState:2})
 Object.defineProperty(v,'src',{set:url=>{
   loads.push(url)
   queueMicrotask(()=>v.dispatchEvent(new Event(url.endsWith('=1')?'error':'loadedmetadata')))
 }})
 Object.defineProperty(v,'currentTime',{set:value=>{
   seeks.push(value)
   queueMicrotask(()=>v.dispatchEvent(new Event('seeked')))
 }})
 const fixed={id:'2'},controller=new AbortController()
 assert.equal(await loadPose(v,[{id:'1'},fixed],controller.signal),fixed)
 assert.equal(await loadPose(v,[fixed],controller.signal),fixed)
 assert.deepEqual(loads,['/api/source?id=1','/api/source?id=2'])
 assert.equal(seeks.length,2)
 assert(seeks.every(t=>t>=0&&t<120))
 await assert.rejects(loadPose(v,[],controller.signal))
 controller.abort()
 await assert.rejects(loadPose(v,[fixed],controller.signal))
 assert.equal(loads.length,2)
})

test('pose queue preloads one frame, swaps synchronously and never seeks the visible video',async()=>{
 const videos=[0,1].map(()=>new class extends EventTarget{
   duration=30;videoWidth=100;readyState=2;loads=0
   getAttribute(){return this.url}
   set src(url){this.url=url;this.loads++;queueMicrotask(()=>this.dispatchEvent(new Event('loadedmetadata')))}
   set currentTime(t){this.time=t;queueMicrotask(()=>this.dispatchEvent(new Event('seeked')))}
   removeAttribute(){this.url=null}
   load(){}
 })
 const visible=[],requests=[],states=[]
 const q=poseQueue(videos,id=>{requests.push(id);return [{id:'5'}]},slot=>visible.push(slot),s=>states.push(s))
 q.next()
 await new Promise(setImmediate)
 assert.deepEqual(visible,[0])
 assert.deepEqual(requests,['','5'])
 assert(videos[1].time>=0)
 const nextTime=videos[1].time
 q.next()
 assert.deepEqual(visible,[0,1])
 await new Promise(setImmediate)
 assert.equal(videos[1].time,nextTime)
 assert.equal(videos[0].loads,1)
 assert.deepEqual(states,['loading'])
 q.close()
 assert(videos.every(v=>v.url===null))
})
test('skipping and closing cancel delayed pose requests',async()=>{
 const resolvers=[]
 const v={removeAttribute(){},load(){}}
 const states=[]
 const q=poseQueue([v,v],()=>new Promise(resolve=>resolvers.push(resolve)),()=>assert.fail(),s=>states.push(s))
 q.next();q.next();q.close()
 resolvers.forEach(resolve=>resolve([]))
 await new Promise(setImmediate)
 assert.deepEqual(states,['loading','loading'])
})

test('Explore rotates playable clips, preserves seek time and stops on abort',async()=>{
 const video=new EventTarget(),controller=new AbortController()
 let url,time=0,failed=0
 Object.assign(video,{getAttribute:()=>url,duration:20,videoWidth:320,readyState:2})
 Object.defineProperty(video,'src',{set:value=>{
   url=value
   const broken=value.endsWith('=1')
   if(broken)failed++
   queueMicrotask(()=>video.dispatchEvent(new Event(broken?'error':'loadedmetadata')))
 }})
 Object.defineProperty(video,'currentTime',{get:()=>time,set:value=>{
   time=value
   queueMicrotask(()=>video.dispatchEvent(new Event('seeked')))
 }})
 const sources=[1,2,3].map(id=>({id}))
 const ids=[]
 for await(const frame of exploreFrames(video,sources,controller.signal)){
   ids.push(frame.source.id)
   assert.equal(frame.time,time)
   assert(time>=0&&time<20)
 }
 assert.deepEqual(ids,[2,3,2,3,2,3,2,3])
 assert.equal(failed,1)
 const batch=exploreFrames(video,sources,controller.signal)
 await batch.next()
 controller.abort()
 await assert.rejects(batch.next(),{name:'AbortError'})
})

test('saved moments seek to the requested point, including zero',async()=>{
 const video=new EventTarget(),source={id:'4'}
 const signal=new AbortController().signal
 Object.assign(video,{duration:60,videoWidth:640,readyState:2,getAttribute:()=>'/api/source?id=4'})
 let time=20
 Object.defineProperty(video,'currentTime',{get:()=>time,set:value=>{
   time=value
   queueMicrotask(()=>video.dispatchEvent(new Event('seeked')))
 }})
 for(const at of [0,12.345,12.345]){
   assert.equal(await loadPose(video,[source],signal,at),source)
   assert.equal(time,at)
 }
 await assert.rejects(loadPose(video,[source],signal,61))
})

test('history cancels stale seeks, restores the exact pose and releases the video',async()=>{
 const video=new EventTarget(),states=[]
 let url=null,time=0
 Object.assign(video,{duration:60,videoWidth:640,readyState:2,getAttribute:()=>url,
   removeAttribute:()=>{url=null},load:()=>{}})
 Object.defineProperty(video,'src',{set:value=>{
   url=value
   queueMicrotask(()=>video.dispatchEvent(new Event(value.endsWith('=3')?'error':'loadedmetadata')))
 }})
 Object.defineProperty(video,'currentTime',{get:()=>time,set:value=>{time=value}})
 const view=(id,time)=>reviewPose(video,{id,time},state=>states.push(state))
 const cancel=view('1',3)
 await new Promise(setImmediate)
 assert.equal(time,3)
 cancel()
 const release=view('2',9.875)
 await new Promise(setImmediate)
 assert.equal(url,'/api/source?id=2')
 assert.equal(time,9.875)
 video.dispatchEvent(new Event('seeked'))
 await new Promise(setImmediate)
 assert.deepEqual(states,['ready'])
 release()
 assert.equal(url,null)
 const finish=view('3',10)
 await new Promise(setImmediate)
 assert.deepEqual(states,['ready','error'])
 finish()
})

test('school lasts 35 minutes and stops preloading after pose 18',async()=>{
 const videos=[0,1].map(()=>new class extends EventTarget{
   duration=30;videoWidth=100;readyState=2
   getAttribute(){return '/api/source?id=5'}
   set currentTime(t){queueMicrotask(()=>this.dispatchEvent(new Event('seeked')))}
   removeAttribute(){}
   load(){}
 })
 const durations=[]
 let requests=0
 const queue=poseQueue(videos,()=>{requests++;return [{id:'5'}]},()=>{
   const index=durations.length
   const step=firstStage('school',index,99)
   durations.push(step.duration)
   assert.deepEqual(followingStage('school',index,step.kind),index===17?{kind:'done',duration:0}:null)
 },()=>{},school.length)
 for(let i=0;i<19;i++){
   queue.next()
   await new Promise(setImmediate)
 }
 assert.deepEqual(durations,[30,30,30,30,30,30,30,30,30,30,120,120,120,120,120,300,300,600])
 assert.equal(durations.reduce((a,b)=>a+b),35*60)
 assert.equal(requests,18)
 queue.close()
})

test('memory keeps the same frame through recall and untimed comparison',()=>{
 for(const index of [0,1,18]){
   const observe=firstStage('memory',index,999)
   assert.deepEqual(observe,{kind:'observe',duration:15})
   const recall=followingStage('memory',index,observe.kind)
   assert.deepEqual(recall,{kind:'recall',duration:60})
   const compare=followingStage('memory',index,recall.kind)
   assert.deepEqual(compare,{kind:'compare',duration:0})
   assert.equal(followingStage('memory',index,compare.kind),null)
   assert.deepEqual(firstStage('free',index,42),{kind:'draw',duration:42})
   assert.equal(followingStage('free',index,'draw'),null)
 }
})

class RouletteVideo extends EventTarget{
 duration=180;videoWidth=100;readyState=2;time=0;plays=0;paused=true
 fire(event){this.dispatchEvent(new Event(event))}
 getAttribute(){return this.url}
 set src(url){this.url=url;queueMicrotask(()=>this.fire(url.endsWith('=bad')?'error':'loadedmetadata'))}
 set currentTime(t){
   this.time=t
   this.fire('seeking')
   this.fire('timeupdate')
   queueMicrotask(()=>this.fire('seeked'))
 }
 get currentTime(){return this.time}
 advance(seconds){if(!this.paused)this.time+=seconds;this.fire('timeupdate')}
 async play(){this.paused=false;this.plays++}
 pause(){this.paused=true}
 removeAttribute(){this.url=null}
 load(){}
}

test('Roulette counts playback, ignores seeks and pauses, and holds without restarting',async()=>{
 const v=new RouletteVideo(),requests=[]
 let state
 const session=roulette(v,id=>{
   requests.push(id)
   return [{id:'bad'},{id:String(requests.length)}]
 },15,s=>state=s)
 await session.next()
 assert.equal(v.plays,1)
 assert.equal(state.clip.id,'1')
 assert(v.time>=0&&v.time<=165)
 v.currentTime=12.1275
 await new Promise(setImmediate)
 v.advance(4)
 v.pause()
 v.advance(20)
 assert.equal(state.left,11)
 v.currentTime=120
 await new Promise(setImmediate)
 assert.equal(state.left,11)
 await v.play()
 session.toggle()
 v.advance(20)
 v.fire('ended')
 assert.equal(requests.length,1)
 assert.equal(v.plays,2)
 assert(state.held)
 session.toggle()
 session.resize(30)
 v.advance(29)
 assert.equal(state.left,1)
 v.advance(1.1)
 await new Promise(setImmediate)
 assert.deepEqual(requests,['','1'])
 assert.equal(v.plays,3)
 session.resize(60)
 assert.equal(state.left,60)
 v.fire('ended')
 await new Promise(setImmediate)
 assert.equal(state.clip.id,'3')
 session.close()
 v.fire('ended')
 assert.equal(v.url,null)
 assert.equal(requests.length,3)
 assert(randomStart(8,15)<=4)
})

test('Roulette handles empty selections, broken media and closing mid-request',async()=>{
 const v=new RouletteVideo(),states=[]
 let choices=[]
 const session=roulette(v,()=>choices,30,s=>states.push(s.status))
 await session.next()
 choices=[{id:'bad'}]
 await session.next()
 let resolve
 choices=new Promise(done=>resolve=done)
 const pending=session.next()
 session.close()
 resolve([{id:'1'}])
 await pending
 assert.deepEqual(states,['loading','empty','loading','failed','loading'])
 assert.equal(v.plays,0)
})

test('Video Wall limits parallel loads, tries alternatives and cancels queued tiles',async()=>{
 const videos=Array.from({length:5},()=>new RouletteVideo())
 const shown=[]
 const load=wallLoader(['bad','a','b','c','d'].map(id=>({id})))
 const releases=videos.map((v,i)=>load(v,i,clip=>{shown[i]=clip.id}))
 assert.equal(videos.filter(v=>v.url).length,2)
 releases[4]()
 await new Promise(setImmediate)
 assert.deepEqual(shown,['d','a','b','c'])
 assert.equal(videos[4].url,null)
 releases.slice(0,4).forEach(release=>release())
 assert(videos.every(v=>v.paused&&v.url===null))
})

test('Video Wall measures the whole grid and rejects dropped frames, stalls and slow UI',()=>{
 const videos=Array.from({length:4},()=>({
   readyState:4,paused:false,currentTime:1,total:100,dropped:5,
   getVideoPlaybackQuality(){return {totalVideoFrames:this.total,droppedVideoFrames:this.dropped}}
 }))
 const before=qualitySample(videos)
 for(const video of videos){video.total+=90;video.currentTime+=3}
 const ok=()=>smoothPlayback(before,qualitySample(videos),165,3000)
 assert(ok())
 assert(!smoothPlayback(before,qualitySample(videos),50,3000))
 videos[2].dropped+=10
 assert(!ok())
 videos[2].dropped-=10
 videos[2].total=100
 assert(!ok())
 videos[2].getVideoPlaybackQuality=undefined
 assert(ok())
 videos[2].paused=true
 assert(!ok())
 videos[2].paused=false
 videos[2].currentTime=1
 assert(!ok())
})

test('Photographer samples around the exact playhead and clips both boundaries',()=>{
 const times=burstTimes(12.345,30)
 assert.equal(times.length,11)
 assert.equal(times[5],12.345)
 assert.deepEqual(times.map(t=>Math.round(t*1000)),Array.from({length:11},(_,i)=>11845+i*100))
 assert.deepEqual(burstTimes(0,1),[0,.1,.2,.3,.4,.5])
 assert.deepEqual(burstTimes(.02,.05),[.02])
 const end=burstTimes(10,10)
 assert.equal(end.length,6)
 assert(end.every(time=>time>=0&&time<10))
 for(const args of [[-1,5],[6,5],[0,0],[NaN,30],[1,Infinity]])assert.deepEqual(burstTimes(...args),[])
})

test('Photographer ranks a burst by detail, breaking ties by proximity without reordering it',()=>{
 const batch=[4,9,7,9,4,12].map((score,time)=>({score,time}))
 const results=rankBurst(batch,3)
 assert.deepEqual(results.map(f=>f.time),[0,1,2,3,4,5])
 assert.deepEqual(results.map(f=>f.rank),[0,3,0,2,0,1])
 assert.deepEqual(results.filter(f=>f.selected).map(f=>f.time),[1,3,5])
 assert.equal(batch[0].rank,undefined)
 assert.deepEqual(rankBurst([],0),[])
 assert(rankBurst(batch.slice(0,2),1).every(f=>f.selected))
})

test('history ignores previews, flushes on pause and close, and records completion',()=>{
 globalThis.window=new EventTarget()
 try{
   const video=Object.assign(new EventTarget(),{paused:true,duration:20,currentTime:3.456})
   const saved=[]
   const close=trackPlayback(video,point=>saved.push(point))
   const fire=type=>video.dispatchEvent(new Event(type))
   fire('timeupdate')
   fire('pause')
   assert.equal(saved.length,0)
   fire('playing')
   fire('pause')
   video.currentTime=5
   fire('timeupdate')
   assert.deepEqual(saved,[{ms:3456,duration:20000}])
   fire('playing')
   video.ended=true
   fire('ended')
   assert.equal(saved.at(-1).ms,20000)
   video.ended=false
   fire('playing')
   close()
   fire('playing')
   fire('pause')
   assert.equal(saved.length,3)
   assert.equal(saved.at(-1).ms,5000)
 }finally{delete globalThis.window}
})

test('Silhouette estimates polarity for dark and light poses without altering the input',()=>{
 for(const background of [20,235]){
   const pixels=new Uint8ClampedArray(13*13*4)
   for(let y=0;y<13;y++)for(let x=0;x<13;x++){
     const i=(13*y+x)*4
     pixels.fill(x>=3&&x<10&&y>=3&&y<10?255-background:background,i,i+3)
     pixels[i+3]=255
   }
   const original=pixels.slice(),output=pixels.slice()
   const model=analyzePose(pixels,13,13)
   const center=(6*13+6)*4
   paintPose(model,0,false,output)
   assert.equal(output[0],255)
   assert.equal(output[center],0)
   assert(output.every(v=>v===0||v===255))
   paintPose(model,0,true,output)
   assert.equal(output[0],0)
   assert.equal(output[center],255)
   paintPose(model,255,false,output)
   assert.equal(output[0],output[center])
   paintPose(model,0,false,output)
   assert.equal(output[center],0)
   assert.deepEqual(pixels,original)
 }
})
test('Silhouette handles a flat frame and removes isolated specks',()=>{
 const pixels=new Uint8ClampedArray(9*9*4).fill(255)
 const output=pixels.slice()
 paintPose(analyzePose(pixels,9,9),0,false,output)
 assert(output.every(n=>n===255))
 pixels.fill(0,40*4,40*4+3)
 paintPose(analyzePose(pixels,9,9),0,false,output)
 assert(output.every(n=>n===255))
})

test('Drawing grid divides the original frame and leaves its edges clear',()=>{
 assert.equal(gridPath(1920,1080,'3'),'M640 0V1080 M0 360H1920 M1280 0V1080 M0 720H1920')
 assert.equal(gridPath(0,0,'4'),'')
 for(const n of [3,4,8]){
   const lines=gridPath(1080,1920,String(n)).split('M').slice(1)
   assert.equal(lines.length,2*(n-1))
   assert.equal(lines[0].trim(),(1080/n)+' 0V1920')
   assert.equal(lines[1].trim(),'0 '+(1920/n)+'H1080')
 }
})

test('Square grid keeps equal spacing and centered margins in both orientations',()=>{
 for(const [w,h] of [[1920,1080],[1080,1920],[1920,1920]]){
   const path=gridPath(w,h,'squares')
   const xs=Array.from(path.matchAll(/M(\d+) 0V/g),m=>Number(m[1]))
   const ys=Array.from(path.matchAll(/M0 (\d+)H/g),m=>Number(m[1]))
   for(const [lines,extent] of [[xs,w],[ys,h]]){
     assert(lines.includes(extent/2))
     assert.equal(lines[0],extent-lines.at(-1))
     assert(lines.every((pos,i)=>pos>0&&pos<extent&&(!i||pos-lines[i-1]===240)))
   }
 }
})

test('Pose zoom anchors the pointer, clamps portrait and landscape pans, and resets',()=>{
 const fit={x:0,y:0,scale:1},origin={x:0,y:0},cursor={x:75,y:-30}
 const enlarged=moveView(fit,2,cursor,cursor,800,400,2)
 assert.deepEqual(enlarged,{x:-75,y:30,scale:2})
 assert.deepEqual(moveView(enlarged,1,origin,origin,800,400,2),fit)
 const far={x:5000,y:-5000}
 const portrait=moveView(fit,2,origin,far,800,400,.5)
 assert.equal(Math.abs(portrait.x),0)
 assert.equal(portrait.y,-200)
 const wide=moveView(fit,12,origin,far,800,400,4)
 assert.deepEqual(wide,{scale:8,x:2800,y:-600})
 assert.equal(moveView(wide,3,origin,origin,0,0,4),wide)
})

test('Pose controls zoom, pinch, suppress clicks after dragging and release listeners',()=>{
 const button=Object.assign(new EventTarget(),{getBoundingClientRect:()=>({width:800,height:400,left:0,top:0}),setPointerCapture(){}})
 const layer={style:{}},video=Object.assign(new EventTarget(),{videoWidth:800,videoHeight:400})
 const fire=(name,x=400,id=1,props={})=>button.dispatchEvent(Object.assign(new Event(name,{cancelable:true}),{
   clientX:x,clientY:200,pointerId:id,button:0,detail:1,...props
 }))
 let scale=1,disconnected=false
 globalThis.ResizeObserver=class{observe(){} disconnect(){disconnected=true}}
 try{
   const controls=zoomControls(button,layer,video,n=>scale=n)
   assert(!fire('wheel',400,1,{deltaY:-100,deltaMode:0}))
   assert(scale>1)
   controls.reset()
   fire('pointerdown',350)
   fire('pointerdown',450,2)
   fire('pointermove',550,2)
   assert.equal(scale,2)
   assert.equal(layer.style.transform,'translate(50px,0px) scale(2)')
   fire('pointerup',550,2)
   fire('pointermove',380)
   fire('pointerup',380)
   assert.equal(layer.style.transform,'translate(80px,0px) scale(2)')
   assert(!fire('click'))
   assert(fire('click',400,1,{detail:0}))
   fire('pointerdown')
   fire('pointermove',402)
   fire('pointerup',402)
   assert(fire('click'))
   controls.close()
   assert(disconnected)
   assert.equal(layer.style.transform,'')
   assert(fire('wheel',400,1,{deltaY:120,deltaMode:0}))
 }finally{delete globalThis.ResizeObserver}
})

test('Drawing warning fires once per phase, even across a pause',()=>{
 const warn=warningFor(15)
 assert.deepEqual([15000,5010,4970,4970,4000,200,0].map(warn),[false,false,true,false,false,false,false])
 assert.equal(warningFor(60)(5000),true)
 assert.equal(warningFor(2)(1950),false)
 assert.equal(warningFor(30)(-10),false)
})

test('Drawing cues use different notes and respect mute and hidden tabs',()=>{
 const played=[]
 let closed=false
 globalThis.document={hidden:false}
 globalThis.AudioContext=class{
   state='running';currentTime=1
   async resume(){}
   async close(){closed=true}
   createGain(){return {connect(){},gain:{setValueAtTime(){},linearRampToValueAtTime(){},exponentialRampToValueAtTime(){}}}}
   createOscillator(){return {frequency:{},connect(){},start(at){played.push([this.frequency.value,at])},stop(){}}}
 }
 try{
   const audio=poseAudio(()=>assert.fail())
   audio.play(false)
   audio.enable()
   audio.play(false)
   audio.play(true)
   document.hidden=true
   audio.play(true)
   audio.stop()
   document.hidden=false
   audio.play(true)
   assert(closed)
   assert.deepEqual(played.map(([hz])=>hz),[440,660,880])
   assert(played[2][1]>played[1][1])
 }finally{delete globalThis.AudioContext;delete globalThis.document}
})

test('School preview replaces just one pose, keeps it on failure and replays all approved timestamps',async()=>{
 const decoder=new RouletteVideo()
 let slots,fail=false
 const requests=[]
 const preview=schoolPreview(decoder,id=>{
   requests.push(id)
   return fail?[]:[{id:'42',name:'Fixed source'}]
 },rows=>{slots=rows},async()=>new Blob(['preview']))
 assert.equal(approvedPoses(slots),null)
 await new Promise(setImmediate)
 const first=approvedPoses(slots)
 assert.equal(first.length,18)
 assert.equal(requests.length,18)
 preview.replace(7)
 assert.equal(approvedPoses(slots),null)
 await new Promise(setImmediate)
 const approved=approvedPoses(slots)
 assert.equal(requests[18],'42')
 assert(Math.abs(approved[7].time-first[7].time)>=1.999)
 assert.deepEqual(approved.filter((_,i)=>i!==7),first.filter((_,i)=>i!==7))
 fail=true
 preview.replace(7)
 await new Promise(setImmediate)
 assert(slots[7].failed)
 assert.deepEqual(approvedPoses(slots),approved)
 preview.close()
 assert.equal(decoder.url,null)
 assert(approved.every(p=>!('url' in p)))
 approved[0].time=0
 const videos=[new RouletteVideo(),new RouletteVideo()]
 const shown=[],states=[]
 const queue=poseQueue(videos,()=>assert.fail('unexpected random draw'),(slot,pose)=>{
   shown.push({id:pose.id,name:pose.name,time:videos[slot].currentTime})
 },s=>states.push(s),school.length,approved)
 for(let i=0;i<19;i++){queue.next();await new Promise(setImmediate)}
 assert.deepEqual(shown,approved)
 assert(!states.includes('error'))
 queue.close()
})

test('School preview retries missing poses and cancels outstanding requests on exit',async()=>{
 let slots,requests=0,resolve
 const decoder=new RouletteVideo()
 const preview=schoolPreview(decoder,()=>{
   requests++
   if(requests===1)return []
   if(requests===20)return new Promise(done=>resolve=done)
   return [{id:String(requests),name:'Synthetic'}]
 },rows=>{slots=rows},async()=>new Blob(['preview']))
 await new Promise(setImmediate)
 assert(slots[0].failed)
 assert.equal(approvedPoses(slots),null)
 preview.replace(0)
 await new Promise(setImmediate)
 assert.equal(approvedPoses(slots)[0].id,'19')
 preview.replace(1)
 const last=slots
 preview.close()
 resolve([{id:'20'}])
 await new Promise(setImmediate)
 assert.equal(slots,last)
 assert.equal(decoder.url,null)
})
