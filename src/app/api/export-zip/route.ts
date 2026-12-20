import { readRequestJSON } from '@/lib/request-limits';
import { NextRequest, NextResponse } from 'next/server';
import { zip, strToU8, type Zippable } from 'fflate';
import { sanitizePath, validateFilename, publicErrorMessage } from '@/lib/security';
import { logAuditEvent } from '@/lib/audit-logger';

export async function POST(req: NextRequest) {
  try {
    const body = await readRequestJSON(req);
    const files: Record<string, string> = body.files || {};
    if (!files || typeof files !== 'object' || Array.isArray(files)) {
      throw new Error('Project files are required.');
    }
    if (Object.keys(files).length > 200) {
      throw new Error('Archive export supports up to 200 files.');
    }
    const rawName = typeof body.projectName === 'string' ? body.projectName.trim() : '';
    const projectName = (rawName.replace(/[^a-zA-Z0-9_-]/g, '_').replace(/^_+|_+$/g, '') || 'vezquill-project').slice(0, 100);

    const seen=new Set<string>();
    const entries: Zippable = Object.create(null);

    for (const [relPath, content] of Object.entries(files)) {
      let safePath;
      try {
        safePath=sanitizePath(relPath);
        if(!validateFilename(safePath)||typeof content!=='string'||seen.has(safePath.toLowerCase())) throw Error();
        seen.add(safePath.toLowerCase());
      } catch {return new Response('Invalid or duplicate filename.',{status:400});}
      if (content.startsWith('data:') && content.includes(';base64,')) {
        const base64Data = content.split(';base64,')[1];
        entries[safePath] = Buffer.from(base64Data, 'base64');
      } else {
        entries[safePath] = strToU8(content);
      }
    }

    const zipBuffer = await new Promise<Uint8Array>((resolve, reject) => {
      zip(entries, { level: 9 }, (error, bytes) => error ? reject(error) : resolve(bytes));
    });

    logAuditEvent({ action: 'export', project: projectName, success: true });
    return new NextResponse(new Uint8Array(zipBuffer), {
      status: 200,
      headers: {
        'Content-Type': 'application/zip',
        'Content-Disposition': `attachment; filename="${projectName}.zip"`,
      },
    });
  } catch (err) {
    return NextResponse.json({ ok: false, error: publicErrorMessage(err, 'Failed to export ZIP archive.') }, { status: 500 });
  }
}
