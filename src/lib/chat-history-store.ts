import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  normalizeWriteOptions,
  sanitizeFollowUps,
  type AIAssistantMode,
  type AIWriteOptions,
} from './ai-conversation';

export type ChatProvider = 'gemini' | 'openai' | 'openrouter' | 'anthropic' | 'ollama' | 'lmstudio';

export interface ChatHistoryEditTarget {
  project: string;
  file: string;
  document: string;
  from: number;
  to: number;
}

export interface ChatHistoryImage {
  data: string;
  mimeType: 'image/png' | 'image/jpeg' | 'image/webp';
  name: string;
  width: number;
  height: number;
}

export interface ChatHistoryWebSource {
  id: string;
  url: string;
  title: string;
  retrievedAt?: string;
}

export interface ChatHistoryMessage {
  id: string;
  sender: 'user' | 'assistant';
  content: string;
  reasoning?: string;
  isAcademic: boolean;
  contextSnippet?: string;
  contextScope?: 'selection' | 'document';
  contextFile?: string;
  timestamp: string;
  mode?: AIAssistantMode;
  writeOptions?: AIWriteOptions;
  followUps?: string[];
  editTarget?: ChatHistoryEditTarget;
  editOutcome?: 'proposed' | 'accepted' | 'rejected' | 'saved';
  error?: boolean;
  stopped?: boolean;
  sources?: ChatHistoryWebSource[];
  elapsedSeconds?: number;
  provider?: ChatProvider;
  model?: string;
  image?: ChatHistoryImage;
}

export interface ChatHistorySession {
  schema: 1;
  id: string;
  title: string;
  autoTitled: boolean;
  pinned: boolean;
  projectId: string;
  projectName: string;
  provider: ChatProvider;
  model: string;
  lastMode?: AIAssistantMode;
  createdAt: string;
  updatedAt: string;
  messages: ChatHistoryMessage[];
}

export interface ChatHistorySummary {
  id: string;
  title: string;
  autoTitled: boolean;
  pinned: boolean;
  projectId: string;
  projectName: string;
  provider: ChatProvider;
  model: string;
  createdAt: string;
  updatedAt: string;
  messageCount: number;
  preview: string;
}

interface ChatHistoryIndex {
  schema: 1;
  updatedAt: string;
  sessions: ChatHistorySummary[];
}

const VALID_PROVIDERS: readonly ChatProvider[] = ['gemini', 'openai', 'openrouter', 'anthropic', 'ollama', 'lmstudio'];
const VALID_IMAGE_MIMES = new Set(['image/png', 'image/jpeg', 'image/webp']);
const VALID_EDIT_OUTCOMES = new Set(['proposed', 'accepted', 'rejected', 'saved']);
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SECRET_KEY_RE = /^(apiKey|encryptedKey|masterPass|api_key|encrypted_key|master_pass|authorization|x-goog-api-key|crawlerToken|crawler_token|encryptedCrawlerToken|encrypted_crawler_token|x-crawler-token|VEZQUILL_CRAWL_TOKEN)$/i;
const MAX_MESSAGES = 500;
const MAX_TITLE_LENGTH = 160;
const MAX_AUTO_TITLE_LENGTH = 72;
const MAX_SCRUB_DEPTH = 32;

function sameFsPath(a: string, b: string): boolean {
  const ra = path.resolve(a);
  const rb = path.resolve(b);
  return process.platform === 'win32' ? ra.toLowerCase() === rb.toLowerCase() : ra === rb;
}

export function osChatHistoryDir(): string {
  if (process.platform === 'win32') {
    const localAppData = process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
    return path.join(localAppData, 'Vezquill', 'chat-history');
  }
  if (process.platform === 'darwin') {
    return path.join(os.homedir(), 'Library', 'Application Support', 'Vezquill', 'chat-history');
  }
  const xdgDataHome = process.env.XDG_DATA_HOME || path.join(os.homedir(), '.local', 'share');
  return path.join(xdgDataHome, 'Vezquill', 'chat-history');
}

export function chatHistoryDir(): string {
  const explicit = process.env.VEZQUILL_CHAT_HISTORY_DIR?.trim();
  if (explicit) return path.resolve(explicit);

  const dataDir = process.env.VEZQUILL_DATA_DIR?.trim();
  if (dataDir) {
    const appRoot = process.env.VEZQUILL_APP_ROOT?.trim();
    const matchesAppRoot = Boolean(appRoot && sameFsPath(dataDir, appRoot));
    const matchesCwd = sameFsPath(dataDir, process.cwd());
    if ((process.platform === 'darwin' && process.env.VEZQUILL_MANAGED === '1') || (!matchesAppRoot && !matchesCwd)) {
      return path.join(path.resolve(dataDir), 'chat-history');
    }
  }

  return osChatHistoryDir();
}

export function isValidSessionId(id: string): boolean {
  return typeof id === 'string' && UUID_RE.test(id);
}

