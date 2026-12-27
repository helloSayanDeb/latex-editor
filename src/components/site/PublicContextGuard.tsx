'use client';

import type { ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import {
  useContextMenuToast,
  useContextMenuZone,
  type ContextMenuItem,
} from '@/components/ContextMenuProvider';

const INTERACTIVE_PUBLIC_REGIONS =
  '.demo-shell, .arch-stage, .faq-item, .guide-section, .hero-field-wrap, .site-footer';

export interface PublicContextGuardProps {
  children: ReactNode;
  homeHref?: string;
  onOpenSetup?: () => void;
  className?: string;
}

export function PublicContextGuard({
  children,
  homeHref = '/',
  onOpenSetup,
  className,
}: PublicContextGuardProps) {
  const router = useRouter();
  const showToast = useContextMenuToast();

  useContextMenuZone('public', (info) => {
    const selected = info.selectedText.trim();
    const inRegion = Boolean(info.target?.closest(INTERACTIVE_PUBLIC_REGIONS));

    if (!selected && !inRegion) {
      return null;
    }

    const items: ContextMenuItem[] = [];

    if (selected) {
      items.push({
        id: 'public-copy-selection',
        label: 'Copy selection',
        onSelect: async () => {
          try {
            if (!navigator.clipboard?.writeText) {
              throw new Error('Clipboard API unavailable');
            }
            await navigator.clipboard.writeText(selected);
            showToast('Copied selection');
          } catch {
            showToast('Copy failed — use Ctrl+C / Cmd+C');
          }
        },
      });
    }

    const jumpHomeSection = (hash: string) => {
      const targetEl = document.getElementById(hash);
      if (targetEl) {
        targetEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
      } else {
        router.push(`${homeHref}#${hash}`);
      }
    };

    items.push(
      {
        id: 'public-live-demo',
        label: 'Live demo',
        dividerBefore: selected.length > 0,
        onSelect: () => jumpHomeSection('demo'),
      },
      {
        id: 'public-architecture',
        label: 'Architecture',
        onSelect: () => jumpHomeSection('architecture'),
      },
      {
        id: 'public-guide',
        label: 'User guide',
        dividerBefore: true,
        onSelect: () => router.push('/guide'),
      },
      {
        id: 'public-faqs',
        label: 'FAQs',
        onSelect: () => router.push('/faqs'),
      },
      {
        id: 'public-changelog',
        label: 'Changelog',
        onSelect: () => router.push('/changelog'),
      }
    );

    if (onOpenSetup) {
      items.push({
        id: 'public-install',
        label: 'Install Vezquill',
        dividerBefore: true,
        onSelect: onOpenSetup,
      });
    }

    return items;
  });

  return (
    <div
      data-context-zone="public"
      className={['site-shell', className].filter(Boolean).join(' ')}
    >
      {children}
    </div>
  );
}
