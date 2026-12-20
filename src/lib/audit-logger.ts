import fs from 'fs';
import path from 'path';

export interface AuditEntry {
  timestamp: string;
  action: 'compile' | 'package_install' | 'export' | 'create_project' | 'delete_project' | 'file_change' | 'snapshot';
  project: string;
  engine?: string;
  durationMs?: number;
  success: boolean;
  details?: Record<string, unknown>;
}

import { PROJECTS_DIR } from './data-path';
const AUDIT_DIR = path.join(PROJECTS_DIR, '.audit');
const AUDIT_FILE = path.join(AUDIT_DIR, 'audit.log');

export function logAuditEvent(entry: Omit<AuditEntry, 'timestamp'>): void {
  try {
    if (fs.lstatSync(PROJECTS_DIR, { throwIfNoEntry: false })?.isSymbolicLink()) return;
    const dirStat = fs.lstatSync(AUDIT_DIR, { throwIfNoEntry: false });
    if (dirStat?.isSymbolicLink()) return;
    if (!dirStat) {
      fs.mkdirSync(AUDIT_DIR, { recursive: true });
    }
    const realProjects = fs.realpathSync(PROJECTS_DIR);
    const realAudit = fs.realpathSync(AUDIT_DIR);
    if (!realAudit.startsWith(realProjects.endsWith(path.sep) ? realProjects : realProjects + path.sep)) return;
    const fileStat = fs.lstatSync(AUDIT_FILE, { throwIfNoEntry: false });
    if (fileStat?.isSymbolicLink()) return;

    const fullEntry: AuditEntry = {
      timestamp: new Date().toISOString(),
      ...entry,
    };

    const line = JSON.stringify(fullEntry) + '\n';
    const size = fileStat?.size || 0;
    if (size && size + Buffer.byteLength(line) > 5 * 1024 * 1024) {
      for (let index = 3; index >= 1; index--) {
        const previous = index === 1 ? AUDIT_FILE : AUDIT_FILE + '.' + (index - 1);
        const next = AUDIT_FILE + '.' + index;
        if (fs.lstatSync(previous, { throwIfNoEntry: false })?.isSymbolicLink()) return;
        if (fs.lstatSync(next, { throwIfNoEntry: false })?.isSymbolicLink()) return;
        if (fs.existsSync(previous)) fs.renameSync(previous, next);
      }
    }
    if(fs.lstatSync(AUDIT_FILE,{throwIfNoEntry:false})?.isSymbolicLink())return;
    fs.appendFileSync(AUDIT_FILE,line,{encoding:'utf8',mode:0o600});
  } catch (err) {
    console.warn('[AuditLogger] Failed to write audit event:', err);
  }
}