function assertNotSymlink(targetPath: string, label: string): void {
  const stat = fs.lstatSync(targetPath, { throwIfNoEntry: false });
  if (stat?.isSymbolicLink()) {
    throw new Error(`Refusing symlinked ${label}: ${targetPath}`);
  }
}

let migratingLegacyHistory = false;

function migrateLegacyChatHistoryIfNeeded(targetBaseDir: string): void {
  if (migratingLegacyHistory) return;
  if (process.env.VEZQUILL_CHAT_HISTORY_DIR?.trim()) return;
  const dataDir = process.env.VEZQUILL_DATA_DIR?.trim();
  if (!dataDir) return;

  const legacyBaseDir = process.platform === 'darwin' && process.env.VEZQUILL_MANAGED === '1' &&
    sameFsPath(dataDir, path.join(os.homedir(), 'Applications', 'Vezquill'))
    ? osChatHistoryDir() : path.join(path.resolve(dataDir), 'chat-history');
  if (sameFsPath(legacyBaseDir, targetBaseDir)) return;

  const legacyBaseStat = fs.lstatSync(legacyBaseDir, { throwIfNoEntry: false });
  if (!legacyBaseStat || legacyBaseStat.isSymbolicLink() || !legacyBaseStat.isDirectory()) return;

  const legacySessionsDir = path.join(legacyBaseDir, 'sessions');
  const legacySessionsStat = fs.lstatSync(legacySessionsDir, { throwIfNoEntry: false });
  if (!legacySessionsStat || legacySessionsStat.isSymbolicLink() || !legacySessionsStat.isDirectory()) return;

  migratingLegacyHistory = true;
  try {
    const entries = fs.readdirSync(legacySessionsDir, { withFileTypes: true });
    const imported = new Map<string, Buffer>();
    const targetSessionsDir = path.join(targetBaseDir, 'sessions');
    const targetIndexPath = path.join(targetBaseDir, 'index.json');

    for (const entry of entries) {
      if (entry.isSymbolicLink() || !entry.isFile()) continue;
      if (!entry.name.toLowerCase().endsWith('.json')) continue;
      const stem = entry.name.slice(0, -5);
      if (!isValidSessionId(stem)) continue;

      const srcFile = path.join(legacySessionsDir, entry.name);
      const srcStat = fs.lstatSync(srcFile, { throwIfNoEntry: false });
      if (!srcStat || srcStat.isSymbolicLink() || !srcStat.isFile()) continue;

      assertNotSymlink(targetBaseDir, 'chat history directory');
      assertNotSymlink(targetSessionsDir, 'chat history sessions directory');
      if (!fs.existsSync(targetBaseDir)) fs.mkdirSync(targetBaseDir, { recursive: true, mode: 0o700 });
      if (!fs.existsSync(targetSessionsDir)) fs.mkdirSync(targetSessionsDir, { recursive: true, mode: 0o700 });

      const bytes = fs.readFileSync(srcFile);
      let raw;
      try { raw = JSON.parse(bytes.toString('utf8')); } catch { continue; }
      if (!parseSessionObject(raw, stem)) continue;
      let destFile = path.join(targetSessionsDir, stem.toLowerCase() + '.json');
      assertNotSymlink(destFile, 'chat history session file');
      let content = bytes;
      if (fs.existsSync(destFile) && !fs.readFileSync(destFile).equals(bytes)) {
        // A distinct chat can have the same ID after restoring a backup.
        // Give that copy a stable ID so interrupted imports remain idempotent.
        const hex = crypto.createHash('sha256').update(bytes).digest('hex');
        const id = [hex.slice(0,8),hex.slice(8,12),hex.slice(12,16),hex.slice(16,20),hex.slice(20,32)].join('-');
        destFile = path.join(targetSessionsDir, id + '.json');
        assertNotSymlink(destFile, 'chat history session file');
        content = Buffer.from(JSON.stringify({...raw,id}));
      }
      if (!fs.existsSync(destFile)) {
        const tmp = destFile + '.tmp-' + crypto.randomUUID();
        try {
          fs.writeFileSync(tmp, content, {mode:0o600, flag:'wx', flush:true});
          fs.linkSync(tmp, destFile);
        } finally { fs.rmSync(tmp, {force:true}); }
      }
      if (fs.readFileSync(destFile).equals(content)) imported.set(srcFile, bytes);
    }

    if (imported.size) {
      assertNotSymlink(targetIndexPath, 'chat history index');
      const summaries: ChatHistorySummary[] = [];
      for (const entry of fs.readdirSync(targetSessionsDir, { withFileTypes: true })) {
        if (entry.isSymbolicLink() || !entry.isFile() || !entry.name.toLowerCase().endsWith('.json')) continue;
        const stem = entry.name.slice(0, -5);
        if (!isValidSessionId(stem)) continue;
        const fullPath = path.join(targetSessionsDir, entry.name);
        try {
          const parsed = JSON.parse(fs.readFileSync(fullPath, 'utf8'));
          const session = parseSessionObject(parsed, stem);
          if (session) summaries.push(toSummary(session));
        } catch {}
      }
      atomicWriteJson(targetIndexPath, {
        schema: 1,
        updatedAt: new Date().toISOString(),
        sessions: sortSummaries(summaries),
      } satisfies ChatHistoryIndex);
    }
    // Keep originals until both session files and the rebuilt index are durable.
    for (const [file, original] of imported) {
      if (fs.lstatSync(file,{throwIfNoEntry:false})?.isFile() && fs.readFileSync(file).equals(original))
        fs.unlinkSync(file);
    }
    if (fs.readdirSync(legacySessionsDir).length === 0) {
      try { fs.rmdirSync(legacySessionsDir); } catch {}
      const legacyIndexPath = path.join(legacyBaseDir, 'index.json');
      const legacyIndexStat = fs.lstatSync(legacyIndexPath, { throwIfNoEntry: false });
      if (legacyIndexStat && !legacyIndexStat.isSymbolicLink() && legacyIndexStat.isFile()) {
        try { fs.rmSync(legacyIndexPath, { force: true }); } catch {}
      }
      if (fs.existsSync(legacyBaseDir) && fs.readdirSync(legacyBaseDir).length === 0) {
        try { fs.rmdirSync(legacyBaseDir); } catch {}
      }
    }

  } finally {
    migratingLegacyHistory = false;
  }
}

