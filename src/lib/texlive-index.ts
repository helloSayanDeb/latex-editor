import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {PACKAGE_FILE, PACKAGE_ID} from './package-catalog';

// A small fallback for fresh installations. Names are from TeX Live 2026
// runfiles. Preserve alternate owners so ambiguous files still need a choice.
const commonFiles:Record<string,string[]>={
  '8r.enc': ['dvips'],
  'IEEEtran.cls': ['ieeetran'],
  'adjustbox.sty': ['adjustbox'],
  'algorithm.sty': ['algorithms'],
  'algorithm2e.sty': ['algorithm2e'],
  'algorithmic.sty': ['algorithms'],
  'algorithmicx.sty': ['algorithmicx'],
  'algpseudocode.sty': ['algorithmicx'],
  'amsfonts.sty': ['amsfonts'],
  'amsmath.sty': ['amsmath', 'latex-amsmath-dev'],
  'amssymb.sty': ['amsfonts'],
  'array.sty': ['latex-tools-dev', 'tools'],
  'article.cls': ['latex', 'latex-base-dev'],
  'atbegshi.sty': ['atbegshi'],
  'authblk.sty': ['preprint'],
  'auxhook.sty': ['auxhook'],
  'avant.sty': ['psnfss'],
  'beamer.cls': ['beamer'],
  'biblatex.sty': ['biblatex'],
  'bigintcalc.sty': ['bigintcalc'],
  'bitset.sty': ['bitset'],
  'bm.sty': ['latex-tools-dev', 'tools'],
  'bookmark.sty': ['bookmark'],
  'booktabs.sty': ['booktabs'],
  'braket.sty': ['braket'],
  'caption.sty': ['caption'],
  'changepage.sty': ['changepage'],
  'chemfig.sty': ['chemfig'],
  'circuitikz.sty': ['circuitikz'],
  'cleveref.sty': ['cleveref'],
  'color.sty': ['graphics', 'latex-graphics-dev'],
  'colortbl.sty': ['colortbl'],
  'courier.sty': ['psnfss'],
  'csquotes.sty': ['csquotes'],
  'enumitem.sty': ['enumitem'],
  'environ.sty': ['environ'],
  'esint.sty': ['esint'],
  'esint10.pfb': ['esint-type1'],
  'etoolbox.sty': ['etoolbox'],
  'fancyhdr.sty': ['fancyhdr'],
  'fancyvrb.sty': ['fancyvrb'],
  'float.sty': ['float'],
  'fontspec.sty': ['fontspec'],
  'footmisc.sty': ['footmisc'],
  'forest.sty': ['forest'],
  'fourier.sty': ['fourier'],
  'framed.sty': ['framed'],
  'fvextra.sty': ['fvextra'],
  'geometry.sty': ['geometry'],
  'gettitlestring.sty': ['gettitlestring'],
  'graphicx.sty': ['graphics', 'latex-graphics-dev'],
  'helvet.sty': ['psnfss'],
  'hycolor.sty': ['hycolor'],
  'hyperref.sty': ['hyperref'],
  'import.sty': ['import'],
  'infwarerr.sty': ['infwarerr'],
  'intcalc.sty': ['intcalc'],
  'kvdefinekeys.sty': ['kvdefinekeys'],
  'kvoptions.sty': ['kvoptions'],
  'kvsetkeys.sty': ['kvsetkeys'],
  'lastpage.sty': ['lastpage'],
  'letltxmacro.sty': ['letltxmacro'],
  'lipsum.sty': ['lipsum'],
  'listings.sty': ['listings'],
  'lmodern.sty': ['lm'],
  'longtable.sty': ['latex-tools-dev', 'tools'],
  'makecell.sty': ['makecell'],
  'mathptmx.sty': ['psnfss'],
  'mathtools.sty': ['mathtools'],
  'mdframed.sty': ['mdframed'],
  'mhchem.sty': ['mhchem'],
  'microtype.sty': ['microtype'],
  'minted.sty': ['minted'],
  'multicol.sty': ['latex-tools-dev', 'tools'],
  'multirow.sty': ['multirow'],
  'natbib.sty': ['natbib'],
  'needspace.sty': ['needspace'],
  'newtxmath.sty': ['newtx'],
  'newtxtext.sty': ['newtx'],
  'pagk8t.tfm': ['avantgar'],
  'palatino.sty': ['psnfss'],
  'paralist.sty': ['paralist'],
  'parskip.sty': ['parskip'],
  'pdfpages.sty': ['pdfpages'],
  'pdftexcmds.sty': ['pdftexcmds'],
  'pgf.sty': ['pgf'],
  'pgfkeys.sty': ['pgf'],
  'pgfplots.sty': ['pgfplots'],
  'physics.sty': ['physics'],
  'pifont.sty': ['psnfss'],
  'placeins.sty': ['placeins'],
  'ragged2e.sty': ['ragged2e'],
  'refcount.sty': ['refcount'],
  'report.cls': ['latex', 'latex-base-dev'],
  'rerunfilecheck.sty': ['rerunfilecheck'],
  'scrartcl.cls': ['koma-script'],
  'sectsty.sty': ['sectsty'],
  'setspace.sty': ['setspace'],
  'siunitx.sty': ['siunitx'],
  'soul.sty': ['soul'],
  'standalone.cls': ['standalone'],
  'stringenc.sty': ['stringenc'],
  'subcaption.sty': ['caption'],
  'subfiles.sty': ['subfiles'],
  'tabularray.sty': ['tabularray'],
  'tabularx.sty': ['latex-tools-dev', 'tools'],
  'tcolorbox.sty': ['tcolorbox'],
  'textcomp.sty': ['latex', 'latex-base-dev'],
  'tikz-cd.sty': ['tikz-cd'],
  'tikz.sty': ['pgf'],
  'times.sty': ['psnfss'],
  'titlesec.sty': ['titlesec'],
  'tocloft.sty': ['tocloft'],
  'ulem.sty': ['ulem'],
  'unicode-math.sty': ['unicode-math'],
  'url.sty': ['url'],
  'wrapfig.sty': ['wrapfig'],
  'xcolor.sty': ['xcolor'],
  'xkeyval.sty': ['xkeyval'],
  'xparse.sty': ['l3packages'],
  'xspace.sty': ['latex-tools-dev', 'tools'],
  'xurl.sty': ['xurl'],
  'zref.sty': ['zref'],
};

