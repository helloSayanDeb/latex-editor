import type {ProjectIndex} from './project-index';

export function definitions(files:Record<string,string>){
  const list:ProjectIndex['labels']=[];
  for(const [file,text] of Object.entries(files)){
    if(!/\.(tex|sty|cls)$/i.test(file))continue;
    text.split('\n').forEach((line,i)=>{
      const match=line.split('%')[0].match(/\\(?:(?:new|renew|provide)command\*?|def)\s*\{?\\([a-zA-Z@]+)/);
      if(match)list.push({file,line:i+1,key:'\\'+match[1],detail:line.trim().slice(0,200)});
    });
  }
  return list;
}

export function targetAt(line:string,column:number,index:ProjectIndex,commands:ProjectIndex['labels']){
  for(const match of line.matchAll(/\\([a-zA-Z@]+)(?:\*?(?:\[[^\]]*\])*\{([^{}]*)\})?/g)){
    if(column<match.index||column>match.index+match[0].length)continue;
    if(match[2]!==undefined && /(?:ref|cite\w*)$/i.test(match[1])){
      const args=match[2].split(',');
      const cursor=column-match.index-match[0].indexOf('{')-1;
      const key=args[match[2].slice(0,Math.max(0,cursor)).split(',').length-1]?.trim();
      return (/cite/i.test(match[1])?index.citations:index.labels).find(x=>x.key===key);
    }
    if(column<=match.index+1+match[1].length)return commands.find(x=>x.key==='\\'+match[1]);
  }
}

export function environmentPair(text:string,pos:number){
  const stack:{name:string;start:number;end:number}[]=[];
  for(const match of text.matchAll(/\\(begin|end)\{([\w*@-]+)\}/g)){
    const start=match.index+match[1].length+2;
    const token={name:match[2],start,end:start+match[2].length};
    if(match[1]==='begin')stack.push(token);
    else{
      const open=stack.pop();
      if(!open||open.name!==token.name)return;
      if(open.start<=pos&&pos<=token.end)return [open,token];
    }
  }
}
