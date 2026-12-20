import { acquireJob, readRequestJSON } from '@/lib/request-limits';
import { PROJECTS_DIR } from '@/lib/data-path';
import { NextRequest, NextResponse } from 'next/server';
import path from 'path';
import fs from 'fs';
import { querySyncTexEdit,querySyncTexView } from '@/lib/synctex';
import { sanitizeProjectId, sanitizePath, publicErrorMessage } from '@/lib/security';
import { resolveTool } from '@/lib/vezquill-environment';

export async function POST(req: NextRequest) {
  const release = acquireJob('synctex', 2);
  if (!release) return NextResponse.json({ ok: false, error: 'SyncTeX is busy. Retry shortly.' }, { status: 429 });
  try {
    const body = await readRequestJSON(req, 8192);
    if(!body || typeof body !== 'object' || Array.isArray(body)) return NextResponse.json({error:'Expected a JSON object.'},{status:400});
    const { action, projectId = 'default', pdfFile = 'main.pdf', page, x, y } = body;

    let cleanId;
    try {
      if(typeof projectId!=='string'||typeof pdfFile!=='string') throw Error();
      cleanId=sanitizeProjectId(projectId);
      sanitizePath(pdfFile);
    } catch {return NextResponse.json({error:'Invalid project or filename.'},{status:400});}
    if (!resolveTool('synctex')) return NextResponse.json({ ok: false, error: 'The SyncTeX command is missing from your TeX distribution. Install its synctex package/tool, then use Tools → Vezquill setup → Check again. PDF compilation can work without this navigation tool.' }, { status: 503 });
    if (sanitizePath(pdfFile) !== pdfFile || !pdfFile.endsWith('.pdf')) {
      return NextResponse.json({ ok: false, error: 'Invalid SyncTeX filename' }, { status: 400 });
    }
    const cacheDir = path.join(PROJECTS_DIR, cleanId, '.synctex_cache');

    const source = path.join(cacheDir,'source-root.json');
    if (!fs.lstatSync(cacheDir,{throwIfNoEntry:false})?.isDirectory() || !fs.lstatSync(source,{throwIfNoEntry:false})?.isFile()) {
      return NextResponse.json(
        { ok: false, error: 'SyncTeX data not ready. Compile the document first.' },
        { status: 404 }
      );
    }

    if(body.mapId && JSON.parse(fs.readFileSync(path.join(cacheDir,'source-root.json'),'utf8')).mapId!==body.mapId){
      return NextResponse.json({error:'A different build replaced this map. Recompile before navigating.'},{status:409});
    }
    if(action==='view'){
      const file=body.file!==undefined?body.file:body.sourceFile;
      const line=body.line;
      const column=body.column!==undefined?body.column:1;
      if(typeof file!=='string'||sanitizePath(file)!==file||!file.endsWith('.tex')||!Number.isSafeInteger(line)||line<1||!Number.isSafeInteger(column)||column<1)
        return NextResponse.json({error:'Choose a valid source line.'},{status:400});
      const result=await querySyncTexView(cacheDir,pdfFile,file,line,column);
      return result?NextResponse.json({ok:true,result}):NextResponse.json({error:'No PDF location for this line. Try a line of body text.'},{status:404});
    }
    if (action === 'edit') {
      // PDF -> Source
      if (!Number.isInteger(page) || page < 1 || !Number.isFinite(x) || !Number.isFinite(y)) {
        return NextResponse.json({ ok: false, error: 'Page, x, and y coordinates are required' }, { status: 400 });
      }
      const res = await querySyncTexEdit(cacheDir, pdfFile, page, x, y);
      if (!res) {
        return NextResponse.json({ ok: false, error: 'Source line not found for coordinates' }, { status: 404 });
      }
      return NextResponse.json({ ok: true, result: res });
    }

    return NextResponse.json({ ok: false, error: 'Invalid action: choose edit or view' }, { status: 400 });
  } catch (err) {
    return NextResponse.json({ ok: false, error: publicErrorMessage(err, 'SyncTeX lookup failed.') }, { status: 500 });
  } finally {
    release();
  }
}
