'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import { ChevronRight } from 'lucide-react';
import {
  isContextMenuZoneEnabled,
  type ContextMenuZone,
} from '@/lib/context-menu-policy';
import './ContextMenu.css';

export interface ContextMenuItem {
  id: string;
  label: string;
  shortcut?: string;
  disabled?: boolean;
  danger?: boolean;
  dividerBefore?: boolean;
  submenu?: ContextMenuItem[];
  onSelect?: () => void | Promise<void>;
}

export interface ContextMenuTriggerInfo {
  target: HTMLElement | null;
  clientX: number;
  clientY: number;
  selectedText: string;
  viaKeyboard: boolean;
}

export type ContextMenuZoneBuilder = (
  info: ContextMenuTriggerInfo
) => ContextMenuItem[] | null | undefined;

export type RegisteredContextMenuZone = ContextMenuZone | 'public';

interface ZoneRegistration {
  id: symbol;
  getBuilder: () => ContextMenuZoneBuilder;
}

interface ContextMenuController {
  registerZone: (
    zone: RegisteredContextMenuZone,
    id: symbol,
    getBuilder: () => ContextMenuZoneBuilder
  ) => () => void;
  showToast: (message: string) => void;
}

interface OpenMenuState {
  openId: number;
  zone: RegisteredContextMenuZone;
  items: ContextMenuItem[];
  rawX: number;
  rawY: number;
  portalTarget: HTMLElement;
}

interface ToastState {
  id: number;
  message: string;
  portalTarget: HTMLElement;
}

const ContextMenuContext = createContext<ContextMenuController | null>(null);

const NON_TEXT_INPUT_TYPES = new Set([
  'checkbox',
  'radio',
  'color',
  'file',
  'range',
  'button',
  'submit',
  'reset',
  'image',
  'hidden',
]);

const REGISTERED_ZONES = new Set<RegisteredContextMenuZone>([
  'editor',
  'tabs',
  'pdf',
  'files',
  'chat',
  'public',
]);

const VIEWPORT_MARGIN = 8;
const TOAST_DURATION_MS = 3800;

function toHTMLElement(target: EventTarget | null): HTMLElement | null {
  if (target instanceof HTMLElement) {
    return target;
  }
  if (target instanceof Node && target.parentElement) {
    return target.parentElement;
  }
  return null;
}

function findTextInputTarget(
  target: HTMLElement | null
): HTMLInputElement | HTMLTextAreaElement | null {
  const candidate = target?.closest('input, textarea') as
    | HTMLInputElement
    | HTMLTextAreaElement
    | null;
  if (!candidate) {
    return null;
  }
  if (candidate.closest('.cm-editor')) {
    return null;
  }
  if (candidate instanceof HTMLTextAreaElement) {
    return candidate;
  }
  if (candidate instanceof HTMLInputElement) {
    const inputType = (candidate.type || 'text').toLowerCase();
    if (NON_TEXT_INPUT_TYPES.has(inputType)) {
      return null;
    }
    return candidate;
  }
  return null;
}

function getInputSelectionSnapshot(
  el: HTMLInputElement | HTMLTextAreaElement
): {
  hasSelectionRange: boolean;
  start: number;
  end: number;
  selectedText: string;
} {
  try {
    if (typeof el.selectionStart === 'number' && typeof el.selectionEnd === 'number') {
      const start = el.selectionStart;
      const end = el.selectionEnd;
      return {
        hasSelectionRange: true,
        start,
        end,
        selectedText: end > start ? el.value.slice(start, end) : '',
      };
    }
  } catch {
    // Some input types (e.g. number, email) disallow selectionStart/selectionEnd access.
  }
  return {
    hasSelectionRange: false,
    start: el.value.length,
    end: el.value.length,
    selectedText: '',
  };
}

function setNativeInputValue(
  el: HTMLInputElement | HTMLTextAreaElement,
  nextValue: string
): void {
  const proto =
    el instanceof HTMLTextAreaElement
      ? HTMLTextAreaElement.prototype
      : HTMLInputElement.prototype;
  const descriptor = Object.getOwnPropertyDescriptor(proto, 'value');
  if (descriptor?.set) {
    descriptor.set.call(el, nextValue);
  } else {
    el.value = nextValue;
  }
  el.dispatchEvent(new Event('input', { bubbles: true }));
}

