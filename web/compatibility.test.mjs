import test from 'node:test'
import assert from 'node:assert/strict'
import {probe,scanVideos} from './compatibility.ts'

test('first frame, audio only, errors, timeout and cleanup',async()=>{
 const controller=new AbortController()
 const video={videoWidth:100,videoHeight:100,removeAttribute(){delete this.src},load(){}}
 const check=()=>probe(video,{id:'5'},controller.signal,20)
 let result=check()
 assert.equal(video.src,'/api/source?id=5')
 video.onloadeddata()
 assert.equal(await result,'')
 assert.equal(video.src,undefined)
 video.videoWidth=0
 result=check()
 video.onloadeddata()
 assert.equal(await result,'noVideo')
 for(const [code,reason] of [[2,'read'],[3,'decode'],[4,'source']]){
   result=check()
   video.error={code}
   video.onerror()
   assert.equal(await result,reason)
 }
 assert.equal(await probe(video,{bytes:'0'},controller.signal),'empty')
 assert.equal(await check(),'timeout')
 result=check()
 controller.abort()
 assert.equal(await result,'cancelled')
 assert.equal(video.src,undefined)
})

test('catalog pagination and stop during check',async()=>{
 const items=Array.from({length:42},(_,id)=>({id}))
 const api=async(_,q)=>items.slice(q.page*36,q.page*36+37)
 for(const stop of [39,42]){
   const controller=new AbortController()
   const seen=[]
   await scanVideos(api,controller.signal,item=>{
     if(item.id===stop)controller.abort()
   },item=>seen.push(item))
   assert.deepEqual(seen,items.slice(0,stop))
 }
})
