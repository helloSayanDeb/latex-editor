'use client';

import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  ArrowUpRight,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Search,
} from 'lucide-react';
import { FluidPillTrack } from '@/components/FluidPill';
import { SiteChrome } from '@/components/site/SiteChrome';
import {
  detectClientOs,
  detectEnvSummary,
  ENGINE_OPTIONS,
  FAQS,
  ISSUE_TEMPLATES,
  USAGE_OPTIONS,
  VERSION_OPTIONS,
} from '@/lib/site-data';

export interface GitHubIssueSummary {
  number: number;
  title: string;
  html_url: string;
  login: string;
}

export interface FaqsClientProps {
  initialIssues: GitHubIssueSummary[];
  issuesStatus: 'ready' | 'offline';
}

type IssueTemplateKey = 'bug' | 'feature' | 'security';
type DropdownKey = 'version' | 'usage' | 'engine';

interface IssueFormState {
  title: string;
  version: string;
  versionCustom: string;
  usage: string;
  environment: string | null;
  engine: string | null;
  steps: string;
  outcome: string;
  featProblem: string;
  featProposal: string;
  featAlternatives: string;
  secConfirm: boolean;
}

interface SubmittedIssueState {
  status: 'opened' | 'blocked';
  url: string;
  body: string;
  title: string;
  templateLabel: string;
}

const noopSubscribe = () => () => {};

function getDefaultEnvSnapshot(): string {
  return detectEnvSummary(detectClientOs());
}

function getDefaultEngineSnapshot(): string {
  const os=detectClientOs();
  if(os==='Android'||os==='iOS') return 'Desktop required';
  return os === 'windows'
    ? 'MiKTeX · pdflatex'
    : 'TeX Live / MacTeX · pdflatex';
}

function createFreshIssueForm(): IssueFormState {
  return {
    title: '',
    version: VERSION_OPTIONS[0],
    versionCustom: '',
    usage: USAGE_OPTIONS[0],
    environment: null,
    engine: null,
    steps: '',
    outcome: '',
    featProblem: '',
    featProposal: '',
    featAlternatives: '',
    secConfirm: false,
  };
}

function XLogo({ size = 13 }: { size?: number }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="currentColor"
      aria-hidden="true"
    >
      <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
    </svg>
  );
}

function GitHubLogo({ size = 18 }: { size?: number }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="currentColor"
      aria-hidden="true"
    >
      <path d="M12 2a10 10 0 0 0-3.16 19.49c.5.09.68-.22.68-.48v-1.7c-2.78.6-3.37-1.34-3.37-1.34-.45-1.16-1.11-1.47-1.11-1.47-.91-.62.07-.61.07-.61 1 .07 1.53 1.03 1.53 1.03.89 1.52 2.34 1.08 2.91.83.09-.65.35-1.08.63-1.33-2.22-.25-4.56-1.11-4.56-4.95 0-1.09.39-1.99 1.03-2.69-.1-.25-.45-1.27.1-2.65 0 0 .84-.27 2.75 1.03A9.6 9.6 0 0 1 12 6.84c.85 0 1.71.11 2.51.33 1.91-1.3 2.75-1.03 2.75-1.03.55 1.38.2 2.4.1 2.65.64.7 1.03 1.6 1.03 2.69 0 3.85-2.34 4.7-4.57 4.94.36.31.68.92.68 1.85v2.75c0 .27.18.58.69.48A10 10 0 0 0 12 2z" />
    </svg>
  );
}

