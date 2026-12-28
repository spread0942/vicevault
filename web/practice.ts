export const school=[...Array(10).fill(30),...Array(5).fill(120),300,300,600]

export function firstStage(mode:string,index:number,seconds:number){
 if(mode==='memory')return {kind:'observe',duration:15}
 return {kind:'draw',duration:mode==='school'?school[index]:seconds}
}

// A null result requests the next frame from the queue.
export function followingStage(mode:string,index:number,kind:string){
 if(mode==='memory'){
   if(kind==='observe')return {kind:'recall',duration:60}
   if(kind==='recall')return {kind:'compare',duration:0}
 }
 if(mode==='school'&&index===school.length-1)return {kind:'done',duration:0}
 return null
}
