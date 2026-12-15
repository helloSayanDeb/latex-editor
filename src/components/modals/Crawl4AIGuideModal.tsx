'use client';
import { useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, Copy, Terminal, X } from 'lucide-react';
import { useBackdropDismiss, usePanelFocus } from './usePanelFocus';

export interface Crawl4AIGuideModalProps {
  open: boolean;
  onClose: () => void;
}

const TOKEN_GEN_CMD = `python -c "import secrets; print(secrets.token_urlsafe(32))"`;
const PYTHON_SETUP_CMD = `python -m venv .venv-crawl4ai
# Windows PowerShell: .venv-crawl4ai\\Scripts\\Activate.ps1
# macOS / Linux:      source .venv-crawl4ai/bin/activate
pip install crawl4ai
crawl4ai-setup
crawl4ai-doctor`;
const PYTHON_RUN_CMD = `# Set the same token generated above (minimum 24 characters):
# Windows PowerShell:
$env:VEZQUILL_CRAWL_TOKEN="<paste-your-24+-char-token>"
python scripts/crawl4ai-bridge.py --port 8769

# macOS / Linux:
export VEZQUILL_CRAWL_TOKEN="<paste-your-24+-char-token>"
python scripts/crawl4ai-bridge.py --port 8769`;
const DOCKER_CMD = `# Pull Crawl4AI runtime and start Vezquill's token-protected bridge on loopback:
docker run --rm -it \\
  -p 127.0.0.1:8769:8769 \\
  -e VEZQUILL_CRAWL_TOKEN="<paste-your-24+-char-token>" \\
  -v "$(pwd)/scripts/crawl4ai-bridge.py:/app/crawl4ai-bridge.py:ro" \\
  unclecode/crawl4ai:latest \\
  python /app/crawl4ai-bridge.py --bind 0.0.0.0 --port 8769`;

function CopySnippet({ id, label, code, copiedId, onCopy }: {
  id: string;
  label: string;
  code: string;
  copiedId: string | null;
  onCopy: (id: string, text: string) => void;
}) {
  const copied = copiedId === id;
  return (
    <div className="crawl-guide-block">
      <div className="crawl-guide-block-head">
        <span>{label}</span>
        <button
          type="button"
          className="btn-secondary crawl-guide-copy"
          onClick={() => onCopy(id, code)}
        >
          {copied ? <Check size={13} aria-hidden="true" /> : <Copy size={13} aria-hidden="true" />}
          {copied ? 'Copied' : 'Copy'}
        </button>
      </div>
      <pre><code>{code}</code></pre>
    </div>
  );
}

export function Crawl4AIGuideModal({ open, onClose }: Crawl4AIGuideModalProps) {
  const panelRef = usePanelFocus<HTMLElement>(open, onClose);
  const backdropDismiss = useBackdropDismiss(onClose);
  const [tab, setTab] = useState<'python' | 'docker'>('python');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  if (!open || typeof document === 'undefined') return null;

  const copyCode = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId(prev => (prev === id ? null : prev)), 2000);
    } catch {
      // Clipboard write unavailable in non-secure / blocked context.
    }
  };

  return createPortal(
    <div className="global-settings-backdrop crawl-guide-backdrop" {...backdropDismiss}>
      <section
        ref={panelRef}
        className="crawl-guide-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="crawl4ai-guide-title"
        onKeyDown={e => {
          if (e.key === 'Escape') {
            e.stopPropagation();
            onClose();
          }
        }}
      >
        <header className="crawl-guide-header">
          <div className="crawl-guide-title-wrap">
            <Terminal size={17} aria-hidden="true" />
            <div>
              <h2 id="crawl4ai-guide-title">Crawl4AI Setup Guide</h2>
              <p>Optional local web-search &amp; page extraction bridge for Ollama / LM Studio</p>
            </div>
          </div>
          <button
            type="button"
            className="btn-icon"
            onClick={onClose}
            aria-label="Close Crawl4AI setup guide"
          >
            <X size={16} />
          </button>
        </header>

        <div className="crawl-guide-body">
          <div className="crawl-guide-tabs" role="tablist" aria-label="Crawl4AI setup method">
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'python'}
              className={`crawl-guide-tab ${tab === 'python' ? 'active' : ''}`}
              onClick={() => setTab('python')}
            >
              System Python (venv)
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'docker'}
              className={`crawl-guide-tab ${tab === 'docker' ? 'active' : ''}`}
              onClick={() => setTab('docker')}
            >
              Docker Container
            </button>
          </div>

          <p className="crawl-guide-note">
            Vezquill never sends your API keys or workspace files inside crawler requests. Once started on{' '}
            <code>http://127.0.0.1:8769</code>, paste the exact same token into <strong>Settings → AI Assistant &amp; History</strong> or{' '}
            <strong>Paper Review</strong> and click <strong>Test bridge</strong>.
          </p>

          <CopySnippet
            id="token"
            label="1. Generate a strong random token (24+ characters)"
            code={TOKEN_GEN_CMD}
            copiedId={copiedId}
            onCopy={(id, code) => void copyCode(id, code)}
          />

          {tab === 'python' ? (
            <>
              <CopySnippet
                id="py-install"
                label="2. Create virtual environment & install Crawl4AI"
                code={PYTHON_SETUP_CMD}
                copiedId={copiedId}
                onCopy={(id, code) => void copyCode(id, code)}
              />
              <CopySnippet
                id="py-run"
                label="3. Start the loopback bridge from the Vezquill directory"
                code={PYTHON_RUN_CMD}
                copiedId={copiedId}
                onCopy={(id, code) => void copyCode(id, code)}
              />
            </>
          ) : (
            <CopySnippet
              id="docker-run"
              label="2. Run Crawl4AI container bound strictly to 127.0.0.1:8769"
              code={DOCKER_CMD}
              copiedId={copiedId}
              onCopy={(id, code) => void copyCode(id, code)}
            />
          )}

          <p className="crawl-guide-note">
            Security defaults: loopback-only binding, bearer token required, public HTTPS (port 443) origins only, pinned DNS IPv4 resolution, and no automatic execution of fetched text.
          </p>
        </div>

        <footer className="crawl-guide-footer">
          <button type="button" className="btn-primary" onClick={onClose}>
            Done
          </button>
        </footer>
      </section>
    </div>,
    document.body
  );
}