function ensureStorageLayout(): { baseDir: string; sessionsDir: string; indexPath: string } {
  const baseDir = chatHistoryDir();
  migrateLegacyChatHistoryIfNeeded(baseDir);
  const sessionsDir = path.join(baseDir, 'sessions');
  const indexPath = path.join(baseDir, 'index.json');

  assertNotSymlink(baseDir, 'chat history directory');
  assertNotSymlink(sessionsDir, 'chat history sessions directory');
  assertNotSymlink(indexPath, 'chat history index');

  if (!fs.existsSync(/*turbopackIgnore: true*/ baseDir)) {
    fs.mkdirSync(baseDir, { recursive: true, mode: 0o700 });
  }
  if (!fs.existsSync(/*turbopackIgnore: true*/ sessionsDir)) {
    fs.mkdirSync(sessionsDir, { recursive: true, mode: 0o700 });
  }
  assertNotSymlink(baseDir, 'chat history directory');
  assertNotSymlink(sessionsDir, 'chat history sessions directory');
  assertNotSymlink(indexPath, 'chat history index');

  return { baseDir, sessionsDir, indexPath };
}

function inspectStoragePaths(): { baseDir: string; sessionsDir: string; indexPath: string } {
  const baseDir = chatHistoryDir();
  migrateLegacyChatHistoryIfNeeded(baseDir);
  const sessionsDir = path.join(baseDir, 'sessions');
  const indexPath = path.join(baseDir, 'index.json');

  assertNotSymlink(baseDir, 'chat history directory');
  assertNotSymlink(sessionsDir, 'chat history sessions directory');
  assertNotSymlink(indexPath, 'chat history index');

  return { baseDir, sessionsDir, indexPath };
}

function sessionFilePath(id: string): string {
  if (!isValidSessionId(id)) {
    throw new Error('Invalid chat session ID.');
  }
  const { sessionsDir } = inspectStoragePaths();
  const filePath = path.join(sessionsDir, `${id.toLowerCase()}.json`);
  assertNotSymlink(filePath, 'chat history session file');
  return filePath;
}

