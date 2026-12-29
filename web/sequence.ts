import {limit} from './frames.ts'

export function sequenceTimes(start:number,duration:number,step:number,count:number){
 if(!Number.isFinite(start)||start<0||!Number.isFinite(duration)||start>=duration||
   !Number.isFinite(step)||step<.01||!Number.isInteger(count)||count<1||count>limit)return []
 const times:number[]=[]
 for(let i=0;i<count;i++){
   const time=start+i*step
   if(time>=duration)break
   times.push(time)
 }
 return times
}
