const path=require('node:path');
const readline=require('node:readline');
const {createInterface}=require('node:readline/promises');
const {createRequire}=require('node:module');
const {pathToFileURL}=require('node:url');
const {stripVTControlCharacters}=require('node:util');

const useColor=()=>Boolean(process.stdout.isTTY&&!process.env.NO_COLOR);
const isUnicode=()=>{
 if(process.platform!=='win32')return process.env.TERM!=='linux';
 return Boolean(process.env.CI||process.env.WT_SESSION||process.env.TERMINUS_SUBLIME||process.env.ConEmuTask==='{cmd::Cmder}'||process.env.TERM_PROGRAM==='Terminus-Sublime'||process.env.TERM_PROGRAM==='vscode'||process.env.TERM==='xterm-256color'||process.env.TERM==='alacritty'||process.env.TERMINAL_EMULATOR==='JetBrains-JediTerm');
};
const sym=(u,a)=>isUnicode()?u:a;
const amber=s=>useColor()?`\x1b[38;2;255;180;94m${s}\x1b[0m`:String(s);
const accent=s=>useColor()?`\x1b[38;2;226;145;58m${s}\x1b[0m`:String(s);
const muted=s=>useColor()?`\x1b[2m${s}\x1b[0m`:String(s);
const successText=s=>useColor()?`\x1b[38;2;166;216;181m${s}\x1b[0m`:String(s);
const warnText=s=>useColor()?`\x1b[38;2;251;191;36m${s}\x1b[0m`:String(s);
const errorText=s=>useColor()?`\x1b[38;2;248;113;113m${s}\x1b[0m`:String(s);
const bold=s=>useColor()?`\x1b[1m${s}\x1b[0m`:String(s);
const paintLetters=line=>useColor()?line.replace(/█+|[╗╚╔═║╝]+/gu,run=>run.startsWith('█')?amber(run):'\x1b[38;2;151;97;43m'+run+'\x1b[0m'):line;
const clean=text=>String(text).replace(/[\x00-\x1f\x7f]/g,' ');

let cachedClack=null;
function resolveClackPath(){
 if(process.env.VEZQUILL_DISABLE_CLACK==='1')return null;
 try{return require.resolve('@clack/prompts',{paths:[path.resolve(__dirname,'..'),__dirname]});}
 catch{return null;}
}
function hasClack(){return Boolean(resolveClackPath());}
async function loadClack(){
 if(process.env.VEZQUILL_DISABLE_CLACK==='1')return null;
 if(cachedClack)return cachedClack;
 const promptsPath=resolveClackPath();
 if(!promptsPath)return null;
 try{
  const prompts=await import(pathToFileURL(promptsPath).href);
  const core=createRequire(promptsPath)('@clack/core');
  // Prevent accidental spacebar cancellation in menus while preserving Esc & Ctrl+C.
  if(core?.settings?.aliases instanceof Map)core.settings.aliases.delete(' ');
  cachedClack={prompts,core};
  return cachedClack;
 }catch{return null;}
}

function printBanner(){
 const lines=require('./setup-banner.cjs').banner(process.stdout.columns||80,process.stdout.rows||24);
 console.log(lines.map(line=>line.startsWith('✻')?amber(line):paintLetters(line)).join('\n'));
}

async function renderHeader(title,subtitle){
 printBanner();
 const clack=await loadClack();
 if(clack){
  clack.prompts.intro(amber(' '+clean(title)+' '));
  if(subtitle)clack.prompts.log.message(muted(clean(subtitle)),{symbol:muted(clack.prompts.S_BAR)});
  return;
 }
 const tl=sym('╭','+'),tr=sym('╮','+'),bl=sym('╰','+'),br=sym('╯','+'),h=sym('─','-'),v=sym('│','|');
 const text=' '+clean(title)+' ';
 const bar=h.repeat(text.length);
 console.log(amber(`${tl}${bar}${tr}\n${v}${text}${v}\n${bl}${bar}${br}`));
 if(subtitle)console.log(`${muted(v)}  ${muted(clean(subtitle))}`);
}

function wrap(text,width){
 const safeWidth=Math.max(1,width);
 const words=clean(text).split(/\s+/).filter(Boolean),lines=[];
 let line='';
 for(let word of words){
  while(word.length>safeWidth){
   if(line){lines.push(line);line='';}
   lines.push(word.slice(0,safeWidth));
   word=word.slice(safeWidth);
  }
  if(!line)line=word;
  else if(line.length+word.length+1>safeWidth){lines.push(line);line=word;}
  else line+=' '+word;
 }
 if(line)lines.push(line);
 return lines.length?lines:[''];
}

