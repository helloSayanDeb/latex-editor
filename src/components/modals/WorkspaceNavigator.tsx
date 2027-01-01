'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Search, Command, FileCode, ListTree, MessageSquare } from 'lucide-react';
import { Checkbox } from '../Checkbox';
import { useBackdropDismiss } from './usePanelFocus';
import { searchProject } from '@/lib/project-search';
import { buildProjectOutline } from '@/lib/project-outline';
import type { ChatHistorySummary } from '@/lib/chat-history-store';
import '../editor/EditorQoL.css';

export type WorkspaceCommand = { id: string; label: string; shortcut?: string; run: () => void | Promise<void>; disabled?: boolean };
export type NavigatorMode = 'commands' | 'files' | 'search' | 'outline' | 'chats';

interface NavigatorResultItem {
  key: string;
  label: string;
  detail: string;
  badge?: string;
  indent?: number;
  disabled?: boolean;
  run: () => void;
}

export function WorkspaceNavigator({
  mode,
  files,
  commands,
  onJump,
  onClose,
  projectFiles,
  mainFile,
  onResumeChat,
  onOpenGlobalSettings,
  onToggleZenMode,
}: {
  mode: NavigatorMode;
  files: Record<string, string>;
  commands: WorkspaceCommand[];
  onJump: (file: string, line: number, column?: number) => void;
  onClose: () => void;
  projectFiles?: Record<string, string>;
  mainFile?: string;
  onResumeChat?: (sessionId: string) => void;
  onOpenGlobalSettings?: () => void;
  onToggleZenMode?: () => void;
}) {
  const [view, setView] = useState<NavigatorMode>(mode);
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const [matchCase, setMatchCase] = useState(false);
  const [chatSessions, setChatSessions] = useState<ChatHistorySummary[]>([]);
  const [chatsLoading, setChatsLoading] = useState(false);
  const [chatsError, setChatsError] = useState('');
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const backdropDismiss = useBackdropDismiss(onClose);

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    input.current?.focus();
    return () => {
      if (previous?.isConnected) previous.focus();
    };
  }, []);

  const effectiveFiles = projectFiles ?? files;
  const search = useMemo(() => searchProject(effectiveFiles, query, { matchCase }), [effectiveFiles, query, matchCase]);
  const outlineItems = useMemo(
    () => buildProjectOutline(effectiveFiles, mainFile || 'main.tex'),
    [effectiveFiles, mainFile]
  );

  const mergedCommands = useMemo(() => {
    const extras: WorkspaceCommand[] = [];
    if (onOpenGlobalSettings && !commands.some(c => c.id === 'global-settings')) {
      extras.push({ id: 'global-settings', label: 'Open Vezquill settings', run: onOpenGlobalSettings });
    }
    if (onToggleZenMode && !commands.some(c => c.id === 'focus' || c.id === 'zen')) {
      extras.push({ id: 'zen', label: 'Toggle distraction-free writing', shortcut: 'Alt+Shift+Z', run: onToggleZenMode });
    }
    return extras.length ? [...commands, ...extras] : commands;
  }, [commands, onOpenGlobalSettings, onToggleZenMode]);

  useEffect(() => {
    if (view !== 'chats') return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setChatsLoading(true);
      setChatsError('');
      try {
        const qs = query.trim() ? `?q=${encodeURIComponent(query.trim())}` : '';
        const res = await fetch(`/api/ai/history${qs}`, { signal: controller.signal, cache: 'no-store' });
        const data = await res.json();
        if (controller.signal.aborted) return;
        if (!res.ok || !data.ok) {
          throw new Error(data.error || 'Could not load AI chat history.');
        }
        setChatSessions(Array.isArray(data.sessions) ? data.sessions : []);
      } catch (err) {
        if (!controller.signal.aborted) {
          setChatsError(err instanceof Error ? err.message : 'Could not load AI chat history.');
          setChatSessions([]);
        }
      } finally {
        if (!controller.signal.aborted) {
          setChatsLoading(false);
        }
      }
    }, query.trim() ? 140 : 0);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [view, query]);

  const results = useMemo<NavigatorResultItem[]>(() => {
    if (view === 'commands') {
      return mergedCommands
        .filter(command => command.label.toLowerCase().includes(query.toLowerCase()))
        .map(command => ({
          key: command.id,
          label: command.label,
          detail: command.shortcut || '',
          disabled: command.disabled,
          run: command.run,
        }));
    }
    if (view === 'files') {
      return Object.keys(effectiveFiles)
        .filter(file => !effectiveFiles[file].startsWith('data:') && file.toLowerCase().includes(query.toLowerCase()))
        .sort()
        .slice(0, 150)
        .map(file => ({
          key: file,
          label: file,
          detail: 'Open file',
          disabled: false,
          run: () => onJump(file, 1),
        }));
    }
    if (view === 'outline') {
      const q = query.trim().toLowerCase();
      return outlineItems
        .filter(
          item =>
            !q ||
            item.title.toLowerCase().includes(q) ||
            item.file.toLowerCase().includes(q) ||
            item.kind.toLowerCase().includes(q)
        )
        .map((item, idx) => ({
          key: `${item.file}:${item.line}:${idx}`,
          label: item.title,
          detail: `${item.file}:${item.line}`,
          badge: item.kind,
          indent: item.level,
          disabled: false,
          run: () => onJump(item.file, item.line),
        }));
    }
    if (view === 'chats') {
      return chatSessions.map(session => {
        const dateLabel = session.updatedAt
          ? new Date(session.updatedAt).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })
          : '';
        return {
          key: session.id,
          label: session.title || 'Untitled conversation',
          detail: `${session.projectName} · ${session.provider}${dateLabel ? ` · ${dateLabel}` : ''}`,
          badge: session.pinned ? 'Pinned' : undefined,
          disabled: !onResumeChat,
          run: () => {
            onResumeChat?.(session.id);
          },
        };
      });
    }
    return search.hits.map(hit => ({
      key: `${hit.file}:${hit.line}:${hit.column}`,
      label: hit.text,
      detail: `${hit.file}:${hit.line}:${hit.column}`,
      disabled: false,
      run: () => onJump(hit.file, hit.line, hit.column),
    }));
  }, [view, mergedCommands, query, effectiveFiles, outlineItems, chatSessions, onResumeChat, search, onJump]);

  const selected = Math.min(active, Math.max(0, results.length - 1));
  useEffect(() => {
    list.current?.querySelector<HTMLElement>(`[data-result-index="${selected}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [selected]);
  const choose = (index: number) => {
    const result = results[index];
    if (result && !result.disabled) {
      onClose();
      result.run();
    }
  };

  const navTabs: { value: NavigatorMode; label: string; icon: React.ReactNode }[] = [
    { value: 'commands', label: 'Commands', icon: <Command size={15} /> },
    { value: 'files', label: 'Files', icon: <FileCode size={15} /> },
    { value: 'search', label: 'Project search', icon: <Search size={15} /> },
    { value: 'outline', label: 'Outline', icon: <ListTree size={15} /> },
    { value: 'chats', label: 'AI Chats', icon: <MessageSquare size={15} /> },
  ];

  const inputLabel =
    view === 'search'
      ? 'Search project'
      : view === 'files'
      ? 'Find file'
      : view === 'outline'
      ? 'Filter outline'
      : view === 'chats'
      ? 'Search AI chats'
      : 'Find command';

  const inputPlaceholder =
    view === 'search'
      ? 'Find literal text across project files…'
      : view === 'files'
      ? 'Type a filename…'
      : view === 'outline'
      ? 'Filter sections, chapters, or files…'
      : view === 'chats'
      ? 'Search saved AI conversations…'
      : 'Type a command…';

  return <div className="navigator-backdrop" {...backdropDismiss}><section role="dialog" aria-modal="true" aria-label="Workspace navigator" className="workspace-navigator" onKeyDown={event => {
    if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); onClose(); }
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') { event.preventDefault(); setActive((selected + (event.key === 'ArrowDown' ? 1 : -1) + results.length) % Math.max(1, results.length)); }
    if (event.key === 'Enter' && event.target === input.current) { event.preventDefault(); choose(selected); }
    if (event.key === 'Tab') {
      const controls = [...event.currentTarget.querySelectorAll<HTMLElement>('button:not(:disabled), input')].filter(element => element.tabIndex >= 0);
      if (event.shiftKey && document.activeElement === controls[0]) { event.preventDefault(); controls.at(-1)?.focus(); }
      else if (!event.shiftKey && document.activeElement === controls.at(-1)) { event.preventDefault(); controls[0]?.focus(); }
    }
  }}>
    <div className="vq-win-chrome"><button type="button" className="vq-win-dot is-close" aria-label="Close navigator" title="Close" onClick={onClose} /></div>
    <header><div className="vq-modal-head-leading"><nav aria-label="Navigator mode">{navTabs.map(tab => <button key={tab.value} aria-pressed={view === tab.value} onClick={() => { setView(tab.value); setQuery(''); setActive(0); input.current?.focus(); }}>{tab.icon}{tab.label}</button>)}</nav></div></header>
    <input id="workspace-navigator-input" name="navigatorQuery" ref={input} role="combobox" aria-label={inputLabel} aria-expanded="true" aria-controls="navigator-results" aria-activedescendant={results.length ? `navigator-result-${selected}` : undefined} value={query} onChange={event => { setQuery(event.target.value); setActive(0); }} placeholder={inputPlaceholder} />
    {view === 'search' && <div className="navigator-search-options"><Checkbox checked={matchCase} onChange={value => { setMatchCase(value); setActive(0); }}>Match case</Checkbox><small>Text files only · literal search · up to 300 results</small></div>}
    <div id="navigator-results" role="listbox" aria-label="Results" ref={list} className="navigator-results">
      {results.map((result, index) => (
        <button
          type="button"
          role="option"
          aria-selected={index === selected}
          id={`navigator-result-${index}`}
          data-result-index={index}
          key={result.key}
          tabIndex={-1}
          disabled={result.disabled}
          onMouseMove={() => setActive(index)}
          onClick={() => choose(index)}
          style={result.indent ? { paddingLeft: `${20 + result.indent * 12}px` } : undefined}
        >
          <span className="navigator-outline-item">
            {result.badge && <em className="navigator-outline-badge">{result.badge}</em>}
            <span>{result.label}</span>
          </span>
          <small>{result.detail}</small>
        </button>
      ))}
      {!results.length && (
        <p>
          {view === 'search' && !query.trim()
            ? 'Enter a search term to find matches across your project.'
            : view === 'chats' && chatsLoading
            ? 'Loading saved AI conversations…'
            : view === 'chats' && chatsError
            ? chatsError
            : view === 'chats'
            ? 'No saved AI conversations found.'
            : view === 'outline'
            ? 'No LaTeX sections found in this project.'
            : 'No matches.'}
        </p>
      )}
    </div>
    <footer>{view === 'search' && search.truncated ? 'More matches exist — narrow your query.' : `${results.length} results`}<span>↑ ↓ navigate · Enter open · Esc close</span></footer>
  </section></div>;
}
