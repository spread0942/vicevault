import {test} from 'node:test'
import assert from 'node:assert/strict'
import {poseQueue,loadPose,candidates,detail,seekShot,archive,checkExport,striped,plan,seconds,waitVideo,snapshot} from './frames.ts'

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