function redactTokenStrings(text: string): string {
  return text
    .replace(/\bBearer\s+[A-Za-z0-9._+/=-]+/gi, 'Bearer [redacted]')
    .replace(/(?:x-crawler-token\s*[:=]\s*|VEZQUILL_CRAWL_TOKEN\s*=\s*)[^\s"']+/gi, '[redacted]')
    .replace(/\b(?:AIza[\w-]{20,}|sk-[\w-]{16,})\b/g, '[redacted]');
}

export function scrubSecrets<T>(value: T): T {
  const seen = new WeakSet<object>();

  function visit(node: unknown, depth: number): unknown {
    if (node === null || node === undefined) return node;
    if (typeof node === 'string') return redactTokenStrings(node);
    if (typeof node !== 'object') return node;
    if (depth >= MAX_SCRUB_DEPTH) return undefined;

    if (seen.has(node)) return undefined;
    seen.add(node);

    try {
      if (Array.isArray(node)) {
        const out: unknown[] = [];
        for (const item of node) {
          out.push(visit(item, depth + 1));
        }
        return out;
      }

      const src = node as Record<string, unknown>;
      const out: Record<string, unknown> = {};
      for (const [key, val] of Object.entries(src)) {
        if (SECRET_KEY_RE.test(key)) continue;
        if (val === undefined) continue;
        const scrubbed = visit(val, depth + 1);
        if (scrubbed !== undefined) {
          out[key] = scrubbed;
        }
      }
      return out;
    } finally {
      seen.delete(node);
    }
  }

  return visit(value, 0) as T;
}

function normalizeProvider(value: unknown): ChatProvider {
  if (typeof value === 'string' && (VALID_PROVIDERS as readonly string[]).includes(value)) {
    return value as ChatProvider;
  }
  return 'gemini';
}

function clampTitle(raw: string): string {
  const collapsed = raw.replace(/\s+/g, ' ').trim();
  if (!collapsed) return 'New conversation';
  return collapsed.slice(0, MAX_TITLE_LENGTH);
}

export function deriveAutoTitle(messages: ChatHistoryMessage[], fallback = 'New conversation'): string {
  if (Array.isArray(messages)) {
    for (const msg of messages) {
      if (!msg || msg.sender !== 'user' || msg.id === 'welcome') continue;
      if (typeof msg.content !== 'string') continue;
      const collapsed = msg.content.replace(/\s+/g, ' ').trim();
      if (collapsed) {
        return collapsed.slice(0, MAX_AUTO_TITLE_LENGTH);
      }
    }
  }
  return clampTitle(fallback);
}

function normalizeIsoTimestamp(value: unknown, fallback: string): string {
  if (typeof value === 'string' && value.trim()) {
    const ms = Date.parse(value);
    if (Number.isFinite(ms)) return new Date(ms).toISOString();
  }
  return fallback;
}

function normalizeEditTarget(raw: unknown): ChatHistoryEditTarget | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const t = raw as Record<string, unknown>;
  if (
    typeof t.project !== 'string' ||
    typeof t.file !== 'string' ||
    typeof t.document !== 'string' ||
    typeof t.from !== 'number' ||
    typeof t.to !== 'number' ||
    !Number.isFinite(t.from) ||
    !Number.isFinite(t.to)
  ) {
    return undefined;
  }
  return {
    project: t.project,
    file: t.file,
    document: t.document,
    from: Math.max(0, Math.floor(t.from)),
    to: Math.max(0, Math.floor(t.to)),
  };
}

function normalizeImage(raw: unknown): ChatHistoryImage | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const img = raw as Record<string, unknown>;
  if (
    typeof img.data !== 'string' ||
    typeof img.mimeType !== 'string' ||
    !VALID_IMAGE_MIMES.has(img.mimeType) ||
    typeof img.name !== 'string' ||
    typeof img.width !== 'number' ||
    typeof img.height !== 'number' ||
    !Number.isFinite(img.width) ||
    !Number.isFinite(img.height)
  ) {
    return undefined;
  }
  return {
    data: img.data,
    mimeType: img.mimeType as ChatHistoryImage['mimeType'],
    name: img.name.slice(0, 120),
    width: Math.max(1, Math.round(img.width)),
    height: Math.max(1, Math.round(img.height)),
  };
}

function normalizeMessageSources(raw: unknown): ChatHistoryWebSource[] | undefined {
  if (!Array.isArray(raw) || raw.length === 0) return undefined;
  const out: ChatHistoryWebSource[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const obj = item as Record<string, unknown>;
    const rawUrl = typeof obj.url === 'string' ? obj.url.trim() : '';
    if (!rawUrl || seen.has(rawUrl)) continue;
    try {
      const parsed = new URL(rawUrl);
      if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') continue;
    } catch { continue; }
    seen.add(rawUrl);
    const title = typeof obj.title === 'string' && obj.title.trim() ? obj.title.trim().slice(0, 220) : rawUrl;
    const id = typeof obj.id === 'string' && obj.id.trim() ? obj.id.trim().slice(0, 32) : `S${out.length + 1}`;
    const retrievedAt = typeof obj.retrievedAt === 'string' && obj.retrievedAt.trim() ? obj.retrievedAt.trim().slice(0, 64) : undefined;
    out.push({ id, url: rawUrl, title, ...(retrievedAt ? { retrievedAt } : {}) });
    if (out.length >= 20) break;
  }
  return out.length > 0 ? out : undefined;
}

