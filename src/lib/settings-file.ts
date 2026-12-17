import path from 'node:path';

export function settingsFile(...parts: string[]) {
  return path.join(...parts, 'vezquill-settings.json');
}
