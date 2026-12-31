import {useCallback, useEffect, useRef} from 'react';
import type React from 'react';

export function usePanelFocus<T extends HTMLElement=HTMLElement>(open:boolean,close:()=>void,locked=false){
  const panel=useRef<T|null>(null);
  const state=useRef({close,locked});
  useEffect(()=>{state.current={close,locked};});
  useEffect(()=>{
    if(!open)return;
    const previous=document.activeElement;
    const controls=()=>Array.from(panel.current?.querySelectorAll<HTMLElement>('summary,button,input,textarea,a[href],[tabindex]')||[])
      .filter(el=>el.tabIndex>=0&&!el.matches(':disabled')&&el.getClientRects().length);
    const frame=requestAnimationFrame(()=>{
      if(!panel.current?.contains(document.activeElement))controls()[0]?.focus({preventScroll:true});
    });
    function key(event:KeyboardEvent){
      if(document.querySelector('dialog[open]'))return;
      if(document.querySelector('.local-web-hub-dialog[open]')&&!panel.current?.classList.contains('local-web-hub-dialog'))return;
      if(panel.current?.querySelector('.custom-select-menu'))return;
      if(event.key==='Escape'){
        if(state.current.locked)return;
        event.stopPropagation();
        state.current.close();
      }
      if(event.key==='Tab'){
        const items=controls();
        if(!items.length)return;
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

export function useBackdropDismiss(close: () => void, locked = false) {
  const startedOnBackdrop = useRef(false);
  const onPointerDown = useCallback((event: React.PointerEvent<HTMLElement>) => {
    startedOnBackdrop.current = event.target === event.currentTarget;
  }, []);
  const onClick = useCallback((event: React.MouseEvent<HTMLElement>) => {
    const valid = startedOnBackdrop.current;
    startedOnBackdrop.current = false;
    if (valid && event.target === event.currentTarget && !locked) {
      close();
    }
  }, [close, locked]);
  return { onPointerDown, onClick };
}

function isOutsideNativeDialogBounds(dialog: HTMLDialogElement, clientX: number, clientY: number) {
  const rect = dialog.getBoundingClientRect();
  return clientX < rect.left || clientX > rect.right || clientY < rect.top || clientY > rect.bottom;
}

export function useNativeDialogBackdropDismiss(close: () => void, locked = false) {
  const startedOutside = useRef(false);
  const onPointerDown = useCallback((event: React.PointerEvent<HTMLDialogElement>) => {
    startedOutside.current =
      event.target === event.currentTarget &&
      isOutsideNativeDialogBounds(event.currentTarget, event.clientX, event.clientY);
  }, []);
  const onClick = useCallback((event: React.MouseEvent<HTMLDialogElement>) => {
    const valid = startedOutside.current;
    startedOutside.current = false;
    if (
      valid &&
      event.detail > 0 &&
      event.target === event.currentTarget &&
      isOutsideNativeDialogBounds(event.currentTarget, event.clientX, event.clientY) &&
      !locked
    ) {
      close();
    }
  }, [close, locked]);
  return { onPointerDown, onClick };
}