// Preserved bounded menu layout helper for regression tests and narrow terminals.
function frame(title,options,selected,columns=80,rows=24){
 const width=Math.max(1,Math.min(columns-2,100)),height=Math.max(1,rows-1);
 if(columns<35||rows<10)return wrap('Enlarge the terminal to use this menu. Ctrl+C cancels.',width).slice(0,height);
 const brand=[...require('./setup-banner.cjs').banner(columns,rows),''];
 const lines=[...brand,' '+ '='.repeat(Math.max(1,width-2)),...wrap(title,width-2).slice(0,2).map(line=>' '+line),''];
 const summaries=options.map(item=>item.summary?wrap(item.summary,width-6):[]);
 const extra=summaries.reduce((sum,itemLines)=>sum+itemLines.length,0);
 const details=wrap(options[selected].detail||'',width-3);
 const available=height-lines.length-3;
 const expanded=extra>0 && options.length+extra<=available;
 const slots=expanded?options.length:Math.max(1,Math.min(options.length,available-Math.min(3,details.length)));
 const start=Math.max(0,Math.min(selected-Math.floor(slots/2),options.length-slots));
 for(let i=start;i<start+slots;i++){
  lines.push(((i===selected?' >':'  ')+' '+(i+1)+'. '+clean(options[i].label)).slice(0,width));
  if(expanded)for(const text of summaries[i])lines.push('      '+text);
 }
 lines.push(' '+ '-'.repeat(Math.max(1,width-2)));
 const room=height-lines.length-1;
 if(details.length<=room)for(const line of details)lines.push(' '+line);
 else if(room>0)lines.push(' '+details.join(' ').slice(0,width-4)+'...');
 if(lines.length<height-1)lines.push('');
 lines.push(width<60?' Up/Down  Enter  Esc  Ctrl+C':' Up/Down: choose   Enter: continue   Esc: back   Ctrl+C: exit');
 return lines.slice(0,height).map(line=>line.slice(0,width));
}

