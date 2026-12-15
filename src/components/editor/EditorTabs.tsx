'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  useContextMenuToast,
  useContextMenuZone,
  type ContextMenuItem,
} from '@/components/ContextMenuProvider';
import {
  readEditorProductivityPreferences,
  subscribeEditorProductivityPreferences,
} from '@/lib/workspace-preferences';
import './EditorQoL.css';

export interface EditorTabsProps {
  tabs: string[];
  activeFile: string;
  files: Record<string, string>;
  baseline?: Record<string, string>;
  isModified?: boolean;
  onSelectFile: (file: string) => void;
  onCloseTab: (file: string) => void;
  onCloseOtherTabs?: (file: string) => void;
  multiFileTabs?: boolean;
}

export const EditorTabs: React.FC<EditorTabsProps> = ({
  tabs,
  activeFile,
  files,
  baseline,
  isModified = false,
  onSelectFile,
  onCloseTab,
  onCloseOtherTabs,
  multiFileTabs,
}) => {
  const toast = useContextMenuToast();
  const [prefMultiFileTabs, setPrefMultiFileTabs] = useState(true);

  useEffect(() => {
    const sync = () => {
      setPrefMultiFileTabs(readEditorProductivityPreferences().multiFileTabs);
    };
    const frame = requestAnimationFrame(sync);
    const unsub = subscribeEditorProductivityPreferences(prefs => {
      setPrefMultiFileTabs(prefs.multiFileTabs);
    });
    return () => {
      cancelAnimationFrame(frame);
      unsub();
    };
  }, []);

  const effectiveMultiFileTabs =
    typeof multiFileTabs === 'boolean' ? multiFileTabs : prefMultiFileTabs;

  const openTabs = useMemo(
    () => Array.from(new Set([...tabs, activeFile])).filter(file => Object.hasOwn(files, file)),
    [tabs, activeFile, files]
  );

  const visibleTabs = useMemo(
    () => (effectiveMultiFileTabs ? openTabs : openTabs.filter(file => file === activeFile)),
    [effectiveMultiFileTabs, openTabs, activeFile]
  );

  useContextMenuZone('tabs', info => {
    const tabEl = info.target?.closest<HTMLElement>('[data-tab-file]');
    const targetFile = tabEl?.dataset.tabFile || activeFile;
    if (!targetFile || !Object.hasOwn(files, targetFile)) return null;

    const items: ContextMenuItem[] = [
      {
        id: 'close-tab',
        label: 'Close tab',
        disabled: openTabs.length <= 1,
        onSelect: () => onCloseTab(targetFile),
      },
      {
        id: 'close-other-tabs',
        label: 'Close other tabs',
        disabled: openTabs.length <= 1,
        onSelect: () => {
          if (onCloseOtherTabs) {
            onCloseOtherTabs(targetFile);
            return;
          }
          for (const f of openTabs) {
            if (f !== targetFile) onCloseTab(f);
          }
          if (targetFile !== activeFile) {
            onSelectFile(targetFile);
          }
        },
      },
      {
        id: 'copy-filename',
        label: 'Copy filename',
        dividerBefore: true,
        onSelect: async () => {
          try {
            await navigator.clipboard.writeText(targetFile);
            toast(`Copied ${targetFile}`);
          } catch {
            toast('Use Ctrl+C or allow clipboard permission');
          }
        },
      },
    ];
    return items;
  });

  return (
    <div className="editor-tabs-strip" data-context-zone="tabs">
      {visibleTabs.map(file => {
        const isActive = activeFile === file;
        const dirty = Boolean(isModified && baseline && files[file] !== baseline[file]);
        const showClose = effectiveMultiFileTabs && openTabs.length > 1;
        return (
          <span
            key={file}
            className="file-chip"
            data-tab-file={file}
            data-active={isActive ? 'true' : undefined}
            onMouseDown={e => {
              if (e.button === 1 && showClose) {
                e.preventDefault();
                onCloseTab(file);
              }
            }}
          >
            <button
              type="button"
              className="editor-tab-select"
              aria-pressed={isActive}
              onClick={() => onSelectFile(file)}
            >
              <span>{file}</span>
              {dirty && (
                <span className="editor-tab-dirty" aria-label="Modified">
                  •
                </span>
              )}
            </button>
            {showClose && (
              <button
                type="button"
                className="editor-tab-close"
                aria-label={`Close ${file}`}
                title={`Close ${file}`}
                onClick={e => {
                  e.stopPropagation();
                  onCloseTab(file);
                }}
              >
                &times;
              </button>
            )}
          </span>
        );
      })}
    </div>
  );
};