function isMacPlatform(): boolean {
  if (typeof navigator === 'undefined') {
    return false;
  }
  return /mac|iphone|ipad|ipod/i.test(navigator.platform || navigator.userAgent || '');
}

function clampToViewport(
  rawX: number,
  rawY: number,
  width: number,
  height: number
): { left: number; top: number } {
  const maxX = Math.max(VIEWPORT_MARGIN, window.innerWidth - width - VIEWPORT_MARGIN);
  const maxY = Math.max(VIEWPORT_MARGIN, window.innerHeight - height - VIEWPORT_MARGIN);
  return {
    left: Math.max(VIEWPORT_MARGIN, Math.min(rawX, maxX)),
    top: Math.max(VIEWPORT_MARGIN, Math.min(rawY, maxY)),
  };
}

function getEnabledMenuItems(container: HTMLElement | null): HTMLElement[] {
  if (!container) {
    return [];
  }
  return Array.from(
    container.querySelectorAll<HTMLElement>('[role="menuitem"]:not([aria-disabled="true"])')
  );
}

function resolveMenuPortalTarget(triggerTarget: HTMLElement | null): HTMLElement {
  const openDialog = triggerTarget?.closest('dialog[open]') as HTMLElement | null;
  if (openDialog && openDialog.isConnected) {
    return openDialog;
  }
  return document.body;
}

function resolveToastPortalTarget(lastTriggerTarget: HTMLElement | null): HTMLElement {
  const triggerDialog = lastTriggerTarget?.closest('dialog[open]') as HTMLElement | null;
  if (triggerDialog && triggerDialog.isConnected) {
    return triggerDialog;
  }
  const activeEl =
    typeof document !== 'undefined' ? toHTMLElement(document.activeElement) : null;
  const activeDialog = activeEl?.closest('dialog[open]') as HTMLElement | null;
  if (activeDialog && activeDialog.isConnected) {
    return activeDialog;
  }
  return document.body;
}

