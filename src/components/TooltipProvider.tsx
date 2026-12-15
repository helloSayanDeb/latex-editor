'use client';
import { useEffect, useRef } from 'react';
import './Tooltip.css';

const TOOLTIP_SELECTOR = '[title], [data-tooltip], [data-vq-title]';

function readElementText(el: HTMLElement): string {
  return (
    el.getAttribute('data-tooltip') ||
    el.getAttribute('title') ||
    el.getAttribute('data-vq-title') ||
    ''
  ).trim();
}

function stashNativeTitle(el: HTMLElement) {
  const title = el.getAttribute('title');
  if (title !== null) {
    el.setAttribute('data-vq-title', title);
    el.removeAttribute('title');
  }
}

function restoreNativeTitle(el: HTMLElement) {
  const stashed = el.getAttribute('data-vq-title');
  if (stashed !== null) {
    // Only restore if React or another handler did not write a fresh `title` while hovered.
    if (!el.hasAttribute('title')) {
      el.setAttribute('title', stashed);
    }
    el.removeAttribute('data-vq-title');
  }
}

export function TooltipProvider() {
  const tipRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let activeTarget: HTMLElement | null = null;
    let mutationObserver: MutationObserver | null = null;
    let lastPointerDownAt = 0;
    let suppressedTarget: HTMLElement | null = null;
    let suppressedUntil = 0;

    const positionTooltip = (anchor: HTMLElement, tip: HTMLDivElement) => {
      const rect = anchor.getBoundingClientRect();
      if (rect.width === 0 && rect.height === 0) return;

      // Measure off-screen first before placing.
      tip.style.left = '0px';
      tip.style.top = '0px';
      const tipRect = tip.getBoundingClientRect();
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const gap = 8;

      let left = rect.left + rect.width / 2 - tipRect.width / 2;
      left = Math.max(8, Math.min(left, vw - tipRect.width - 8));

      let top = rect.bottom + gap;
      if (top + tipRect.height > vh - 8) {
        const aboveTop = rect.top - gap - tipRect.height;
        top = aboveTop >= 8 ? aboveTop : Math.max(8, vh - tipRect.height - 8);
      }

      tip.style.left = `${Math.round(left)}px`;
      tip.style.top = `${Math.round(top)}px`;
    };

    const hideTooltip = () => {
      if (mutationObserver) {
        mutationObserver.disconnect();
        mutationObserver = null;
      }
      if (activeTarget) {
        restoreNativeTitle(activeTarget);
        activeTarget = null;
      }
      const tip = tipRef.current;
      if (tip) {
        tip.removeAttribute('data-visible');
        try {
          if (tip.matches(':popover-open')) {
            tip.hidePopover();
          }
        } catch {
          // Ignore browsers or states where popover API is not open/supported.
        }
      }
    };

    const showTooltipFor = (target: HTMLElement) => {
      const tip = tipRef.current;
      if (!tip) return;
      const text = readElementText(target);
      if (!text) {
        hideTooltip();
        return;
      }

      if (activeTarget && activeTarget !== target) {
        hideTooltip();
      }

      activeTarget = target;
      stashNativeTitle(target);

      tip.textContent = text;
      try {
        if (typeof tip.showPopover === 'function' && !tip.matches(':popover-open')) {
          tip.showPopover();
        }
      } catch {
        // Fallback when popover is unsupported or node detached.
      }
      positionTooltip(target, tip);
      tip.setAttribute('data-visible', 'true');

      if (!mutationObserver) {
        mutationObserver = new MutationObserver(() => {
          if (!activeTarget || !activeTarget.isConnected) {
            hideTooltip();
            return;
          }
          // If React updated `title` dynamically (e.g. OFF -> ON), discard stale stash and refresh tooltip.
          if (activeTarget.hasAttribute('title')) {
            const freshTitle = activeTarget.getAttribute('title') || '';
            activeTarget.setAttribute('data-vq-title', freshTitle);
            activeTarget.removeAttribute('title');
            const updatedText = readElementText(activeTarget);
            if (!updatedText) {
              hideTooltip();
              return;
            }
            if (tipRef.current) {
              tipRef.current.textContent = updatedText;
              positionTooltip(activeTarget, tipRef.current);
            }
          } else {
            const updatedText = readElementText(activeTarget);
            if (!updatedText) hideTooltip();
            else if (tipRef.current) {
              tipRef.current.textContent = updatedText;
              positionTooltip(activeTarget, tipRef.current);
            }
          }
        });
        mutationObserver.observe(target, { attributes: true, attributeFilter: ['title', 'data-tooltip'] });
      }
    };

    const onPointerOver = (event: MouseEvent) => {
      if (!(event.target instanceof Element)) return;
      const candidate = event.target.closest<HTMLElement>(TOOLTIP_SELECTOR);
      if (!candidate) {
        suppressedTarget = null;
        if (activeTarget) hideTooltip();
        return;
      }
      if (candidate === suppressedTarget) {
        if (Date.now() < suppressedUntil) return;
        suppressedTarget = null;
      } else {
        suppressedTarget = null;
      }
      if (candidate === activeTarget) return;
      showTooltipFor(candidate);
    };

    const onPointerOut = (event: MouseEvent) => {
      if (!activeTarget) return;
      const next = event.relatedTarget instanceof Element ? event.relatedTarget : null;
      if (next && (activeTarget === next || activeTarget.contains(next))) return;
      hideTooltip();
    };

    const onFocusIn = (event: FocusEvent) => {
      if (Date.now() - lastPointerDownAt < 400) return;
      if (!(event.target instanceof Element)) return;
      const candidate = event.target.closest<HTMLElement>(TOOLTIP_SELECTOR);
      if (candidate && (!candidate.matches(':focus') || candidate.matches(':focus-visible'))) {
        showTooltipFor(candidate);
      }
    };

    const onFocusOut = (event: FocusEvent) => {
      if (!activeTarget) return;
      const next = event.relatedTarget instanceof Element ? event.relatedTarget : null;
      if (next && (activeTarget === next || activeTarget.contains(next))) return;
      hideTooltip();
    };

    const onPointerDown = (event: PointerEvent) => {
      lastPointerDownAt = Date.now();
      suppressedTarget = event.target instanceof Element ? event.target.closest<HTMLElement>(TOOLTIP_SELECTOR) : null;
      suppressedUntil = suppressedTarget ? lastPointerDownAt + 350 : 0;
      hideTooltip();
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') hideTooltip();
    };
    const onVisibility = () => {
      if (document.hidden) hideTooltip();
    };

    document.addEventListener('mouseover', onPointerOver, true);
    document.addEventListener('mouseout', onPointerOut, true);
    document.addEventListener('focusin', onFocusIn, true);
    document.addEventListener('focusout', onFocusOut, true);
    document.addEventListener('pointerdown', onPointerDown, true);
    document.addEventListener('contextmenu', hideTooltip, true);
    document.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('scroll', hideTooltip, true);
    window.addEventListener('wheel', hideTooltip, { passive: true });
    window.addEventListener('blur', hideTooltip);
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      hideTooltip();
      document.removeEventListener('mouseover', onPointerOver, true);
      document.removeEventListener('mouseout', onPointerOut, true);
      document.removeEventListener('focusin', onFocusIn, true);
      document.removeEventListener('focusout', onFocusOut, true);
      document.removeEventListener('pointerdown', onPointerDown, true);
      document.removeEventListener('contextmenu', hideTooltip, true);
      document.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('scroll', hideTooltip, true);
      window.removeEventListener('wheel', hideTooltip);
      window.removeEventListener('blur', hideTooltip);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);

  return <div ref={tipRef} className="vq-tooltip" role="tooltip" popover="manual" />;
}
