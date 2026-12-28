// Otsu's threshold separates the two brightness classes of each pose.
export function analyzePose(pixels:Uint8ClampedArray,width:number,height:number){
 const gray=new Uint8Array(width*height)
 const hist=new Uint32Array(256)
 let sum=0
 for(let i=0;i<gray.length;i++){
   const j=i*4
   const value=(77*pixels[j]+150*pixels[j+1]+29*pixels[j+2])>>8
   gray[i]=value
   hist[value]++
   sum+=value
 }
 let count=0,partial=0,best=-1,threshold=128
 for(let i=0;i<255;i++){
   partial+=hist[i]*i
   count+=hist[i]
   const other=gray.length-count
   if(!count||!other)continue
   const a=partial/count,b=(sum-partial)/other
   const score=count*other*(a-b)**2
   if(score>best){
     best=score
     // Center the cutoff in a gap when the histogram has two distinct peaks.
     let next=i+1
     while(!hist[next])next++
     threshold=Math.floor((i+next)/2)
   }
 }
 // Prefer white for the background, estimated from the outer edges.
 let balance=0
 for(let x=0;x<width;x++){
   balance+=gray[x]<=threshold?1:-1
   balance+=gray[gray.length-width+x]<=threshold?1:-1
 }
 for(let y=1;y<height-1;y++){
   balance+=gray[y*width]<=threshold?1:-1
   balance+=gray[(y+1)*width-1]<=threshold?1:-1
 }
 return {gray,width,height,threshold,lightSubject:balance>0}
}

export function paintPose(model,offset:number,invert:boolean,pixels:Uint8ClampedArray){
 const {gray,width,height,threshold,lightSubject}=model
 const cutoff=Math.max(0,Math.min(254,threshold+offset))
 const reverse=lightSubject!==invert
 // Smooth tiny texture and compression artifacts with a 3 × 3 box filter.
 for(let y=0;y<height;y++){
   const row=y*width,above=Math.max(0,row-width),below=Math.min(gray.length-width,row+width)
   for(let x=0;x<width;x++){
     const l=Math.max(0,x-1),r=Math.min(width-1,x+1)
     const sum=gray[above+l]+gray[above+x]+gray[above+r]+
       gray[row+l]+gray[row+x]+gray[row+r]+gray[below+l]+gray[below+x]+gray[below+r]
     const value=(sum<=cutoff*9)!==reverse?0:255
     const j=(row+x)*4
     pixels[j]=pixels[j+1]=pixels[j+2]=value
     pixels[j+3]=255
   }
 }
}