function normalizeMessages(rawMessages: unknown[]): ChatHistoryMessage[] {
  const sliced = rawMessages.slice(-MAX_MESSAGES);
  const nowIso = new Date().toISOString();
  const normalized: ChatHistoryMessage[] = [];

  for (let i = 0; i < sliced.length; i++) {
    const raw = sliced[i];
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) continue;
    const m = scrubSecrets(raw as Record<string, unknown>);
    const sender = m.sender === 'assistant' ? 'assistant' : m.sender === 'user' ? 'user' : null;
    if (!sender) continue;
    if (typeof m.content !== 'string') continue;

    const msg: ChatHistoryMessage = {
      id: typeof m.id === 'string' && m.id.trim() ? m.id.trim().slice(0, 128) : `msg-${i + 1}-${crypto.randomUUID()}`,
      sender,
      content: m.content,
      isAcademic: typeof m.isAcademic === 'boolean' ? m.isAcademic : true,
      timestamp: typeof m.timestamp === 'string' && m.timestamp.trim() ? m.timestamp.trim() : nowIso,
    };

    if (typeof m.reasoning === 'string' && m.reasoning.length > 0) msg.reasoning = m.reasoning;
    if (typeof m.contextSnippet === 'string' && m.contextSnippet.length > 0) msg.contextSnippet = m.contextSnippet;
    if (m.contextScope === 'selection' || m.contextScope === 'document') msg.contextScope = m.contextScope;
    if (typeof m.contextFile === 'string' && m.contextFile.trim()) msg.contextFile = m.contextFile.trim().slice(0, 240);
    const editTarget = normalizeEditTarget(m.editTarget);
    if (editTarget) msg.editTarget = editTarget;
    if (typeof m.editOutcome === 'string' && VALID_EDIT_OUTCOMES.has(m.editOutcome)) {
      msg.editOutcome = m.editOutcome as ChatHistoryMessage['editOutcome'];
    }
    if (m.error === true) msg.error = true;
    if (m.stopped === true) msg.stopped = true;
    if (typeof m.elapsedSeconds === 'number' && Number.isFinite(m.elapsedSeconds) && m.elapsedSeconds >= 0) {
      msg.elapsedSeconds = m.elapsedSeconds;
    }
    if (typeof m.provider === 'string' && (VALID_PROVIDERS as readonly string[]).includes(m.provider)) {
      msg.provider = m.provider as ChatProvider;
    }
    if (typeof m.model === 'string' && m.model.trim()) {
      msg.model = m.model.trim().slice(0, 200);
    }
    const image = normalizeImage(m.image);
    if (image) msg.image = image;
    const sources = normalizeMessageSources(m.sources);
    if (sources) msg.sources = sources;
    if (m.mode === 'ask' || m.mode === 'write' || m.mode === 'edit') {
      msg.mode = m.mode;
    }
    if (msg.mode === 'write' && m.writeOptions && typeof m.writeOptions === 'object' && !Array.isArray(m.writeOptions)) {
      msg.writeOptions = normalizeWriteOptions(m.writeOptions);
    }
    if (sender === 'assistant' && !msg.error && !msg.stopped && Array.isArray(m.followUps)) {
      const cleanedFollowUps = sanitizeFollowUps(m.followUps);
      if (cleanedFollowUps.length > 0) msg.followUps = cleanedFollowUps;
    }

    normalized.push(msg);
  }

  return normalized;
}

function buildPreview(messages: ChatHistoryMessage[]): string {
  const nonWelcome = messages.filter(m => m.id !== 'welcome' && m.content.trim().length > 0);
  const candidate = nonWelcome[nonWelcome.length - 1] ?? messages[messages.length - 1];
  if (!candidate) return '';
  return candidate.content.replace(/\s+/g, ' ').trim().slice(0, 180);
}

function toSummary(session: ChatHistorySession): ChatHistorySummary {
  const nonWelcomeCount = session.messages.filter(m => m.id !== 'welcome').length;
  return {
    id: session.id,
    title: session.title,
    autoTitled: session.autoTitled,
    pinned: session.pinned,
    projectId: session.projectId,
    projectName: session.projectName,
    provider: session.provider,
    model: session.model,
    createdAt: session.createdAt,
    updatedAt: session.updatedAt,
    messageCount: nonWelcomeCount > 0 ? nonWelcomeCount : session.messages.length,
    preview: buildPreview(session.messages),
  };
}

function sortSummaries(summaries: ChatHistorySummary[]): ChatHistorySummary[] {
  return [...summaries].sort((a, b) => {
    if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
    const diff = Date.parse(b.updatedAt) - Date.parse(a.updatedAt);
    if (Number.isFinite(diff) && diff !== 0) return diff;
    return b.updatedAt.localeCompare(a.updatedAt);
  });
}

function atomicWriteJson(filePath: string, data: unknown): void {
  const dir = path.dirname(filePath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  }
  assertNotSymlink(dir, 'target directory');
  assertNotSymlink(filePath, 'target file');

  const tmp = `${filePath}.${crypto.randomUUID()}.tmp`;
  try {
    fs.writeFileSync(tmp, JSON.stringify(data, null, 2), {
      encoding: 'utf8',
      flag: 'wx',
      mode: 0o600,
      flush: true,
    });
    fs.renameSync(tmp, filePath);
  } finally {
    fs.rmSync(tmp, { force: true });
  }
}

function parseSessionObject(raw: unknown, expectedId?: string): ChatHistorySession | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = scrubSecrets(raw as Record<string, unknown>);
  if (obj.schema !== 1) return null;
  const id = typeof obj.id === 'string' ? obj.id.toLowerCase() : '';
  if (!isValidSessionId(id)) return null;
  if (expectedId && id !== expectedId.toLowerCase()) return null;
  if (!Array.isArray(obj.messages)) return null;

  const nowIso = new Date().toISOString();
  const messages = normalizeMessages(obj.messages);
  const autoTitled = typeof obj.autoTitled === 'boolean' ? obj.autoTitled : true;
  const rawTitle = typeof obj.title === 'string' ? obj.title : '';
  const title = rawTitle.trim() ? clampTitle(rawTitle) : deriveAutoTitle(messages);

  return {
    schema: 1,
    id,
    title,
    autoTitled,
    pinned: Boolean(obj.pinned),
    projectId: typeof obj.projectId === 'string' && obj.projectId.trim() ? obj.projectId.trim().slice(0, 200) : 'default',
    projectName: typeof obj.projectName === 'string' && obj.projectName.trim() ? obj.projectName.trim().slice(0, 200) : 'Default Workspace',
    provider: normalizeProvider(obj.provider),
    model: typeof obj.model === 'string' ? obj.model.trim().slice(0, 200) : '',
    ...(obj.lastMode === 'ask' || obj.lastMode === 'write' || obj.lastMode === 'edit' ? { lastMode: obj.lastMode } : {}),
    createdAt: normalizeIsoTimestamp(obj.createdAt, nowIso),
    updatedAt: normalizeIsoTimestamp(obj.updatedAt, nowIso),
    messages,
  };
}