export function FaqsClient({ initialIssues, issuesStatus }: FaqsClientProps) {
  const defaultEnv = useSyncExternalStore(
    noopSubscribe,
    getDefaultEnvSnapshot,
    () => 'Windows 10/11'
  );
  const defaultEngine = useSyncExternalStore(
    noopSubscribe,
    getDefaultEngineSnapshot,
    () => 'MiKTeX · pdflatex'
  );

  const [faqQuery, setFaqQuery] = useState('');
  const [faqCat, setFaqCat] = useState('All');
  const [openFaq, setOpenFaq] = useState<number>(0);

  const [issueAccepted, setIssueAccepted] = useState(false);
  const [issueTemplate, setIssueTemplate] = useState<IssueTemplateKey>('bug');
  const [openDd, setOpenDd] = useState<DropdownKey | null>(null);
  const [issueForm, setIssueForm] = useState<IssueFormState>(() =>
    createFreshIssueForm()
  );
  const [issueErrors, setIssueErrors] = useState<Record<string, string>>({});
  const [submitted, setSubmitted] = useState<SubmittedIssueState | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const resolvedEnvironment = issueForm.environment ?? defaultEnv;
  const resolvedEngine = issueForm.engine ?? defaultEngine;

  const reportSectionRef = useRef<HTMLElement>(null);
  const toastTimerRef = useRef<number | null>(null);

  useEffect(() => {
    if (!openDd) return;
    const onDocClick = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target?.closest('[data-dd-wrap]')) {
        setOpenDd(null);
      }
    };
    document.addEventListener('click', onDocClick);
    return () => document.removeEventListener('click', onDocClick);
  }, [openDd]);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    };
  }, []);

  const showToast = (msg: string) => {
    setToastMsg(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToastMsg(null), 2400);
  };

  const copyText = async (text: string, label = 'Copied to clipboard') => {
    try {
      await navigator.clipboard.writeText(text);
      showToast(label);
    } catch {
      showToast('Select text to copy');
    }
  };

  const categories = useMemo(
    () => ['All', ...Array.from(new Set(FAQS.map((item) => item.cat)))],
    []
  );

  const filteredFaqs = useMemo(() => {
    const q = faqQuery.trim().toLowerCase();
    return FAQS.filter(
      (item) =>
        (faqCat === 'All' || item.cat === faqCat) &&
        (!q || `${item.q} ${item.a} ${item.cat}`.toLowerCase().includes(q))
    );
  }, [faqCat, faqQuery]);

  const updateField = <K extends keyof IssueFormState>(
    key: K,
    value: IssueFormState[K]
  ) => {
    setIssueForm((prev) => ({ ...prev, [key]: value }));
    setIssueErrors((prev) => {
      if (!prev[key]) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
  };

  const resetForm = () => {
    setIssueForm(createFreshIssueForm());
    setIssueErrors({});
    setOpenDd(null);
  };

  const submitIssueForm = () => {
    const f = issueForm;
    const errs: Record<string, string> = {};
    let title = '';
    let body = '';
    let label = 'Bug report';

    if (issueTemplate === 'bug') {
      label = 'Bug report';
      if (!f.title.trim()) errs.title = 'Enter a short summary of the bug.';
      if (!f.version) errs.version = 'Choose a version or build.';
      if (f.version === 'Other / custom commit' && !f.versionCustom.trim()) {
        errs.versionCustom = 'Enter your version or commit hash.';
      }
      if (!f.usage) errs.usage = 'Select how you are using Vezquill.';
      if (!resolvedEnvironment.trim())
        errs.environment = 'Include your operating system and browser.';
      if (!f.steps.trim())
        errs.steps = 'Describe the steps to reproduce this problem.';
      if (!f.outcome.trim())
        errs.outcome = 'Describe what you expected and what happened instead.';
      const ver =
        f.version === 'Other / custom commit'
          ? f.versionCustom.trim()
          : f.version;
      title = `[Bug] ${f.title.trim()}`;
      body = `### Version or commit\n${ver}\n\n### How are you using Vezquill?\n${f.usage}\n\n### Operating system and browser\n${resolvedEnvironment.trim()}\n\n### TeX distribution and engine\n${resolvedEngine}\n\n### Steps to reproduce\n${f.steps.trim()}\n\n### Expected and actual results\n${f.outcome.trim()}`;
    } else if (issueTemplate === 'feature') {
      label = 'Feature request';
      if (!f.title.trim()) errs.title = 'Enter a short title for your request.';
      if (!f.featProblem.trim())
        errs.featProblem = 'Describe what you are trying to do.';
      if (!f.featProposal.trim())
        errs.featProposal = 'Describe how it should work.';
      title = `[Feature] ${f.title.trim()}`;
      body =
        `### What are you trying to do?\n${f.featProblem.trim()}\n\n### How should it work?\n${f.featProposal.trim()}` +
        (f.featAlternatives.trim()
          ? `\n\n### Current workaround or alternatives\n${f.featAlternatives.trim()}`
          : '');
    } else {
      label = 'Security contact';
      if (!f.secConfirm)
        errs.secConfirm =
          'Confirm you are requesting a private channel for a security report.';
      title = 'Request for a private security contact';
      body =
        '### Private contact\n- [x] Please provide a private channel for a security report.';
    }

    setIssueErrors(errs);
    if (Object.keys(errs).length > 0) {
      window.setTimeout(() => {
        const firstErr = reportSectionRef.current?.querySelector<HTMLElement>(
          '.has-error input, .has-error textarea, .has-error button'
        );
        firstErr?.focus();
      }, 0);
      return;
    }

    const url = `https://github.com/helloSayanDeb/latex-editor/issues/new?title=${encodeURIComponent(
      title
    )}&body=${encodeURIComponent(body)}`;
    let win: Window | null = null;
    try {
      win = window.open(url, '_blank', 'noopener,noreferrer');
    } catch {
      win = null;
    }
    setSubmitted({
      status: win ? 'opened' : 'blocked',
      url,
      body,
      title,
      templateLabel: label,
    });
    reportSectionRef.current?.scrollIntoView({
      behavior: 'smooth',
      block: 'start',
    });
  };

  const renderDropdown = (
    name: DropdownKey,
    label: string,
    value: string,
    options: string[],
    interactive: boolean
  ) => {
    const isOpen = interactive && openDd === name;
    const err = interactive ? issueErrors[name] : undefined;
    return (
      <div className={`form-field ${err ? 'has-error' : ''}`}>
        <span className="field-label">
          {label} <span className="req">*</span>
        </span>
        <div
          className={`vq-dd ${isOpen ? 'open' : ''}`}
          data-dd-wrap={name}
        >
          <button
            type="button"
            className="vq-dd-btn"
            aria-haspopup="listbox"
            aria-expanded={isOpen}
            onClick={() => {
              if (!interactive) return;
              setOpenDd((prev) => (prev === name ? null : name));
            }}
          >
            <span>{value}</span>
            <span className="vq-dd-chev">
              <ChevronDown size={14} />
            </span>
          </button>
          {isOpen && (
            <div className="vq-dd-menu" role="listbox">
              {options.map((opt) => (
                <button
                  key={opt}
                  type="button"
                  className="vq-dd-opt"
                  role="option"
                  aria-selected={opt === value}
                  onClick={() => {
                    updateField(name, opt);
                    if (
                      name === 'version' &&
                      opt !== 'Other / custom commit'
                    ) {
                      setIssueErrors((prev) => {
                        const next = { ...prev };
                        delete next.versionCustom;
                        return next;
                      });
                    }
                    setOpenDd(null);
                  }}
                >
                  <span>{opt}</span>
                  {opt === value && <Check size={14} />}
                </button>
              ))}
            </div>
          )}
        </div>
        {err && <span className="field-err">{err}</span>}
      </div>
    );
  };

  const renderIssueFormCard = (interactive: boolean) => {
    const tpl = ISSUE_TEMPLATES[issueTemplate];
    const hasErr = interactive && Object.keys(issueErrors).length > 0;
    const errFor = (k: string) => (interactive ? issueErrors[k] : undefined);

    return (
      <div className="issue-form-card">
        <div className="issue-card-top">
          <FluidPillTrack
            id="issue-tpl"
            activeKey={issueTemplate}
            accent
            className="issue-seg"
            role="group"
            ariaLabel="Issue template"
          >
            {(Object.keys(ISSUE_TEMPLATES) as IssueTemplateKey[]).map((key) => {
              const item = ISSUE_TEMPLATES[key];
              return (
                <button
                  key={key}
                  type="button"
                  className="issue-seg-btn"
                  aria-pressed={issueTemplate === key}
                  onClick={() => {
                    if (!interactive) return;
                    setIssueTemplate(key);
                    setIssueErrors({});
                    setOpenDd(null);
                  }}
                >
                  {item.label}
                </button>
              );
            })}
          </FluidPillTrack>

          <button
            type="button"
            className="issue-disclaimer-link"
            onClick={() => {
              if (!interactive) return;
              setIssueAccepted(false);
              setOpenDd(null);
            }}
          >
            GitHub notice &amp; X (@helloSayanDeb)
          </button>
        </div>

        <p
          className={`issue-tpl-notice ${
            issueTemplate === 'security' ? 'warn' : ''
          }`}
        >
          {tpl.notice}
        </p>

        {hasErr && (
          <div className="issue-err-banner" role="alert">
            <AlertTriangle size={15} />
            <span>
              Please fill in the highlighted required fields before opening
              GitHub.
            </span>
          </div>
        )}

        {issueTemplate === 'bug' && (
          <>
            <div className={`form-field ${errFor('title') ? 'has-error' : ''}`}>
              <label htmlFor={interactive ? 'iss-title' : undefined}>
                Title <span className="req">*</span>
              </label>
              <div className="issue-prefix-wrap">
                <span className="issue-prefix">[Bug]</span>
                <input
                  id={interactive ? 'iss-title' : undefined}
                  value={issueForm.title}
                  readOnly={!interactive}
                  tabIndex={interactive ? 0 : -1}
                  placeholder="Short summary, e.g., XeLaTeX font warning on Windows"
                  onChange={(e) => updateField('title', e.target.value)}
                />
              </div>
              {errFor('title') && (
                <span className="field-err">{errFor('title')}</span>
              )}
            </div>

            <div className="issue-form-grid">
              {renderDropdown(
                'version',
                'Version / build',
                issueForm.version,
                VERSION_OPTIONS,
                interactive
              )}
              {renderDropdown(
                'usage',
                'How are you using Vezquill?',
                issueForm.usage,
                USAGE_OPTIONS,
                interactive
              )}
            </div>

            {issueForm.version === 'Other / custom commit' && (
              <div
                className={`form-field ${
                  errFor('versionCustom') ? 'has-error' : ''
                }`}
              >
                <label htmlFor={interactive ? 'iss-ver-custom' : undefined}>
                  Version or commit hash <span className="req">*</span>
                </label>
                <input
                  id={interactive ? 'iss-ver-custom' : undefined}
                  value={issueForm.versionCustom}
                  readOnly={!interactive}
                  tabIndex={interactive ? 0 : -1}
                  placeholder="e.g., f7b777d or custom fork"
                  onChange={(e) => updateField('versionCustom', e.target.value)}
                />
                {errFor('versionCustom') && (
                  <span className="field-err">{errFor('versionCustom')}</span>
                )}
              </div>
            )}

            <div className="issue-form-grid">
              <div
                className={`form-field ${
                  errFor('environment') ? 'has-error' : ''
                }`}
              >
                <label htmlFor={interactive ? 'iss-env' : undefined}>
                  Operating system and browser <span className="req">*</span>
                </label>
                <input
                  id={interactive ? 'iss-env' : undefined}
                  value={resolvedEnvironment}
                  readOnly={!interactive}
                  tabIndex={interactive ? 0 : -1}
                  placeholder="Auto-detected OS & browser"
                  onChange={(e) => updateField('environment', e.target.value)}
                />
                {errFor('environment') && (
                  <span className="field-err">{errFor('environment')}</span>
                )}
              </div>
              {renderDropdown(
                'engine',
                'TeX distribution & engine',
                resolvedEngine,
                ENGINE_OPTIONS,
                interactive
              )}
            </div>

            <div className={`form-field ${errFor('steps') ? 'has-error' : ''}`}>
              <label htmlFor={interactive ? 'iss-steps' : undefined}>
                Steps to reproduce <span className="req">*</span>
              </label>
              <span className="field-hint">
                Start with a new project if possible. Include a minimal example
                for LaTeX issues.
              </span>
              <textarea
                id={interactive ? 'iss-steps' : undefined}
                value={issueForm.steps}
                readOnly={!interactive}
                tabIndex={interactive ? 0 : -1}
                placeholder={
                  '1. Open or create a paper\n2. Run compile with pdflatex\n3. Describe what triggers the bug...'
                }
                onChange={(e) => updateField('steps', e.target.value)}
              />
              {errFor('steps') && (
                <span className="field-err">{errFor('steps')}</span>
              )}
            </div>

            <div
              className={`form-field ${errFor('outcome') ? 'has-error' : ''}`}
            >
              <label htmlFor={interactive ? 'iss-outcome' : undefined}>
                Expected and actual results <span className="req">*</span>
              </label>
              <span className="field-hint">
                Include the exact error message with sensitive details removed.
              </span>
              <textarea
                id={interactive ? 'iss-outcome' : undefined}
                value={issueForm.outcome}
                readOnly={!interactive}
                tabIndex={interactive ? 0 : -1}
                placeholder={'Expected: ...\nActual: ...'}
                onChange={(e) => updateField('outcome', e.target.value)}
              />
              {errFor('outcome') && (
                <span className="field-err">{errFor('outcome')}</span>
              )}
            </div>
          </>
        )}

        {issueTemplate === 'feature' && (
          <>
            <div className={`form-field ${errFor('title') ? 'has-error' : ''}`}>
              <label htmlFor={interactive ? 'iss-title' : undefined}>
                Title <span className="req">*</span>
              </label>
              <div className="issue-prefix-wrap">
                <span className="issue-prefix">[Feature]</span>
                <input
                  id={interactive ? 'iss-title' : undefined}
                  value={issueForm.title}
                  readOnly={!interactive}
                  tabIndex={interactive ? 0 : -1}
                  placeholder="Short name for your idea"
                  onChange={(e) => updateField('title', e.target.value)}
                />
              </div>
              {errFor('title') && (
                <span className="field-err">{errFor('title')}</span>
              )}
            </div>

            <div
              className={`form-field ${
                errFor('featProblem') ? 'has-error' : ''
              }`}
            >
              <label htmlFor={interactive ? 'iss-fprob' : undefined}>
                What are you trying to do? <span className="req">*</span>
              </label>
              <span className="field-hint">
                Describe where the current workflow gets in the way. Use a
                fictional example for private work.
              </span>
              <textarea
                id={interactive ? 'iss-fprob' : undefined}
                value={issueForm.featProblem}
                readOnly={!interactive}
                tabIndex={interactive ? 0 : -1}
                placeholder="Describe the workflow friction..."
                onChange={(e) => updateField('featProblem', e.target.value)}
              />
              {errFor('featProblem') && (
                <span className="field-err">{errFor('featProblem')}</span>
              )}
            </div>

            <div
              className={`form-field ${
                errFor('featProposal') ? 'has-error' : ''
              }`}
            >
              <label htmlFor={interactive ? 'iss-fprop' : undefined}>
                How should it work? <span className="req">*</span>
              </label>
              <span className="field-hint">
                Describe the steps and the result you would expect.
              </span>
              <textarea
                id={interactive ? 'iss-fprop' : undefined}
                value={issueForm.featProposal}
                readOnly={!interactive}
                tabIndex={interactive ? 0 : -1}
                placeholder="Walk through your proposed behavior..."
                onChange={(e) => updateField('featProposal', e.target.value)}
              />
              {errFor('featProposal') && (
                <span className="field-err">{errFor('featProposal')}</span>
              )}
            </div>

            <div className="form-field">
              <label htmlFor={interactive ? 'iss-falt' : undefined}>
                Current workaround or alternatives
              </label>
              <span className="field-hint">
                Mention any platform, compiler, or offline requirements.
              </span>
              <textarea
                id={interactive ? 'iss-falt' : undefined}
                value={issueForm.featAlternatives}
                readOnly={!interactive}
                tabIndex={interactive ? 0 : -1}
                placeholder="Optional workaround or related tools..."
                onChange={(e) =>
                  updateField('featAlternatives', e.target.value)
                }
              />
            </div>
          </>
        )}

        {issueTemplate === 'security' && (
          <>
            <div className="form-field">
              <label htmlFor={interactive ? 'iss-sec-title' : undefined}>
                Title
              </label>
              <input
                id={interactive ? 'iss-sec-title' : undefined}
                value="Request for a private security contact"
                readOnly
                tabIndex={interactive ? 0 : -1}
              />
            </div>

            <label
              className={`issue-check-row ${
                errFor('secConfirm') ? 'has-error' : ''
              }`}
            >
              <input
                type="checkbox"
                checked={issueForm.secConfirm}
                disabled={!interactive}
                tabIndex={interactive ? 0 : -1}
                onChange={(e) => updateField('secConfirm', e.target.checked)}
              />
              <span className="issue-check-box">
                {issueForm.secConfirm && <Check size={12} />}
              </span>
              <span>
                Please provide a private channel for a security report.{' '}
                <span className="req">*</span>
              </span>
            </label>
            {errFor('secConfirm') && (
              <span
                className="field-err"
                style={{ display: 'block', marginTop: '6px' }}
              >
                {errFor('secConfirm')}
              </span>
            )}
          </>
        )}

        <div className="issue-form-foot">
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '14px',
              flexWrap: 'wrap',
            }}
          >
            <button
              type="button"
              className="btn-pill btn-ghost btn-sm"
              tabIndex={interactive ? 0 : -1}
              onClick={() => {
                if (!interactive) return;
                resetForm();
                showToast('Form reset');
              }}
            >
              Reset form
            </button>
            <a
              className="issue-disclaimer-link"
              href="https://x.com/helloSayanDeb"
              target="_blank"
              rel="noopener noreferrer"
              tabIndex={interactive ? 0 : -1}
            >
              <XLogo size={13} />
              <span>Or tag @helloSayanDeb #vezquill</span>
            </a>
          </div>
          <div className="issue-foot-actions">
            <span className="issue-foot-note">Opens GitHub in a new tab</span>
            <button
              type="button"
              className="btn-pill btn-accent"
              tabIndex={interactive ? 0 : -1}
              onClick={() => {
                if (interactive) submitIssueForm();
              }}
            >
              <ArrowUpRight size={14} />
              <span>Submit on GitHub</span>
            </button>
          </div>
        </div>
      </div>
    );
  };

  return (
    <SiteChrome activeRoute="faqs">
      {toastMsg && (
        <div className="site-toast" role="status">
          <Check size={14} />
          <span>{toastMsg}</span>
        </div>
      )}

      <main className="sub-page">
        <div className="sub-inner">
          <div className="sec-eyebrow">
            <span className="accent-sq" />
            <span className="dot-label">FAQs</span>
          </div>
          <h1 className="sub-h1">Frequently asked questions.</h1>
          <p className="sub-lead">
            {FAQS.length} detailed answers covering installation, compilers,
            package recovery, SyncTeX, backups, local and cloud AI models, Local Web Hub,
            updates, and safe removal.
          </p>

          <label className="search-box">
            <Search size={14} />
            <input
              type="search"
              value={faqQuery}
              onChange={(e) => {
                setFaqQuery(e.target.value);
                setOpenFaq(0);
              }}
              placeholder="Search FAQs (MiKTeX, SyncTeX, Local Web Hub…)"
              aria-label="Search FAQs"
            />
          </label>

          <div
            className="faq-cats"
            role="group"
            aria-label="Filter FAQs by topic"
          >
            {categories.map((cat) => (
              <button
                key={cat}
                type="button"
                className="faq-cat-pill"
                aria-pressed={faqCat === cat}
                onClick={() => {
                  setFaqCat(cat);
                  setOpenFaq(0);
                }}
              >
                {cat}
              </button>
            ))}
          </div>

          <div style={{ borderTop: '0.5px solid var(--line)' }}>
            {filteredFaqs.length === 0 ? (
              <p
                style={{
                  padding: '28px 0',
                  color: 'var(--ink-3)',
                  fontSize: '14px',
                }}
              >
                No matching FAQ entries. Try clearing your filter or reporting
                the issue below.
              </p>
            ) : (
              filteredFaqs.map((faq, idx) => {
                const isOpen = openFaq === idx;
                return (
                  <div key={faq.q} className="faq-item">
                    <button
                      type="button"
                      className="faq-btn"
                      aria-expanded={isOpen}
                      onClick={() => setOpenFaq(isOpen ? -1 : idx)}
                    >
                      <span>
                        <span
                          className="mono-meta"
                          style={{
                            color: 'var(--ink-3)',
                            marginRight: '10px',
                          }}
                        >
                          {faq.cat}
                        </span>
                        {faq.q}
                      </span>
                      <span style={{ color: 'var(--ink-3)' }}>
                        {isOpen ? (
                          <ChevronUp size={14} />
                        ) : (
                          <ChevronDown size={14} />
                        )}
                      </span>
                    </button>
                    {isOpen && <div className="faq-body">{faq.a}</div>}
                  </div>
                );
              })
            )}
          </div>

          <section
            className="issues-feed-section"
            aria-label="Open GitHub issues"
          >
            <div className="issues-feed-head">
              <div>
                <div className="sec-eyebrow">
                  <span className="accent-sq" />
                  <span className="dot-label">Issue tracker</span>
                </div>
                <h2
                  style={{
                    margin: '0 0 6px',
                    fontFamily: 'var(--font-display)',
                    fontSize: '22px',
                    fontWeight: 600,
                  }}
                >
                  Open issues
                </h2>
                <p
                  style={{
                    margin: 0,
                    fontSize: '13.5px',
                    color: 'var(--ink-3)',
                  }}
                >
                  Current open issues tracked on GitHub.
                </p>
              </div>
              <a
                className="link-chevron"
                style={{ fontSize: '13.5px' }}
                href="https://github.com/helloSayanDeb/latex-editor/issues"
                target="_blank"
                rel="noopener noreferrer"
              >
                <span>View all on GitHub</span>
                <ArrowUpRight size={14} />
              </a>
            </div>

            <div
              id="open-issues-slot"
              style={{ borderTop: '0.5px solid var(--line)' }}
            >
              {issuesStatus === 'offline' ? (
                <p
                  style={{
                    padding: '18px 0',
                    color: 'var(--ink-3)',
                    fontSize: '13px',
                  }}
                >
                  Unable to load issues right now.{' '}
                  <a
                    href="https://github.com/helloSayanDeb/latex-editor/issues"
                    target="_blank"
                    rel="noopener noreferrer"
                    style={{
                      color: 'var(--accent-text)',
                      textDecoration: 'underline',
                    }}
                  >
                    Browse issues on GitHub ↗
                  </a>
                </p>
              ) : initialIssues.length === 0 ? (
                <p
                  style={{
                    padding: '18px 0',
                    color: 'var(--ink-2)',
                    fontSize: '13.5px',
                  }}
                >
                  No open issues right now. Everything looks clean.
                </p>
              ) : (
                initialIssues.map((it) => (
                  <div key={it.number} className="issue-row">
                    <div style={{ minWidth: 0 }}>
                      <a
                        href={it.html_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        style={{ fontSize: '13.5px', fontWeight: 500 }}
                      >
                        {it.title}
                      </a>
                      <div
                        className="mono-meta"
                        style={{ color: 'var(--ink-3)', marginTop: '3px' }}
                      >
                        #{it.number}
                        {it.login ? ` · ${it.login}` : ''}
                      </div>
                    </div>
                    <span
                      style={{ color: 'var(--accent-text)', flexShrink: 0 }}
                    >
                      <svg
                        viewBox="0 0 24 24"
                        width={14}
                        height={14}
                        fill="none"
                        stroke="currentColor"
                        strokeWidth={1.75}
                        aria-hidden="true"
                      >
                        <circle cx={12} cy={12} r={9} />
                        <circle cx={12} cy={12} r={2} fill="currentColor" />
                      </svg>
                    </span>
                  </div>
                ))
              )}
            </div>
          </section>

          <section
            ref={reportSectionRef}
            className="issue-report-section"
            id="report-issue"
            aria-label="Report an issue"
          >
            <div style={{ marginBottom: '20px' }}>
              <div className="sec-eyebrow">
                <span className="accent-sq" />
                <span className="dot-label">Report an issue</span>
              </div>
              <h2
                style={{
                  margin: '0 0 8px',
                  fontFamily: 'var(--font-display)',
                  fontSize: '24px',
                  fontWeight: 600,
                }}
              >
                Didn&apos;t find your answer?
              </h2>
              <p
                style={{
                  margin: 0,
                  fontSize: '14px',
                  color: 'var(--ink-2)',
                  maxWidth: '58ch',
                }}
              >
                Use our standard GitHub issue template to report a reproducible
                bug or suggest a feature, or message on X (Twitter) for quick
                questions.
              </p>
            </div>

            {submitted ? (
              <div className="issue-result-card" role="status">
                <div
                  className={`issue-result-icon ${
                    submitted.status === 'blocked' ? 'warn' : ''
                  }`}
                >
                  {submitted.status === 'blocked' ? (
                    <AlertTriangle size={20} />
                  ) : (
                    <Check size={20} />
                  )}
                </div>
                <div
                  className="mono-meta"
                  style={{
                    color:
                      submitted.status === 'blocked'
                        ? 'var(--accent-text)'
                        : '#7ee2b4',
                  }}
                >
                  {submitted.status === 'blocked'
                    ? 'Action needed'
                    : 'Ready to confirm'}
                </div>
                <h3>
                  {submitted.status === 'blocked'
                    ? 'Could not open GitHub automatically'
                    : 'GitHub issue tab opened'}
                </h3>
                <p>
                  {submitted.status === 'blocked' ? (
                    'Your browser blocked the new tab or the redirect failed. Open the pre-filled GitHub link below, copy the formatted text, or return to the form to retry.'
                  ) : (
                    <>
                      If you are already signed in to GitHub, review your
                      details and click <strong>Submit new issue</strong> to
                      confirm. If not, sign in or create a GitHub account —
                      GitHub will redirect you back to your pre-filled issue.
                    </>
                  )}
                </p>
                <div className="issue-result-meta">
                  <span>{submitted.templateLabel}</span>
                  <span>·</span>
                  <span>{submitted.title}</span>
                </div>
                <div className="issue-result-actions">
                  <a
                    className="btn-pill btn-accent"
                    href={submitted.url}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    <ArrowUpRight size={14} />
                    <span>
                      {submitted.status === 'blocked'
                        ? 'Open GitHub link'
                        : 'Open GitHub link again'}
                    </span>
                  </a>
                  <button
                    type="button"
                    className="btn-pill btn-ghost btn-sm"
                    onClick={() => copyText(submitted.body, 'Issue text copied')}
                  >
                    <Copy size={14} />
                    <span>Copy issue text</span>
                  </button>
                  <button
                    type="button"
                    className="btn-pill btn-ghost btn-sm"
                    onClick={() => setSubmitted(null)}
                  >
                    {submitted.status === 'blocked'
                      ? 'Retry / back to form'
                      : 'Edit & retry'}
                  </button>
                  <button
                    type="button"
                    className="btn-pill btn-white btn-sm"
                    onClick={() => {
                      setSubmitted(null);
                      resetForm();
                    }}
                  >
                    Submit another issue
                  </button>
                </div>
              </div>
            ) : issueAccepted ? (
              renderIssueFormCard(true)
            ) : (
              <div className="issue-gated-wrap">
                <div className="issue-form-blur" aria-hidden="true">
                  {renderIssueFormCard(false)}
                </div>
                <div className="issue-gate-overlay">
                  <div className="issue-gate-card">
                    <div className="issue-gate-icon">
                      <GitHubLogo size={18} />
                    </div>
                    <div
                      className="mono-meta"
                      style={{ color: 'var(--accent-text)' }}
                    >
                      Disclaimer
                    </div>
                    <h3>A GitHub account is required</h3>
                    <p>
                      Submitting an issue opens <strong>GitHub Issues</strong>{' '}
                      in a new tab. If you are already logged in, just confirm
                      your report there; otherwise sign in or create an account
                      and GitHub will redirect you back to your pre-filled
                      issue.
                    </p>
                    <button
                      type="button"
                      className="btn-pill btn-accent"
                      onClick={() => {
                        setIssueAccepted(true);
                        setOpenDd(null);
                      }}
                    >
                      <span>I understand, open the form</span>
                      <ArrowRight size={14} />
                    </button>

                    <div className="issue-gate-divider">
                      <span className="mono-meta">Or reach out on X (Twitter)</span>
                    </div>

                    <div className="issue-x-box">
                      <div className="issue-x-head">
                        <a
                          className="issue-x-handle"
                          href="https://x.com/helloSayanDeb"
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          <XLogo size={14} />
                          <span>@helloSayanDeb</span>
                        </a>
                        <a
                          className="mono-meta"
                          href="https://x.com/helloSayanDeb"
                          target="_blank"
                          rel="noopener noreferrer"
                          style={{ color: 'var(--accent-text)' }}
                        >
                          x.com/helloSayanDeb ↗
                        </a>
                      </div>
                      <p>
                        For general questions, quick bugs, or any other issue,
                        tag <strong>@helloSayanDeb</strong> on X (Twitter) and
                        include <strong>#vezquill</strong> with a relevant tag
                        below.
                      </p>
                      <div className="tag-chips">
                        {[
                          ['@helloSayanDeb', '@helloSayanDeb #vezquill'],
                          ['#vezquill', '#vezquill'],
                          ['#bug', '@helloSayanDeb #vezquill #bug'],
                          ['#question', '@helloSayanDeb #vezquill #question'],
                          ['#feature', '@helloSayanDeb #vezquill #feature'],
                        ].map(([chipLabel, clipText]) => (
                          <button
                            key={chipLabel}
                            type="button"
                            className="tag-chip"
                            onClick={() =>
                              copyText(clipText, `Copied ${chipLabel}`)
                            }
                          >
                            {chipLabel}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </section>
        </div>
      </main>
    </SiteChrome>
  );
}
