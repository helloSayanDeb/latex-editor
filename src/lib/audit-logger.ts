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
    if (!fs.existsSync(AUDIT_DIR)) {
      fs.mkdirSync(AUDIT_DIR, { recursive: true });
    }

    const fullEntry: AuditEntry = {
      timestamp: new Date().toISOString(),
      ...entry,
    };

    const line = JSON.stringify(fullEntry) + '\n';
    const size = fs.statSync(AUDIT_FILE, { throwIfNoEntry: false })?.size || 0;
    if (size && size + Buffer.byteLength(line) > 5 * 1024 * 1024) {
      for (let index = 3; index >= 1; index--) {
        const previous = index === 1 ? AUDIT_FILE : AUDIT_FILE + '.' + (index - 1);
        if (fs.existsSync(previous)) fs.renameSync(previous, AUDIT_FILE + '.' + index);
      }
    }
    fs.appendFileSync(AUDIT_FILE, line, 'utf-8');
  } catch (err) {
    console.warn('[AuditLogger] Failed to write audit event:', err);
  }
}