function rebuildIndex(): ChatHistoryIndex {
  const { baseDir, sessionsDir, indexPath } = inspectStoragePaths();
  const summaries: ChatHistorySummary[] = [];

  if (fs.existsSync(sessionsDir)) {
    const entries = fs.readdirSync(sessionsDir, { withFileTypes: true });
    for (const entry of entries) {
      if (entry.isSymbolicLink() || !entry.isFile()) continue;
      if (!entry.name.toLowerCase().endsWith('.json')) continue;
      const stem = entry.name.slice(0, -5);
      if (!isValidSessionId(stem)) continue;

      const fullPath = path.join(sessionsDir, entry.name);
      assertNotSymlink(fullPath, 'chat history session file');
      try {
        const parsed = JSON.parse(fs.readFileSync(fullPath, 'utf8'));
        const session = parseSessionObject(parsed, stem);
        if (session) {
          summaries.push(toSummary(session));
        }
      } catch {
        // Ignore corrupted session files during index rebuild.
      }
    }
  }

  const nextIndex: ChatHistoryIndex = {
    schema: 1,
    updatedAt: new Date().toISOString(),
    sessions: sortSummaries(summaries),
  };

  if (fs.existsSync(baseDir) || summaries.length > 0) {
    ensureStorageLayout();
    atomicWriteJson(indexPath, nextIndex);
  }

  return nextIndex;
}

function isValidSummary(item: unknown): item is ChatHistorySummary {
  if (!item || typeof item !== 'object' || Array.isArray(item)) return false;
  const s = item as Record<string, unknown>;
  return (
    typeof s.id === 'string' &&
    isValidSessionId(s.id) &&
    typeof s.title === 'string' &&
    typeof s.autoTitled === 'boolean' &&
    typeof s.pinned === 'boolean' &&
    typeof s.projectId === 'string' &&
    typeof s.projectName === 'string' &&
    typeof s.provider === 'string' &&
    (VALID_PROVIDERS as readonly string[]).includes(s.provider) &&
    typeof s.model === 'string' &&
    typeof s.createdAt === 'string' &&
    typeof s.updatedAt === 'string' &&
    typeof s.messageCount === 'number' &&
    typeof s.preview === 'string'
  );
}

function readIndex(): ChatHistoryIndex {
  const { baseDir, sessionsDir, indexPath } = inspectStoragePaths();
  if (!fs.existsSync(baseDir) && !fs.existsSync(sessionsDir)) {
    return { schema: 1, updatedAt: new Date().toISOString(), sessions: [] };
  }

  if (!fs.existsSync(indexPath)) {
    return rebuildIndex();
  }

  try {
    const parsed = JSON.parse(fs.readFileSync(indexPath, 'utf8')) as Partial<ChatHistoryIndex>;
    if (!parsed || parsed.schema !== 1 || !Array.isArray(parsed.sessions)) {
      return rebuildIndex();
    }

    const seenIds = new Set<string>();
    const validSummaries: ChatHistorySummary[] = [];
    for (const item of parsed.sessions) {
      if (!isValidSummary(item)) {
        return rebuildIndex();
      }
      const normalizedId = item.id.toLowerCase();
      if (seenIds.has(normalizedId)) {
        return rebuildIndex();
      }
      seenIds.add(normalizedId);

      const filePath = path.join(sessionsDir, `${normalizedId}.json`);
      assertNotSymlink(filePath, 'chat history session file');
      if (!fs.existsSync(filePath)) {
        return rebuildIndex();
      }
      validSummaries.push(scrubSecrets({ ...item, id: normalizedId }));
    }

    // Also self-heal if untracked valid UUID session files exist on disk.
    if (fs.existsSync(sessionsDir)) {
      const diskSessionCount = fs
        .readdirSync(sessionsDir, { withFileTypes: true })
        .filter(
          entry =>
            !entry.isSymbolicLink() &&
            entry.isFile() &&
            entry.name.toLowerCase().endsWith('.json') &&
            isValidSessionId(entry.name.slice(0, -5))
        ).length;
      if (diskSessionCount > validSummaries.length) {
        return rebuildIndex();
      }
    }

    return {
      schema: 1,
      updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : new Date().toISOString(),
      sessions: sortSummaries(validSummaries),
    };
  } catch (err) {
    if (err instanceof Error && err.message.startsWith('Refusing symlinked')) {
      throw err;
    }
    return rebuildIndex();
  }
}

