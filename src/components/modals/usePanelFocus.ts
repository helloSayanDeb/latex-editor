import {useEffect, useRef} from 'react';

export function usePanelFocus<T extends HTMLElement=HTMLElement>(open:boolean,close:()=>void,locked=false){
  const panel=useRef<T|null>(null);
  const state=useRef({close,locked});
  useEffect(()=>{state.current={close,locked};});
  useEffect(()=>{
    if(!open)return;
    const previous=document.activeElement;
    const controls=()=>Array.from(panel.current?.querySelectorAll<HTMLElement>('summary,button,input,textarea,a[href],[tabindex]')||[])
      .filter(el=>el.tabIndex>=0&&!el.matches(':disabled')&&el.getClientRects().length);
    const frame=requestAnimationFrame(()=>controls()[0]?.focus({preventScroll:true}));
    function key(event:KeyboardEvent){
      if(panel.current?.querySelector('.custom-select-menu'))return;
      if(event.key==='Escape'){
        event.stopPropagation();
        if(!state.current.locked)state.current.close();
      }
      if(event.key==='Tab'){
        const items=controls();
        if(!items.includes(document.activeElement as HTMLElement)||document.activeElement===(event.shiftKey?items[0]:items.at(-1))){
          event.preventDefault();
          (event.shiftKey?items.at(-1):items[0])?.focus();
        }
      }
    }
    document.addEventListener('keydown',key,true);
    return ()=>{
      cancelAnimationFrame(frame);
      document.removeEventListener('keydown',key,true);
      if(previous instanceof HTMLElement)previous.focus({preventScroll:true});
    };
  },[open]);
  return panel;
}
