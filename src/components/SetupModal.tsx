'use client';

import { useState, useEffect, useRef } from 'react';
import { workspaceIsRunning } from '@/lib/workspace-presence';
import { motion, AnimatePresence } from 'framer-motion';
import { 
  X, 
  Terminal, 
  Copy, 
  Check, 
  ExternalLink, 
  Download, 
  Sparkles, 
  RefreshCw, 
  Laptop, 
  ArrowRight,
  ShieldCheck,
  CheckCircle2,
  HardDrive
} from 'lucide-react';

export type OperatingSystem = 'windows' | 'macos' | 'linux';

interface SetupModalProps {
  isOpen: boolean;
  onClose: () => void;
  isLocalServerActive?: boolean;
}

export function SetupModal({ isOpen, onClose, isLocalServerActive = false }: SetupModalProps) {
  const [detectedOs, setDetectedOs] = useState<OperatingSystem>('windows');
  const [activeOs, setActiveOs] = useState<OperatingSystem>('windows');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [isProbing, setIsProbing] = useState(false);
  const [probeFound, setProbeFound] = useState(isLocalServerActive);
  const [probeAttempted, setProbeAttempted] = useState(false);

  const dialog = useRef<HTMLDivElement>(null);
  const [manualCopy, setManualCopy] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    const opener = document.activeElement;
    dialog.current?.querySelector<HTMLButtonElement>('button')?.focus();
    return () => { if (opener instanceof HTMLElement) opener.focus(); };
  }, [isOpen]);

  // Client-side detection of user's operating system
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const ua = window.navigator.userAgent.toLowerCase();
    const platform = (window.navigator as unknown as { userAgentData?: { platform?: string } }).userAgentData?.platform?.toLowerCase() || '';

    let os: OperatingSystem = 'windows';
    if (/mac|darwin/.test(ua) || /mac/.test(platform)) {
      os = 'macos';
    } else if (/linux|x11/.test(ua) || /linux/.test(platform)) {
      os = 'linux';
    } else {
      os = 'windows';
    }

    setDetectedOs(os);
    setActiveOs(os);
  }, []);

  // Sync internal probe status with prop if provided
  useEffect(() => {
    setProbeFound(isLocalServerActive);
  }, [isLocalServerActive]);

  // Handle escape key to close modal
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (!isOpen) return;
      if (e.key === 'Tab') {
        const items = Array.from(dialog.current?.querySelectorAll<HTMLElement>('button:not(:disabled), a[href]') || [])
          .filter(item => item.tabIndex >= 0 && item.getClientRects().length);
        const edge = e.shiftKey ? items[0] : items.at(-1);
        if (edge && document.activeElement === edge) {
          e.preventDefault();
          (e.shiftKey ? items.at(-1) : items[0])?.focus();
        }
      }
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  // Local loopback heartbeat check
  const checkLocalApp = async () => {
    setIsProbing(true);
    setProbeAttempted(true);

    const found = await workspaceIsRunning();
    setProbeFound(found);
    setIsProbing(false);
  };

  const copyToClipboard = async (text: string, key: string, button: HTMLButtonElement) => {
    setCopiedKey(null);
    setManualCopy(false);
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
    } catch {
      const code = button.parentElement?.querySelector('code');
      if (code) {
        const selection = window.getSelection();
        const range = document.createRange();
        range.selectNodeContents(code);
        selection?.removeAllRanges();
        selection?.addRange(range);
      }
      setManualCopy(true);
    }
  };

  const windowsOneLiner = 'powershell.exe -NoProfile -ExecutionPolicy Bypass -Command "irm https://raw.githubusercontent.com/helloSayanDeb/latex-editor/main/bootstrap.ps1 | iex"';
  const macBootstrapOneLiner = 'curl -fsSL https://raw.githubusercontent.com/helloSayanDeb/latex-editor/main/bootstrap.sh | bash';
  const macGitOneLiner = 'git clone https://github.com/helloSayanDeb/latex-editor.git && cd latex-editor && bash ./setup.sh';
  const linuxDevOneLiner = 'git clone https://github.com/helloSayanDeb/latex-editor.git && cd latex-editor && npm install && npm run build && npm start';

  return (
    <AnimatePresence>
      {isOpen && (
        <div className="setup-modal-backdrop" onClick={onClose} role="dialog" aria-modal="true" aria-labelledby="setup-modal-title">
          <motion.div 
            ref={dialog} className="setup-modal-dialog"
            onClick={(e) => e.stopPropagation()}
            initial={{ opacity: 0, scale: 0.96, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 12 }}
            transition={{ type: 'spring', damping: 28, stiffness: 350 }}
          >
            {/* Header / Banner */}
            <div className="setup-modal-header">
              <div className="setup-modal-badge">
                <span className="setup-live-pulse" />
                <span>LOCAL-FIRST ARCHITECTURE</span>
              </div>
              <button 
                className="setup-modal-close" 
                onClick={onClose}
                aria-label="Close setup modal"
              >
                <X size={18} />
              </button>
            </div>

            <div className="setup-modal-hero">
              <h2 id="setup-modal-title">
                Vezquill is a <em>local engine</em>.
              </h2>
              <p>
                Write in your browser and compile with pdfLaTeX, XeLaTeX or LuaLaTeX on your computer. Your papers stay on this device unless you choose to share them.
              </p>
            </div>

            {/* Local Server Live Status / Detection Banner */}
            <div className={`setup-status-card ${probeFound ? 'is-online' : 'is-standby'}`}>
              <div className="setup-status-info">
                <div className="setup-status-indicator">
                  {probeFound ? (
                    <CheckCircle2 size={18} className="text-emerald-400" />
                  ) : (
                    <Laptop size={18} />
                  )}
                </div>
                <div>
                  <div className="setup-status-title">
                    {probeFound ? 'Vezquill is running' : 'No workspace detected on port 2303'}
                  </div>
                  <div className="setup-status-sub">
                    {probeFound 
                      ? 'Connected to local loopback (http://localhost:2303). Ready to launch.' 
                      : 'Follow the steps below to start Vezquill on your machine.'}
                  </div>
                </div>
              </div>

              <div className="setup-status-action">
                {!probeFound && <a className="manual-workspace" href="http://localhost:2303/" target="_blank" rel="noopener noreferrer">Open local workspace manually <ExternalLink size={13}/></a>}
                {probeFound ? (
                  <a 
                    href="http://localhost:2303/"
                    className="setup-launch-btn"
                    target="_blank"
                    rel="noreferrer noopener"
                  >
                    <span>Open local workspace</span>
                    <ArrowRight size={14} />
                  </a>
                ) : (
                  <button 
                    className="setup-probe-btn" 
                    onClick={checkLocalApp} 
                    disabled={isProbing}
                  >
                    <RefreshCw size={13} className={isProbing ? 'spin-icon' : ''} />
                    <span>{isProbing ? 'Checking…' : probeAttempted ? 'Check Again' : 'Check Local (2303)'}</span>
                  </button>
                )}
              </div>
            </div>

            {manualCopy && <p role="status">Clipboard access failed. Copy the selected command manually.</p>}

            {/* OS Selector Tabs */}
            <div className="setup-os-selector" role="tablist" onKeyDown={event => {
              const tabs = Array.from(event.currentTarget.querySelectorAll('button'));
              const current = tabs.indexOf(document.activeElement as HTMLButtonElement);
              const next = { ArrowLeft: (current + 2) % 3, ArrowRight: (current + 1) % 3, Home: 0, End: 2 }[event.key];
              if (next === undefined) return;
              event.preventDefault();
              tabs[next].focus();
              tabs[next].click();
            }} aria-label="Target Operating System">
              <button 
                role="tab"
                tabIndex={activeOs === 'windows' ? 0 : -1}
                aria-selected={activeOs === 'windows'}
                className={`setup-os-tab ${activeOs === 'windows' ? 'active' : ''}`}
                onClick={() => setActiveOs('windows')}
              >
                <span>Windows</span>
                {detectedOs === 'windows' && <span className="os-detected-badge">Detected</span>}
              </button>
              <button 
                role="tab"
                tabIndex={activeOs === 'macos' ? 0 : -1}
                aria-selected={activeOs === 'macos'}
                className={`setup-os-tab ${activeOs === 'macos' ? 'active' : ''}`}
                onClick={() => setActiveOs('macos')}
              >
                <span>macOS</span>
                {detectedOs === 'macos' && <span className="os-detected-badge">Detected</span>}
              </button>
              <button 
                role="tab"
                tabIndex={activeOs === 'linux' ? 0 : -1}
                aria-selected={activeOs === 'linux'}
                className={`setup-os-tab ${activeOs === 'linux' ? 'active' : ''}`}
                onClick={() => setActiveOs('linux')}
              >
                <span>Linux / Git</span>
                {detectedOs === 'linux' && <span className="os-detected-badge">Detected</span>}
              </button>
            </div>

            {/* Step-by-Step Instructions Based on Active OS */}
            <div className="setup-instructions-body">
              {activeOs === 'windows' && (
                <div className="setup-panel-os">
                  <div className="setup-step-item">
                    <div className="setup-step-num">01</div>
                    <div className="setup-step-content">
                      <h4>One-Line Terminal Install (Recommended)</h4>
                      <p>Paste this command into <strong>PowerShell</strong> to start guided setup. The execution policy applies only to the installer process. If a school or work policy blocks setup, ask your device administrator.</p>
                      <div className="terminal-snippet-box">
                        <Terminal size={14} className="terminal-icon" />
                        <code>{windowsOneLiner}</code>
                        <button 
                          className="snippet-copy-btn"
                          onClick={event => copyToClipboard(windowsOneLiner, 'win-one-liner', event.currentTarget)}
                          aria-label="Copy Windows bootstrap command"
                        >
                          {copiedKey === 'win-one-liner' ? <Check size={14} /> : <Copy size={14} />}
                          <span>{copiedKey === 'win-one-liner' ? 'Copied' : 'Copy'}</span>
                        </button>
                      </div>
                    </div>
                  </div>

                  <div className="setup-step-item">
                    <div className="setup-step-num">02</div>
                    <div className="setup-step-content">
                      <h4>Alternative: Download ZIP Archive</h4>
                      <p>
                        Download the release package, extract it to any folder, and double-click <code>Vezquill Setup.cmd</code>. No Node.js or manual build required.
                      </p>
                      <div className="setup-action-row">
                        <a 
                          href="https://github.com/helloSayanDeb/latex-editor/archive/refs/heads/main.zip" 
                          className="setup-secondary-action"
                          download
                        >
                          <Download size={14} />
                          <span>Download ZIP Archive</span>
                        </a>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {activeOs === 'macos' && (
                <div className="setup-panel-os">
                  <div className="setup-step-item">
                    <div className="setup-step-num">01</div>
                    <div className="setup-step-content">
                      <h4>One-Line Terminal Install (Recommended)</h4>
                      <p>Open <strong>Terminal</strong> and run this bootstrap command to download and set up Vezquill in your Applications folder:</p>
                      <div className="terminal-snippet-box">
                        <Terminal size={14} className="terminal-icon" />
                        <code>{macBootstrapOneLiner}</code>
                        <button 
                          className="snippet-copy-btn"
                          onClick={event => copyToClipboard(macBootstrapOneLiner, 'mac-bootstrap', event.currentTarget)}
                          aria-label="Copy Mac bootstrap command"
                        >
                          {copiedKey === 'mac-bootstrap' ? <Check size={14} /> : <Copy size={14} />}
                          <span>{copiedKey === 'mac-bootstrap' ? 'Copied' : 'Copy'}</span>
                        </button>
                      </div>
                    </div>
                  </div>

                  <div className="setup-step-item">
                    <div className="setup-step-num">02</div>
                    <div className="setup-step-content">
                      <h4>Alternative: Clone Repository</h4>
                      <p>If you prefer Git or a custom working directory:</p>
                      <div className="terminal-snippet-box">
                        <Terminal size={14} className="terminal-icon" />
                        <code>{macGitOneLiner}</code>
                        <button 
                          className="snippet-copy-btn"
                          onClick={event => copyToClipboard(macGitOneLiner, 'mac-one-liner', event.currentTarget)}
                          aria-label="Copy Mac git command"
                        >
                          {copiedKey === 'mac-one-liner' ? <Check size={14} /> : <Copy size={14} />}
                          <span>{copiedKey === 'mac-one-liner' ? 'Copied' : 'Copy'}</span>
                        </button>
                      </div>
                    </div>
                  </div>

                  <div className="setup-step-item">
                    <div className="setup-step-num">03</div>
                    <div className="setup-step-content">
                      <h4>Or Download &amp; Run</h4>
                      <p>
                        Download and extract the ZIP archive. Open Terminal in the extracted folder and run <code>bash ./setup.sh</code>.
                      </p>
                      <div className="setup-action-row">
                        <a 
                          href="https://github.com/helloSayanDeb/latex-editor/archive/refs/heads/main.zip" 
                          className="setup-secondary-action"
                          download
                        >
                          <Download size={14} />
                          <span>Download source ZIP</span>
                        </a>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {activeOs === 'linux' && (
                <div className="setup-panel-os">
                  <div className="setup-step-item">
                    <div className="setup-step-num">01</div>
                    <div className="setup-step-content">
                      <h4>Git Clone &amp; Node.js Setup</h4>
                      <p>Clone the repository and launch Vezquill in 4 fast commands (Node.js 22.13+ required):</p>
                      <div className="terminal-snippet-box">
                        <Terminal size={14} className="terminal-icon" />
                        <code>{linuxDevOneLiner}</code>
                        <button 
                          className="snippet-copy-btn"
                          onClick={event => copyToClipboard(linuxDevOneLiner, 'linux-one-liner', event.currentTarget)}
                          aria-label="Copy Linux command"
                        >
                          {copiedKey === 'linux-one-liner' ? <Check size={14} /> : <Copy size={14} />}
                          <span>{copiedKey === 'linux-one-liner' ? 'Copied' : 'Copy'}</span>
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Footer Features / Guarantee */}
            <div className="setup-modal-footer">
              <div className="setup-guarantee-pills">
                <span><ShieldCheck size={12} /> Zero telemetry</span>
                <span><HardDrive size={12} /> Local files only</span>
                <span><Sparkles size={12} /> Optional private AI</span>
              </div>
              <a 
                href="https://github.com/helloSayanDeb/latex-editor" 
                target="_blank" 
                rel="noopener noreferrer"
                className="setup-github-link"
              >
                <span>View Source on GitHub</span>
                <ExternalLink size={12} />
              </a>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
