// SVG uses the video's own coordinate system, including for portrait poses.
export function gridPath(width:number,height:number,layout:string){
 if(!(width>0&&height>0))return ''
 const lines=[]
 if(layout==='squares'){
   // Center the lattice so partial cells are symmetric at the short edges.
   const step=Math.max(width,height)/8
   for(let i=-3;i<=3;i++){
     const x=width/2+i*step,y=height/2+i*step
     if(x>0&&x<width)lines.push(`M${x} 0V${height}`)
     if(y>0&&y<height)lines.push(`M0 ${y}H${width}`)
   }
 }else{
   const n=Number(layout)
   if(![3,4,8].includes(n))return ''
   for(let i=1;i<n;i++){
     lines.push(`M${width*i/n} 0V${height}`,`M0 ${height*i/n}H${width}`)
   }
 }
 return lines.join(' ')
}
