import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { sanitizePath, validateFilename } from './security';

interface Change { name: string; existed: boolean }

function destination(project: string, name: string) {
  if (name !== 'project.json' && !validateFilename(name)) throw new Error('Invalid project save path.');
  const target = path.join(project, sanitizePath(name));
  for (let current = target; ; current = path.dirname(current)) {
    const stat = fs.lstatSync(current, { throwIfNoEntry: false });
    if (stat?.isSymbolicLink()) throw new Error('Project symlinks cannot be edited.');
    if (stat && (current === target ? !stat.isFile() : !stat.isDirectory())) throw new Error('Invalid project file location: ' + name);
    if (current === project) break;
  }
  return target;
}

const journal = (project: string) => path.join(path.dirname(project), '.save-' + path.basename(project));

// Move completed work out of the recovery path before discarding its backups.
function retire(dir: string) {
  const trash = dir + '.finished-' + randomUUID();
  fs.renameSync(dir, trash);
  fs.rmSync(trash, { recursive: true, force: true, maxRetries: 3 });
}

export function recoverProjectSave(project: string) {
  const dir = journal(project);
  const stat = fs.lstatSync(dir, { throwIfNoEntry: false });
  if (!stat) return;
  if (!stat.isDirectory() || stat.isSymbolicLink()) throw new Error('Invalid project save journal.');
  const owner = path.join(dir, 'project');
  if (!fs.lstatSync(owner, { throwIfNoEntry: false })?.isFile() || fs.readFileSync(owner, 'utf8') !== path.basename(project)) {
    throw new Error('An unrecognized folder occupies the project save journal path: ' + dir);
  }
  const plan = path.join(dir, 'plan.json');
  if (fs.existsSync(plan)) {
    const changes: Change[] = JSON.parse(fs.readFileSync(plan, 'utf8'));
    for (let index = changes.length - 1; index >= 0; index--) {
      const change = changes[index];
      const backup = path.join(dir, 'old-' + index);
      if (fs.existsSync(backup)) {
        fs.renameSync(backup, destination(project, change.name));
      } else if (!change.existed && !fs.existsSync(path.join(dir, 'new-' + index))) {
        fs.rmSync(destination(project, change.name), { force: true });
      }
    }
  }
  retire(dir);
}

export function commitProjectFiles(project: string, updates: Map<string, Buffer | string | null>) {
  const dir = journal(project);
  const preparing = fs.mkdtempSync(dir + '.preparing-');
  try {
    fs.writeFileSync(path.join(preparing, 'project'), path.basename(project), { flush: true });
    fs.renameSync(preparing, dir);
  } finally {
    fs.rmSync(preparing, { recursive: true, force: true });
  }
  const changes: Change[] = [];
  try {
    for (const [name, content] of updates) {
      const target = destination(project, name);
      if (fs.existsSync(target)) fs.accessSync(target, fs.constants.W_OK);
      if (content !== null) fs.writeFileSync(path.join(dir, 'new-' + changes.length), content, { flush: true });
      changes.push({ name, existed: fs.existsSync(target) });
    }
    const pending = path.join(dir, 'plan.tmp');
    fs.writeFileSync(pending, JSON.stringify(changes), { flush: true });
    fs.renameSync(pending, path.join(dir, 'plan.json'));
    changes.forEach(({ name, existed }, index) => {
      const target = destination(project, name);
      fs.mkdirSync(path.dirname(target), { recursive: true });
      if (existed) fs.renameSync(target, path.join(dir, 'old-' + index));
      if (updates.get(name) !== null) fs.renameSync(path.join(dir, 'new-' + index), target);
    });
  } catch (error) {
    recoverProjectSave(project);
    throw error;
  }
  retire(dir);
}
