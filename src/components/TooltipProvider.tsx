'use client';
import { useEffect, useRef } from 'react';
import './Tooltip.css';

const TOOLTIP_SELECTOR = '[title], [data-tooltip], [data-vq-title]';

function formatTooltipText(raw: string): string {
  const clean = raw.trim();
  if (/^https?:\/\//i.test(clean) && clean.length > 64) {
    return `${clean.slice(0, 48)}…${clean.slice(-14)}`;
  }
  if (clean.length > 160) {
    return `${clean.slice(0, 156)}…`;
  }
  return clean;
}

function readElementText(el: HTMLElement): string {
  return formatTooltipText(
    el.getAttribute('data-tooltip') ||
      el.getAttribute('title') ||
      el.getAttribute('data-vq-title') ||
      ''
  );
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
    let hoveredTarget: HTMLElement | null = null;
    let mutationObserver: MutationObserver | null = null;
    let lastPointerDownAt = 0;
    let suppressedTarget: HTMLElement | null = null;
    let suppressedUntil = 0;

    const disconnectObserver = () => {
      if (mutationObserver) {
        mutationObserver.disconnect();
        mutationObserver = null;
      }
    };

    const ensureObserver = (target: HTMLElement) => {
      disconnectObserver();
      mutationObserver = new MutationObserver(() => {
        if (!target.isConnected) {
          if (hoveredTarget === target) hoveredTarget = null;
          hideTooltip(false);
          return;
        }
        // Keep fresh dynamic `title` updates (e.g. OFF -> ON) stashed while hovered so native tooltips never leak.
        if (target.hasAttribute('title')) {
          const freshTitle = target.getAttribute('title') || '';
          target.setAttribute('data-vq-title', freshTitle);
          target.removeAttribute('title');
        }
        if (activeTarget === target && tipRef.current) {
          const updatedText = readElementText(target);
          if (!updatedText) {
            hideTooltip(true);
            return;
          }
          tipRef.current.textContent = updatedText;
          positionTooltip(target, tipRef.current);
        }
      });
      mutationObserver.observe(target, { attributes: true, attributeFilter: ['title', 'data-tooltip'] });
    };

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

    const hideTooltip = (keepStashedIfHovered = false) => {
      const prev = activeTarget;
      activeTarget = null;
      const shouldKeepStashed = keepStashedIfHovered && Boolean(hoveredTarget && hoveredTarget.isConnected);
      if (!shouldKeepStashed) {
        disconnectObserver();
        if (prev) restoreNativeTitle(prev);
        if (hoveredTarget && hoveredTarget !== prev) restoreNativeTitle(hoveredTarget);
        if (!keepStashedIfHovered) hoveredTarget = null;
      } else if (prev && prev !== hoveredTarget) {
        restoreNativeTitle(prev);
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

    const dismissKeepHover = () => hideTooltip(true);

    const showTooltipFor = (target: HTMLElement) => {
      const tip = tipRef.current;
      if (!tip) return;
      const text = readElementText(target);
      if (!text) {
        hideTooltip(false);
        return;
      }

      if (activeTarget && activeTarget !== target) {
        hideTooltip(false);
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
      ensureObserver(target);
    };

    const onPointerOver = (event: MouseEvent) => {
      if (!(event.target instanceof Element)) return;
      const candidate = event.target.closest<HTMLElement>(TOOLTIP_SELECTOR);
      if (!candidate) {
        suppressedTarget = null;
        if (hoveredTarget) {
          restoreNativeTitle(hoveredTarget);
          hoveredTarget = null;
        }
        if (activeTarget) hideTooltip(false);
        else disconnectObserver();
        return;
      }
      if (hoveredTarget && hoveredTarget !== candidate) {
        restoreNativeTitle(hoveredTarget);
      }
      hoveredTarget = candidate;
      if (candidate === suppressedTarget) {
        if (Date.now() < suppressedUntil) {
          stashNativeTitle(candidate);
          ensureObserver(candidate);
          return;
        }
        suppressedTarget = null;
      } else {
        suppressedTarget = null;
      }
      if (candidate === activeTarget) return;
      showTooltipFor(candidate);
    };

    const onPointerOut = (event: MouseEvent) => {
      const next = event.relatedTarget instanceof Element ? event.relatedTarget : null;
      const leavingEl = hoveredTarget || activeTarget;
      if (!leavingEl) return;
      if (next && (leavingEl === next || leavingEl.contains(next))) return;
      restoreNativeTitle(leavingEl);
      if (leavingEl === hoveredTarget) hoveredTarget = null;
      hideTooltip(false);
    };

    const onFocusIn = (event: FocusEvent) => {
      if (Date.now() - lastPointerDownAt < 400) return;
      if (!(event.target instanceof Element)) return;
      const candidate = event.target.closest<HTMLElement>(TOOLTIP_SELECTOR);
      if (candidate && candidate.closest('.vq-win-chrome')) return;
      if (candidate && (!candidate.matches(':focus') || candidate.matches(':focus-visible'))) {
        showTooltipFor(candidate);
      }
    };

    const onFocusOut = (event: FocusEvent) => {
      if (!activeTarget) return;
      const next = event.relatedTarget instanceof Element ? event.relatedTarget : null;
      if (next && (activeTarget === next || activeTarget.contains(next))) return;
      hideTooltip(activeTarget === hoveredTarget);
    };

    const onPointerDown = (event: PointerEvent) => {
      lastPointerDownAt = Date.now();
      const target = event.target instanceof Element ? event.target.closest<HTMLElement>(TOOLTIP_SELECTOR) : null;
      suppressedTarget = target;
      suppressedUntil = target ? lastPointerDownAt + 350 : 0;
      if (target) {
        hoveredTarget = target;
        stashNativeTitle(target);
        ensureObserver(target);
      }
      hideTooltip(Boolean(target));
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') dismissKeepHover();
    };
    const onBlur = () => hideTooltip(false);
    const onVisibility = () => {
      if (document.hidden) hideTooltip(false);
    };

    document.addEventListener('mouseover', onPointerOver, true);
    document.addEventListener('mouseout', onPointerOut, true);
    document.addEventListener('focusin', onFocusIn, true);
    document.addEventListener('focusout', onFocusOut, true);
    document.addEventListener('pointerdown', onPointerDown, true);
    document.addEventListener('contextmenu', dismissKeepHover, true);
    document.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('scroll', dismissKeepHover, true);
    window.addEventListener('wheel', dismissKeepHover, { passive: true });
    window.addEventListener('blur', onBlur);
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      hideTooltip(false);
      document.removeEventListener('mouseover', onPointerOver, true);
      document.removeEventListener('mouseout', onPointerOut, true);
      document.removeEventListener('focusin', onFocusIn, true);
      document.removeEventListener('focusout', onFocusOut, true);
      document.removeEventListener('pointerdown', onPointerDown, true);
      document.removeEventListener('contextmenu', dismissKeepHover, true);
      document.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('scroll', dismissKeepHover, true);
      window.removeEventListener('wheel', dismissKeepHover);
      window.removeEventListener('blur', onBlur);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);

  return <div ref={tipRef} className="vq-tooltip" role="tooltip" popover="manual" />;
}
