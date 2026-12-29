import {test} from 'node:test'
import assert from 'node:assert/strict'
import {photos,localSelection,isPhoto,poseMedia} from './localMedia.ts'
import {loadPose} from './frames.ts'

test('folder scope ignores non-images and optionally includes all descendants',()=>{
 const files=['root/a.JPG','root/b.txt','root/sub/b.png','root/sub/deep/c.webp'].map(webkitRelativePath=>({
   webkitRelativePath,name:webkitRelativePath.split('/').pop(),type:''
 }))
 assert.deepEqual(photos(files,false),[files[0]])
 assert.deepEqual(photos(files,true),[files[0],files[2],files[3]])
})

test('photo deck cycles without repeats, keeps stable IDs and releases URLs',async()=>{
 const files=['a','b','c'].map(name=>new File(['test'],name,{type:'image/png'}))
 const selection=localSelection(files,true,'test')
 let previous=''
 const ids=[]
 for(let i=0;i<6;i++){
   const {id}=selection.choices(previous).next().value
   assert.ok(isPhoto(id))
   assert.notEqual(id,previous)
   ids.push(id)
   previous=id
 }
 assert.equal(new Set(ids.slice(0,3)).size,3)
 assert.deepEqual(new Set(ids.slice(0,3)),new Set(ids.slice(3)))
 assert.equal(await (await fetch(ids[0])).text(),'test')
 selection.close()
 await assert.rejects(fetch(ids[0]))
})

test('photo loading skips corrupt images and exposes the decoded source for drawing',async t=>{
 const old=globalThis.Image
 t.after(()=>{globalThis.Image=old})
 globalThis.Image=class{
   naturalWidth=800
   naturalHeight=600
   async decode(){if(this.src.includes('broken'))throw Error()}
 }
 const slot={}
 const source=await loadPose(slot,[{id:'blob:broken#photo'},{id:'blob:valid#photo'}],new AbortController().signal)
 assert.equal(slot.poster,source.id)
 assert.equal(poseMedia(slot).width,800)
 assert.equal(poseMedia(slot).frame.src,'blob:valid#photo')
})

test('external video uses the local object URL for seeking',async()=>{
 const selection=localSelection([new File(['test'],'a.webm')],false,'video')
 const video=Object.assign(new EventTarget(),{duration:10,videoWidth:100,readyState:2,getAttribute(){return null}})
 Object.defineProperty(video,'src',{set(url){this.url=url;queueMicrotask(()=>this.dispatchEvent(new Event('loadedmetadata')))}})
 Object.defineProperty(video,'currentTime',{set(time){this.time=time;queueMicrotask(()=>this.dispatchEvent(new Event('seeked')))}})
 const source=await loadPose(video,selection.choices(''),new AbortController().signal,5)
 assert.equal(video.url,source.id)
 assert.equal(video.time,5)
 selection.close()
})
