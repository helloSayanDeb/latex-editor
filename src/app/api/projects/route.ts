import { notifyServerActivity, readRequestJSON } from '@/lib/request-limits';
import { NextRequest, NextResponse } from 'next/server';
import { listProjects, saveProject, ensureDefaultProject, WELCOME_LATEX_CONTENT, WELCOME_BIB_CONTENT, defaultEngine } from '@/lib/project-store';
import { sanitizeProjectId, publicErrorMessage } from '@/lib/security';
import { logAuditEvent } from '@/lib/audit-logger';

export async function GET() {
  try {
    ensureDefaultProject();
    const projects = listProjects();
    return NextResponse.json({ ok: true, projects });
  } catch (err) {
    return NextResponse.json({ ok: false, error: publicErrorMessage(err, 'Failed to list projects.') }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await readRequestJSON(req);
    const name = typeof body.name === 'string' ? body.name.trim().slice(0,100) || 'Untitled Project' : 'Untitled Project';
    const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0,60) || 'project';
    const id = sanitizeProjectId(slug) + '-' + crypto.randomUUID();
    const engine = ['pdflatex', 'xelatex', 'lualatex'].includes(body.engine) ? body.engine : defaultEngine();

    const files: Record<string, string> = body.files || {
      'main.tex': body.initialTex || WELCOME_LATEX_CONTENT,
      'references.bib': WELCOME_BIB_CONTENT,
    };

    const metadata = saveProject(id, {
      name,
      engine,
      mainFile: body.mainFile || 'main.tex',
      buildRecipe: body.buildRecipe,
      autoCompile: body.autoCompile,
      files,
    });
    notifyServerActivity();

    logAuditEvent({
      action: 'create_project',
      project: id,
      success: true,
      details: { name, engine },
    });

    return NextResponse.json({ ok: true, metadata, id });
  } catch (err) {
    return NextResponse.json({ ok: false, error: publicErrorMessage(err, 'Failed to create project.') }, { status: 500 });
  }
}