async function chooseClack(clack,title,options){
 const {prompts,core}=clack;
 const hasBack=options.some(option=>['back','no','done'].includes(option.value));
 const numbered=options.map((option,index)=>({
  value:option.value,
  label:`${index+1}. ${clean(option.label)}`,
  summary:option.summary?clean(option.summary):undefined,
  detail:option.detail?clean(option.detail):undefined,
  disabled:option.disabled,
 }));
 for(;;){
  let lastKey='';
  const prompt=new core.SelectPrompt({
   options:numbered,
   render(){
    const withGuide=core.settings.withGuide;
    const isEscapeBack=this.state==='cancel'&&lastKey==='escape'&&hasBack;
    const renderState=isEscapeBack?'submit':this.state;
    const activeSym=renderState==='initial'||renderState==='active'?amber(prompts.S_STEP_ACTIVE):prompts.symbol(renderState);
    const barSym=renderState==='initial'||renderState==='active'?amber(prompts.S_BAR):prompts.symbolBar(renderState);
    const heading=core.wrapTextWithPrefix(this.output,clean(title),`${barSym}  `,`${activeSym}  `);
    const top=`${withGuide?`${muted(prompts.S_BAR)}\n`:''}${heading}\n`;
    if(this.state==='submit'){
     const chosen=this.options[this.cursor];
     const bar=withGuide?`${muted(prompts.S_BAR)}  `:'';
     return `${top}${core.wrapTextWithPrefix(this.output,muted(chosen.label),bar)}`;
    }
    if(this.state==='cancel'){
     const backOpt=lastKey==='escape'?this.options.find(option=>['back','no','done'].includes(option.value)):null;
     const label=backOpt?backOpt.label:(this.options[this.cursor]?.label||'');
     const bar=withGuide?`${muted(prompts.S_BAR)}  `:'';
     return `${top}${core.wrapTextWithPrefix(this.output,muted(label),bar)}${withGuide&&!isEscapeBack?`\n${muted(prompts.S_BAR)}`:''}`;
    }
    const bar=withGuide?`${amber(prompts.S_BAR)}  `:'';
    const current=this.options[this.cursor];
    const detailText=(current?.detail||'').trim();
    const detailLines=detailText?wrap(detailText,Math.max(20,(this.output.columns||80)-6)):[];
    const hintParts=[
     `${muted(sym('↑/↓','Up/Down'))} choose`,
     ...(this.options.length<=9?[`${muted('1-'+this.options.length)} jump`]:[]),
     `${muted('Enter')} confirm`,
     ...(hasBack?[`${muted('Esc')} back`]:[]),
     `${muted('Ctrl+C')} exit`,
    ];
    const dividerLen=Math.min(48,Math.max(8,(this.output.columns||80)-8));
    const footerLines=[
     ...(detailLines.length?[muted(sym('─','-').repeat(dividerLen)),...detailLines.map(line=>muted(line))]:[]),
     hintParts.join(' · '),
    ];
    const footer=footerLines.map(line=>`${bar}${line}`);
    if(withGuide)footer.push(amber(prompts.S_BAR_END));
    const headCount=top.split('\n').length;
    const list=prompts.limitOptions({
     output:this.output,
     cursor:this.cursor,
     options:this.options,
     columnPadding:stripVTControlCharacters(bar).length,
     rowPadding:headCount+footer.length+1,
     style:(opt,active)=>{
      const base=opt.label+(opt.summary?`  ${muted('· '+opt.summary)}`:'');
      if(opt.disabled)return `${muted(prompts.S_RADIO_INACTIVE)} ${muted(opt.label)}`;
      return active?`${amber(prompts.S_RADIO_ACTIVE)} ${bold(amber(opt.label))}${opt.summary?`  ${muted('· '+opt.summary)}`:''}`:`${muted(prompts.S_RADIO_INACTIVE)} ${muted(base)}`;
     },
    });
    return `${top}${list.map(line=>`${bar}${line}`).join('\n')}\n${footer.join('\n')}\n`;
   },
  });
  prompt.on('key',(ch,key)=>{
   lastKey=key?.name||'';
   if(lastKey==='enter'){
    prompt.state='submit';
   }else if(/^[1-9]$/.test(ch||'')&&Number(ch)<=numbered.length){
    const idx=Number(ch)-1;
    if(!numbered[idx]?.disabled){prompt.cursor=idx;prompt.changeValue();}
   }else if(lastKey==='home'){
    const first=numbered.findIndex(o=>!o.disabled);
    if(first>=0){prompt.cursor=first;prompt.changeValue();}
   }else if(lastKey==='end'){
    let last=-1;for(let i=numbered.length-1;i>=0;i--)if(!numbered[i].disabled){last=i;break;}
    if(last>=0){prompt.cursor=last;prompt.changeValue();}
   }
  });
  const hadEscapeAlias=core?.settings?.aliases instanceof Map && core.settings.aliases.get('escape')==='cancel';
  if(!hasBack && hadEscapeAlias)core.settings.aliases.delete('escape');
  let result;
  try{result=await prompt.prompt();}
  finally{if(!hasBack && hadEscapeAlias)core.settings.aliases.set('escape','cancel');}
  if(prompts.isCancel(result)){
   if(lastKey==='escape'){
    const back=options.find(option=>['back','no','done'].includes(option.value));
    if(back)return back.value;
    continue;
   }
   prompts.cancel('Setup cancelled.');
   throw new Error('Setup cancelled.');
  }
  return result;
 }
}

