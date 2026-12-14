import {PACKAGE_FILE} from './package-catalog';

export function declaredStyles(source:string,files:Record<string,string>){
  const text=source.slice(0,65536).replace(/(?<!\\)%[^\n]*/g,'').split('\\begin{document}')[0];
  const supplied=new Set(Object.keys(files).map(name=>name.split('/').pop()));
  const names=new Set<string>();
  for(const m of text.matchAll(/\\(?:usepackage|RequirePackage)\s*(?:\[[^\]]*\]\s*)?\{([^{}]*)\}/g)){
    for(const name of m[1].split(',')){
      const file=name.trim()+'.sty';
      if(PACKAGE_FILE.test(file)&&!supplied.has(file))names.add(file);
      if(names.size>=8)return [...names];
    }
  }
  return [...names];
}
