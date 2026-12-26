'use client';
import {useEffect, useState} from 'react';
import {version, vezquillBuild} from '../../package.json';

const key = 'vezquill-compile-alerts';
const build = version + '-' + vezquillBuild;

export function StoppedTab() {
  const [remaining,setRemaining] = useState(5);
  useEffect(()=>{
    const end = Date.now()+5000;
    const timer = window.setInterval(()=>{
      const left=Math.max(0,Math.ceil((end-Date.now())/1000));
      setRemaining(left);
      if(!left){
        window.clearInterval(timer);
        if(window.self===window.top)window.close();
      }
    },250);
    return ()=>window.clearInterval(timer);
  },[]);
  return <p>{remaining?'This tab will try to close in '+remaining+' seconds.':'Your browser kept this tab open. You can close it now.'} Reopen Vezquill from its shortcut.</p>;
}

export function notifyCompile(message:string) {
  if (!document.hidden && document.hasFocus()) return;
  try {
    if (localStorage.getItem(key)!=='on' || Notification.permission!=='granted') return;
    const alert = new Notification('Vezquill', {body:message, icon:'/favicon.svg'});
    alert.onclick = () => { window.focus(); alert.close(); };
    window.addEventListener('focus', () => alert.close(), {once:true});
  } catch { /* Desktop alerts are optional. */ }
}

export function CompileAlerts({intro=false}:{intro?:boolean}) {
  const [visible,show] = useState(!intro);
  const [status,setStatus] = useState('');
  useEffect(()=>{
    const start=window.setTimeout(()=>{
      if (!('Notification' in window)) return setStatus('Unavailable');
      try {
        const enabled=Notification.permission==='granted' && localStorage.getItem(key)==='on';
        setStatus(enabled?'Enabled':Notification.permission==='denied'?'Blocked':'Off');
        if (intro && !enabled && localStorage.getItem(key+'-seen')!==build) {
          localStorage.setItem(key+'-seen',build);
          show(true);
        }
      } catch { setStatus('Unavailable'); }
    },0);
    const end=intro?window.setTimeout(()=>show(false),5000):undefined;
    return ()=>{window.clearTimeout(start);window.clearTimeout(end);};
  },[intro]);
  async function toggle(){
    try {
      const permission=Notification.permission==='default'?await Notification.requestPermission():Notification.permission;
      const enable=permission==='granted' && status!=='Enabled';
      localStorage.setItem(key,enable?'on':'off');
      setStatus(enable?'Enabled':permission==='denied'?'Blocked':'Off');
    } catch { setStatus('Unavailable'); }
  }
  if(!visible || !status)return null;
  return <aside className={intro?'compile-intro':'control-row'} aria-label="Compilation notifications">
    <span>Get alerts when a background compile finishes, fails or needs input.</span>
    {status==='Blocked'?<span>Notifications are blocked in browser settings.</span>:status==='Unavailable'?<span>Notifications unavailable.</span>:
      <button className="btn-secondary" onClick={toggle}>{status==='Enabled'?'Disable notifications':'Enable notifications'}</button>}
  </aside>;
}
