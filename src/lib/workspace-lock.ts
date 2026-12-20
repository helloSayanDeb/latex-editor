import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { PROJECTS_DIR } from './data-path';

// Keep the connection alive across development reloads. The OS releases its
// exclusive file lock when the server exits, including after a crash.
const state = globalThis as typeof globalThis & { vezquillWorkspaceLock?: DatabaseSync };

export function lockWorkspace() {
  if (state.vezquillWorkspaceLock) return;
  fs.mkdirSync(PROJECTS_DIR, { recursive: true });
  const file = path.join(fs.realpathSync(PROJECTS_DIR), '.workspace-lock.sqlite');
  if(fs.lstatSync(file,{throwIfNoEntry:false})?.isSymbolicLink())throw Error('Invalid workspace lock.');
  const db = new DatabaseSync(file);
  if(process.platform!=='win32')fs.chmodSync(file,0o600);
  try {
    db.exec('BEGIN EXCLUSIVE');
    state.vezquillWorkspaceLock = db;
  } catch (error) {
    db.close();
    throw new Error('Could not lock the workspace. Close any other Vezquill server using ' + PROJECTS_DIR, { cause: error });
  }
}
