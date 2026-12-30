'use client';
import {useEffect, useRef, useState} from 'react';
import {Bell, BellOff, MousePointer2, SlidersHorizontal} from 'lucide-react';

const key = 'vezquill-compile-alerts';


function Countdown({left,total}:{left:number,total:number}){
 return <span className="vq-clock" style={{backgroundImage:'conic-gradient(var(--accent) '+(left/total*360)+'deg,#ffffff18 0)'}} aria-hidden><b>{String(left).padStart(2,'0')}</b></span>
}
export function StoppedTab({
  seconds = 5,
  afterText = 'Reopen Vezquill from its shortcut.',
}: {
  seconds?: number;
  afterText?: string;
} = {}) {
  const [remaining,setRemaining] = useState(seconds);
  useEffect(()=>{
    const end = Date.now()+seconds*1000;
    const timer = window.setInterval(()=>{
      const left=Math.max(0,Math.ceil((end-Date.now())/1000));
      setRemaining(left);
      if(!left){
        window.clearInterval(timer);
        if(window.self===window.top)window.close();
      }
    },250);
    return ()=>window.clearInterval(timer);
  },[seconds]);
  return (
    <p className="stopped-tab-countdown">
      <Countdown left={remaining} total={seconds}/> {remaining
        ? `This tab will try to close in ${remaining} ${remaining === 1 ? 'second' : 'seconds'}.`
        : 'Your browser kept this tab open. You can close it now.'}
      {afterText ? ` ${afterText}` : ''}
    </p>
  );
}

export function notifyUser(message: string, options?: { desktop?: boolean }) {
  const clean = message.trim();
  if (!clean) return;
  try {
    window.dispatchEvent(new CustomEvent('vezquill:status-toast', { detail: { text: clean } }));
  } catch { /* Ignore in non-browser contexts. */ }
  if (options?.desktop === false) return;
  if (!document.hidden && document.hasFocus()) return;
  try {
    if (localStorage.getItem(key) === 'off' || Notification.permission !== 'granted') return;
    const alert = new Notification('Vezquill', { body: clean, icon: '/favicon.svg' });
    alert.onclick = () => { window.focus(); alert.close(); };
    window.addEventListener('focus', () => alert.close(), { once: true });
  } catch { /* Desktop alerts are optional. */ }
}

export function notifyCompile(message: string) {
  notifyUser(message, { desktop: true });
}


export function NotificationGuide() {
  const dialog = useRef<HTMLDialogElement>(null);
  const [permission,setPermission] = useState<NotificationPermission>('default');
  const [remaining,setRemaining] = useState(10);
  const [guide,setGuide] = useState(false);
  const [host,setHost] = useState('');

  useEffect(()=>{
    const panel=dialog.current;
    if(!panel || location.port!=='2303' || !('Notification' in window) || Notification.permission==='granted')return;
    let interval:number|undefined;
    const start=window.setTimeout(()=>{
      if(Notification.permission==='granted')return;
      setHost(location.host);
      setPermission(Notification.permission);
      panel.showModal();
      const end=Date.now()+10000;
      interval=window.setInterval(()=>{
        const left=Math.max(0,Math.ceil((end-Date.now())/1000));
        setRemaining(left);
        setPermission(Notification.permission);
        if(!left || Notification.permission==='granted'){
          window.clearInterval(interval);
          panel.close();
        }
      },150);
      // Only attempt an unsolicited browser prompt once per local origin.
      // The guide can return on reload even if Chrome suppressed the request.
      if(Notification.permission==='default'){
        try {
          if(!localStorage.getItem(key+'-requested')){
            localStorage.setItem(key+'-requested','1');
            void Notification.requestPermission().catch(()=>{});
          }
        } catch { /* The button below can still request permission. */ }
      }
    },0);
    return ()=>{
      window.clearTimeout(start);
      window.clearInterval(interval);
      panel.close();
    };
  },[]);

  const blocked=permission==='denied';
  const settings=blocked || guide;
  const quiet=!settings && remaining<=5;
  async function enable(){
    try {
      const result=await Notification.requestPermission();
      if(result==='granted')localStorage.setItem(key,'on');
      else setGuide(true);
    } catch { setGuide(true); }
  }
  return <dialog className="notification-guide" ref={dialog} aria-labelledby="alerts-heading" aria-describedby="alerts-help" onCancel={e=>e.preventDefault()}>
    <section>
      <header><span><Bell size={16}/> Compilation alerts</span><span>Dashboard in {remaining}s</span></header>
      <Countdown left={remaining} total={10}/><h2 id="alerts-heading">{blocked?'Notifications are blocked':'Know when your PDF is ready'}</h2>
      <p>Get a desktop alert when a background compile finishes, fails or needs you to choose a package.</p>
      <div className="alert-example" aria-hidden="true" key={settings?'settings':quiet?'quiet':'prompt'}>
        <div className="alert-bar">{settings?<SlidersHorizontal size={17}/>:quiet?<BellOff size={17}/>:<Bell size={17}/>}
          {settings?'Site controls':quiet?'Notifications blocked':'Notifications'} <small>· {host}</small>
        </div>
        <div className="alert-step">{settings?'Notifications':quiet?'Hidden request':'Show notifications?'}
          <strong>{settings?'Allow':quiet?'Allow for this site':'Allow'}<MousePointer2 size={21}/></strong>
        </div>
      </div>
      <p id="alerts-help">{settings?'Open site controls to the left of the address. Set Notifications to Allow, then reload if prompted.':quiet?'If Chrome shows “Notifications blocked” in the address bar, click it and choose “Allow for this site”.':'Choose Allow in the browser prompt. If no prompt appears, use the button below.'}</p>
      <div className="notification-guide-actions">
        {blocked?<button className="btn-accent" onClick={()=>window.location.reload()}>Reload after enabling</button>:
          <button className="btn-accent" onClick={enable}>Enable notifications</button>}
        {!blocked && <button className="alert-help" onClick={()=>setGuide(!guide)}>{guide?'Show prompt guide':'Show site settings guide'}</button>}
      </div>
    </section>
  </dialog>;
}

export function CompileAlerts() {
  const [status,setStatus] = useState('');
  useEffect(()=>{
    function sync(){
      if (!('Notification' in window)) return setStatus('Unavailable');
      try {
        const enabled=Notification.permission==='granted' && localStorage.getItem(key)!=='off';
        setStatus(enabled?'Enabled':Notification.permission==='denied'?'Blocked':'Off');
      } catch { setStatus('Unavailable'); }
    }
    const start=window.setTimeout(sync,0);
    window.addEventListener('focus',sync);
    return ()=>{window.clearTimeout(start);window.removeEventListener('focus',sync);};
  },[]);
  async function toggle(){
    try {
      const permission=Notification.permission==='default'?await Notification.requestPermission():Notification.permission;
      const enable=permission==='granted' && status!=='Enabled';
      localStorage.setItem(key,enable?'on':'off');
      setStatus(enable?'Enabled':permission==='denied'?'Blocked':'Off');
    } catch { setStatus('Unavailable'); }
  }
  if(!status)return null;
  return <aside className="control-row" aria-label="Compilation notifications">
    <span>Get alerts when a background compile finishes, fails or needs input.</span>
    {status==='Blocked'?<span>Notifications are blocked in browser settings.</span>:status==='Unavailable'?<span>Notifications unavailable.</span>:
      <button className="btn-secondary" onClick={toggle}>{status==='Enabled'?'Disable notifications':'Enable notifications'}</button>}
  </aside>;
}
