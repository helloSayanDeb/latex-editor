'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import NextImage from 'next/image';
import {
  Check,
  Clock,
  Copy,
  ExternalLink,
  FileText,
  History,
  MessageSquare,
  Pencil,
  Pin,
  Search,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { useAppDialog } from '@/components/AppDialog';
import { Dropdown } from '@/components/Dropdown';
import { FluidPillTrack } from '@/components/FluidPill';
import { useBackdropDismiss } from '@/components/modals/usePanelFocus';
import { ModalWindowControls } from '@/components/modals/ModalWindowControls';
import { ChatMarkdown } from '@/components/ai/ChatMarkdown';
import { safeExternalUrl } from '@/lib/security';
import type {
  ChatHistoryMessage,
  ChatHistorySession,
  ChatHistorySummary,
  ChatProvider,
} from '@/lib/chat-history-store';
import './AIChatHistoryModal.css';

interface AIChatHistoryModalProps {
  open: boolean;
  onClose: () => void;
  currentProjectId: string;
  currentProjectName?: string;
  activeSessionId?: string | null;
  onResumeSession: (session: ChatHistorySession) => void;
  onDeletedSession?: (id: string) => void;
  onRenamedSession?: (session: ChatHistorySession) => void;
}

type ScopeTab = 'paper' | 'all';
type BucketKey = 'Pinned' | 'Today' | 'Yesterday' | 'Last 7 days' | 'Older';

const PROVIDER_FILTER_OPTIONS = [
  { value: 'all', label: 'All providers' },
  { value: 'lmstudio', label: 'LM Studio' },
  { value: 'ollama', label: 'Ollama' },
  { value: 'openrouter', label: 'OpenRouter' },
  { value: 'gemini', label: 'Google Gemini' },
  { value: 'openai', label: 'OpenAI' },
  { value: 'anthropic', label: 'Anthropic Claude' },
];

const PROVIDER_LABELS: Record<ChatProvider, string> = {
  openrouter: 'OpenRouter',
  gemini: 'Gemini',
  openai: 'OpenAI',
  anthropic: 'Anthropic',
  lmstudio: 'LM Studio',
  ollama: 'Ollama',
};

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function formatDuration(seconds: number): string {
  const rounded = Math.max(0, Math.round(seconds));
  if (rounded < 60) return `${rounded}s`;
  const m = Math.floor(rounded / 60);
  const s = rounded % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

function formatDateTime(iso: string): string {
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return iso;
  return new Date(ms).toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

function getDateBucket(iso: string, now: Date): Exclude<BucketKey, 'Pinned'> {
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return 'Older';
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startOfYesterday = startOfToday - 24 * 60 * 60 * 1000;
  const startOfLast7Days = startOfToday - 6 * 24 * 60 * 60 * 1000;

  if (ms >= startOfToday) return 'Today';
  if (ms >= startOfYesterday) return 'Yesterday';
  if (ms >= startOfLast7Days) return 'Last 7 days';
  return 'Older';
}

function editOutcomeLabel(outcome: ChatHistoryMessage['editOutcome']): string | null {
  switch (outcome) {
    case 'proposed':
      return 'Edit proposed';
    case 'accepted':
      return 'Edit accepted';
    case 'rejected':
      return 'Edit rejected';
    case 'saved':
      return 'Saved to Persistent notes';
    default:
      return null;
  }
}

export function AIChatHistoryModal({
  open,
  onClose,
  currentProjectId,
  activeSessionId,
  onResumeSession,
  onDeletedSession,
  onRenamedSession,
}: AIChatHistoryModalProps) {
  const [scopeTab, setScopeTab] = useState<ScopeTab>('paper');
  const [expanded, setExpanded] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [providerFilter, setProviderFilter] = useState<string>('all');
  const [summaries, setSummaries] = useState<ChatHistorySummary[]>([]);
  const [storageInfo, setStorageInfo] = useState<{ storageDir: string; totalBytes: number }>({
    storageDir: '',
    totalBytes: 0,
  });
  const [listLoading, setListLoading] = useState(false);
  const [listError, setListError] = useState('');

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selectedSession, setSelectedSession] = useState<ChatHistorySession | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState('');

  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [copiedMsgId, setCopiedMsgId] = useState<string | null>(null);

  const panelRef = useRef<HTMLElement>(null);
  const renameInputRef = useRef<HTMLInputElement>(null);
  const { ask, dialog, isOpen: confirmOpen } = useAppDialog();
  const backdropDismiss = useBackdropDismiss(() => {
    if (renamingId) {
      setRenamingId(null);
      setRenameDraft('');
      return;
    }
    onClose();
  }, Boolean(busyId || confirmOpen));

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedQuery(searchQuery.trim());
    }, 180);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  useEffect(() => {
    if (!open) return;
    const previous = document.activeElement as HTMLElement | null;
    const frame = requestAnimationFrame(() => {
      panelRef.current?.querySelector<HTMLButtonElement>('button')?.focus();
    });
    return () => {
      cancelAnimationFrame(frame);
      if (previous?.isConnected) previous.focus();
    };
  }, [open]);

  useEffect(() => {
    if (renamingId) {
      renameInputRef.current?.focus();
      renameInputRef.current?.select();
    }
  }, [renamingId]);

  const fetchList = useCallback(
    async (signal?: AbortSignal) => {
      setListLoading(true);
      setListError('');
      try {
        const params = new URLSearchParams();
        if (scopeTab === 'paper' && currentProjectId) {
          params.set('projectId', currentProjectId);
        }
        if (providerFilter !== 'all') {
          params.set('provider', providerFilter);
        }
        if (debouncedQuery) {
          params.set('q', debouncedQuery);
        }
        const query = params.toString();
        const response = await fetch(`/api/ai/history${query ? `?${query}` : ''}`, { signal });
        const data = await response.json();
        if (!response.ok || !data.ok) {
          throw new Error(data.error || 'Failed to load chat history.');
        }
        if (signal?.aborted) return;

        const nextSummaries: ChatHistorySummary[] = Array.isArray(data.sessions) ? data.sessions : [];
        setSummaries(nextSummaries);
        setStorageInfo({
          storageDir: typeof data.storageDir === 'string' ? data.storageDir : '',
          totalBytes: typeof data.totalBytes === 'number' ? data.totalBytes : 0,
        });

        setSelectedId(prev => {
          if (prev && nextSummaries.some(s => s.id === prev)) return prev;
          if (activeSessionId && nextSummaries.some(s => s.id === activeSessionId)) {
            return activeSessionId;
          }
          return nextSummaries[0]?.id ?? null;
        });
      } catch (err) {
        if (!signal?.aborted) {
          setListError((err as Error).message || 'Failed to load chat history.');
        }
      } finally {
        if (!signal?.aborted) {
          setListLoading(false);
        }
      }
    },
    [scopeTab, currentProjectId, providerFilter, debouncedQuery, activeSessionId]
  );

  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    const frame = requestAnimationFrame(() => {
      void fetchList(controller.signal);
    });
    return () => {
      cancelAnimationFrame(frame);
      controller.abort();
    };
  }, [open, fetchList]);

  useEffect(() => {
    if (!open || !selectedId) return;
    const controller = new AbortController();
    const frame = requestAnimationFrame(() => {
      if (controller.signal.aborted) return;
      setDetailLoading(true);
      setDetailError('');
      fetch(`/api/ai/history/${encodeURIComponent(selectedId)}`, { signal: controller.signal })
        .then(async res => {
          const data = await res.json();
          if (!res.ok || !data.ok) {
            throw new Error(data.error || 'Could not load conversation.');
          }
          if (!controller.signal.aborted) {
            setSelectedSession(data.session);
          }
        })
        .catch(err => {
          if (!controller.signal.aborted) {
            setSelectedSession(null);
            setDetailError((err as Error).message || 'Could not load conversation.');
          }
        })
        .finally(() => {
          if (!controller.signal.aborted) {
            setDetailLoading(false);
          }
        });
    });
    return () => {
      cancelAnimationFrame(frame);
      controller.abort();
    };
  }, [open, selectedId]);

  const displayedSession = selectedId && selectedSession?.id === selectedId ? selectedSession : null;

  const groupedBuckets = useMemo(() => {
    const now = new Date();
    const groups: Record<BucketKey, ChatHistorySummary[]> = {
      Pinned: [],
      Today: [],
      Yesterday: [],
      'Last 7 days': [],
      Older: [],
    };
    for (const item of summaries) {
      if (item.pinned) {
        groups.Pinned.push(item);
      } else {
        groups[getDateBucket(item.updatedAt, now)].push(item);
      }
    }
    return (['Pinned', 'Today', 'Yesterday', 'Last 7 days', 'Older'] as const)
      .filter(key => groups[key].length > 0)
      .map(key => ({ label: key, items: groups[key] }));
  }, [summaries]);

  const handleTogglePin = async (summary: ChatHistorySummary) => {
    if (busyId) return;
    setBusyId(summary.id);
    setListError('');
    try {
      const response = await fetch(`/api/ai/history/${encodeURIComponent(summary.id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pinned: !summary.pinned }),
      });
      const data = await response.json();
      if (!response.ok || !data.ok) {
        throw new Error(data.error || 'Could not update pin state.');
      }
      if (selectedSession?.id === summary.id) {
        setSelectedSession(data.session);
      }
      await fetchList();
    } catch (err) {
      setListError((err as Error).message);
    } finally {
      setBusyId(null);
    }
  };

  const startRename = (summary: ChatHistorySummary) => {
    setRenamingId(summary.id);
    setRenameDraft(summary.title);
  };

  const cancelRename = () => {
    setRenamingId(null);
    setRenameDraft('');
  };

  const commitRename = async (id: string) => {
    const trimmed = renameDraft.replace(/\s+/g, ' ').trim();
    if (!trimmed) {
      cancelRename();
      return;
    }
    setBusyId(id);
    setListError('');
    try {
      const response = await fetch(`/api/ai/history/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: trimmed }),
      });
      const data = await response.json();
      if (!response.ok || !data.ok) {
        throw new Error(data.error || 'Could not rename conversation.');
      }
      setRenamingId(null);
      setRenameDraft('');
      if (selectedSession?.id === id) {
        setSelectedSession(data.session);
      }
      onRenamedSession?.(data.session);
      await fetchList();
    } catch (err) {
      setListError((err as Error).message);
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (summary: ChatHistorySummary) => {
    if (busyId) return;
    const confirmed = await ask({
      title: 'Delete conversation?',
      message: `Permanently delete "${summary.title}" from local chat history? This cannot be undone.`,
      confirmLabel: 'Delete conversation',
    });
    if (!confirmed) return;

    setBusyId(summary.id);
    setListError('');
    try {
      const response = await fetch(`/api/ai/history/${encodeURIComponent(summary.id)}`, {
        method: 'DELETE',
      });
      const data = await response.json();
      if (!response.ok || !data.ok) {
        throw new Error(data.error || 'Could not delete conversation.');
      }
      if (selectedId === summary.id) {
        setSelectedId(null);
        setSelectedSession(null);
      }
      onDeletedSession?.(summary.id);
      await fetchList();
    } catch (err) {
      setListError((err as Error).message);
    } finally {
      setBusyId(null);
    }
  };

  const handleCopyMessage = async (msgId: string, content: string) => {
    try {
      await navigator.clipboard.writeText(content);
      setCopiedMsgId(msgId);
      setTimeout(() => {
        setCopiedMsgId(current => (current === msgId ? null : current));
      }, 2000);
    } catch {
      // Clipboard write unavailable.
    }
  };

  if (!open || typeof document === 'undefined') return null;

  return createPortal(
    <div
      className="chat-history-backdrop"
      {...backdropDismiss}
    >
      <section
        ref={panelRef}
        className={`chat-history-panel${expanded ? ' is-modal-expanded' : ''}`}
        role="dialog"
        aria-modal="true"
        aria-label="AI Chat History"
        onKeyDown={event => {
          if ((event.target as HTMLElement).closest('dialog')) {
            event.stopPropagation();
            return;
          }
          if (event.defaultPrevented) return;
          if (event.key === 'Escape') {
            event.preventDefault();
            event.stopPropagation();
            if (renamingId) {
              cancelRename();
            } else {
              onClose();
            }
            return;
          }
          if (event.key === 'Tab') {
            const controls = [
              ...event.currentTarget.querySelectorAll<HTMLElement>(
                'button:not(:disabled), input:not(:disabled), textarea:not(:disabled), [tabindex="0"]'
              ),
            ].filter(item => item.tabIndex >= 0 && item.getClientRects().length);
            if (!controls.length) return;
            if (event.shiftKey && document.activeElement === controls[0]) {
              event.preventDefault();
              controls.at(-1)?.focus();
            } else if (!event.shiftKey && document.activeElement === controls.at(-1)) {
              event.preventDefault();
              controls[0]?.focus();
            }
          }
        }}
      >
        {dialog}

        <div className="vq-win-chrome">
          <ModalWindowControls
            onClose={onClose}
            closeLabel="Close chat history"
            expandable
            expanded={expanded}
            onToggleExpand={() => setExpanded(v => !v)}
          />
        </div>
        <header className="chat-history-header">
          <div className="vq-modal-head-leading">
            <div>
              <span className="studio-eyebrow">LOCAL HISTORY / SAVED THREADS</span>
              <h2>
                <History size={18} />
                AI Chat History
              </h2>
              <p>
                Saved locally outside your project files so paper deletions and app updates never remove your conversations.
              </p>
            </div>
          </div>
        </header>

        <div className="chat-history-columns">
          <aside className="chat-history-sidebar" aria-label="Saved conversations">
            <div className="chat-history-controls">
              <FluidPillTrack
                id="chat-history-scope"
                activeKey={scopeTab}
                accent
                className="chat-history-tabs"
                role="group"
                ariaLabel="Conversation scope"
              >
                <button
                  type="button"
                  aria-pressed={scopeTab === 'paper'}
                  onClick={() => setScopeTab('paper')}
                >
                  This paper
                </button>
                <button
                  type="button"
                  aria-pressed={scopeTab === 'all'}
                  onClick={() => setScopeTab('all')}
                >
                  All papers
                </button>
              </FluidPillTrack>

              <div className="chat-history-search">
                <Search size={14} aria-hidden="true" />
                <input
                  id="chat-history-search-input"
                  name="chatHistorySearch"
                  type="text"
                  className="input-dark"
                  aria-label="Search chat history"
                  placeholder="Search titles or messages…"
                  value={searchQuery}
                  onChange={e => setSearchQuery(e.target.value)}
                  onKeyDown={e => {
                    if (e.key === 'Enter') {
                      setDebouncedQuery(searchQuery.trim());
                    }
                  }}
                />
                {searchQuery && (
                  <button
                    type="button"
                    className="chat-history-search-clear"
                    aria-label="Clear search"
                    onClick={() => {
                      setSearchQuery('');
                      setDebouncedQuery('');
                    }}
                  >
                    <X size={13} />
                  </button>
                )}
              </div>

              <div className="chat-history-filter-row">
                <Dropdown
                  label="Provider filter"
                  value={providerFilter}
                  options={PROVIDER_FILTER_OPTIONS}
                  onChange={setProviderFilter}
                />
              </div>
            </div>

            <div className="chat-history-list">
              {listError && (
                <p role="alert" className="workspace-error px-2 py-1 text-xs">
                  {listError}
                </p>
              )}
              {listLoading && summaries.length === 0 ? (
                <div className="chat-history-empty">
                  <Sparkles size={18} />
                  <span>Loading saved conversations…</span>
                </div>
              ) : groupedBuckets.length === 0 ? (
                <div className="chat-history-empty">
                  <MessageSquare size={22} />
                  <strong>No saved conversations</strong>
                  <span>
                    {debouncedQuery || providerFilter !== 'all'
                      ? 'No conversations match your current filter.'
                      : scopeTab === 'paper'
                      ? 'No threads saved for this paper yet. Try All papers or start a Saved chat in Assist.'
                      : 'Start a conversation in Vezquill Assist while Saved mode is active.'}
                  </span>
                </div>
              ) : (
                groupedBuckets.map(bucket => (
                  <section key={bucket.label} className="chat-history-bucket" aria-label={bucket.label}>
                    <div className="chat-history-bucket-label">
                      {bucket.label === 'Pinned' && <Pin size={10} />}
                      <span>{bucket.label}</span>
                    </div>
                    {bucket.items.map(item => {
                      const isSelected = selectedId === item.id;
                      const isRenaming = renamingId === item.id;
                      return (
                        <div
                          key={item.id}
                          role="button"
                          tabIndex={0}
                          className="chat-history-row"
                          data-selected={isSelected ? 'true' : 'false'}
                          aria-current={isSelected ? 'true' : undefined}
                          onClick={() => {
                            if (!isRenaming) setSelectedId(item.id);
                          }}
                          onKeyDown={event => {
                            if (isRenaming) return;
                            if (event.key === 'F2') {
                              event.preventDefault();
                              event.stopPropagation();
                              startRename(item);
                            } else if (event.key === 'Enter' || event.key === ' ') {
                              if (event.target === event.currentTarget) {
                                event.preventDefault();
                                setSelectedId(item.id);
                              }
                            }
                          }}
                        >
                          <div className="chat-history-row-top">
                            {isRenaming ? (
                              <form
                                className="chat-history-rename-form"
                                onClick={e => e.stopPropagation()}
                                onSubmit={e => {
                                  e.preventDefault();
                                  void commitRename(item.id);
                                }}
                              >
                                <input
                                  ref={renameInputRef}
                                  type="text"
                                  className="input-dark"
                                  aria-label="Rename conversation title"
                                  maxLength={160}
                                  value={renameDraft}
                                  onChange={e => setRenameDraft(e.target.value)}
                                  onKeyDown={e => {
                                    if (e.key === 'Escape') {
                                      e.preventDefault();
                                      e.stopPropagation();
                                      cancelRename();
                                    }
                                  }}
                                />
                                <button
                                  type="submit"
                                  className="chat-history-row-action"
                                  aria-label="Save title"
                                  disabled={busyId === item.id}
                                >
                                  <Check size={13} />
                                </button>
                                <button
                                  type="button"
                                  className="chat-history-row-action"
                                  aria-label="Cancel rename"
                                  onClick={cancelRename}
                                >
                                  <X size={13} />
                                </button>
                              </form>
                            ) : (
                              <>
                                <span className="chat-history-row-title" title={item.title}>
                                  {item.title}
                                </span>
                                <div
                                  className="chat-history-row-actions"
                                  onClick={e => e.stopPropagation()}
                                >
                                  <button
                                    type="button"
                                    className="chat-history-row-action"
                                    aria-label={item.pinned ? 'Unpin conversation' : 'Pin conversation'}
                                    aria-pressed={item.pinned}
                                    title={item.pinned ? 'Unpin' : 'Pin'}
                                    disabled={busyId === item.id}
                                    onClick={() => void handleTogglePin(item)}
                                  >
                                    <Pin size={12} />
                                  </button>
                                  <button
                                    type="button"
                                    className="chat-history-row-action"
                                    aria-label="Rename conversation"
                                    title="Rename (F2)"
                                    disabled={busyId === item.id}
                                    onClick={() => startRename(item)}
                                  >
                                    <Pencil size={12} />
                                  </button>
                                  <button
                                    type="button"
                                    className="chat-history-row-action is-danger"
                                    aria-label="Delete conversation"
                                    title="Delete"
                                    disabled={busyId === item.id}
                                    onClick={() => void handleDelete(item)}
                                  >
                                    <Trash2 size={12} />
                                  </button>
                                </div>
                              </>
                            )}
                          </div>

                          <div className="chat-history-row-meta">
                            <span className="chat-history-pill is-accent">
                              {PROVIDER_LABELS[item.provider] || item.provider}
                            </span>
                            {scopeTab === 'all' && (
                              <span className="chat-history-pill" title={item.projectName}>
                                {item.projectName}
                              </span>
                            )}
                            <span>{item.messageCount} msgs</span>
                            <span>{formatDateTime(item.updatedAt)}</span>
                          </div>

                          {item.preview && (
                            <div className="chat-history-row-preview">{item.preview}</div>
                          )}
                        </div>
                      );
                    })}
                  </section>
                ))
              )}
            </div>
          </aside>

          <main className="chat-history-detail" aria-label="Conversation preview">
            {selectedId && detailLoading ? (
              <div className="chat-history-empty">
                <Sparkles size={20} />
                <span>Loading messages…</span>
              </div>
            ) : selectedId && detailError ? (
              <div className="chat-history-empty">
                <p role="alert" className="workspace-error">
                  {detailError}
                </p>
              </div>
            ) : !displayedSession ? (
              <div className="chat-history-empty">
                <History size={24} />
                <strong>Select a conversation</strong>
                <span>Choose a saved thread from the left pane to inspect or resume it in Vezquill Assist.</span>
              </div>
            ) : (
              <>
                <div className="chat-history-detail-header">
                  <div className="chat-history-detail-title">
                    <h3>{displayedSession.title}</h3>
                    <div className="chat-history-detail-meta">
                      <span className="chat-history-pill is-accent">
                        {PROVIDER_LABELS[displayedSession.provider] || displayedSession.provider}
                      </span>
                      {displayedSession.model && (
                        <span className="chat-history-pill">{displayedSession.model}</span>
                      )}
                      <span className="chat-history-pill">{displayedSession.projectName}</span>
                      <span>
                        {displayedSession.messages.filter(m => m.id !== 'welcome').length} messages
                      </span>
                      <span>Updated {formatDateTime(displayedSession.updatedAt)}</span>
                    </div>
                  </div>
                  <div className="chat-history-detail-actions">
                    <button
                      type="button"
                      className="btn-primary"
                      onClick={() => {
                        onResumeSession(displayedSession);
                        onClose();
                      }}
                    >
                      Resume in chat
                    </button>
                  </div>
                </div>

                <div className="chat-history-messages" role="log" aria-label="Saved conversation messages">
                  {displayedSession.messages.map(msg => {
                    const outcomeText = editOutcomeLabel(msg.editOutcome);
                    return (
                      <div
                        key={msg.id}
                        className={`chat-history-msg ${msg.sender === 'user' ? 'is-user' : 'is-assistant'}`}
                      >
                        <div className="chat-history-msg-badges">
                          {msg.contextSnippet && msg.sender === 'user' && (() => {
                            const lineCount = msg.contextSnippet.split('\n').length;
                            const lineWord = lineCount === 1 ? 'line' : 'lines';
                            const fileLabel = msg.contextFile || msg.editTarget?.file || 'file';
                            const label =
                              msg.contextScope === 'selection'
                                ? `Included ${lineCount} selected ${lineWord}`
                                : msg.contextScope === 'document'
                                ? `Included ${lineCount} ${lineWord} from ${fileLabel}`
                                : `Included ${lineCount} ${lineWord}`;
                            return (
                              <span className="chat-history-badge">
                                <FileText size={11} />
                                {label}
                              </span>
                            );
                          })()}
                          {msg.editTarget && (
                            <span className="chat-history-badge">
                              {msg.editTarget.file}
                            </span>
                          )}
                          {outcomeText && (
                            <span
                              className={`chat-history-badge ${
                                msg.editOutcome === 'accepted' || msg.editOutcome === 'saved'
                                  ? 'is-success'
                                  : msg.editOutcome === 'rejected'
                                  ? 'is-warning'
                                  : ''
                              }`}
                            >
                              {outcomeText}
                            </span>
                          )}
                          {msg.stopped && (
                            <span className="chat-history-badge is-warning">Stopped</span>
                          )}
                          {msg.error && (
                            <span className="chat-history-badge is-danger">Error</span>
                          )}
                        </div>

                        <div className="chat-history-msg-bubble">
                          {msg.image && (
                            <NextImage
                              unoptimized
                              width={msg.image.width}
                              height={msg.image.height}
                              className="assist-message-image"
                              src={`data:${msg.image.mimeType};base64,${msg.image.data}`}
                              alt={msg.image.name || 'Attached reference'}
                            />
                          )}
                          {msg.reasoning && (
                            <details className="assist-reasoning">
                              <summary>Reasoning ({msg.reasoning.length.toLocaleString()} chars)</summary>
                              <pre>{msg.reasoning}</pre>
                            </details>
                          )}
                          {msg.sender === 'assistant' ? (
                            <ChatMarkdown content={msg.content} />
                          ) : (
                            <div className="whitespace-pre-wrap">{msg.content}</div>
                          )}
                          {msg.sources && msg.sources.length > 0 && (
                            <div className="assist-sources-box" aria-label="Retrieved web sources">
                              <span className="assist-sources-label">Retrieved sources</span>
                              <div className="assist-sources-list">
                                {msg.sources.map(src => (
                                  <button
                                    key={src.id + src.url}
                                    type="button"
                                    className="assist-source-chip"
                                    title={src.url}
                                    onClick={async () => {
                                      const safeUrl = safeExternalUrl(src.url);
                                      if (!safeUrl) return;
                                      const ok = await ask({
                                        title: 'Open research source?',
                                        message: safeUrl,
                                        confirmLabel: 'Open source',
                                        cancelLabel: 'Cancel',
                                      });
                                      if (ok) window.open(safeUrl, '_blank', 'noopener,noreferrer');
                                    }}
                                  >
                                    <ExternalLink size={11} aria-hidden="true" />
                                    <span>{src.id}: {src.title || src.url}</span>
                                  </button>
                                ))}
                              </div>
                            </div>
                          )}
                        </div>

                        <div className="chat-history-msg-footer">
                          <span>{msg.timestamp}</span>
                          {msg.model && <span>{msg.model}</span>}
                          {typeof msg.elapsedSeconds === 'number' && (
                            <span className="inline-flex items-center gap-1">
                              <Clock size={10} />
                              {formatDuration(msg.elapsedSeconds)}
                            </span>
                          )}
                          <button
                            type="button"
                            className="chat-history-copy-btn"
                            aria-label={`Copy ${msg.sender} message`}
                            onClick={() => void handleCopyMessage(msg.id, msg.content)}
                          >
                            {copiedMsgId === msg.id ? (
                              <>
                                <Check size={11} style={{ color: 'var(--accent-text)' }} />
                                <span>Copied</span>
                              </>
                            ) : (
                              <>
                                <Copy size={11} />
                                <span>Copy</span>
                              </>
                            )}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </>
            )}
          </main>
        </div>

        <footer className="chat-history-footer">
          <span>
            {storageInfo.storageDir
              ? `Storage: ${storageInfo.storageDir} (${formatBytes(storageInfo.totalBytes)})`
              : 'Stored locally outside your paper workspaces.'}
          </span>
          <span>API keys and master passwords are never saved in chat history.</span>
        </footer>
      </section>
    </div>,
    document.body
  );
}