export function getChatHistoryStorageBytes(): number {
  const baseDir = chatHistoryDir();
  migrateLegacyChatHistoryIfNeeded(baseDir);
  assertNotSymlink(baseDir, 'chat history directory');
  if (!fs.existsSync(/*turbopackIgnore: true*/ baseDir)) return 0;

  let total = 0;
  const stack = [baseDir];
  while (stack.length > 0) {
    const current = stack.pop()!;
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(current, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const entry of entries) {
      if (entry.isSymbolicLink()) continue;
      const fullPath = path.join(current, entry.name);
      if (entry.isDirectory()) {
        stack.push(fullPath);
      } else if (entry.isFile()) {
        try {
          const st = fs.lstatSync(fullPath);
          if (!st.isSymbolicLink() && st.isFile()) {
            total += st.size;
          }
        } catch {
          // Ignore transient tmp files removed mid-walk.
        }
      }
    }
  }
  return total;
}

export function getSession(id: string): ChatHistorySession | null {
  const filePath = sessionFilePath(id);
  if (!fs.existsSync(filePath)) return null;
  try {
    const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    return parseSessionObject(parsed, id);
  } catch {
    return null;
  }
}

export function listSessions(filters?: {
  projectId?: string;
  provider?: string;
  q?: string;
}): { storageDir: string; totalBytes: number; sessions: ChatHistorySummary[] } {
  const storageDir = chatHistoryDir();
  const index = readIndex();
  const projectFilter = filters?.projectId?.trim() || '';
  const providerFilter = filters?.provider?.trim() || '';
  const query = filters?.q?.trim().toLowerCase() || '';

  let results = index.sessions;
  if (projectFilter) {
    results = results.filter(s => s.projectId === projectFilter);
  }
  if (providerFilter) {
    results = results.filter(s => s.provider === providerFilter);
  }
  if (query) {
    results = results.filter(summary => {
      if (
        summary.title.toLowerCase().includes(query) ||
        summary.projectName.toLowerCase().includes(query)
      ) {
        return true;
      }
      const session = getSession(summary.id);
      if (!session) return false;
      return session.messages.some(msg => {
        if (msg.content.toLowerCase().includes(query)) return true;
        if (msg.reasoning && msg.reasoning.toLowerCase().includes(query)) return true;
        if (msg.contextSnippet && msg.contextSnippet.toLowerCase().includes(query)) return true;
        return false;
      });
    });
  }

  return {
    storageDir,
    totalBytes: getChatHistoryStorageBytes(),
    sessions: sortSummaries(results),
  };
}

export function saveSession(
  input: Partial<ChatHistorySession> & { messages: ChatHistoryMessage[] }
): { session: ChatHistorySession; storageDir: string; totalBytes: number } {
  if (!input || typeof input !== 'object' || Array.isArray(input) || !Array.isArray(input.messages)) {
    throw new Error('Session payload with a messages array is required.');
  }

  const scrubbedInput = scrubSecrets(input);
  let id: string;
  if (scrubbedInput.id !== undefined && scrubbedInput.id !== '') {
    if (!isValidSessionId(scrubbedInput.id)) {
      throw new Error('Invalid chat session ID.');
    }
    id = scrubbedInput.id.toLowerCase();
  } else {
    id = crypto.randomUUID().toLowerCase();
  }

  const { sessionsDir, indexPath } = ensureStorageLayout();
  const targetFile = path.join(sessionsDir, `${id}.json`);
  assertNotSymlink(targetFile, 'chat history session file');

  const existing = getSession(id);
  const nowIso = new Date().toISOString();
  const messages = normalizeMessages(scrubbedInput.messages);

  const autoTitled =
    typeof scrubbedInput.autoTitled === 'boolean'
      ? scrubbedInput.autoTitled
      : existing
      ? existing.autoTitled
      : true;

  let title: string;
  if (autoTitled) {
    const fallbackTitle = typeof scrubbedInput.title === 'string' && scrubbedInput.title.trim()
      ? scrubbedInput.title
      : existing?.title || 'New conversation';
    title = clampTitle(deriveAutoTitle(messages, fallbackTitle));
  } else if (typeof scrubbedInput.title === 'string' && scrubbedInput.title.trim()) {
    title = clampTitle(scrubbedInput.title);
  } else if (existing?.title) {
    title = clampTitle(existing.title);
  } else {
    title = clampTitle(deriveAutoTitle(messages));
  }

  const session: ChatHistorySession = {
    schema: 1,
    id,
    title,
    autoTitled,
    pinned:
      typeof scrubbedInput.pinned === 'boolean'
        ? scrubbedInput.pinned
        : existing?.pinned ?? false,
    projectId:
      typeof scrubbedInput.projectId === 'string' && scrubbedInput.projectId.trim()
        ? scrubbedInput.projectId.trim().slice(0, 200)
        : existing?.projectId || 'default',
    projectName:
      typeof scrubbedInput.projectName === 'string' && scrubbedInput.projectName.trim()
        ? scrubbedInput.projectName.trim().slice(0, 200)
        : existing?.projectName || 'Default Workspace',
    provider: scrubbedInput.provider
      ? normalizeProvider(scrubbedInput.provider)
      : existing?.provider ?? 'gemini',
    model:
      typeof scrubbedInput.model === 'string'
        ? scrubbedInput.model.trim().slice(0, 200)
        : existing?.model ?? '',
    ...(scrubbedInput.lastMode === 'ask' || scrubbedInput.lastMode === 'write' || scrubbedInput.lastMode === 'edit'
      ? { lastMode: scrubbedInput.lastMode }
      : existing?.lastMode
      ? { lastMode: existing.lastMode }
      : {}),
    createdAt: existing?.createdAt ?? normalizeIsoTimestamp(scrubbedInput.createdAt, nowIso),
    updatedAt: nowIso,
    messages,
  };

  const currentIndex = readIndex();
  atomicWriteJson(targetFile, session);

  const summary = toSummary(session);
  const nextSessions = sortSummaries([
    ...currentIndex.sessions.filter(item => item.id !== id),
    summary,
  ]);
  atomicWriteJson(indexPath, {
    schema: 1,
    updatedAt: nowIso,
    sessions: nextSessions,
  } satisfies ChatHistoryIndex);

  return {
    session,
    storageDir: chatHistoryDir(),
    totalBytes: getChatHistoryStorageBytes(),
  };
}