async function chooseStageA(title,options){
 const firstEnabled=options.findIndex(o=>!o.disabled);
 let selected=firstEnabled>=0?firstEnabled:0;
 const nextEnabled=(from,step)=>{
  for(let k=1;k<=options.length;k++){
   const idx=(from+step*k+options.length*2)%options.length;
   if(!options[idx]?.disabled)return idx;
  }
  return from;
 };
 const wasRaw=process.stdin.isRaw;
 readline.emitKeypressEvents(process.stdin);process.stdin.setRawMode(true);process.stdout.write('\x1b[?25l');
 const activeDot=sym('●','>'),idleDot=sym('○',' '),bar=sym('│','|'),headMark=sym('◆','*'),doneMark=sym('◇','o'),endMark=sym('╰','+'),horiz=sym('─','-');
 const render=()=>{
  const columns=process.stdout.columns||80,rows=process.stdout.rows||24;
  const width=Math.max(1,Math.min(columns-2,100)),height=Math.max(1,rows-1);
  if(columns<35||rows<10){
   const small=wrap('Enlarge the terminal to use this menu. Ctrl+C cancels.',width).slice(0,height);
   process.stdout.write('\x1b[H\x1b[2J'+small.join('\r\n'));
   return;
  }
  const innerWidth=Math.max(12,width-5);
  const brand=require('./setup-banner.cjs').banner(columns,rows).map(line=>line.startsWith('✻')?amber(line):paintLetters(line));
  const titleLines=wrap(title,innerWidth).slice(0,2);
  const out=[...brand,'',`${amber(headMark)}  ${bold(titleLines[0])}`,...titleLines.slice(1).map(l=>`${amber(bar)}  ${bold(l)}`)];
  const summaries=options.map(item=>item.summary?wrap(item.summary,innerWidth-4):[]);
  const extra=summaries.reduce((sum,l)=>sum+l.length,0);
  const details=wrap(options[selected].detail||'',innerWidth);
  const available=Math.max(1,height-out.length-4);
  const expanded=extra>0 && options.length+extra<=available;
  const slots=expanded?options.length:Math.max(1,Math.min(options.length,available-Math.min(3,details.length)));
  const start=Math.max(0,Math.min(selected-Math.floor(slots/2),options.length-slots));
  for(let i=start;i<start+slots;i++){
   const isSel=i===selected;
   const text=`${i+1}. ${clean(options[i].label)}`.slice(0,innerWidth);
   if(options[i].disabled)out.push(`${amber(bar)}  ${muted('  '+text)}`);
   else out.push(`${amber(bar)}  ${isSel?amber(activeDot+' '+text):muted(idleDot+' '+text)}`);
   if(expanded)for(const line of summaries[i])out.push(`${amber(bar)}      ${muted(line)}`);
  }
  out.push(`${amber(bar)}  ${muted(horiz.repeat(Math.min(48,innerWidth)))}`);
  const room=Math.max(0,height-out.length-2);
  if(details.length<=room)for(const line of details)out.push(`${amber(bar)}  ${muted(line)}`);
  else if(room>0)out.push(`${amber(bar)}  ${muted(details.join(' ').slice(0,Math.max(1,innerWidth-3))+'...')}`);
  const hint=width<60?'Up/Down · Enter · Esc · Ctrl+C':'Up/Down: choose · 1-9: jump · Enter: continue · Esc: back · Ctrl+C: exit';
  out.push(`${amber(endMark)}  ${muted(hint.slice(0,innerWidth))}`);
  process.stdout.write('\x1b[H\x1b[2J'+out.slice(0,height).join('\r\n'));
 };
 return new Promise((resolve,reject)=>{
  const finish=()=>{process.stdin.removeListener('keypress',key);process.stdout.removeListener('resize',render);process.stdin.setRawMode(Boolean(wasRaw));process.stdin.pause();process.stdout.write('\x1b[?25h\r\n');};
  const key=(_,key={})=>{
   if(key.ctrl&&key.name==='c'){finish();reject(new Error('Setup cancelled.'));return;}
   if(key.name==='escape'){const back=options.findIndex(option=>['back','no','done'].includes(option.value)&&!option.disabled);if(back>=0){finish();console.log(`${successText(doneMark)}  ${clean(title)}\n${muted(bar)}  ${muted((back+1)+'. '+clean(options[back].label))}`);resolve(options[back].value);return;}return;}
   if(key.name==='up')selected=nextEnabled(selected,-1);
   else if(key.name==='home'){const idx=options.findIndex(o=>!o.disabled);if(idx>=0)selected=idx;}
   else if(key.name==='end'){for(let i=options.length-1;i>=0;i--)if(!options[i].disabled){selected=i;break;}}
   else if(key.name==='down')selected=nextEnabled(selected,1);
   else if(key.name==='return'||key.name==='enter'){if(options[selected]?.disabled)return;finish();console.log(`${successText(doneMark)}  ${clean(title)}\n${muted(bar)}  ${muted((selected+1)+'. '+clean(options[selected].label))}`);resolve(options[selected].value);return;}
   else if(/^[1-9]$/.test(key.name||'')&&Number(key.name)<=options.length){const idx=Number(key.name)-1;if(!options[idx]?.disabled)selected=idx;else return;}
   else return;
   render();
  };
  process.stdin.on('keypress',key);process.stdout.on('resize',render);process.stdin.resume();render();
 });
}

