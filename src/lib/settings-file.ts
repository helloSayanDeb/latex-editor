import fs from 'node:fs';
import path from 'node:path';

export function settingsFile(...parts: string[]) {
  const current = path.join(...parts, 'vezquill-settings.json');
  const previous = path.join(...parts, 'lemmata-settings.json');
  return !fs.existsSync(current) && fs.existsSync(previous) ? previous : current;
}