export function updateSessionMeta(
  id: string,
  patch: { title?: string; pinned?: boolean }
): ChatHistorySession | null {
  const filePath = sessionFilePath(id);
  const existing = getSession(id);
  if (!existing) return null;

  const scrubbedPatch = scrubSecrets(patch || {});
  const next: ChatHistorySession = { ...existing };

  if (scrubbedPatch.title !== undefined) {
    if (typeof scrubbedPatch.title !== 'string') {
      throw new Error('Title must be a string.');
    }
    const trimmed = scrubbedPatch.title.replace(/\s+/g, ' ').trim();
    if (!trimmed || trimmed.length > MAX_TITLE_LENGTH) {
      throw new Error(`Title must be between 1 and ${MAX_TITLE_LENGTH} characters.`);
    }
    next.title = trimmed;
    next.autoTitled = false;
  }

  if (scrubbedPatch.pinned !== undefined) {
    if (typeof scrubbedPatch.pinned !== 'boolean') {
      throw new Error('Pinned flag must be a boolean.');
    }
    next.pinned = scrubbedPatch.pinned;
  }

  next.updatedAt = new Date().toISOString();

  const { indexPath } = ensureStorageLayout();
  const currentIndex = readIndex();
  atomicWriteJson(filePath, next);

  const summary = toSummary(next);
  const nextSessions = sortSummaries([
    ...currentIndex.sessions.filter(item => item.id !== existing.id),
    summary,
  ]);
  atomicWriteJson(indexPath, {
    schema: 1,
    updatedAt: next.updatedAt,
    sessions: nextSessions,
  } satisfies ChatHistoryIndex);

  return next;
}

export function deleteSession(id: string): boolean {
  const filePath = sessionFilePath(id);
  const normalizedId = id.toLowerCase();
  const existed = fs.existsSync(filePath);
  if (!existed) {
    return false;
  }

  fs.rmSync(filePath, { force: true });
  const { baseDir, indexPath } = inspectStoragePaths();
  if (fs.existsSync(baseDir)) {
    const currentIndex = readIndex();
    const nextSessions = currentIndex.sessions.filter(item => item.id !== normalizedId);
    atomicWriteJson(indexPath, {
      schema: 1,
      updatedAt: new Date().toISOString(),
      sessions: sortSummaries(nextSessions),
    } satisfies ChatHistoryIndex);
  }
  return true;
}

export function clearAllSessions(): {
  storageDir: string;
  totalBytes: number;
  deletedCount: number;
} {
  const { baseDir, sessionsDir, indexPath } = ensureStorageLayout();
  let deletedCount = 0;

  if (fs.existsSync(sessionsDir)) {
    const entries = fs.readdirSync(sessionsDir, { withFileTypes: true });
    for (const entry of entries) {
      if (entry.isSymbolicLink() || !entry.isFile()) continue;
      if (!entry.name.toLowerCase().endsWith('.json')) continue;
      const fullPath = path.join(sessionsDir, entry.name);
      assertNotSymlink(fullPath, 'chat history session file');
      fs.rmSync(fullPath, { force: true });
      deletedCount += 1;
    }
  }

  atomicWriteJson(indexPath, {
    schema: 1,
    updatedAt: new Date().toISOString(),
    sessions: [],
  } satisfies ChatHistoryIndex);

  return {
    storageDir: baseDir,
    totalBytes: getChatHistoryStorageBytes(),
    deletedCount,
  };
}