async function choose(title,options){
 if(!options.length)throw new Error('No choices are available.');
 if(!process.stdin.isTTY||!process.stdout.isTTY)throw new Error('Run setup in a terminal. Use --check for a noninteractive report.');
 const clack=await loadClack();
 if(clack)return chooseClack(clack,title,options);
 return chooseStageA(title,options);
}

async function question(label,opts={}){
 const clack=await loadClack();
 if(clack&&process.stdin.isTTY&&process.stdout.isTTY){
  const value=await clack.prompts.text({
   message:clean(label),
   placeholder:opts.placeholder,
   defaultValue:opts.defaultValue,
   validate:opts.validate,
  });
  if(clack.prompts.isCancel(value)){clack.prompts.cancel('Setup cancelled.');throw new Error('Setup cancelled.');}
  return String(value??'').trim();
 }
 const terminal=createInterface({input:process.stdin,output:process.stdout});
 const mark=sym('◆','*'),bar=sym('│','|');
 try{
  console.log(`${amber(mark)}  ${clean(label)}`);
  return(await terminal.question(`${muted(bar)}  `)).trim();
 }finally{terminal.close();}
}

async function pressEnter(message,promptText='Press Enter to continue.'){
 const clack=await loadClack();
 const bar=clack?clack.prompts.S_BAR:sym('│','|');
 if(message)console.log(`${muted(bar)}  ${muted(clean(message))}`);
 if(!process.stdin.isTTY){return;}
 const terminal=createInterface({input:process.stdin,output:process.stdout});
 try{await terminal.question(`${amber(sym('◆','*'))}  ${clean(promptText)} `);}
 finally{terminal.close();}
}

async function confirmChoice(message,{initialValue=false,active='Yes',inactive='No'}={}){
 const clack=await loadClack();
 if(clack&&process.stdin.isTTY&&process.stdout.isTTY){
  const result=await clack.prompts.confirm({message:clean(message),initialValue,active,inactive});
  if(clack.prompts.isCancel(result)){clack.prompts.cancel('Setup cancelled.');throw new Error('Setup cancelled.');}
  return Boolean(result);
 }
 const suffix=initialValue?'[Y/n]':'[y/N]';
 const answer=(await question(`${message} ${suffix}`)).toLowerCase();
 if(!answer)return initialValue;
 return ['y','yes'].includes(answer);
}

async function spinTask(title,fn,{successMessage,errorMessage,isSuccess}={}){
 const clack=await loadClack();
 if(clack&&process.stdout.isTTY){
  const s=clack.prompts.spinner({styleFrame:amber});
  s.start(clean(title));
  try{
   const result=await fn(msg=>s.message(clean(msg)));
   const done=typeof successMessage==='function'?successMessage(result):(successMessage||title);
   const ok=typeof isSuccess==='function'?Boolean(isSuccess(result)):true;
   if(ok)s.stop(clean(done));
   else s.error(clean(done));
   return result;
  }catch(error){
   s.error(clean(typeof errorMessage==='function'?errorMessage(error):(errorMessage||error.message)));
   throw error;
  }
 }
 console.log(`${amber(sym('◆','*'))}  ${clean(title)}`);
 const result=await fn(()=>{});
 const done=typeof successMessage==='function'?successMessage(result):(successMessage||title);
 const ok=typeof isSuccess==='function'?Boolean(isSuccess(result)):true;
 console.log(`${ok?successText(sym('◇','o')):warnText(sym('▲','!'))}  ${clean(done)}`);
 return result;
}

