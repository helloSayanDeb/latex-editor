import {PACKAGE_FILE} from './package-catalog';

export const recoveryLimit = 24;

// Keep each request within the manager's eight-file limit, even on large papers.
export async function checkStyles(styles: string[], probe: (files: string[]) => Promise<string[]>) {
  const missing: string[] = [];
  for (let i = 0; i < styles.length && missing.length < 8; i += 8) {
    missing.push(...await probe(styles.slice(i,i+8)));
  }
  return missing.slice(0,8);
}

export function declaredStyles(source:string,files:Record<string,string>){
  const text=source.slice(0,65536).replace(/(?<!\\)%[^\n]*/g,'').split('\\begin{document}')[0];
  const supplied=new Set(Object.keys(files).map(name=>name.split('/').pop()));
  const names=new Set<string>();
  for(const m of text.matchAll(/\\(?:usepackage|RequirePackage)\s*(?:\[[^\]]*\]\s*)?\{([^{}]*)\}/g)){
    for(const name of m[1].split(',')){
      const file=name.trim()+'.sty';
      if(PACKAGE_FILE.test(file)&&!supplied.has(file))names.add(file);
      if(names.size>=recoveryLimit)return [...names];
    }
  }
  return [...names];
}
