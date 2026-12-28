'use client';

import React, { useState, useEffect, useRef } from 'react';
import { GitBranch, GitCommit, RefreshCw, Plus, ChevronRight } from 'lucide-react';
import { GitRemote } from '../modals/GitRemote';

interface GitPanelProps {
  projectId: string;
  savedVersion: number;
  beforeMutation: () => Promise<void>;
  onReload: () => Promise<void>;
  onBusy: (value: boolean) => void;
  mode?: 'strip' | 'full';
}

export const GitPanel: React.FC<GitPanelProps> = ({
  projectId,
  savedVersion,
  beforeMutation,
  onReload,
  onBusy,
  mode = 'strip',
}) => {
  const [remoteOpen, setRemoteOpen] = useState(false);
  const [isRepo, setIsRepo] = useState(false);
  const [branch, setBranch] = useState('main');
  const [changedFiles, setChangedFiles] = useState<{ status: string; name: string }[]>([]);
  const [commitOpen, setCommitOpen] = useState(false);
  const [expanded, setExpanded] = useState(true);
  const [commitMsg, setCommitMsg] = useState('');
  const [loading, setLoading] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');
  const statusRevision = useRef(0);

  const isFull = mode === 'full';
  const isOpen = isFull || expanded;

  const fetchStatus = async (signal?: AbortSignal) => {
    const revision = ++statusRevision.current;
    try {
      const res = await fetch('/api/git', {
        method: 'POST',
        signal,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'status', projectId }),
      });
      const data = await res.json();
      if (signal?.aborted || revision !== statusRevision.current) return;
      if (data.ok) {
        setIsRepo(true);
        setBranch(data.branch);
        setChangedFiles(data.files || []);
      } else if (data.isRepo === false) {
        setIsRepo(false);
      }
    } catch {
      if (!signal?.aborted && revision === statusRevision.current) setIsRepo(false);
    }
  };

  const [previousProject, setPreviousProject] = useState(projectId);
  if (previousProject !== projectId) {
    setPreviousProject(projectId);
    setCommitOpen(false);
    setCommitMsg('');
    setStatusMsg('');
  }
  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(() => void fetchStatus(controller.signal), 50);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [projectId, savedVersion]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleInit = async () => {
    setLoading(true);
    try {
      await beforeMutation();
      const response = await fetch('/api/git', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'init', projectId }),
      });
      const result = await response.json();
      if (!response.ok || !result.ok) throw new Error(result.error || 'Could not initialize Git.');
      fetchStatus();
    } catch (err) {
      setStatusMsg((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  const handleCommit = async () => {
    if (!commitMsg.trim() || loading) return;
    setLoading(true);
    try {
      await beforeMutation();
      const res = await fetch('/api/git', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'commit', projectId, message: commitMsg }),
      });
      const data = await res.json();
      if (data.ok) {
        setCommitMsg('');
        setCommitOpen(false);
        setStatusMsg('Committed successfully!');
        setTimeout(() => setStatusMsg(''), 3000);
        fetchStatus();
      } else {
        setStatusMsg(`Failed: ${data.error}`);
      }
    } catch (error) {
      setStatusMsg((error as Error).message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className={`vq-git-strip${isFull ? ' is-full' : ''} select-none`}>
      {remoteOpen && (
        <GitRemote
          project={projectId}
          beforeMutation={beforeMutation}
          onReload={onReload}
          onBusy={onBusy}
          onClose={() => {
            setRemoteOpen(false);
            void fetchStatus();
          }}
        />
      )}
      <div className="vq-git-strip-head">
        {isFull ? (
          <div className="flex items-center gap-1.5 text-slate-300 font-semibold text-[11px]">
            <GitBranch size={13} className="text-slate-400" />
            <span>Git Versioning</span>
          </div>
        ) : (
          <button
            type="button"
            className="vq-git-strip-toggle"
            onClick={() => setExpanded(v => !v)}
            aria-expanded={expanded}
            title="Expand or collapse Git status strip"
          >
            <ChevronRight size={13} className={`vq-git-chevron${expanded ? ' is-open' : ''}`} />
            <GitBranch size={12} className="text-slate-400" />
            <span className="truncate">Git</span>
          </button>
        )}
        {isRepo ? (
          <span className="vq-git-branch-pill" title={`Branch: ${branch}`}>
            {branch}
          </span>
        ) : (
          <span className="vq-git-repo-pill">No repo</span>
        )}
      </div>

      {isOpen &&
        (!isRepo ? (
          <div className="vq-git-card text-center">
            <span className="text-slate-400 text-[11px]">No Git repo in this project</span>
            <button
              type="button"
              onClick={handleInit}
              disabled={loading}
              className="btn-secondary justify-center text-xs"
            >
              <Plus size={13} />
              <span>Initialize Git</span>
            </button>
          </div>
        ) : (
          <div className="vq-git-card">
            {/* Changed files */}
            <div className="flex flex-col gap-1 overflow-y-auto" style={{ maxHeight: isFull ? 240 : 96 }}>
              {changedFiles.length === 0 ? (
                <span className="text-[11px] px-1" style={{ color: 'var(--accent-text)' }}>✓ Working tree clean</span>
              ) : (
                changedFiles.map((f, idx) => (
                  <div
                    key={idx}
                    className="flex items-center justify-between px-2 py-1 rounded-lg bg-white/5 text-[11px]"
                  >
                    <span className="truncate text-slate-300">{f.name}</span>
                    <span className="font-mono font-bold text-[10px] ml-1" style={{ color: 'var(--vq-warn)' }}>
                      {f.status || 'M'}
                    </span>
                  </div>
                ))
              )}
            </div>

            <button
              type="button"
              className="btn-secondary justify-center text-[11px]"
              disabled={loading}
              onClick={() => setRemoteOpen(true)}
            >
              Remote sync &amp; conflicts
            </button>
            {/* Commit Box */}
            {!commitOpen ? (
              <button
                type="button"
                className="btn-secondary justify-center text-[11px]"
                disabled={loading || !changedFiles.length}
                onClick={() => setCommitOpen(true)}
              >
                Prepare commit
              </button>
            ) : (
              <div className="flex flex-col gap-1.5 pt-1">
                <input
                  id="git-commit-message"
                  name="commitMessage"
                  type="text"
                  aria-label="Commit message"
                  placeholder="Commit message..."
                  value={commitMsg}
                  onChange={e => setCommitMsg(e.target.value)}
                  className="input-dark text-xs py-1 px-2"
                />
                <button
                  type="button"
                  onClick={handleCommit}
                  disabled={loading || !commitMsg.trim()}
                  className="btn-primary justify-center text-xs py-1"
                >
                  {loading ? <RefreshCw size={12} className="animate-spin" /> : <GitCommit size={13} />}
                  <span>Commit Changes</span>
                </button>
                <button
                  type="button"
                  className="btn-secondary justify-center text-[11px]"
                  disabled={loading}
                  onClick={() => {
                    setCommitOpen(false);
                    setCommitMsg('');
                    setStatusMsg('Commit draft cancelled. No files were changed.');
                  }}
                >
                  Cancel
                </button>
              </div>
            )}
          </div>
        ))}
      {statusMsg && (
        <p role="status" className="text-[11px] text-slate-300">
          {statusMsg}
        </p>
      )}
    </div>
  );
};
