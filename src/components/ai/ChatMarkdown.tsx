'use client';

import React, { memo, useEffect, useRef, useState } from 'react';
import Markdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import remarkMath from 'remark-math';
import rehypeRaw from 'rehype-raw';
import rehypeSanitize, { defaultSchema } from 'rehype-sanitize';
import rehypeKatex from 'rehype-katex';
import { Check, Copy, CornerDownLeft, MoreHorizontal, WrapText } from 'lucide-react';
import { useAppDialog } from '@/components/AppDialog';
import { normalizeCodeBlockText } from '@/lib/ai-conversation';
import { safeExternalUrl } from '@/lib/security';

export type CodeBlockActionType =
  | 'insert'
  | 'replace-selection'
  | 'append-end'
  | 'new-file'
  | 'preview'
  | 'download'
  | 'replace-document'
  | 'insert-and-compile';

export interface CodeBlockActionRequest {
  action: CodeBlockActionType;
  code: string;
  language: string;
}

// Normalize common model-generated TeX delimiters only outside fenced/inline code.
export function normalizeChatMath(text: string) {
  return text
    .split(/(```[\s\S]*?```|~~~[\s\S]*~~~|`[^`\n]*`)/g)
    .map((part, index) =>
      index % 2
        ? part
        : part
            .replace(/\\\[([\s\S]*?)\\\]/g, (_, math) => `\n$$\n${math}\n$$\n`)
            .replace(/\\\((.*?)\\\)/g, (_, math) => `$${math}$`)
            .replace(/\$\$([\s\S]*?)\$\$/g, (_, math) => `\n$$\n${math.trim()}\n$$\n`)
    )
    .join('');
}

function extractNodeText(node: React.ReactNode): string {
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(extractNodeText).join('');
  if (React.isValidElement(node)) {
    const props = node.props as { children?: React.ReactNode };
    return extractNodeText(props.children);
  }
  return '';
}

function extractCodeMetadata(children: React.ReactNode): { language: string; code: string } {
  const childArray = React.Children.toArray(children);
  for (const child of childArray) {
    if (React.isValidElement(child)) {
      const props = child.props as { className?: string; children?: React.ReactNode };
      const langMatch = typeof props.className === 'string' ? props.className.match(/language-([\w+-]+)/i) : null;
      const language = langMatch ? langMatch[1].toLowerCase() : 'code';
      const code = normalizeCodeBlockText(extractNodeText(props.children));
      return { language, code };
    }
  }
  return { language: 'code', code: normalizeCodeBlockText(extractNodeText(children)) };
}

interface ChatCodeBlockProps {
  language: string;
  code: string;
  incomplete?: boolean;
  onCodeAction?: (req: CodeBlockActionRequest) => void | Promise<void>;
  onClipboardError?: (message: string) => void;
  children: React.ReactNode;
}

const ChatCodeBlock: React.FC<ChatCodeBlockProps> = ({
  language,
  code,
  incomplete = false,
  onCodeAction,
  onClipboardError,
  children,
}) => {
  const [copied, setCopied] = useState(false);
  const [softWrap, setSoftWrap] = useState(true);
  const [menuOpen, setMenuOpen] = useState(false);
  const menuWrapRef = useRef<HTMLDivElement | null>(null);
  const blockRef = useRef<HTMLDivElement | null>(null);
  const headerRef = useRef<HTMLDivElement | null>(null);
  const copiedTimerRef = useRef<number | null>(null);

  useEffect(() => {
    const block = blockRef.current;
    const header = headerRef.current;
    if (!block || !header) return;
    let scroller: HTMLElement | null = block.parentElement;
    while (scroller && scroller !== document.body) {
      const style = window.getComputedStyle(scroller);
      if (/(auto|scroll)/.test(style.overflowY)) break;
      scroller = scroller.parentElement;
    }
    const target: EventTarget = scroller || window;
    const viewport = scroller?.closest('.assist-chat-viewport') as HTMLElement | null;
    const topGlass = viewport?.querySelector('.assist-code-top-glass') as HTMLElement | null;
    const updateTopGlass = () => {
      if (!viewport || !topGlass) return;
      const v = viewport.getBoundingClientRect();
      const blocks = viewport.querySelectorAll<HTMLElement>('.chat-code-block');
      let matched: { block: DOMRect; header: DOMRect; borderLeft: number; borderRight: number } | null = null;
      for (const el of blocks) {
        const hd = el.querySelector<HTMLElement>('.chat-code-header');
        if (!hd) continue;
        const br = el.getBoundingClientRect();
        const hr = hd.getBoundingClientRect();
        if (hr.top - v.top <= 28 && br.bottom > v.top + 48 && hr.bottom > v.top) {
          const cs = window.getComputedStyle(el);
          matched = {
            block: br,
            header: hr,
            borderLeft: parseFloat(cs.borderLeftWidth) || 0,
            borderRight: parseFloat(cs.borderRightWidth) || 0,
          };
          break;
        }
      }
      if (!matched) {
        topGlass.style.opacity = '0';
        topGlass.style.height = '0px';
        return;
      }
      const gap = Math.max(0, Math.min(matched.header.top - v.top, 28));
      if (gap < 1) {
        topGlass.style.opacity = '0';
        topGlass.style.height = '0px';
        return;
      }
      const left = matched.block.left - v.left + matched.borderLeft;
      const width = Math.max(0, matched.block.width - matched.borderLeft - matched.borderRight);
      topGlass.style.left = `${left}px`;
      topGlass.style.width = `${width}px`;
      topGlass.style.height = `${gap}px`;
      topGlass.style.opacity = '1';
    };
    const update = () => {
      const b = block.getBoundingClientRect();
      const h = header.getBoundingClientRect();
      const borderTop = parseFloat(window.getComputedStyle(block).borderTopWidth) || 0;
      const stuck = b.top + borderTop < h.top - 0.5 && b.bottom > h.bottom + 0.5;
      header.dataset.stuck = stuck ? 'true' : 'false';
      updateTopGlass();
    };
    update();
    target.addEventListener('scroll', update, { passive: true });
    window.addEventListener('resize', update, { passive: true });
    return () => {
      target.removeEventListener('scroll', update);
      window.removeEventListener('resize', update);
      updateTopGlass();
    };
  }, []);

  useEffect(() => {
    return () => {
      if (copiedTimerRef.current) window.clearTimeout(copiedTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (!menuOpen) return;
    menuWrapRef.current?.querySelector('.chat-code-menu')?.scrollIntoView({ block: 'nearest' });
    const onPointerDown = (ev: PointerEvent) => {
      if (menuWrapRef.current && ev.target instanceof Node && !menuWrapRef.current.contains(ev.target)) {
        setMenuOpen(false);
      }
    };
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') {
        ev.stopPropagation();
        setMenuOpen(false);
      }
    };
    document.addEventListener('pointerdown', onPointerDown, true);
    document.addEventListener('keydown', onKeyDown, true);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown, true);
      document.removeEventListener('keydown', onKeyDown, true);
    };
  }, [menuOpen]);

  const handleCopyCode = async () => {
    try {
      if (!navigator.clipboard?.writeText) {
        throw new Error('Clipboard unavailable');
      }
      await navigator.clipboard.writeText(code);
      setCopied(true);
      if (copiedTimerRef.current) window.clearTimeout(copiedTimerRef.current);
      copiedTimerRef.current = window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
      onClipboardError?.('Could not access clipboard. Select the code block and press Ctrl+C / Cmd+C.');
    }
  };

  const triggerAction = (action: CodeBlockActionType) => {
    setMenuOpen(false);
    if (incomplete && action !== 'download') return;
    void onCodeAction?.({ action, code, language });
  };

  return (
    <div ref={blockRef} className="chat-code-block" data-language={language} data-soft-wrap={softWrap ? 'true' : 'false'}>
      <div ref={headerRef} className="chat-code-header" data-stuck="false">
        <span className="chat-code-lang">{language}</span>
        <div className="chat-code-actions">
          <button
            type="button"
            className="chat-code-btn"
            aria-pressed={softWrap}
            aria-label="Toggle soft wrap"
            title={softWrap ? 'Disable soft wrap' : 'Enable soft wrap'}
            onClick={() => setSoftWrap(v => !v)}
          >
            <WrapText size={12} aria-hidden="true" />
            <span className="chat-code-btn-label">Wrap</span>
          </button>
          <button
            type="button"
            className="chat-code-btn"
            aria-label="Copy code"
            title="Copy code"
            onClick={() => void handleCopyCode()}
          >
            {copied ? <Check size={12} className="text-emerald-400" aria-hidden="true" /> : <Copy size={12} aria-hidden="true" />}
            <span>{copied ? 'Copied' : 'Copy code'}</span>
          </button>
          {onCodeAction && (
            <>
              <button
                type="button"
                className="chat-code-btn chat-code-insert-btn"
                aria-label="Insert"
                title={incomplete ? 'Wait for generation to finish before inserting' : 'Insert at cursor'}
                disabled={incomplete || !code}
                onClick={() => triggerAction('insert')}
              >
                <CornerDownLeft size={12} aria-hidden="true" />
                <span>Insert</span>
              </button>
              <div className="chat-code-more-wrap" ref={menuWrapRef}>
                <button
                  type="button"
                  className="chat-code-btn"
                  aria-label="More code actions"
                  aria-haspopup="menu"
                  aria-expanded={menuOpen}
                  title="More insertion and file options"
                  onClick={() => setMenuOpen(v => !v)}
                >
                  <MoreHorizontal size={13} aria-hidden="true" />
                </button>
                {menuOpen && (
                  <div className="chat-code-menu" role="menu" aria-label="Code block actions">
                    <button
                      type="button"
                      role="menuitem"
                      disabled={incomplete || !code}
                      onClick={() => triggerAction('replace-selection')}
                    >
                      Replace selection
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      disabled={incomplete || !code}
                      onClick={() => triggerAction('append-end')}
                    >
                      Append before \end&#123;document&#125;
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      disabled={incomplete || !code}
                      onClick={() => triggerAction('new-file')}
                    >
                      New file
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      disabled={incomplete || !code}
                      onClick={() => triggerAction('preview')}
                    >
                      Preview
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      disabled={!code}
                      onClick={() => triggerAction('download')}
                    >
                      Download
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      disabled={incomplete || !code}
                      onClick={() => triggerAction('insert-and-compile')}
                    >
                      Insert &amp; compile
                    </button>
                    <hr />
                    <button
                      type="button"
                      role="menuitem"
                      className="is-destructive"
                      disabled={incomplete || !code}
                      onClick={() => triggerAction('replace-document')}
                    >
                      Replace document
                    </button>
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      </div>
      <pre className={softWrap ? 'is-soft-wrap' : ''}>{children}</pre>
    </div>
  );
};

function escapeCurrencyDollars(input: string): string {
  // Split around fenced code blocks, inline code spans, and display math so they remain untouched.
  const segments = input.split(/(```[\s\S]*?```|~~~[\s\S]*?~~~|`[^`\n]+`|\$\$[\s\S]*?\$\$|\\\[[\s\S]*?\\\])/g);
  return segments
    .map((seg, idx) => {
      if (idx % 2 === 1) return seg;
      return seg.replace(
        /(?<!\\)\$(\d[\d,.]*(?:\s+[A-Za-z]{2,}\b|(?=$|[\s.,;:!?)\]*_])))/g,
        (match, rest: string, offset: number, full: string) => {
          const trimmedTail = rest.replace(/^\d[\d,.]*/, '');
          const afterMatch = full.slice(offset + match.length);
          if (!trimmedTail) {
            // Keep real inline LaTeX math right after a digit like $2\pi r$, $1 + 2 = 3$, $0 < x$, $2^n$, or $2 * 3$.
            if (/^\s*(?:\\|[=<>+\-/^_]|(?:\*(?!\*)))/.test(afterMatch)) return match;
            return `\\$${rest}`;
          }
          // Word after the number: keep known math keywords like $2 mod 3$, otherwise escape currency like **$330 million**.
          if (/^\s+(?:mod|div|lim|sin|cos|tan|log|exp|max|min|det|gcd)\b/i.test(trimmedTail)) return match;
          return `\\$${rest}`;
        }
      );
    })
    .join('');
}

