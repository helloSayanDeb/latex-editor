'use client';

import { useId, useRef } from 'react';
import './drafting.css';

// Project a ruled sheet into an oblique view. The same coordinates drive
// the drawing, section lines and the detail seen inside the inspection lens.
const range = (n: number) => Array.from({length:n+1},(_,i)=>i/n);
function project(u:number,v:number){
  const x=50+u*610+v*176;
  const wave=Math.sin(u*Math.PI*2.15-1.5+v*1.95);
  const y=260+v*175-wave*(85+56*Math.cos(v*Math.PI))-u*75
    -110*Math.sin(Math.PI*u)*Math.sin(Math.PI*v);
  return [x,y].map(n=>n.toFixed(1)).join(' ');
}
const ribs=range(48).map(v=>'M'+range(94).map(u=>project(u,v)).join('L'));
const sections=range(40).map(u=>'M'+range(44).map(v=>project(u,v)).join('L'));
const guides=[0,.25,.5,.75,1].map(u=>'M'+project(u,0)+'V438l176 55V'+project(u,1).split(' ')[1]);

export function PaperStudy({ showLabels = true }: { showLabels?: boolean } = {}){
  const id=useId().replace(/[^a-zA-Z0-9_-]/g,'');
  const lens=useRef<SVGGElement>(null);
  const mask=useRef<SVGCircleElement>(null);
  function place(x:number,y:number){
    lens.current?.setAttribute('transform',`translate(${x} ${y})`);
    mask.current?.setAttribute('cx',String(x));
    mask.current?.setAttribute('cy',String(y));
  }
  return <svg className="draft-sheet" viewBox="0 0 890 540" fill="none" aria-hidden="true"
    onPointerMove={event=>{
      if(event.pointerType==='touch')return;
      const matrix=event.currentTarget.getScreenCTM();
      if(!matrix)return;
      const point=new DOMPoint(event.clientX,event.clientY).matrixTransform(matrix.inverse());
      place(Math.max(98,Math.min(792,point.x)),Math.max(98,Math.min(442,point.y)));
    }} onPointerLeave={()=>place(560,266)}>
    <defs>
      <clipPath id={id+'-lens'}><circle ref={mask} cx="560" cy="266" r="94"/></clipPath>
      <g id={id+'-surface'}>
        <path d={ribs.join('')} strokeWidth="1"/>
        <path d={sections.join('')} strokeWidth=".8" opacity=".56"/>
        <path d={ribs[0]+ribs[48]+sections[0]+sections[40]} strokeWidth="2"/>
      </g>
    </defs>
    <g stroke="currentColor" opacity=".42" strokeWidth=".85">
      <path d="M18 438H864M32 493H864M50 20V510M836 22V510M29 48H860"/>
      <path d={guides.join('')+'M24 315H866M24 180H866M355 15V514M660 15V514'} strokeDasharray="5 6"/>
      <path d={range(80).map((_,i)=>`M${50+i*9.8} 48v${i%10===0?15:5}`).join('')}/>
      <path d={range(20).map((_,i)=>`M50 ${58+i*19}h${i%5===0?12:5}`).join('')}/>
      <path d="M50 438l176 55H836l-176-55ZM43 55l14-14m772 14 14-14M43 445l14-14m772 69 14-14"/>
      <circle cx="355" cy="180" r="131" strokeDasharray="2 5"/>
    </g>
    <use href={'#'+id+'-surface'} stroke="currentColor" className="draft-ink"/>
    <g clipPath={'url(#'+id+'-lens)'}>
      <rect width="890" height="540" fill="var(--lens-fill,#352718)"/>
      <use href={'#'+id+'-surface'} stroke="var(--lens-line,#ffbf71)"/>
    </g>
    <g ref={lens} transform="translate(560 266)" stroke="var(--lens-line,#ffc77d)">
      <circle r="94"/><circle r="100" strokeDasharray="1 6"/>
      <path d="M-11 0H11M0-11V11M0-104v20M0 84v20M-104 0h20M84 0h20"/>
    </g>
    {showLabels && (
      <g fill="currentColor" fontSize="13" letterSpacing="2" fontFamily="monospace">
        <text x="50" y="32">FIG. 01   /   RULED SURFACE</text>
        <text x="836" y="32" textAnchor="end">u, v</text>
        <text x="50" y="520">O</text><text x="836" y="520" textAnchor="end">u = 1</text>
      </g>
    )}
  </svg>;
}