const lifetime=24*60*60*1000;
type Entry={owners:Map<string,string[]>; sizes:Map<string,number>; dependencies:Map<string,string[]>};
let cached:{stamp:string;until:number;index:Entry}|undefined;

async function stamp(file:string){
  const s=await fs.promises.lstat(file).catch(()=>null);
  if(!s?.isFile()||s.size>64*1024*1024)return null;
  return {key:[file,s.size,s.mtimeMs,s.ctimeMs].join('|'),time:s.mtimeMs};
}

// tlmgr's installed database contains only installed packages. The separate
// repository snapshot maps files that have not yet been installed.
export async function texliveIndex(root:string){
  const local=path.join(root,'tlpkg','texlive.tlpdb');
  const meta=await stamp(local);
  const empty:Entry={owners:new Map(),sizes:new Map(),dependencies:new Map()};
  if(!meta)return empty;
  const installed=await fs.promises.readFile(local,'utf8');
  const location=/^depend opt_location:(\S+)$/m.exec(installed)?.[1];
  const year=/^depend release\/(\d{4})$/m.exec(installed)?.[1];
  if(!location||!year)return empty;
  // MD5 is only tlmgr's filename convention, never a trust or integrity check.
  const key=createHash('md5').update(location).digest('hex');
  const remote=local+'.main.'+key;
  const snapshot=await stamp(remote);
  // Windows file timestamps can be slightly ahead of the millisecond JS clock.
  const age=snapshot ? Date.now()-snapshot.time : Infinity;
  const fresh=snapshot && age>=-1000 && age<lifetime;
  const signature=[meta.key,year,location].join('|')+'|'+(fresh?snapshot.key:'online');
  if(cached?.stamp===signature&&cached.until>Date.now())return cached.index;
  const db=fresh?await fs.promises.readFile(remote,'utf8'):'';
  if(db && /^depend release\/(\d{4})$/m.exec(db)?.[1]===year){
    const present=new Set(Array.from(installed.matchAll(/^name (\S+)$/gm),m=>m[1]));
    let id='',run=false;
    for(const line of db.split(/\r?\n/)){
      if(!line.startsWith(' '))run=line.startsWith('runfiles ');
      if(line.startsWith('name ')){
        id=line.slice(5);
        if(!PACKAGE_ID.test(id))id='';
      }else if(id && run && line.startsWith(' ')){
        const file=line.slice(line.lastIndexOf('/')+1);
        if(!PACKAGE_FILE.test(file))continue;
        const ids=empty.owners.get(file)??[];
        if(ids.length<12&&!ids.includes(id))ids.push(id);
        empty.owners.set(file,ids);
      }else if(id && line.startsWith('containersize ')){
        const bytes=Number(line.slice(14));
        if(Number.isSafeInteger(bytes)&&bytes>0)empty.sizes.set(id,bytes);
      }else if(id && line.startsWith('depend ')){
        const dep=line.slice(7);
        if(PACKAGE_ID.test(dep)&&!present.has(dep)){
          const list=empty.dependencies.get(id)??[];
          if(list.length<64)list.push(dep);
          empty.dependencies.set(id,list);
        }
      }
    }
  }else if(year==='2026' && /^https?:\/\/(?:tlnet\.yihui\.org|mirrors?\.ctan\.org\/systems\/texlive\/tlnet)\/?$/i.test(location)){
    // Never assume a custom repository or another TeX Live year's contents.
    empty.owners=new Map(Object.entries(commonFiles));
  }
  cached={stamp:signature,until:Math.min(Date.now()+lifetime,fresh?snapshot.time+lifetime:Infinity),index:empty};
  return empty;
}

export function invalidateIndex(){cached=undefined;}
