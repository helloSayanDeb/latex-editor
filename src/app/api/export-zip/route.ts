import { readRequestJSON } from '@/lib/request-limits';
import { NextRequest, NextResponse } from 'next/server';
import { zip, strToU8, type Zippable } from 'fflate';
import { sanitizePath, validateFilename } from '@/lib/security';
import { logAuditEvent } from '@/lib/audit-logger';

export async function POST(req: NextRequest) {
  try {
    const body = await readRequestJSON(req);
    const files: Record<string, string> = body.files || {};
    const projectName = (body.projectName || 'latex-project').replace(/[^a-zA-Z0-9_-]/g, '_');

    for (const name of Object.keys(files)) { if (!validateFilename(name)) throw new Error('Invalid archive file path.'); sanitizePath(name); }
    const entries: Zippable = Object.create(null);

    for (const [relPath, content] of Object.entries(files)) {
      if (typeof content === 'string' && content.startsWith('data:') && content.includes(';base64,')) {
        const base64Data = content.split(';base64,')[1];
        entries[relPath] = Buffer.from(base64Data, 'base64');
      } else if (typeof content === 'string') {
        entries[relPath] = strToU8(content);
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
    return NextResponse.json({ ok: false, error: (err as Error).message }, { status: 500 });
  }
}
