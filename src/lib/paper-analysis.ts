import {buildProjectIndex,maskLatex,referenceDiagnostics} from './project-index';

export function paperAnalysis(files:Record<string,string>){
  const index=buildProjectIndex(files);
  const findings=referenceDiagnostics(files,index).map(({message,file,line})=>({message,file:file||'',line:line||1}));
  const used=new Set<string>(),refs=new Set<string>(),defined=new Set<string>();
  const terms=new Map<string,number>();
  const sections:{file:string;line:number;title:string;words:number}[]=[];
  for(const [file,raw] of Object.entries(files)){
    if(!file.endsWith('.tex')||raw.startsWith('data:'))continue;
    const text=maskLatex(raw);
    for(const m of text.matchAll(/\\(cite\w*|\w*cite|nocite|\w*ref)\*?(?:\[[^\]]*\]){0,2}\{([^{}]*)\}/g))
      for(const key of m[2].split(','))(/cite/i.test(m[1])?used:refs).add(key.trim());
    for(const m of text.matchAll(/\\newacronym\{[^{}]+\}\{([^{}]+)\}|\\newglossaryentry\{([^{}]+)\}/g))defined.add(m[1]||m[2]);
    let section:typeof sections[number]|undefined;
    let body=!text.includes('\\begin{document}');
    const prose=text.replace(/\\begin\{(equation\*?|align\*?|displaymath|gather\*?)\}[\s\S]*?\\end\{\1\}|\\\[[\s\S]*?\\\]|\\\([\s\S]*?\\\)|\$\$?[^$]*\$\$?/g,m=>m.replace(/[^\n]/g,' '));
    for(const [i,line] of prose.split('\n').entries()){
      if(line.includes('\\begin{document}'))body=true;
      if(!body)continue;
      const content=line.split('\\end{document}')[0];
      const heading=content.match(/\\(?:chapter|(?:sub){0,2}section)\*?(?:\[[^\]]*\])?\{([^{}]*)\}/);
      if(heading){section={title:heading[1],line:i+1,file,words:0};sections.push(section);}
      const plain=content.replace(/\\(?:cite\w*|\w*cite|\w*ref|label|includegraphics|begin|end|input|include|bibliography|addbibresource)\*?(?:\[[^\]]*\])*\{[^{}]*\}/g,' ').replace(/\\[A-Za-z@]+\*?/g,' ');
      const words=plain.match(/\p{L}+(?:['’-]\p{L}+)*/gu)||[];
      if(words.length&&!section){section={file,line:i+1,title:'Opening text',words:0};sections.push(section);}
      if(section)section.words+=words.length;
      for(const word of words)if(/^[A-Z]{2,10}$/.test(word)||word.length>=9){
        const term=/^[A-Z]+$/.test(word)?word:word.toLowerCase();
        terms.set(term,(terms.get(term)||0)+1);
      }
      if(line.includes('\\end{document}'))break;
    }
  }
  for(const [type,entries,uses] of [['citation',index.citations,used],['label',index.labels,refs]] as const){
    const keys=new Set<string>(),dois=new Set<string>();
    for(const {file,key,line,doi} of entries){
      if(keys.has(key))findings.push({message:'Duplicate '+type+' key: '+key,file,line});
      else if(!uses.has(key)&&!uses.has('*'))findings.push({message:'Possibly unused '+type+': '+key,file,line});
      keys.add(key);
      if(doi){
        const normalized=doi.toLowerCase().replace(/^https?:\/\/(?:dx\.)?doi\.org\//,'');
        if(dois.has(normalized))findings.push({message:'Repeated DOI: '+doi,file,line});
        dois.add(normalized);
      }
    }
  }
  const suggestions=[...terms].filter(([word,count])=>count>=2&&!defined.has(word)).sort((a,b)=>b[1]-a[1]).slice(0,30);
  return {findings,sections,suggestions,citations:index.citations};
}