async function progressTask(title,total,fn,{style='heavy',size=32,stopMessage}={}){
 const clack=await loadClack();
 const max=Math.max(1,Number(total)||1);
 if(clack&&process.stdout.isTTY){
  const p=clack.prompts.progress({max,size,style});
  p.start(clean(title));
  try{
   const result=await fn({
    advance:(step=1,msg)=>p.advance(step,msg?clean(msg):undefined),
    message:msg=>p.message(clean(msg)),
   });
   const done=typeof stopMessage==='function'?stopMessage(result):(stopMessage||title);
   p.stop(clean(done));
   return result;
  }catch(error){
   p.error(clean(error.message));
   throw error;
  }
 }
 console.log(`${amber(sym('◆','*'))}  ${clean(title)}`);
 let count=0,lastDraw=0;
 const result=await fn({
  advance:(step=1,msg)=>{
   count=Math.min(max,count+step);
   if(process.stdout.isTTY&&(Date.now()-lastDraw>=120||count===max)){
    lastDraw=Date.now();
    readline.clearLine(process.stdout,0);
    process.stdout.write(`\r${muted(sym('│','|'))}  [${count}/${max}] ${msg?clean(msg):''}`);
   }
  },
  message:msg=>{
   if(process.stdout.isTTY&&Date.now()-lastDraw>=200){
    lastDraw=Date.now();
    readline.clearLine(process.stdout,0);
    process.stdout.write(`\r${muted(sym('│','|'))}  [${count}/${max}] ${clean(msg)}`);
   }
  },
 });
 if(process.stdout.isTTY){readline.clearLine(process.stdout,0);process.stdout.write('\r');}
 const done=typeof stopMessage==='function'?stopMessage(result):(stopMessage||title);
 console.log(`${successText(sym('◇','o'))}  ${clean(done)}`);
 return result;
}

async function logTask(title,fn,{limit=8,successMessage}={}){
 const clack=await loadClack();
 if(clack&&process.stdout.isTTY){
  const tl=clack.prompts.taskLog({title:clean(title),limit});
  try{
   const result=await fn({
    message:msg=>tl.message(clean(msg)),
    group:name=>tl.group(clean(name)),
   });
   const done=typeof successMessage==='function'?successMessage(result):(successMessage||title);
   tl.success(clean(done));
   return result;
  }catch(error){
   tl.error(clean(error.message),{showLog:true});
   throw error;
  }
 }
 console.log(`${amber(sym('◆','*'))}  ${clean(title)}`);
 const result=await fn({
  message:msg=>{if(msg)console.log(`${muted(sym('│','|'))}  ${clean(msg)}`);},
  group:name=>{
   console.log(`${muted(sym('│','|'))}  ${bold(clean(name))}`);
   return {message:msg=>{if(msg)console.log(`${muted(sym('│','|'))}  ${clean(msg)}`);},error:msg=>console.error(errorText(clean(msg))),success:msg=>console.log(successText(clean(msg)))};
  },
 });
 const done=typeof successMessage==='function'?successMessage(result):(successMessage||title);
 console.log(`${successText(sym('◇','o'))}  ${clean(done)}`);
 return result;
}

async function showNote(message,title=''){
 const clack=await loadClack();
 if(clack){clack.prompts.note(String(message),clean(title));return;}
 if(title)console.log(`\n${amber(sym('◇','o'))}  ${bold(clean(title))}`);
 for(const line of String(message).split(/\r?\n/))console.log(`${muted(sym('│','|'))}  ${line}`);
}

async function showOutro(message){
 const clack=await loadClack();
 if(clack){clack.prompts.outro(amber(clean(message)));return;}
 console.log(`${amber(sym('╰','+'))}  ${amber(clean(message))}`);
}

async function logStep(msg){
 const clack=await loadClack();
 if(clack){clack.prompts.log.step(clean(msg));return;}
 console.log(`${amber(sym('◇','o'))}  ${clean(msg)}`);
}
async function logSuccess(msg){
 const clack=await loadClack();
 if(clack){clack.prompts.log.success(clean(msg));return;}
 console.log(`${successText(sym('◆','*'))}  ${clean(msg)}`);
}
async function logWarn(msg){
 const clack=await loadClack();
 if(clack){clack.prompts.log.warn(clean(msg));return;}
 console.log(`${warnText(sym('▲','!'))}  ${clean(msg)}`);
}
async function logError(msg){
 const clack=await loadClack();
 if(clack){clack.prompts.log.error(clean(msg));return;}
 console.error(`${errorText(sym('■','x'))}  ${clean(msg)}`);
}
async function logInfo(msg){
 const clack=await loadClack();
 if(clack){clack.prompts.log.info(clean(msg));return;}
 console.log(`${muted(sym('●','•'))}  ${clean(msg)}`);
}

module.exports={
 choose,question,pressEnter,confirmChoice,amber,accent,muted,successText,warnText,errorText,bold,
 frame,printBanner,renderHeader,spinTask,progressTask,logTask,showNote,showOutro,
 logStep,logSuccess,logWarn,logError,logInfo,hasClack,loadClack,
};
