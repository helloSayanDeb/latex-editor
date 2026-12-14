// Sample the same raster grid on each build. Keep only cell hashes, never another PDF.
export type PageSample={scale:number;hashes:Uint32Array};
const columns=12,rows=24;
export function markChanges(canvas:HTMLCanvasElement,host:HTMLElement,scale:number,previous?:PageSample):PageSample|null{
  const probe=document.createElement('canvas');
  probe.width=columns*16;probe.height=rows*16;
  const context=probe.getContext('2d');
  if(!context?.drawImage||!context.getImageData)return null;
  let pixels:Uint8ClampedArray;
  try{
    context.drawImage(canvas,0,0,probe.width,probe.height);
    pixels=context.getImageData(0,0,probe.width,probe.height).data;
  }catch{return null;} // Browser privacy settings can disable pixel reads.
  const hashes=new Uint32Array(columns*rows);
  for(let y=0;y<probe.height;y++)for(let x=0;x<probe.width;x++){
    const cell=(y>>4)*columns+(x>>4),i=(y*probe.width+x)*4;
    hashes[cell]=Math.imul(hashes[cell],31)+pixels[i]+pixels[i+1]*257+pixels[i+2]*65537;
  }
  host.querySelectorAll('.pdf-delta').forEach(node=>node.remove());
  if(previous&&Math.abs(previous.scale-scale)<.0001){
    hashes.forEach((value,i)=>{
      if(previous.hashes[i]===value)return;
      const box=document.createElement('span');
      box.className='pdf-delta';
      box.style.cssText='position:absolute;pointer-events:none;background:#ffb02055;left:'+(i%columns)*100/columns+'%;top:'+Math.floor(i/columns)*100/rows+'%;width:'+100/columns+'%;height:'+100/rows+'%';
      host.append(box);
    });
  }
  return {scale,hashes};
}
