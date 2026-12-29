import {test} from 'node:test'
import assert from 'node:assert/strict'
import {sequenceTimes} from './sequence.ts'

test('sequence starts at the playhead, preserving fractions and stopping before the end',()=>{
 assert.deepEqual(sequenceTimes(2.375,60,10,3),[2.375,12.375,22.375])
 assert.deepEqual(sequenceTimes(1.25,2,.25,12),[1.25,1.5,1.75])
 assert.deepEqual(sequenceTimes(0,5,10,12),[0])
})
test('invalid sequences are rejected before extraction',()=>{
 for(const args of [[0,5,0,3],[0,5,1,121],[0,5,1,1.5],[5,5,1,2],[0,Infinity,1,2]])
   assert.deepEqual(sequenceTimes(...args),[])
})
