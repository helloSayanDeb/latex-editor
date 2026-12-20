/** Pure validation shared by browser forms and server APIs. */
export function sanitizePath(userPath: string): string {
  if (typeof userPath !== 'string' || !userPath.trim()) throw new Error('A relative file path is required.');
  const normalized = userPath.replace(/\\/g, '/');
  if (normalized.startsWith('/') || !/^[\p{L}\p{N} _()./-]+$/u.test(normalized)) throw new Error('Invalid relative file path.');
  const segments = normalized.split('/');
  for (const segment of segments) {
    if (!segment || segment.startsWith('.') || segment.startsWith('-') || /[. ]$/.test(segment) || /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(segment)) throw new Error('Hidden, reserved, or traversal paths are not allowed.');
  }
  return segments.join('/');
}
export function sanitizeProjectId(projectId: string): string {
  if (typeof projectId !== 'string' || !/^[a-zA-Z0-9_-]+$/.test(projectId)) throw new Error('Invalid project identifier.');
  return projectId;
}
export const ALLOWED_EXTENSIONS = new Set(['.tex','.bib','.sty','.cls','.bst','.bbx','.cbx','.lbx','.def','.cfg','.fd','.md','.txt','.csv','.dat','.png','.jpg','.jpeg','.pdf','.svg','.eps']);
export function validateFilename(name: string): boolean {
  try {
    const safe = sanitizePath(name);
    return ALLOWED_EXTENSIONS.has(safe.slice(safe.lastIndexOf('.')).toLowerCase());
  } catch { return false; }
}

export function safeExternalUrl(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 2048 || /[\x00-\x1f\x7f]/.test(trimmed)) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

export function isBlockedIpAddress(raw:string):boolean {
  const ip=raw.toLowerCase().replace(/^\[|\]$/g,'');
  if(!ip.includes(':'))return !/^\d+(\.\d+){3}$/.test(ip)||isBlockedPrivateHost(ip);
  try {
    const normalized=new URL('http://['+ip+']/').hostname.slice(1,-1);
    if(normalized.startsWith('::ffff:')){
      const [hi,lo]=normalized.slice(7).split(':').map(x=>parseInt(x,16));
      return isBlockedIpAddress([hi>>8,hi&255,lo>>8,lo&255].join('.'));
    }
    return !/^[23][\da-f]{3}:/.test(normalized)||normalized.startsWith('2001:db8:');
  } catch { return true; }
}

export function isBlockedPrivateHost(rawHost: string): boolean {
  const host = rawHost.toLowerCase().replace(/\.+$/, '');
  if(host.includes('..'))return true;
  if (
    !host ||
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host.endsWith('.home.arpa') ||
    host.endsWith('.lan') ||
    !host.includes('.') ||
    host.includes(':')
  ) {
    return true;
  }
  if (/^\d+\.\d+\.\d+\.\d+$/.test(host)) {
    const parts = host.split('.').map(Number);
    if (parts.some(n => !Number.isInteger(n) || n < 0 || n > 255)) return true;
    const [a, b] = parts;
    if (
      a === 0 ||
      a === 10 ||
      (a === 100 && b >= 64 && b <= 127) ||
      a === 127 ||
      a >= 224 ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && (b === 168 || b === 0)) ||
      (a === 198 && (b === 18 || b === 19))
    ) {
      return true;
    }
  }
  return false;
}

export function publicErrorMessage(err: unknown, fallback: string): string {
  const raw = err instanceof Error ? err.message : typeof err === 'string' ? err : '';
  const stripped = raw.replace(/\r?\n\s*at\s+[\s\S]*$/m, '').trim();
  if (!stripped) return fallback;
  if (
    /\b(?:ENOENT|EACCES|EPERM|EISDIR|ENOTDIR|EEXIST|EBUSY|EMFILE|ENFILE|ENOSPC|EROFS|EXDEV|ERR_[A-Z0-9_]+|SQLITE_[A-Z0-9_]+)\b/i.test(stripped) ||
    /(?:^|[\s'"(:=])(?:[A-Za-z]:\\|\\\\[A-Za-z0-9._-]+\\|\/(?:Users|home|var|tmp|etc|opt|usr|System|Library|private|mnt|srv|root|proc|sys|dev|Volumes)\/)/i.test(stripped)
  ) {
    return fallback;
  }
  return stripped.slice(0, 1000);
}
