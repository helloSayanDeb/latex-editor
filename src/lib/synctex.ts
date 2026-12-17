import { execFile } from 'child_process';
import { promisify } from 'util';
import path from 'path';
import fs from 'fs';
import { configureCompilerEnvironment, resolveTool, sanitizedChildEnv } from './vezquill-environment';

const execute = promisify(execFile);

export interface SyncTexEditResult {
  file: string;
  line: number;
  column: number;
}

/**
 * PDF -> Source: find source file and line for clicked page and coordinates
 */
export async function querySyncTexEdit(
  workDir: string,
  pdfFile: string,
  page: number,
  x: number,
  y: number
): Promise<SyncTexEditResult | null> {
  configureCompilerEnvironment();
  try {
    const fullPdf = path.join(workDir, pdfFile);
    if (!fs.existsSync(fullPdf)) return null;

    const executable = resolveTool('synctex'); if (!executable) return null;
    const { stdout: out } = await execute(executable, ['edit', '-o', `${page}:${x}:${y}:${pdfFile}`], { cwd: workDir, timeout: 5000, maxBuffer: 256 * 1024, windowsHide: true, env: sanitizedChildEnv() });

    let line = 1;
    let column = 1;
    let file = 'main.tex';

    const lineMatch = out.match(/Line:(\d+)/i);
    if (!lineMatch) return null;
    if (lineMatch) line = parseInt(lineMatch[1], 10);

    const colMatch = out.match(/Column:(\d+)/i);
    if (colMatch) column = parseInt(colMatch[1], 10);

    const fileMatch = out.match(/Input:([^\r\n]+)/i);
    if (!fileMatch) return null;
    if (fileMatch) {
      const rootFile = path.join(workDir, 'source-root.json');
      if (!fs.existsSync(rootFile)) return null;
      const root = JSON.parse(fs.readFileSync(rootFile, 'utf8')).root;
      file = path.relative(root, fileMatch[1].trim()).replace(/\\/g, '/');
      if (file.startsWith('../') || path.isAbsolute(file)) return null;
    }

    return { file, line, column };
  } catch {
    return null;
  }
}

export async function querySyncTexView(dir:string,pdf:string,file:string,line:number,column:number){
  configureCompilerEnvironment();
  try {
    const tool=resolveTool('synctex');
    if(!tool)return null;
    const {root}=JSON.parse(fs.readFileSync(path.join(dir,'source-root.json'),'utf8'));
    const source=path.join(root,file).replaceAll('\\','/');
    const { stdout: output } = await execute(tool,['view','-i',line+':'+column+':'+source,'-o',pdf],{cwd:dir,encoding:'utf8',timeout:5000,maxBuffer:256*1024,windowsHide:true,env:sanitizedChildEnv()});
    const page=Number(output.match(/^Page:(\d+)/m)?.[1]);
    const x=Number(output.match(/^x:([\d.-]+)/m)?.[1]);
    const y=Number(output.match(/^y:([\d.-]+)/m)?.[1]);
    return page>0&&Number.isFinite(x)&&Number.isFinite(y)?{page,x,y}:null;
  } catch {
    return null;
  }
}