export const ChatMarkdown = memo(function ChatMarkdown({
  content,
  incomplete = false,
  onCodeAction,
  onClipboardError,
}: {
  content: string;
  incomplete?: boolean;
  onCodeAction?: (req: CodeBlockActionRequest) => void | Promise<void>;
  onClipboardError?: (message: string) => void;
}) {
  const { ask, dialog } = useAppDialog();
  return (
    <div className="chat-markdown">
      <Markdown
        remarkPlugins={[remarkGfm, remarkMath]}
        rehypePlugins={[
          rehypeRaw,
          [
            rehypeSanitize,
            {
              ...defaultSchema,
              tagNames: [...(defaultSchema.tagNames || []), 'u'],
              attributes: {
                ...defaultSchema.attributes,
                code: [['className', /^language-./, 'math-inline', 'math-display']],
              },
            },
          ],
          [rehypeKatex, { strict: false, throwOnError: false, trust: false, maxExpand: 500, maxSize: 10 }],
        ]}
        components={{
          pre: ({ children }) => {
            const { language, code } = extractCodeMetadata(children);
            return (
              <ChatCodeBlock
                language={language}
                code={code}
                incomplete={incomplete}
                onCodeAction={onCodeAction}
                onClipboardError={onClipboardError}
              >
                {children}
              </ChatCodeBlock>
            );
          },
          // Images from generated messages must not make unsolicited network requests.
          img: ({ alt }) => <span className="chat-image-description">{alt || 'Image'}</span>,
          // A button prevents middle-click, drag or context-menu navigation bypassing confirmation.
          a: ({ children, href }) => {
            const safeUrl = safeExternalUrl(href);
            return !safeUrl ? (
              <span>{children}</span>
            ) : (
              <button
                type="button"
                className="chat-reference-link"
                title={safeUrl}
                onClick={async () => {
                  const confirmed = await ask({
                    title: 'Open external reference?',
                    message: `This link was suggested by AI. Its address or query may contain shared text. Check the complete destination before opening:\n\n${safeUrl}`,
                    confirmLabel: 'Open link',
                  });
                  if (confirmed) window.open(safeUrl, '_blank', 'noopener,noreferrer');
                }}
              >
                {children}
              </button>
            );
          },
        }}
      >
        {escapeCurrencyDollars(normalizeChatMath(content))}
      </Markdown>
      {dialog}
    </div>
  );
});