export function ContextMenuProvider({
  children,
}: {
  children: ReactNode;
}): React.JSX.Element {
  const registryRef = useRef<Map<RegisteredContextMenuZone, ZoneRegistration[]>>(new Map());
  const [menuState, setMenuState] = useState<OpenMenuState | null>(null);
  const [openSubmenuId, setOpenSubmenuId] = useState<string | null>(null);
  const [toastState, setToastState] = useState<ToastState | null>(null);

  const menuRef = useRef<HTMLDivElement | null>(null);
  const submenuRef = useRef<HTMLDivElement | null>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const lastTriggerTargetRef = useRef<HTMLElement | null>(null);
  const focusSubmenuOnOpenRef = useRef(false);
  const openSeqRef = useRef(0);
  const toastSeqRef = useRef(0);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showToast = useCallback((message: string) => {
    if (typeof document === 'undefined') {
      return;
    }
    const id = ++toastSeqRef.current;
    const portalTarget = resolveToastPortalTarget(lastTriggerTargetRef.current);
    setToastState({ id, message, portalTarget });
    if (toastTimerRef.current) {
      clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = setTimeout(() => {
      setToastState((current) => (current?.id === id ? null : current));
    }, TOAST_DURATION_MS);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) {
        clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  const buildInputsMenuItems = useCallback(
    (inputEl: HTMLInputElement | HTMLTextAreaElement): ContextMenuItem[] => {
      const snapshot = getInputSelectionSnapshot(inputEl);
      const isPassword =
        inputEl instanceof HTMLInputElement &&
        (inputEl.type || '').toLowerCase() === 'password';
      const isReadOnlyOrDisabled = inputEl.disabled || inputEl.readOnly;
      const hasSelection = snapshot.selectedText.length > 0;
      const mod = isMacPlatform() ? '⌘' : 'Ctrl+';

      const items: ContextMenuItem[] = [
        {
          id: 'inputs-cut',
          label: 'Cut',
          shortcut: `${mod}X`,
          disabled: isPassword || isReadOnlyOrDisabled || !hasSelection,
          onSelect: async () => {
            try {
              if (!navigator.clipboard?.writeText) {
                throw new Error('Clipboard API unavailable');
              }
              await navigator.clipboard.writeText(snapshot.selectedText);
              const currentValue = inputEl.value;
              const nextValue =
                currentValue.slice(0, snapshot.start) +
                currentValue.slice(snapshot.end);
              setNativeInputValue(inputEl, nextValue);
              inputEl.focus();
              try {
                inputEl.setSelectionRange(snapshot.start, snapshot.start);
              } catch {
                // Ignore selection errors on unsupported input types.
              }
            } catch {
              showToast('Use Ctrl+X / Cmd+X or allow clipboard permission');
              inputEl.focus();
            }
          },
        },
      ];

      if (!isPassword) {
        items.push({
          id: 'inputs-copy',
          label: 'Copy',
          shortcut: `${mod}C`,
          disabled: !hasSelection,
          onSelect: async () => {
            try {
              if (!navigator.clipboard?.writeText) {
                throw new Error('Clipboard API unavailable');
              }
              await navigator.clipboard.writeText(snapshot.selectedText);
            } catch {
              showToast('Use Ctrl+C / Cmd+C or allow clipboard permission');
            }
            inputEl.focus();
          },
        });
      }

      items.push(
        {
          id: 'inputs-paste',
          label: 'Paste',
          shortcut: `${mod}V`,
          disabled: isReadOnlyOrDisabled,
          onSelect: async () => {
            try {
              if (!navigator.clipboard?.readText) {
                throw new Error('Clipboard API unavailable');
              }
              const clipText = await navigator.clipboard.readText();
              const currentValue = inputEl.value;
              const start = snapshot.hasSelectionRange
                ? snapshot.start
                : currentValue.length;
              const end = snapshot.hasSelectionRange
                ? snapshot.end
                : currentValue.length;
              const nextValue =
                currentValue.slice(0, start) + clipText + currentValue.slice(end);
              setNativeInputValue(inputEl, nextValue);
              inputEl.focus();
              try {
                const caret = start + clipText.length;
                inputEl.setSelectionRange(caret, caret);
              } catch {
                // Ignore selection errors on unsupported input types.
              }
            } catch {
              showToast('Use Ctrl+V / Cmd+V or allow clipboard permission');
              inputEl.focus();
            }
          },
        },
        {
          id: 'inputs-select-all',
          label: 'Select All',
          shortcut: `${mod}A`,
          dividerBefore: true,
          disabled: inputEl.value.length === 0,
          onSelect: () => {
            inputEl.focus();
            try {
              inputEl.select();
            } catch {
              try {
                inputEl.setSelectionRange(0, inputEl.value.length);
              } catch {
                // Ignore selection errors on unsupported input types.
              }
            }
          },
        }
      );

      return items;
    },
    [showToast]
  );

  const registerZone = useCallback(
    (
      zone: RegisteredContextMenuZone,
      id: symbol,
      getBuilder: () => ContextMenuZoneBuilder
    ) => {
      const list = registryRef.current.get(zone) ?? [];
      list.push({ id, getBuilder });
      registryRef.current.set(zone, list);
      return () => {
        const current = registryRef.current.get(zone);
        if (!current) {
          return;
        }
        const filtered = current.filter((entry) => entry.id !== id);
        if (filtered.length > 0) {
          registryRef.current.set(zone, filtered);
        } else {
          registryRef.current.delete(zone);
        }
      };
    },
    []
  );

  const closeMenu = useCallback((restoreFocus = false) => {
    setMenuState(null);
    setOpenSubmenuId(null);
    focusSubmenuOnOpenRef.current = false;
    if (restoreFocus) {
      const prev = previousFocusRef.current;
      if (prev && prev.isConnected) {
        try {
          prev.focus({ preventScroll: true });
        } catch {
          // Ignore focus errors on non-focusable or inert elements.
        }
      }
    }
  }, []);

  const resolveAndOpenMenu = useCallback(
    (
      target: HTMLElement | null,
      clientX: number,
      clientY: number,
      viaKeyboard: boolean
    ) => {
      // Close any open portal menu before resolving the new target or falling through.
      setMenuState(null);
      setOpenSubmenuId(null);
      focusSubmenuOnOpenRef.current = false;
      lastTriggerTargetRef.current = target;

      const openWithItems = (zone: RegisteredContextMenuZone, items: ContextMenuItem[]) => {
        if (!items.length) {
          return;
        }
        previousFocusRef.current = toHTMLElement(document.activeElement);
        setMenuState({
          openId: ++openSeqRef.current,
          zone,
          items,
          rawX: clientX,
          rawY: clientY,
          portalTarget: resolveMenuPortalTarget(target),
        });
      };

      // Priority 1: text <input> / <textarea> outside .cm-editor (checked BEFORE documents).
      const inputEl = findTextInputTarget(target);
      if (inputEl) {
        if (!isContextMenuZoneEnabled('inputs')) {
          return;
        }
        const snapshot = getInputSelectionSnapshot(inputEl);
        const inputBuilders = registryRef.current.get('inputs');
        if (inputBuilders && inputBuilders.length > 0) {
          const info: ContextMenuTriggerInfo = {
            target,
            clientX,
            clientY,
            selectedText: snapshot.selectedText,
            viaKeyboard,
          };
          for (let i = inputBuilders.length - 1; i >= 0; i--) {
            const customItems = inputBuilders[i].getBuilder()(info);
            if (customItems && customItems.length > 0) {
              openWithItems('inputs', customItems);
              return;
            }
          }
        }
        openWithItems('inputs', buildInputsMenuItems(inputEl));
        return;
      }

      // Priority 2: [data-context-zone] or documents container.
      const zoneEl = target?.closest('[data-context-zone]') as HTMLElement | null;
      const rawZone = zoneEl?.getAttribute('data-context-zone') as RegisteredContextMenuZone | null;

      if (
        rawZone === 'documents' ||
        target?.closest('.doc-list, .doc-nav, dialog.documents')
      ) {
        // ProjectLibrary renders its own .doc-menu when documents zone is enabled.
        return;
      }

      if (rawZone && REGISTERED_ZONES.has(rawZone)) {
        if (rawZone !== 'public' && !isContextMenuZoneEnabled(rawZone)) {
          return;
        }
        const builders = registryRef.current.get(rawZone);
        if (!builders || builders.length === 0) {
          return;
        }
        const selectedText = window.getSelection()?.toString() ?? '';
        const info: ContextMenuTriggerInfo = {
          target,
          clientX,
          clientY,
          selectedText,
          viaKeyboard,
        };
        for (let i = builders.length - 1; i >= 0; i--) {
          const items = builders[i].getBuilder()(info);
          if (items && items.length > 0) {
            openWithItems(rawZone, items);
            return;
          }
        }
      }
    },
    [buildInputsMenuItems]
  );

  // Global capture listener: always suppress Chrome's native contextmenu.
  useEffect(() => {
    const onContextMenuCapture = (event: MouseEvent) => {
      event.preventDefault();
      const target = toHTMLElement(event.target);
      resolveAndOpenMenu(target, event.clientX, event.clientY, false);
    };

    const onKeyboardTriggerCapture = (event: KeyboardEvent) => {
      const isContextKey =
        event.key === 'ContextMenu' ||
        (event.shiftKey && !event.ctrlKey && !event.altKey && !event.metaKey && event.key === 'F10');
      if (!isContextKey) {
        return;
      }
      event.preventDefault();
      const anchor =
        toHTMLElement(document.activeElement) ?? toHTMLElement(event.target);
      if (!anchor || anchor === document.body || anchor === document.documentElement) {
        resolveAndOpenMenu(anchor, 16, 16, true);
        return;
      }
      const rect = anchor.getBoundingClientRect();
      const x =
        rect.width > 0
          ? Math.round(rect.left + Math.min(28, rect.width / 2))
          : 16;
      const y =
        rect.height > 0
          ? rect.height <= 64
            ? Math.round(rect.bottom + 4)
            : Math.round(rect.top + Math.min(32, rect.height / 2))
          : 16;
      resolveAndOpenMenu(anchor, x, y, true);
    };

    document.addEventListener('contextmenu', onContextMenuCapture, true);
    document.addEventListener('keydown', onKeyboardTriggerCapture, true);
    return () => {
      document.removeEventListener('contextmenu', onContextMenuCapture, true);
      document.removeEventListener('keydown', onKeyboardTriggerCapture, true);
    };
  }, [resolveAndOpenMenu]);

  // Dismiss handlers while menu is open.
  useEffect(() => {
    if (!menuState) {
      return;
    }

    const isInsideMenu = (node: Node | null) =>
      Boolean(
        node &&
          (menuRef.current?.contains(node) || submenuRef.current?.contains(node))
      );

    const onPointerDownCapture = (event: PointerEvent) => {
      const target = event.target as Node | null;
      if (!isInsideMenu(target)) {
        closeMenu(false);
      }
    };

    const onEscapeCapture = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        closeMenu(true);
      }
    };

    const onScrollCapture = (event: Event) => {
      const target = event.target as Node | null;
      if (isInsideMenu(target)) {
        return;
      }
      closeMenu(false);
    };

    const onResize = () => closeMenu(false);
    const onBlur = () => closeMenu(false);
    const onDialogCloseCapture = () => closeMenu(false);

    document.addEventListener('pointerdown', onPointerDownCapture, true);
    document.addEventListener('keydown', onEscapeCapture, true);
    window.addEventListener('scroll', onScrollCapture, true);
    window.addEventListener('resize', onResize);
    window.addEventListener('blur', onBlur);
    document.addEventListener('close', onDialogCloseCapture, true);

    return () => {
      document.removeEventListener('pointerdown', onPointerDownCapture, true);
      document.removeEventListener('keydown', onEscapeCapture, true);
      window.removeEventListener('scroll', onScrollCapture, true);
      window.removeEventListener('resize', onResize);
      window.removeEventListener('blur', onBlur);
      document.removeEventListener('close', onDialogCloseCapture, true);
    };
  }, [menuState, closeMenu]);

  // Position & focus the root menu cleanly on open.
  useLayoutEffect(() => {
    if (!menuState || !menuRef.current) {
      return;
    }
    const el = menuRef.current;
    const rect = el.getBoundingClientRect();
    const { left, top } = clampToViewport(
      menuState.rawX,
      menuState.rawY,
      rect.width,
      rect.height
    );
    el.style.left = `${left}px`;
    el.style.top = `${top}px`;
  }, [menuState]);

  useEffect(() => {
    if (!menuState || !menuRef.current) {
      return;
    }
    const enabled = getEnabledMenuItems(menuRef.current);
    const firstTarget = enabled[0] ?? menuRef.current;
    firstTarget.focus({ preventScroll: true });
  }, [menuState?.openId, menuState]);

  // Position & optionally focus submenu when opened.
  useLayoutEffect(() => {
    if (!openSubmenuId || !menuRef.current || !submenuRef.current) {
      return;
    }
    const parentBtn = menuRef.current.querySelector<HTMLElement>(
      `[data-menu-item-id="${CSS.escape(openSubmenuId)}"]`
    );
    const subEl = submenuRef.current;
    if (!parentBtn) {
      return;
    }
    const parentRect = parentBtn.getBoundingClientRect();
    const subRect = subEl.getBoundingClientRect();

    let rawX = parentRect.right + 4;
    if (rawX + subRect.width > window.innerWidth - VIEWPORT_MARGIN) {
      rawX = parentRect.left - subRect.width - 4;
    }
    const rawY = parentRect.top - 6;
    const { left, top } = clampToViewport(rawX, rawY, subRect.width, subRect.height);
    subEl.style.left = `${left}px`;
    subEl.style.top = `${top}px`;
  }, [openSubmenuId]);

  useEffect(() => {
    if (!openSubmenuId || !focusSubmenuOnOpenRef.current || !submenuRef.current) {
      return;
    }
    focusSubmenuOnOpenRef.current = false;
    const enabled = getEnabledMenuItems(submenuRef.current);
    (enabled[0] ?? submenuRef.current).focus({ preventScroll: true });
  }, [openSubmenuId]);

  const invokeItem = useCallback(
    (item: ContextMenuItem, fromRoot: boolean) => {
      if (item.disabled) {
        return;
      }
      if (item.submenu && item.submenu.length > 0) {
        if (fromRoot) {
          focusSubmenuOnOpenRef.current = true;
          setOpenSubmenuId(item.id);
        }
        return;
      }
      closeMenu(false);
      if (item.onSelect) {
        void Promise.resolve(item.onSelect()).catch(() => {
          // Avoid unhandled rejections from async menu item handlers.
        });
      }
    },
    [closeMenu]
  );

  const handleMenuKeyDown = useCallback(
    (event: React.KeyboardEvent<HTMLDivElement>) => {
      const target = toHTMLElement(event.target);
      const inSubmenu = Boolean(target && submenuRef.current?.contains(target));
      const activeContainer = inSubmenu ? submenuRef.current : menuRef.current;
      const enabled = getEnabledMenuItems(activeContainer);
      const activeEl = toHTMLElement(document.activeElement);
      const currentIndex = activeEl ? enabled.indexOf(activeEl) : -1;

      if (event.key === 'ArrowDown') {
        event.preventDefault();
        event.stopPropagation();
        if (enabled.length > 0) {
          const next = enabled[(currentIndex + 1) % enabled.length];
          next?.focus({ preventScroll: true });
        }
        return;
      }

      if (event.key === 'ArrowUp') {
        event.preventDefault();
        event.stopPropagation();
        if (enabled.length > 0) {
          const prev =
            enabled[(currentIndex - 1 + enabled.length) % enabled.length];
          prev?.focus({ preventScroll: true });
        }
        return;
      }

      if (event.key === 'Home') {
        event.preventDefault();
        event.stopPropagation();
        enabled[0]?.focus({ preventScroll: true });
        return;
      }

      if (event.key === 'End') {
        event.preventDefault();
        event.stopPropagation();
        enabled[enabled.length - 1]?.focus({ preventScroll: true });
        return;
      }

      if (event.key === 'ArrowRight' && !inSubmenu && activeEl) {
        const hasSubmenu = activeEl.getAttribute('data-has-submenu') === 'true';
        const isDisabled = activeEl.getAttribute('aria-disabled') === 'true';
        const itemId = activeEl.getAttribute('data-menu-item-id');
        if (hasSubmenu && !isDisabled && itemId) {
          event.preventDefault();
          event.stopPropagation();
          focusSubmenuOnOpenRef.current = true;
          setOpenSubmenuId(itemId);
        }
        return;
      }

      if (event.key === 'ArrowLeft' && inSubmenu) {
        event.preventDefault();
        event.stopPropagation();
        const currentParentId = openSubmenuId;
        setOpenSubmenuId(null);
        if (currentParentId && menuRef.current) {
          const parentBtn = menuRef.current.querySelector<HTMLElement>(
            `[data-menu-item-id="${CSS.escape(currentParentId)}"]`
          );
          parentBtn?.focus({ preventScroll: true });
        }
        return;
      }

      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        event.stopPropagation();
        if (activeEl && activeEl.getAttribute('role') === 'menuitem') {
          activeEl.click();
        }
        return;
      }

      if (event.key === 'Tab') {
        closeMenu(false);
      }
    },
    [closeMenu, openSubmenuId]
  );

  const activeSubmenuItem = useMemo(() => {
    if (!menuState || !openSubmenuId) {
      return null;
    }
    return (
      menuState.items.find(
        (item) =>
          item.id === openSubmenuId &&
          !item.disabled &&
          item.submenu &&
          item.submenu.length > 0
      ) ?? null
    );
  }, [menuState, openSubmenuId]);

  const controller = useMemo<ContextMenuController>(
    () => ({ registerZone, showToast }),
    [registerZone, showToast]
  );

  return (
    <ContextMenuContext.Provider value={controller}>
      {children}
      {menuState &&
        createPortal(
          <>
            <div
              ref={menuRef}
              role="menu"
              tabIndex={-1}
              data-testid="vezquill-context-menu"
              data-context-menu-zone={menuState.zone}
              className="vq-context-menu"
              style={{
                left: Math.max(VIEWPORT_MARGIN, menuState.rawX),
                top: Math.max(VIEWPORT_MARGIN, menuState.rawY),
              }}
              onClick={(e) => e.stopPropagation()}
              onKeyDown={handleMenuKeyDown}
            >
              {menuState.items.map((item, idx) => {
                const hasSubmenu = Boolean(item.submenu && item.submenu.length > 0);
                return (
                  <div key={item.id}>
                    {item.dividerBefore && idx > 0 && (
                      <hr className="vq-context-divider" />
                    )}
                    <button
                      type="button"
                      role="menuitem"
                      data-menu-item-id={item.id}
                      data-has-submenu={hasSubmenu ? 'true' : undefined}
                      aria-disabled={item.disabled ? 'true' : undefined}
                      aria-haspopup={hasSubmenu ? 'menu' : undefined}
                      aria-expanded={
                        hasSubmenu ? openSubmenuId === item.id : undefined
                      }
                      className={`vq-context-item${
                        item.danger ? ' vq-context-item-danger' : ''
                      }`}
                      onMouseEnter={() => {
                        if (hasSubmenu && !item.disabled) {
                          focusSubmenuOnOpenRef.current = false;
                          setOpenSubmenuId(item.id);
                        } else {
                          setOpenSubmenuId(null);
                        }
                      }}
                      onClick={() => invokeItem(item, true)}
                    >
                      <span className="vq-context-item-label">{item.label}</span>
                      {(item.shortcut || hasSubmenu) && (
                        <span className="vq-context-item-meta">
                          {item.shortcut && (
                            <span className="vq-context-shortcut">
                              {item.shortcut}
                            </span>
                          )}
                          {hasSubmenu && (
                            <ChevronRight
                              className="vq-context-chevron"
                              aria-hidden="true"
                            />
                          )}
                        </span>
                      )}
                    </button>
                  </div>
                );
              })}
            </div>
            {activeSubmenuItem?.submenu && (
              <div
                ref={submenuRef}
                role="menu"
                tabIndex={-1}
                data-testid="vezquill-context-submenu"
                className="vq-context-submenu"
                style={{
                  left: Math.max(VIEWPORT_MARGIN, menuState.rawX + 180),
                  top: Math.max(VIEWPORT_MARGIN, menuState.rawY),
                }}
                onClick={(e) => e.stopPropagation()}
                onKeyDown={handleMenuKeyDown}
              >
                {activeSubmenuItem.submenu.map((sub, idx) => (
                  <div key={sub.id}>
                    {sub.dividerBefore && idx > 0 && (
                      <hr className="vq-context-divider" />
                    )}
                    <button
                      type="button"
                      role="menuitem"
                      data-menu-item-id={sub.id}
                      aria-disabled={sub.disabled ? 'true' : undefined}
                      className={`vq-context-item${
                        sub.danger ? ' vq-context-item-danger' : ''
                      }`}
                      onClick={() => invokeItem(sub, false)}
                    >
                      <span className="vq-context-item-label">{sub.label}</span>
                      {sub.shortcut && (
                        <span className="vq-context-item-meta">
                          <span className="vq-context-shortcut">
                            {sub.shortcut}
                          </span>
                        </span>
                      )}
                    </button>
                  </div>
                ))}
              </div>
            )}
          </>,
          menuState.portalTarget
        )}
      {toastState &&
        createPortal(
          <div
            role="status"
            aria-live="polite"
            data-testid="vezquill-context-toast"
            className="vq-context-toast"
          >
            {toastState.message}
          </div>,
          toastState.portalTarget
        )}
    </ContextMenuContext.Provider>
  );
}

export function useContextMenuZone(
  zone: RegisteredContextMenuZone,
  builder: ContextMenuZoneBuilder
): void {
  const ctx = useContext(ContextMenuContext);
  const builderRef = useRef(builder);

  useEffect(() => {
    builderRef.current = builder;
  }, [builder]);

  useEffect(() => {
    if (!ctx) {
      return;
    }
    const id = Symbol(zone);
    return ctx.registerZone(zone, id, () => builderRef.current);
  }, [ctx, zone]);
}

export function useContextMenuToast(): (message: string) => void {
  const ctx = useContext(ContextMenuContext);
  return useCallback(
    (message: string) => {
      ctx?.showToast(message);
    },
    [ctx]
  );
}
