import {PACKAGE_BATCH_SIZE, PACKAGE_FILE} from './package-catalog';

// One local check at a time. Catalog lookup and installation use separate batches.
export async function checkStyles(styles: string[], probe: (files: string[]) => Promise<string[]>) {
  const missing: string[] = [];
  for (let i = 0; i < styles.length; i += PACKAGE_BATCH_SIZE) {
    missing.push(...await probe(styles.slice(i,i+PACKAGE_BATCH_SIZE)));
  }
  return missing;
}

export function declaredStyles(source:string,files:Record<string,string>){
  const text=source.replace(/(?<!\\)%[^\n]*/g,'').split(/\\begin\s*\{document\}/,1)[0];
  const supplied=new Set(Object.keys(files).map(name=>name.split('/').pop()));
  const names=new Set<string>();
  for(const m of text.matchAll(/\\(?:usepackage|RequirePackage)\s*(?:\[[^\]]*\]\s*)?\{([^{}]*)\}/g)){
    for(const name of m[1].split(',')){
      const file=name.trim()+'.sty';
      if(PACKAGE_FILE.test(file)&&!supplied.has(file))names.add(file);
    }
  }
  return [...names];
}
