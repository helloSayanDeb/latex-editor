'use client';
import {QuickLook} from './QuickLook';
import Image from 'next/image';
import {Columns3,GalleryHorizontal,ChevronLeft,ChevronRight,PanelLeft,ScanEye} from 'lucide-react';
import { buildSampleCoverDataUrl } from '@/lib/sample-cover';
import { read, archive, Backups } from './BackupSession';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Archive,
  ArrowDown,
  ArrowUp,
  Clock,
  Files,
  FileText,
  Folder,
  FolderPlus,
  Grid2x2,
  Grid3x3,
  LayoutGrid,
  List,
  Menu,
  MoreHorizontal,
  Plus,
  Star,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type { ProjectMetadata } from '@/lib/project-store';
import type { Organization, RecycledFolder } from '@/lib/project-library';
import { Dropdown } from './Dropdown';
import { FluidPillTrack } from './FluidPill';
import { FolderColorPicker } from './FolderColorPicker';
import { useAppDialog } from './AppDialog';
import { useNativeDialogBackdropDismiss } from './modals/usePanelFocus';
import { isContextMenuZoneEnabled } from '@/lib/context-menu-policy';
import './documents.css';

export type FinderTab = 'Recent' | 'All papers' | 'Favorites' | 'Archived' | 'Recycle bin';
export type Paper = Pick<ProjectMetadata, 'id' | 'name' | 'updatedAt' | 'createdAt' | 'mainFile' | 'engine'>;
export type Library = {
  projects: ProjectMetadata[];
  fileCounts?: Record<string, number>;
  projectSizes?: Record<string, number>;
  hasThumbnail?: Record<string, boolean>;
  labels: Record<string, Organization>;
  trashLabels?: Record<string, Organization>;
  trash: Paper[];
  folders: [string, string][];
  recycledFolders?: RecycledFolder[];
};
type FinderView = 'columns'|'gallery'|'list' | 'small' | 'medium' | 'large';
type SortField = 'Modified' | 'Created' | 'Name' | 'Kind' | 'Files' | 'Size';
type MenuState =
  | { x: number; y: number; kind: 'paper'; paper: Paper }
  | { x: number; y: number; kind: 'folder'; path: string; recycled?: boolean }
  | { x: number; y: number; kind: 'canvas' }
  | null;
type UndoState = { ids: string[]; folder?: string } | null;

const blank: Organization = { folder: '', tags: [], archived: false, favorite: false };
const tabs = ['Recent', 'All papers', 'Favorites', 'Archived', 'Recycle bin'];
const icons = [Clock, Files, Star, Archive, Trash2];
const colors = ['#efb96f', '#80b5ed', '#91bca4', '#ca9def', '#ee9ba6'];
const SORT_FIELDS: SortField[] = ['Modified', 'Created', 'Name', 'Kind', 'Files', 'Size'];

const insideFolder = (candidate: string, path: string) => candidate === path || candidate.startsWith(path + '/');
const parentOf = (path: string) => {
  const idx = path.lastIndexOf('/');
  return idx < 0 ? '' : path.slice(0, idx);
};
const folderKey = (path: string) => `folder:${path}`;
const paperKey = (id: string) => `paper:${id}`;

function formatBytes(bytes: number | undefined): string {
  if (!bytes || bytes <= 0) return '—';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function ProjectLibrary({
  papers,
  setPapers,
  onCreate,
  open,
  onOpenChange,
  initialQuery='',initialTab,
  hideLauncher = false,
  onLibraryChange,
  externalLibrary,
}: {
  papers: ProjectMetadata[];
  setPapers: (papers: ProjectMetadata[]) => void;
  onCreate: (folder: string) => void;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  initialQuery?:string;initialTab?: FinderTab;
  hideLauncher?: boolean;
  onLibraryChange?: (library: Library) => void;
  externalLibrary?: Library | null;
}) {
  const router = useRouter();
  const [library, setLibrary] = useState<Library | null>(externalLibrary ?? null);
  const [prevExternalLibrary, setPrevExternalLibrary] = useState<Library | null | undefined>(externalLibrary);
  const [view, setView] = useState<string>(initialTab || 'All papers');
  const [prevControlledOpen, setPrevControlledOpen] = useState<boolean | undefined>(open);
  const [prevInitialTab, setPrevInitialTab] = useState<FinderTab | undefined>(initialTab);
  const [quick,showQuick]=useState(false),[max,setMax]=useState(false);
  const [navDrawerOpen,setNavDrawerOpen]=useState(false);
  const [past,back]=useState<string[][]>([]),[future,forward]=useState<string[][]>([]);
  const [query, setQuery] = useState('');
  const [folder, setFolder] = useState('');
  const [folderParent, setFolderParent] = useState('');
  const [newFolderColor, setNewFolderColor] = useState(colors[0]);
  const [moveTarget, setMoveTarget] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [viewMode, setViewMode] = useState<FinderView>('small');
  const [sort, setSort] = useState<SortField>('Modified');
  const [sortAsc, setSortAsc] = useState<boolean>(false);
  const [foldersFirst, setFoldersFirst] = useState<boolean>(true);
  const [selection, setSelection] = useState<string[]>([]);
  const [anchorKey, setAnchorKey] = useState<string | null>(null);
  const [menu, setMenu] = useState<MenuState>(null);
  const [editing, edit] = useState('');
  const [notice, tell] = useState('');
  const [undo, setUndo] = useState<UndoState>(null);
  const [recent, setRecent] = useState<string[]>([]);

  if (externalLibrary !== prevExternalLibrary) {
    setPrevExternalLibrary(externalLibrary);
    if (externalLibrary && externalLibrary !== library) {
      setLibrary(externalLibrary);
    }
  }

  if (open !== prevControlledOpen || initialTab !== prevInitialTab) {
    setPrevControlledOpen(open);
    setPrevInitialTab(initialTab);
    if (open && initialTab) {
      back([]);forward([]);setView(initialTab);
      setFolder('');
      setQuery(initialQuery);
      setSelection([]);
      setAnchorKey(null);
      edit('');
      setMenu(null);
    }
  }

  const dialog = useRef<HTMLDialogElement>(null);
  const onOpenChangeRef = useRef(onOpenChange);
  const onLibraryChangeRef = useRef(onLibraryChange);
  useEffect(() => {
    onOpenChangeRef.current = onOpenChange;
    onLibraryChangeRef.current = onLibraryChange;
  });
  const { ask, dialog: confirmDialog, isOpen: confirmOpen } = useAppDialog();
  const bin = view === 'Recycle bin';

  const dirs = useMemo(() => {
    const map = new Map(library?.folders);
    for (const meta of Object.values(library?.labels || {})) {
      const parts = meta.folder.split('/');
      parts.forEach((_, i) => {
        const path = parts.slice(0, i + 1).join('/');
        if (path && !map.has(path)) map.set(path, colors[0]);
      });
    }
    return map;
  }, [library]);

  function persistViewMode(next: FinderView) {
    setViewMode(next);
    try {
      localStorage.setItem('vezquill-finder-view', next);
      localStorage.setItem('vezquill-grid', next === 'list' ? 'no' : 'yes');
    } catch { /* Ignore storage restrictions. */ }
  }

  function changeSort(nextField: SortField) {
    if (sort === nextField) {
      setSortAsc(prev => !prev);
      return;
    }
    setSort(nextField);
    setSortAsc(nextField === 'Name' || nextField === 'Kind');
  }

  const locationRef=useRef<string[]>([]);
  useEffect(()=>{locationRef.current=[view,folder,query]},[view,folder,query]);
  const navigate = useCallback((tab: string, path = '', travel=false) => {
    if(!travel){const here=locationRef.current;back(old=>[...old.slice(-39),here]);forward([])}
    setView(tab);
    setFolder(path);
    setQuery('');
    setSelection([]);
    setAnchorKey(null);
    edit('');
    setMenu(null);
    setNavDrawerOpen(false);
  }, []);

  const applyLibraryData = useCallback(
    (data: Library) => {
      setLibrary(data);
      setPapers(data.projects);
      onLibraryChangeRef.current?.(data);
    },
    [setPapers]
  );

  useEffect(() => {
    if (open === undefined) return;
    const panel = dialog.current;
    if (!panel) return;
    if (open) {
      if (!panel.open) panel.showModal();
    } else if (panel.open) {
      panel.close();
    }
  }, [open]);

  useEffect(() => {
    let live = true;
    read('/api/library')
      .then((data: Library) => {
        if (!live) return;
        applyLibraryData(data);
        try {
          const savedView = localStorage.getItem('vezquill-finder-view');
          if (savedView==='gallery'||savedView==='columns'||savedView === 'list' || savedView === 'small' || savedView === 'medium' || savedView === 'large') {
            setViewMode(savedView);
          } else {
            setViewMode('small');
          }
          const savedFoldersTop = localStorage.getItem('vezquill-folders-top');
          if (savedFoldersTop === 'no') setFoldersFirst(false);
          setRecent(JSON.parse(localStorage.getItem('vezquill-recent') || '[]'));
        } catch { /* Ignore storage failures. */ }
      })
      .catch(e => {
        if (live) setError((e as Error).message);
      });
    return () => {
      live = false;
    };
  }, [applyLibraryData]);

  useEffect(() => {
    if (notice) {
      const t = setTimeout(() => {
        tell('');
        setUndo(null);
      }, 6500);
      return () => clearTimeout(t);
    }
  }, [notice]);

  const ordered = useMemo(
    () =>
      [...papers].sort(
        (a, b) =>
          (recent.indexOf(a.id) < 0 ? Infinity : recent.indexOf(a.id)) -
          (recent.indexOf(b.id) < 0 ? Infinity : recent.indexOf(b.id))
      ),
    [papers, recent]
  );

  const active = useMemo(() => ordered.filter(p => !library?.labels[p.id]?.archived), [ordered, library]);
  const q = query.trim().toLowerCase();

  const fileCounts = library?.fileCounts || {};
  const projectSizes = library?.projectSizes || {};

  function folderMetrics(path: string) {
    const subCount = [...dirs.keys()].filter(k => parentOf(k) === path).length;
    const matching = papers.filter(p => insideFolder(library?.labels[p.id]?.folder || '', path));
    const activeCount = matching.filter(p => !library?.labels[p.id]?.archived).length;
    const archivedCount = matching.length - activeCount;
    const bytes = matching.reduce((sum, p) => sum + (projectSizes[p.id] || 0), 0);
    const updatedAt = matching.reduce((latest, p) => (p.updatedAt > latest ? p.updatedAt : latest), '');
    const createdAt = matching.reduce((earliest, p) => (!earliest || p.createdAt < earliest ? p.createdAt : earliest), '');
    return { subCount, activeCount, archivedCount, totalItems: subCount + matching.length, bytes, updatedAt, createdAt };
  }

  function activeFolderSummary(path: string) {
    const { subCount, activeCount, archivedCount } = folderMetrics(path);
    const parts: string[] = [];
    if (subCount) parts.push(`${subCount} ${subCount === 1 ? 'subfolder' : 'subfolders'}`);
    if (activeCount) parts.push(`${activeCount} ${activeCount === 1 ? 'paper' : 'papers'}`);
    if (archivedCount) parts.push(`${archivedCount} archived`);
    return parts.length ? parts.join(' · ') : 'Empty';
  }

  function recycledFolderSummary(path: string) {
    const allRecycled = library?.recycledFolders || [];
    const subCount = allRecycled.filter(entry => entry.path !== path && insideFolder(entry.path, path)).length;
    const paperCount = (library?.trash || []).filter(p => insideFolder(library?.trashLabels?.[p.id]?.folder || '', path)).length;
    const parts: string[] = [];
    if (subCount) parts.push(`${subCount} ${subCount === 1 ? 'subfolder' : 'subfolders'}`);
    parts.push(`${paperCount} ${paperCount === 1 ? 'paper' : 'papers'}`);
    return parts.join(' · ');
  }

  const visible = (bin ? library?.trash || [] : view === 'Recent' ? (q?active:active.slice(0, 12)) : papers).filter(p => {
    const meta = (bin ? library?.trashLabels?.[p.id] : library?.labels[p.id]) || blank;
    return (
      (bin || (view === 'Archived' ? meta.archived : !meta.archived && (view !== 'Favorites' || meta.favorite))) &&
      (!folder || meta.folder === folder) &&
      [p.name, meta.folder,p.engine, ...meta.tags].join(' ').toLowerCase().includes(q)
    );
  });

  const children = view === 'All papers' && !q ? [...dirs.keys()].filter(path => parentOf(path) === folder) : [];
  const allRecycledFolders = library?.recycledFolders || [];
  const topRecycledFolders =
    bin && !q
      ? allRecycledFolders
          .filter(entry => !allRecycledFolders.some(other => other.path !== entry.path && insideFolder(entry.path, other.path)))
          .sort((a, b) => a.path.localeCompare(b.path))
      : [];

  function comparePapers(a: Paper, b: Paper): number {
    let cmp = 0;
    if (sort === 'Name') cmp = a.name.localeCompare(b.name);
    else if (sort === 'Created') cmp = a.createdAt.localeCompare(b.createdAt);
    else if (sort === 'Modified') cmp = a.updatedAt.localeCompare(b.updatedAt);
    else if (sort === 'Kind') cmp = (a.engine || 'pdflatex').localeCompare(b.engine || 'pdflatex') || a.name.localeCompare(b.name);
    else if (sort === 'Files') cmp = (fileCounts[a.id] || 1) - (fileCounts[b.id] || 1) || a.name.localeCompare(b.name);
    else if (sort === 'Size') cmp = (projectSizes[a.id] || 0) - (projectSizes[b.id] || 0) || a.name.localeCompare(b.name);
    return sortAsc ? cmp : -cmp;
  }

  function compareFolders(aPath: string, bPath: string): number {
    const ma = folderMetrics(aPath);
    const mb = folderMetrics(bPath);
    let cmp = 0;
    if (sort === 'Name' || sort === 'Kind') cmp = aPath.localeCompare(bPath);
    else if (sort === 'Created') cmp = ma.createdAt.localeCompare(mb.createdAt) || aPath.localeCompare(bPath);
    else if (sort === 'Modified') cmp = ma.updatedAt.localeCompare(mb.updatedAt) || aPath.localeCompare(bPath);
    else if (sort === 'Files') cmp = ma.totalItems - mb.totalItems || aPath.localeCompare(bPath);
    else if (sort === 'Size') cmp = ma.bytes - mb.bytes || aPath.localeCompare(bPath);
    return sortAsc ? cmp : -cmp;
  }

  if (view !== 'Recent') {
    visible.sort(comparePapers);
    children.sort(compareFolders);
  }

  type RenderItem =
    | { kind: 'folder'; key: string; path: string }
    | { kind: 'recycled-folder'; key: string; entry: RecycledFolder }
    | { kind: 'paper'; key: string; paper: Paper };

  const renderItems: RenderItem[] = [];
  if (bin) {
    for (const entry of topRecycledFolders) renderItems.push({ kind: 'recycled-folder', key: folderKey(entry.path), entry });
    for (const paper of visible) renderItems.push({ kind: 'paper', key: paperKey(paper.id), paper });
  } else if (foldersFirst || view === 'Recent') {
    for (const path of children) renderItems.push({ kind: 'folder', key: folderKey(path), path });
    for (const paper of visible) renderItems.push({ kind: 'paper', key: paperKey(paper.id), paper });
  } else {
    const combined: Array<{ item: RenderItem; name: string; createdAt: string; updatedAt: string; kindOrder: string; files: number; bytes: number }> = [
      ...children.map(path => {
        const m = folderMetrics(path);
        return { item: { kind: 'folder' as const, key: folderKey(path), path }, name: path.split('/').at(-1) || path, createdAt: m.createdAt, updatedAt: m.updatedAt, kindOrder: 'folder', files: m.totalItems, bytes: m.bytes };
      }),
      ...visible.map(p => ({
        item: { kind: 'paper' as const, key: paperKey(p.id), paper: p },
        name: p.name,
        createdAt: p.createdAt,
        updatedAt: p.updatedAt,
        kindOrder: `paper:${p.engine || 'pdflatex'}`,
        files: fileCounts[p.id] || 1,
        bytes: projectSizes[p.id] || 0,
      })),
    ];
    combined.sort((a, b) => {
      let cmp = 0;
      if (sort === 'Name') cmp = a.name.localeCompare(b.name);
      else if (sort === 'Created') cmp = a.createdAt.localeCompare(b.createdAt);
      else if (sort === 'Modified') cmp = a.updatedAt.localeCompare(b.updatedAt);
      else if (sort === 'Kind') cmp = a.kindOrder.localeCompare(b.kindOrder) || a.name.localeCompare(b.name);
      else if (sort === 'Files') cmp = a.files - b.files || a.name.localeCompare(b.name);
      else if (sort === 'Size') cmp = a.bytes - b.bytes || a.name.localeCompare(b.name);
      return sortAsc ? cmp : -cmp;
    });
    for (const c of combined) renderItems.push(c.item);
  }

  const orderedItemKeys = renderItems.map(item => item.key);
  const chosenKeys = orderedItemKeys.filter(k => selection.includes(k));
  function travel(reverse:boolean){
    const stack=reverse?past:future, target=stack.at(-1);
    if(!target)return;
    (reverse?back:forward)(stack.slice(0,-1));
    (reverse?forward:back)(old=>[...old,[view,folder,query]]);
    navigate(target[0],target[1],true);setQuery(target[2]);
  }
  const chosenPapers = chosenKeys.filter(k => k.startsWith('paper:')).map(k => k.slice('paper:'.length));
  const inspected = chosenPapers.length===1 ? visible.find(p=>p.id===chosenPapers[0]) : undefined;
  const inspection = viewMode==='columns'||viewMode==='gallery';
  const chosenFolders = chosenKeys.filter(k => k.startsWith('folder:')).map(k => k.slice('folder:'.length));

  function openPaper(id: string) {
    if (typeof document !== 'undefined') {
      document.querySelector<HTMLDialogElement>('dialog.documents[open]')?.close();
    }
    router.push('/vezquill?project=' + encodeURIComponent(id));
  }

  function handleItemSelect(key: string, e: { ctrlKey: boolean; metaKey: boolean; shiftKey: boolean }) {
    const toggleMod = e.ctrlKey || e.metaKey;
    if (e.shiftKey && anchorKey && orderedItemKeys.includes(anchorKey)) {
      const start = orderedItemKeys.indexOf(anchorKey);
      const end = orderedItemKeys.indexOf(key);
      if (start >= 0 && end >= 0) {
        const range = orderedItemKeys.slice(Math.min(start, end), Math.max(start, end) + 1);
        setSelection(toggleMod ? Array.from(new Set([...selection, ...range])) : range);
        return;
      }
    }
    if (toggleMod) {
      setSelection(prev => (prev.includes(key) ? prev.filter(k => k !== key) : [...prev, key]));
      setAnchorKey(key);
      return;
    }
    setSelection([key]);
    setAnchorKey(key);
  }

  async function act(action: string, ids: string[], extra: Record<string, unknown> = {}) {
    if (busy || !ids.length) return;
    if (action === 'purge') {
      const ok = await ask({
        title: 'Delete permanently?',
        message: `Permanently delete ${ids.length} recycled paper(s), including snapshots and reviews? This cannot be undone.`,
        confirmLabel: 'Delete permanently',
        cancelLabel: 'Cancel',
        tone: 'danger',
      });
      if (!ok) return;
    }
    if (action === 'recycle') {
      const ok = await ask({
        title: 'Move to recycle bin?',
        message: `Move ${ids.length} paper(s) and their history to the recycle bin?`,
        confirmLabel: 'Move to bin',
        cancelLabel: 'Cancel',
        tone: 'danger',
      });
      if (!ok) return;
    }
    setBusy(true);
    setError('');
    setMenu(null);
    tell('');
    setUndo(null);
    try {
      let lastData: (Library & { recycledIds?: string[]; keptDefault?: boolean }) | null = null;
      for (const id of ids) {
        if (action === 'download') {
          const url = URL.createObjectURL(await archive(id));
          const a = document.createElement('a');
          a.href = url;
          a.download = (papers.find(p => p.id === id)?.name || id) + '.zip';
          a.click();
          setTimeout(() => URL.revokeObjectURL(url), 5000);
          continue;
        }
        const body = action === 'organize' ? { settings: { ...(library?.labels[id] || blank), ...extra } } : extra;
        const data = await read('/api/library', {
          id,
          action,
          confirm: action === 'purge' || action === 'purgeFolder' || action === 'emptyBin',
          ...body,
        });
        lastData = data;
        applyLibraryData(data);
      }
      setSelection([]);
      setAnchorKey(null);
      edit('');
      if (action === 'recycle') setUndo({ ids });
      if (action === 'recycleFolder' && typeof extra.name === 'string') {
        setUndo({ ids: lastData?.recycledIds || [], folder: extra.name });
        if (folder && insideFolder(folder, extra.name)) setFolder(parentOf(extra.name));
      }
      if (action === 'renameFolder' && typeof extra.oldPath === 'string' && typeof extra.newPath === 'string' && folder && insideFolder(folder, extra.oldPath)) {
        setFolder(extra.newPath + folder.slice(extra.oldPath.length));
      }
      if (action === 'moveFolder' && typeof extra.oldPath === 'string' && typeof extra.targetParent === 'string' && folder && insideFolder(folder, extra.oldPath)) {
        const movedRoot = (extra.targetParent ? extra.targetParent + '/' : '') + extra.oldPath.split('/').at(-1)!;
        setFolder(movedRoot + folder.slice(extra.oldPath.length));
      }
      if (action === 'restore' || action === 'removeFolder' || action === 'duplicate' || action === 'restoreFolder') navigate('All papers');
      const baseNotice =
        (
          {
            organize: 'Paper updated',
            restore: 'Restored',
            duplicate: 'Copy created',
            recycle: 'Moved to recycle bin',
            rename: 'Renamed',
            purge: 'Permanently deleted',
            folder: 'Folder saved',
            removeFolder: 'Folder removed',
            renameFolder: 'Folder renamed',
            moveFolder: 'Folder moved',
            recycleFolder: lastData?.keptDefault
              ? 'Folder moved to recycle bin (Default Workspace moved to parent)'
              : 'Folder moved to recycle bin',
            restoreFolder: 'Folder restored',
            purgeFolder: 'Folder permanently deleted',
            emptyBin: 'Recycle bin emptied',
          } as Record<string, string>
        )[action] || 'Download started';
      tell(baseNotice);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function recycleSelectedItems(paperIds: string[], folderPaths: string[]) {
    if (busy || (!paperIds.length && !folderPaths.length)) return;
    if (folderPaths.length === 1 && paperIds.length === 0) {
      await deleteFolder(folderPaths[0]);
      return;
    }
    if (folderPaths.length === 0) {
      const movable = paperIds.filter(id => id !== 'default');
      if (movable.length) await act(bin ? 'purge' : 'recycle', movable);
      return;
    }
    const ok = await ask({
      title: bin ? 'Delete selected permanently?' : 'Move selected items to recycle bin?',
      message: bin
        ? `Permanently delete ${folderPaths.length} folder(s) and ${paperIds.length} paper(s)? This cannot be undone.`
        : `Move ${folderPaths.length} folder(s) and ${paperIds.length} selected paper(s) to the recycle bin?`,
      confirmLabel: bin ? 'Delete permanently' : 'Move to bin',
      cancelLabel: 'Cancel',
      tone: 'danger',
    });
    if (!ok) return;
    setBusy(true);
    setError('');
    setMenu(null);
    try {
      for (const fPath of folderPaths) {
        const data = await read('/api/library', {
          id: 'folder',
          action: bin ? 'purgeFolder' : 'recycleFolder',
          confirm: bin,
          name: fPath,
        });
        applyLibraryData(data);
        if (!bin && folder && insideFolder(folder, fPath)) setFolder(parentOf(fPath));
      }
      for (const id of paperIds) {
        if (!bin && id === 'default') continue;
        const data = await read('/api/library', { id, action: bin ? 'purge' : 'recycle', confirm: bin });
        applyLibraryData(data);
      }
      setSelection([]);
      setAnchorKey(null);
      tell(bin ? 'Selected items permanently deleted' : 'Selected items moved to recycle bin');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function deleteFolder(path: string) {
    if (busy) return;
    const paperCount = papers.filter(p => p.id !== 'default' && insideFolder(library?.labels[p.id]?.folder || '', path)).length;
    const subCount = [...dirs.keys()].filter(k => k !== path && insideFolder(k, path)).length;
    const hasDefault = papers.some(p => p.id === 'default' && insideFolder(library?.labels[p.id]?.folder || '', path));
    const contents = [...(subCount ? [`${subCount} subfolder(s)`] : []), ...(paperCount ? [`${paperCount} paper(s)`] : [])].join(' and ');
    const promptText = contents
      ? `Move folder "${path}" and ${contents} inside it to the recycle bin?` + (hasDefault ? ' Default Workspace will move to the parent folder.' : '')
      : `Move folder "${path}" to the recycle bin?` + (hasDefault ? ' Default Workspace will move to the parent folder.' : '');
    const ok = await ask({
      title: 'Delete folder?',
      message: promptText,
      confirmLabel: 'Move to bin',
      cancelLabel: 'Cancel',
      tone: 'danger',
    });
    if (!ok) return;
    await act('recycleFolder', ['folder'], { name: path });
  }

  async function purgeFolderAction(path: string) {
    if (busy) return;
    const paperCount = (library?.trash || []).filter(p => insideFolder(library?.trashLabels?.[p.id]?.folder || '', path)).length;
    const ok = await ask({
      title: 'Delete folder permanently?',
      message: `Permanently delete recycled folder "${path}"` + (paperCount ? ` and ${paperCount} paper(s) inside it` : '') + '? This cannot be undone.',
      confirmLabel: 'Delete permanently',
      cancelLabel: 'Cancel',
      tone: 'danger',
    });
    if (!ok) return;
    await act('purgeFolder', ['folder'], { name: path });
  }

  async function emptyBin() {
    if (busy) return;
    const count = (library?.trash.length || 0) + allRecycledFolders.length;
    if (!count) return;
    const ok = await ask({
      title: 'Empty recycle bin?',
      message: `Permanently delete all ${library?.trash.length || 0} recycled paper(s) and ${allRecycledFolders.length} recycled folder(s), including snapshots and reviews? This cannot be undone.`,
      confirmLabel: 'Empty recycle bin',
      cancelLabel: 'Cancel',
      tone: 'danger',
    });
    if (!ok) return;
    await act('emptyBin', ['bin']);
  }

  async function saveFolderColor(path: string, color: string) {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      const data = await read('/api/library', { id: 'folder', action: 'folder', name: path, color });
      applyLibraryData(data);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  function startNewFolder(parentPath: string) {
    setFolderParent(parentPath);
    setNewFolderColor(parentPath ? dirs.get(parentPath) || colors[0] : colors[0]);
    edit('folder');
    setMenu(null);
  }

  function startRenameFolder(path: string) {
    edit('rename-folder:' + path);
    setMenu(null);
  }

  function startMoveFolder(path: string) {
    const validTargets = ['', ...[...dirs.keys()].sort()].filter(
      dest => dest !== path && !dest.startsWith(path + '/') && dest !== parentOf(path)
    );
    setMoveTarget(validTargets[0] ?? '');
    edit('move-folder:' + path);
    setMenu(null);
  }

  function openFolderMenu(e: React.MouseEvent, path: string, recycled = false) {
    if (e.type === 'contextmenu') {
      if ((e.target as HTMLElement | null)?.closest('input, textarea')) {
        setMenu(null);
        return;
      }
      if (!isContextMenuZoneEnabled('documents')) {
        setMenu(null);
        return;
      }
    }
    e.preventDefault();
    e.stopPropagation();
    const key = folderKey(path);
    if (!selection.includes(key)) {
      setSelection([key]);
      setAnchorKey(key);
    }
    const rect = e.currentTarget.getBoundingClientRect();
    setMenu({ kind: 'folder', path, recycled, x: e.clientX || rect.left, y: e.clientY || rect.bottom });
  }

  function drop(path: string) {
    return {
      onDragOver: (e: React.DragEvent) => {
        if (e.dataTransfer.types.includes('application/x-vezquill') || e.dataTransfer.types.includes('application/x-vezquill-folder')) {
          e.preventDefault();
        }
      },
      onDrop: (e: React.DragEvent) => {
        e.preventDefault();
        const draggedFolder = e.dataTransfer.getData('application/x-vezquill-folder');
        if (draggedFolder) {
          if (!insideFolder(path, draggedFolder) && parentOf(draggedFolder) !== path) {
            void act('moveFolder', ['folder'], { oldPath: draggedFolder, targetParent: path });
          }
          return;
        }
        const ids = e.dataTransfer
          .getData('application/x-vezquill')
          .split(',')
          .filter(id => papers.some(p => p.id === id));
        if (ids.length) void act('organize', ids, { folder: path });
      },
    };
  }

  function paperActions(p: Paper, bulkIds?: string[]) {
    const ids = bulkIds && bulkIds.length > 1 ? bulkIds : [p.id];
    const multi = ids.length > 1;
    const meta = (bin ? library?.trashLabels?.[p.id] : library?.labels[p.id]) || blank;
    if (bin) {
      return (
        <>
          <button type="button" className="doc-btn" disabled={busy} onClick={() => void act('restore', ids)}>
            {multi ? `Restore (${ids.length})` : 'Restore'}
          </button>
          <button type="button" className="doc-btn doc-btn-danger" disabled={busy} onClick={() => void act('purge', ids)}>
            {multi ? `Delete permanently (${ids.length})` : 'Delete permanently'}
          </button>
        </>
      );
    }
    return (
      <>
        {!multi && (
          <button type="button" onClick={() => { setMenu(null); openPaper(p.id); }}>
            Open
          </button>
        )}
        {!multi && (
          <button type="button" disabled={busy} onClick={() => { edit(p.id); setMenu(null); }}>
            Rename
          </button>
        )}
        <button type="button" disabled={busy} aria-pressed={!multi && meta.favorite} onClick={() => void act('organize', ids, { favorite: !meta.favorite })}>
          {multi ? `Toggle favorite (${ids.length})` : meta.favorite ? '★ Favorite' : '☆ Favorite'}
        </button>
        <button type="button" disabled={busy} onClick={() => void act('duplicate', ids)}>
          {multi ? `Duplicate (${ids.length})` : 'Duplicate'}
        </button>
        <button type="button" disabled={busy} onClick={() => void act('organize', ids, { archived: !meta.archived })}>
          {meta.archived ? 'Unarchive' : 'Archive'}
        </button>
        {!multi && (
          <button type="button" disabled={busy} onClick={() => void act('download', ids)}>
            Download ZIP
          </button>
        )}
        {!multi && (
          <Link href={'/vezquill?tool=health&project=' + encodeURIComponent(p.id)} onClick={() => setMenu(null)}>
            Check paper
          </Link>
        )}
        {!multi && (
          <button type="button" disabled={busy} onClick={() => { edit('org:' + p.id); setMenu(null); }}>
            Organize paper
          </button>
        )}
        {!ids.includes('default') && (
          <button type="button" className="danger" disabled={busy} onClick={() => void act('recycle', ids)}>
            {multi ? `Move to recycle bin (${ids.length})` : 'Move to recycle bin'}
          </button>
        )}
      </>
    );
  }

  const visibleFoldersCount = bin ? topRecycledFolders.length : children.length;
  const footerParts: string[] = [];
  if (visibleFoldersCount > 0) footerParts.push(`${visibleFoldersCount} ${visibleFoldersCount === 1 ? 'folder' : 'folders'}`);
  footerParts.push(`${visible.length} ${visible.length === 1 ? 'paper' : 'papers'}`);
  if (chosenKeys.length > 0) footerParts.push(`${chosenKeys.length} selected`);

  const message = (
    <>
      {error && <p role="alert">{error}</p>}
      {notice && (
        <div className="workspace-toast" role="status">
          {notice}{' '}
          {undo && (
            <button
              type="button"
              className="doc-btn"
              onClick={() => (undo.folder ? void act('restoreFolder', ['folder'], { name: undo.folder }) : void act('restore', undo.ids))}
            >
              Undo
            </button>
          )}
        </div>
      )}
    </>
  );

  const renameTarget = editing.startsWith('rename-folder:') ? editing.slice('rename-folder:'.length) : '';
  const moveSource = editing.startsWith('move-folder:') ? editing.slice('move-folder:'.length) : '';
  const moveDestinations = moveSource
    ? ['', ...[...dirs.keys()].sort()].filter(dest => dest !== moveSource && !dest.startsWith(moveSource + '/') && dest !== parentOf(moveSource))
    : [];

  const libraryBackdrop = useNativeDialogBackdropDismiss(
    () => {
      if (menu) setMenu(null);
      else dialog.current?.close();
    },
    busy || Boolean(editing) || confirmOpen
  );

  return (
    <>
      {!hideLauncher && (
        <>
          {active.slice(0, 4).map(p => (
            <Link key={p.id} className="paper-row" href={'/vezquill?project=' + encodeURIComponent(p.id)}>
              <FileText size={20} />
              <span>
                <strong>{p.name}</strong>
                <small>
                  {p.mainFile} · {p.engine}
                </small>
              </span>
              <time>{new Date(p.updatedAt).toLocaleDateString()}</time>
            </Link>
          ))}
          {!library && error && <p role="alert">{error}</p>}
          <button
            className="btn-secondary browse-docs"
            onClick={() => {
              navigate('All papers');
              dialog.current?.showModal();
              onOpenChangeRef.current?.(true);
            }}
          >
            <Files size={16} /> Browse all documents
          </button>
          <Backups />
        </>
      )}
      <dialog
        className={"documents finder8 "+viewMode+(max?" maximize":"")}
        data-context-zone="documents"
        ref={dialog}
        aria-label="Documents"
        onClose={() => {
          setMenu(null);
          edit('');
          showQuick(false);onOpenChangeRef.current?.(false);
        }}
        onPointerDown={libraryBackdrop.onPointerDown}
        onClick={e => {
          if ((e.target as HTMLElement | null)?.closest('.vq-color-popover')) return;
          setMenu(null);
          libraryBackdrop.onClick(e);
        }}
        onContextMenu={() => setMenu(null)}
        onCancel={e => {
          if (menu || editing) {
            e.preventDefault();
            setMenu(null);
            edit('');
          }
        }}
        onKeyDown={e => {
          if (menu) {
            if (e.key === 'Escape') {
              e.preventDefault();
              setMenu(null);
            }
            return;
          }
          if ((e.target as HTMLElement).closest('input,textarea,.custom-select,.vq-color-popover')) return;
          if(quick)return;
          if(e.key===' ' && chosenPapers.length===1 && !(e.target as HTMLElement).closest('button')){e.preventDefault();showQuick(true);return}
          if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'a') {
            e.preventDefault();
            setSelection(orderedItemKeys);
            setAnchorKey(orderedItemKeys[0] || null);
            return;
          }
          if ((e.key === 'Delete' || e.key === 'Backspace') && (chosenPapers.length || chosenFolders.length)) {
            e.preventDefault();
            void recycleSelectedItems(chosenPapers, chosenFolders);
            return;
          }
          if (e.key === 'Enter' && chosenKeys.length === 1) {
            e.preventDefault();
            const k = chosenKeys[0];
            if (k.startsWith('folder:')) {
              if (!bin) navigate('All papers', k.slice('folder:'.length));
            } else if (!bin && k.startsWith('paper:')) {
              openPaper(k.slice('paper:'.length));
            }
            return;
          }
          if (e.key === 'F2' && chosenKeys.length === 1 && !bin) {
            e.preventDefault();
            const k = chosenKeys[0];
            if (k.startsWith('folder:')) startRenameFolder(k.slice('folder:'.length));
            else if (k.startsWith('paper:')) edit(k.slice('paper:'.length));
            return;
          }
          if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key) && orderedItemKeys.length > 0) {
            e.preventDefault();
            const cur = chosenKeys[0] ? orderedItemKeys.indexOf(chosenKeys[0]) : -1;
            const delta = e.key === 'ArrowUp' || e.key === 'ArrowLeft' ? -1 : 1;
            const nextIdx = cur < 0 ? 0 : Math.max(0, Math.min(orderedItemKeys.length - 1, cur + delta));
            const nextKey = orderedItemKeys[nextIdx];
            if (nextKey) {
              handleItemSelect(nextKey, { ctrlKey: false, metaKey: false, shiftKey: e.shiftKey });
              dialog.current?.querySelector<HTMLElement>(`[data-finder-item="${CSS.escape(nextKey)}"]`)?.focus({ preventScroll: false });
            }
          }
        }}
      >
        <div className="doc-head">
          <button
            type="button"
            className="doc-icon-btn doc-mob-menu-btn"
            aria-label={navDrawerOpen ? 'Close folders menu' : 'Open folders menu'}
            aria-expanded={navDrawerOpen}
            onClick={() => setNavDrawerOpen(v => !v)}
          >
            {navDrawerOpen ? <X size={16} /> : <Menu size={16} />}
          </button>
          <div className="traffic">
            <button type="button" className="traffic-close" aria-label="Close documents" title="Close documents" onClick={() => dialog.current?.close()} />
            <button
              type="button"
              className="traffic-sidebar"
              data-open={navDrawerOpen ? 'true' : 'false'}
              aria-label={navDrawerOpen ? 'Close library sidebar' : 'Open library sidebar'}
              aria-expanded={navDrawerOpen}
              title={navDrawerOpen ? 'Close library sidebar' : 'Open library sidebar'}
              onClick={() => setNavDrawerOpen(v => !v)}
            >
              <PanelLeft size={16} aria-hidden="true" />
            </button>
            <button type="button" className="traffic-max" aria-label="Maximize documents" title="Maximize documents" onClick={() => setMax(!max)} />
          </div>
          <button className="doc-hist-btn" aria-label="Previous folder" disabled={!past.length} onClick={()=>travel(true)}><ChevronLeft/></button>
          <button className="doc-hist-btn" aria-label="Next folder" disabled={!future.length} onClick={()=>travel(false)}><ChevronRight/></button>
          <strong>Documents</strong>
          <button className="doc-quicklook-btn" title="Quick Look (Space)" aria-label="Quick Look" disabled={chosenPapers.length!==1} onClick={()=>showQuick(true)}><ScanEye/></button>
          <input
            type="search"
            aria-label="Search papers"
            placeholder="Search papers or tags"
            value={query}
            onChange={e => {
              setQuery(e.target.value);
              setSelection([]);
              setAnchorKey(null);
            }}
          />
          {query && (
            <button type="button" className="doc-btn" onClick={() => setQuery('')}>
              Clear
            </button>
          )}
          <FluidPillTrack
            id="doc-view"
            activeKey={viewMode}
            accent
            className="doc-view-switch"
            role="group"
            ariaLabel="View layout"
          >
            <button
              type="button"
              className="doc-icon-btn"
              aria-label="List view"
              title="List view"
              aria-pressed={viewMode === 'list'}
              onClick={() => persistViewMode('list')}
            >
              <List size={15} />
            </button>
            <button
              type="button"
              className="doc-icon-btn"
              aria-label="Small grid"
              title="Small grid"
              aria-pressed={viewMode === 'small'}
              onClick={() => persistViewMode('small')}
            >
              <Grid3x3 size={15} />
            </button>
            <button
              type="button"
              className="doc-icon-btn"
              aria-label="Medium grid"
              title="Medium grid"
              aria-pressed={viewMode === 'medium'}
              onClick={() => persistViewMode('medium')}
            >
              <Grid2x2 size={15} />
            </button>
            <button
              type="button"
              className="doc-icon-btn"
              aria-label="Large grid"
              title="Large grid"
              aria-pressed={viewMode === 'large'}
              onClick={() => persistViewMode('large')}
            >
              <LayoutGrid size={15} />
            </button>
          <button className="doc-icon-btn" aria-label="Columns" aria-pressed={viewMode==='columns'} onClick={()=>persistViewMode('columns')}><Columns3/></button>
              <button className="doc-icon-btn" aria-label="Gallery" aria-pressed={viewMode==='gallery'} onClick={()=>persistViewMode('gallery')}><GalleryHorizontal/></button></FluidPillTrack>
          <div className="doc-view-select-mob">
            <select
              aria-label="View layout"
              value={viewMode}
              onChange={e => persistViewMode(e.target.value as FinderView)}
            >
              <option value="list">List</option>
              <option value="small">Small grid</option>
              <option value="medium">Medium grid</option>
              <option value="large">Large grid</option>
              <option value="columns">Columns</option>
              <option value="gallery">Gallery</option>
            </select>
          </div>
          <button type="button" className="doc-icon-btn dismiss8" aria-label="Dismiss library" onClick={() => dialog.current?.close()}>
            <X />
          </button>
        </div>

        {quick&&chosenPapers.length===1&&<QuickLook id={chosenPapers[0]} name={visible.find(p=>p.id===chosenPapers[0])?.name||'Paper'} close={()=>showQuick(false)} open={bin?undefined:()=>openPaper(chosenPapers[0])}/>}
        <div className="doc-body" data-drawer-open={navDrawerOpen ? 'true' : 'false'}>
          <button
            type="button"
            className="doc-nav-scrim"
            aria-label="Close folders menu"
            tabIndex={navDrawerOpen ? 0 : -1}
            onClick={() => setNavDrawerOpen(false)}
          />
          <nav aria-label="Library">
             <div className="doc-nav-mob-head">
               <strong>Library</strong>
               <button type="button" className="doc-icon-btn" aria-label="Close folders menu" onClick={() => setNavDrawerOpen(false)}>
                 <X size={15} />
               </button>
             </div>
             <small className="vq-section">Library</small>
            {tabs.map((tab, i) => {
              const Icon = icons[i];
              return (
                <button
                  type="button"
                  key={tab}
                  {...(tab === 'All papers' ? drop('') : {})}
                  aria-pressed={view === tab && !folder}
                  onClick={() => navigate(tab)}
                >
                  <Icon />
                  {tab}
                </button>
              );
            })}
            {[...new Set(Object.values(library?.labels||{}).flatMap(x=>x.tags))].length>0&&<small className="vq-section">Tags</small>}
              {[...new Set(Object.values(library?.labels||{}).flatMap(x=>x.tags))].map((tag,i)=><button key={tag} onClick={()=>{navigate('All papers');setQuery(tag)}}><i style={{background:colors[i%colors.length],width:10,height:10,borderRadius:10}}/>{tag}</button>)}
              <div className="doc-nav-head">
              <small>Folders</small>
              <button
                type="button"
                aria-label="Add root folder"
                title="New folder"
                onClick={() => {
                  if (view !== 'All papers') navigate('All papers');
                  startNewFolder('');
                }}
              >
                <Plus />
              </button>
            </div>
            {[...dirs.keys()].sort().map(path => (
              <div
                key={path}
                className="doc-nav-folder"
                draggable
                onDragStart={e => e.dataTransfer.setData('application/x-vezquill-folder', path)}
                onContextMenu={e => openFolderMenu(e, path)}
              >
                <button
                  type="button"
                  title={path}
                  {...drop(path)}
                  aria-pressed={folder === path}
                  onClick={() => navigate('All papers', path)}
                  style={{ paddingLeft: 10 + Math.min(45, (path.split('/').length - 1) * 12) }}
                >
                  <Folder style={{ color: dirs.get(path) }} />
                  <span>{path.split('/').at(-1)}</span>
                </button>
                <button
                  type="button"
                  className="doc-nav-more"
                  aria-label={`Folder actions for ${path}`}
                  title={`Folder actions for ${path}`}
                  onClick={e => openFolderMenu(e, path)}
                >
                  <MoreHorizontal />
                </button>
              </div>
            ))}
          </nav>

          <section
            className="paper-library doc-pane"
            aria-busy={busy}
            onClick={e => {
              const target = e.target as HTMLElement | null;
              if (!target?.closest('[data-finder-item], button, input, form, .doc-menu, .doc-topbar, .doc-actions, .doc-folder-bar, .doc-bin-bar, .custom-select, .vq-color-picker')) {
                setSelection([]);
                setAnchorKey(null);
              }
            }}
            onContextMenu={e => {
              const target = e.target as HTMLElement | null;
              if (target?.closest('input, textarea, form')) {
                setMenu(null);
                return;
              }
              if (target?.closest('[data-finder-item], .doc-menu')) return;
              if (!isContextMenuZoneEnabled('documents')) {
                setMenu(null);
                return;
              }
              e.preventDefault();
              e.stopPropagation();
              setMenu({ kind: 'canvas', x: e.clientX, y: e.clientY });
            }}
          >
            <div className="doc-topbar">
              <div className="doc-breadcrumbs">
                <button type="button" {...drop('')} onClick={() => navigate('All papers')}>
                  Documents
                </button>
                {folder ? (
                  folder.split('/').map((part, i) => {
                    const path = folder.split('/').slice(0, i + 1).join('/');
                    return (
                      <button type="button" key={path} {...drop(path)} onClick={() => navigate('All papers', path)}>
                        {' '}
                        / {part}
                      </button>
                    );
                  })
                ) : (
                  <span> / {view}</span>
                )}
              </div>

              {view !== 'Recent' && (
                <div className="doc-sort-controls">
                  <Dropdown
                    label="Sort by"
                    options={SORT_FIELDS.map(value => ({ value, label: value }))}
                    value={sort}
                    onChange={val => changeSort(val as SortField)}
                  />
                  <button
                    type="button"
                    className="doc-btn doc-sort-dir"
                    title={sortAsc ? 'Ascending — click for Descending' : 'Descending — click for Ascending'}
                    aria-label={sortAsc ? 'Sort ascending' : 'Sort descending'}
                    onClick={() => setSortAsc(prev => !prev)}
                  >
                    {sortAsc ? <ArrowUp size={14} /> : <ArrowDown size={14} />}
                    <span>{sortAsc ? 'Asc' : 'Desc'}</span>
                  </button>
                  {view === 'All papers' && (
                    <button
                      type="button"
                      className="doc-btn doc-folders-top-btn"
                      aria-pressed={foldersFirst}
                      onClick={() => {
                        const next = !foldersFirst;
                        setFoldersFirst(next);
                        try {
                          localStorage.setItem('vezquill-folders-top', next ? 'yes' : 'no');
                        } catch { /* Ignore storage error. */ }
                      }}
                    >
                      <Folder size={13} aria-hidden="true" />
                      <span>Folders on top</span>
                    </button>
                  )}
                </div>
              )}
            </div>

            {view === 'All papers' && !q && folder && (
              <div className="doc-folder-bar">
                <strong>
                  <Folder style={{ color: dirs.get(folder) }} />
                  {folder}
                </strong>
                <button type="button" className="doc-btn" disabled={busy} onClick={() => startNewFolder(folder)}>
                  <FolderPlus /> New subfolder
                </button>
                <button type="button" className="doc-btn" disabled={busy} onClick={() => startRenameFolder(folder)}>
                  Rename
                </button>
                <span className="doc-color-field">
                  <span>Color</span>
                  <FolderColorPicker
                    ariaLabel="Folder color"
                    disabled={busy}
                    value={dirs.get(folder) || colors[0]}
                    onChange={hex => void saveFolderColor(folder, hex)}
                  />
                </span>
                <button type="button" className="doc-btn doc-btn-danger" disabled={busy} onClick={() => void deleteFolder(folder)}>
                  <Trash2 /> Delete folder
                </button>
              </div>
            )}

            {bin && !q && (visible.length > 0 || topRecycledFolders.length > 0) && (
              <div className="doc-bin-bar">
                <span>
                  {topRecycledFolders.length > 0 ? `${topRecycledFolders.length} ${topRecycledFolders.length === 1 ? 'folder' : 'folders'} · ` : ''}
                  {visible.length} {visible.length === 1 ? 'paper' : 'papers'} in recycle bin
                </span>
                <button type="button" className="doc-btn doc-btn-danger" disabled={busy} onClick={() => void emptyBin()}>
                  <Trash2 /> Empty recycle bin
                </button>
              </div>
            )}

            {editing === 'folder' && (
              <form
                className="doc-inline-form"
                onSubmit={e => {
                  e.preventDefault();
                  const fields = new FormData(e.currentTarget);
                  const name = String(fields.get('folder')).trim();
                  const path = (folderParent ? folderParent + '/' : '') + name;
                  if (!name || name.includes('/') || dirs.has(path)) return setError('Choose a unique name without slashes.');
                  void act('folder', ['folder'], { name: path, color: newFolderColor });
                }}
              >
                {folderParent && <strong>New subfolder in {folderParent}</strong>}
                <input autoFocus required name="folder" aria-label="New folder name" placeholder="Folder name" />
                <FolderColorPicker
                  name="color"
                  ariaLabel="New folder color"
                  value={newFolderColor}
                  onChange={setNewFolderColor}
                />
                <button type="submit" className="doc-btn doc-btn-primary">
                  Create folder
                </button>
                <button type="button" className="doc-btn" onClick={() => edit('')}>
                  Cancel
                </button>
              </form>
            )}

            {renameTarget && (
              <form
                className="doc-inline-form"
                onSubmit={e => {
                  e.preventDefault();
                  const fields = new FormData(e.currentTarget);
                  const nextLeaf = String(fields.get('folder')).trim();
                  if (!nextLeaf || nextLeaf.includes('/')) return setError('Choose a valid folder name without slashes.');
                  const parent = parentOf(renameTarget);
                  const newPath = parent ? `${parent}/${nextLeaf}` : nextLeaf;
                  void act('renameFolder', ['folder'], { oldPath: renameTarget, newPath });
                }}
              >
                <strong>Rename folder {renameTarget}</strong>
                <input
                  autoFocus
                  required
                  name="folder"
                  aria-label="Rename folder"
                  defaultValue={renameTarget.split('/').at(-1)}
                  maxLength={80}
                />
                <button type="submit" className="doc-btn doc-btn-primary">
                  Save name
                </button>
                <button type="button" className="doc-btn" onClick={() => edit('')}>
                  Cancel
                </button>
              </form>
            )}

            {moveSource && (
              <form
                className="doc-inline-form"
                onSubmit={e => {
                  e.preventDefault();
                  if (!moveDestinations.length) return;
                  void act('moveFolder', ['folder'], { oldPath: moveSource, targetParent: moveTarget });
                }}
              >
                <strong>Move folder {moveSource}</strong>
                {moveDestinations.length > 0 ? (
                  <>
                    <Dropdown
                      label="Destination"
                      value={moveTarget}
                      options={moveDestinations.map(value => ({ value, label: value || 'Documents (root)' }))}
                      onChange={setMoveTarget}
                    />
                    <button type="submit" className="doc-btn doc-btn-primary">
                      Move folder
                    </button>
                  </>
                ) : (
                  <span>Create another folder first to move this folder into it.</span>
                )}
                <button type="button" className="doc-btn" onClick={() => edit('')}>
                  Cancel
                </button>
              </form>
            )}

            {(chosenPapers.length > 0 || chosenFolders.length > 0) && (
              <div className="doc-actions">
                <button
                  type="button"
                  className="doc-btn doc-action-secondary"
                  onClick={() => {
                    setSelection([]);
                    setAnchorKey(null);
                  }}
                >
                  Clear selection ({chosenKeys.length})
                </button>
                {chosenPapers.length === 1 && chosenFolders.length === 0 && !bin && (
                  <button type="button" className="doc-btn doc-btn-primary" onClick={() => openPaper(chosenPapers[0])}>
                    Open paper
                  </button>
                )}
                {chosenFolders.length === 1 && chosenPapers.length === 0 && !bin && (
                  <button type="button" className="doc-btn doc-btn-primary" onClick={() => navigate('All papers', chosenFolders[0])}>
                    Open folder
                  </button>
                )}
                {chosenPapers.length > 0 && chosenFolders.length === 0 && (
                  bin ? (
                    <>
                      <button type="button" className="doc-btn" disabled={busy} onClick={() => void act('restore', chosenPapers)}>
                        Restore selected
                      </button>
                      <button type="button" className="doc-btn doc-btn-danger doc-action-secondary" disabled={busy} onClick={() => void act('purge', chosenPapers)}>
                        Delete selected permanently
                      </button>
                    </>
                  ) : (
                    <>
                      <Dropdown
                        label="Move to"
                        value="-"
                        placeholder="Choose folder"
                        disabled={busy}
                        options={['', ...dirs.keys()].map(value => ({ value, label: value || 'Documents' }))}
                        onChange={v => void act('organize', chosenPapers, { folder: v })}
                      />
                      <button type="button" className="doc-btn doc-action-secondary" disabled={busy} onClick={() => void act('duplicate', chosenPapers)}>
                        Duplicate
                      </button>
                      <button
                        type="button"
                        className="doc-btn doc-action-secondary"
                        disabled={busy}
                        onClick={() => void act('organize', chosenPapers, { archived: view !== 'Archived' })}
                      >
                        {view === 'Archived' ? 'Unarchive' : 'Archive'}
                      </button>
                    </>
                  )
                )}
                {(!chosenPapers.includes('default') || chosenFolders.length > 0 || bin) && (
                  <button
                    type="button"
                    className="doc-btn doc-btn-danger doc-action-secondary"
                    disabled={busy}
                    onClick={() => void recycleSelectedItems(chosenPapers, chosenFolders)}
                  >
                    {bin ? 'Delete selected permanently' : 'Move to recycle bin'}
                  </button>
                )}
                <details className="doc-actions-more">
                  <summary className="doc-btn" aria-label="More selection actions">More</summary>
                  <div className="doc-actions-more-menu">
                    <button
                      type="button"
                      onClick={e => {
                        e.currentTarget.closest('details')?.removeAttribute('open');
                        setSelection([]);
                        setAnchorKey(null);
                      }}
                    >
                      Clear selection ({chosenKeys.length})
                    </button>
                    {chosenPapers.length > 0 && chosenFolders.length === 0 && !bin && (
                      <>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={e => {
                            e.currentTarget.closest('details')?.removeAttribute('open');
                            void act('duplicate', chosenPapers);
                          }}
                        >
                          Duplicate
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={e => {
                            e.currentTarget.closest('details')?.removeAttribute('open');
                            void act('organize', chosenPapers, { archived: view !== 'Archived' });
                          }}
                        >
                          {view === 'Archived' ? 'Unarchive' : 'Archive'}
                        </button>
                      </>
                    )}
                    {(!chosenPapers.includes('default') || chosenFolders.length > 0 || bin) && (
                      <button
                        type="button"
                        className="danger"
                        disabled={busy}
                        onClick={e => {
                          e.currentTarget.closest('details')?.removeAttribute('open');
                          void recycleSelectedItems(chosenPapers, chosenFolders);
                        }}
                      >
                        {bin ? 'Delete selected permanently' : 'Move to recycle bin'}
                      </button>
                    )}
                  </div>
                </details>
              </div>
            )}

            {message}
            {!visible.length && !visibleFoldersCount && (
              <div className="doc-empty">
                {bin ? <Trash2 /> : <Folder />}
                <span>{q ? 'No matching papers' : bin ? 'Recycle bin is empty' : folder ? 'Folder is empty · Right-click to add a paper or folder' : 'No papers in this view'}</span>
              </div>
            )}

            {viewMode === 'list' && renderItems.length > 0 && view !== 'Recent' && (
              <div className="doc-list-columns" role="row">
                <button type="button" onClick={() => changeSort('Name')}>
                  Name {sort === 'Name' && (sortAsc ? '↑' : '↓')}
                </button>
                <button type="button" className="doc-col-kind" onClick={() => changeSort('Kind')}>
                  Kind {sort === 'Kind' && (sortAsc ? '↑' : '↓')}
                </button>
                <button type="button" className="doc-col-items" onClick={() => changeSort('Files')}>
                  Items {sort === 'Files' && (sortAsc ? '↑' : '↓')}
                </button>
                <button type="button" className="doc-col-size" onClick={() => changeSort('Size')}>
                  Size {sort === 'Size' && (sortAsc ? '↑' : '↓')}
                </button>
                <button type="button" onClick={() => changeSort('Modified')}>
                  Modified {sort === 'Modified' && (sortAsc ? '↑' : '↓')}
                </button>
                <span aria-hidden="true" />
              </div>
            )}

            <div className={inspection ? 'inspection '+viewMode : 'plain-list'}>
              {inspection && <div className="paper-inspector">
                {inspected ? <>
                  <div className="paper-facts">
                    <strong>{inspected.name}</strong>
                    <dl>
                      <dt>Main file</dt><dd>{inspected.mainFile || 'main.tex'}</dd>
                      <dt>Compiler</dt><dd>{inspected.engine || 'pdflatex'}</dd>
                      <dt>Files</dt><dd>{fileCounts[inspected.id] || 1} &middot; {formatBytes(projectSizes[inspected.id])}</dd>
                      <dt>Modified</dt><dd>{new Date(inspected.updatedAt).toLocaleString()}</dd>
                    </dl>
                  </div>
                  <div className="inspect-scroll" key={viewMode+inspected.id} tabIndex={0} role="region" aria-label="Page preview"><button className="inspect-page" aria-label="Quick Look" onClick={()=>showQuick(true)}>
                    <PaperCover
                      projectId={inspected.id}
                      projectName={inspected.name}
                      subtitle={inspected.engine || 'pdflatex'}
                      hasThumb={Boolean(library?.hasThumbnail?.[inspected.id])}
                      alt={library?.hasThumbnail?.[inspected.id]?'First page':`${inspected.name} sample preview`}
                      src={library?.hasThumbnail?.[inspected.id]?'/api/projects/'+encodeURIComponent(inspected.id)+'/thumbnail':''}
                    />
                  </button></div>
                </> : <span>Select a paper to preview</span>}
              </div>}
            <div
              className={viewMode === 'list' ? 'doc-list' : `doc-list tiles tiles-${viewMode}`}
              role="listbox"
              aria-multiselectable="true"
              aria-label="Documents list"
            >

              {renderItems.map(entry => {
                if (entry.kind === 'folder') {
                  const path = entry.path;
                  const key = entry.key;
                  const isSel = selection.includes(key);
                  const metrics = folderMetrics(path);
                  return (
                    <div
                      key={key}
                      data-finder-item={key}
                      role="option"
                      aria-selected={isSel}
                      tabIndex={0}
                      className={`doc-folder-item${isSel ? ' selected' : ''}`}
                      draggable
                      onDragStart={e => e.dataTransfer.setData('application/x-vezquill-folder', path)}
                      {...drop(path)}
                      onClick={e => {
                        if ((e.target as HTMLElement | null)?.closest('.doc-icon-btn')) return;
                        e.stopPropagation();
                        handleItemSelect(key, e);
                      }}
                      onDoubleClick={e => {
                        if ((e.target as HTMLElement | null)?.closest('.doc-icon-btn')) return;
                        e.stopPropagation();
                        navigate('All papers', path);
                      }}
                      onContextMenu={e => openFolderMenu(e, path)}
                    >
                      <div className="doc-title doc-folder-open">
                        <i className="folder8" style={{color:dirs.get(path)}}/>
                        <span>
                          <strong>{path.split('/').at(-1)}</strong>
                          <small>{activeFolderSummary(path)}</small>
                        </span>
                      </div>
                      {viewMode === 'list' && (
                        <>
                          <span className="doc-col-meta doc-col-kind">Folder</span>
                          <span className="doc-col-meta doc-col-items">{metrics.totalItems} {metrics.totalItems === 1 ? 'item' : 'items'}</span>
                          <span className="doc-col-meta doc-col-size">{formatBytes(metrics.bytes)}</span>
                          <time>{metrics.updatedAt ? new Date(metrics.updatedAt).toLocaleDateString() : '—'}</time>
                        </>
                      )}
                      <button
                        type="button"
                        className="doc-icon-btn"
                        title="Folder actions"
                        aria-label={`Actions for folder ${path}`}
                        onClick={e => openFolderMenu(e, path)}
                      >
                        <MoreHorizontal />
                      </button>
                    </div>
                  );
                }

                if (entry.kind === 'recycled-folder') {
                  const rec = entry.entry;
                  const key = entry.key;
                  const isSel = selection.includes(key);
                  return (
                    <div
                      key={key}
                      data-finder-item={key}
                      role="option"
                      aria-selected={isSel}
                      tabIndex={0}
                      className={`doc-folder-item${isSel ? ' selected' : ''}`}
                      onClick={e => {
                        if ((e.target as HTMLElement | null)?.closest('.doc-row-actions')) return;
                        e.stopPropagation();
                        handleItemSelect(key, e);
                      }}
                      onContextMenu={e => openFolderMenu(e, rec.path, true)}
                    >
                      <div className="doc-title">
                        <Folder style={{ color: rec.color || colors[0] }} />
                        <span>
                          <strong>{rec.path}</strong>
                          <small>Deleted folder · {recycledFolderSummary(rec.path)}</small>
                        </span>
                      </div>
                      {viewMode === 'list' && (
                        <>
                          <span className="doc-col-meta doc-col-kind">Folder</span>
                          <span className="doc-col-meta doc-col-items">—</span>
                          <span className="doc-col-meta doc-col-size">—</span>
                          <time>{new Date(rec.deletedAt).toLocaleDateString()}</time>
                        </>
                      )}
                      <div className="doc-row-actions">
                        <button type="button" className="doc-btn" disabled={busy} onClick={() => void act('restoreFolder', ['folder'], { name: rec.path })}>
                          Restore
                        </button>
                        <button type="button" className="doc-btn doc-btn-danger" disabled={busy} onClick={() => void purgeFolderAction(rec.path)}>
                          Delete permanently
                        </button>
                      </div>
                    </div>
                  );
                }

                const p = entry.paper;
                const key = entry.key;
                const isSel = selection.includes(key);
                const meta = (bin ? library?.trashLabels?.[p.id] : library?.labels[p.id]) || blank;
                const count = fileCounts[p.id] || 1;
                const size = projectSizes[p.id];

                const openPaperMenu = (e: React.MouseEvent) => {
                  if (e.type === 'contextmenu') {
                    if ((e.target as HTMLElement | null)?.closest('input, textarea')) {
                      setMenu(null);
                      return;
                    }
                    if (!isContextMenuZoneEnabled('documents')) {
                      setMenu(null);
                      return;
                    }
                  }
                  e.preventDefault();
                  e.stopPropagation();
                  if (!selection.includes(key)) {
                    setSelection([key]);
                    setAnchorKey(key);
                  }
                  const rect = e.currentTarget.getBoundingClientRect();
                  setMenu({ kind: 'paper', paper: p, x: e.clientX || rect.left, y: e.clientY || rect.bottom });
                };

                return (
                  <article
                    key={key}
                    data-finder-item={key}
                    role="option"
                    aria-selected={isSel}
                    tabIndex={0}
                    className={isSel ? 'selected' : ''}
                    onClick={e => {
                      if ((e.target as HTMLElement | null)?.closest('button, form, input, .doc-row-actions')) return;
                      e.stopPropagation();
                      handleItemSelect(key, e);
                    }}
                    onDoubleClick={e => {
                      if (bin || editing === p.id || editing === 'org:' + p.id) return;
                      if ((e.target as HTMLElement | null)?.closest('button, form, input')) return;
                      e.stopPropagation();
                      openPaper(p.id);
                    }}
                    onContextMenu={openPaperMenu}
                    draggable={!bin && editing !== p.id}
                    onDragStart={e =>
                      e.dataTransfer.setData(
                        'application/x-vezquill',
                        (chosenPapers.includes(p.id) ? chosenPapers : [p.id]).join(',')
                      )
                    }
                  >
                    {editing === p.id ? (
                      <form
                        onSubmit={e => {
                          e.preventDefault();
                          void act('rename', [p.id], { name: new FormData(e.currentTarget).get('name') });
                        }}
                      >
                        <input autoFocus name="name" defaultValue={p.name} maxLength={100} aria-label="Paper title" required />
                        <button type="submit" className="doc-btn doc-btn-primary">
                          Save
                        </button>
                      </form>
                    ) : (
                      <div className="doc-title">
                        {<PaperCover
                          className="vq-thumb"
                          alt=""
                          loading="lazy"
                          projectId={p.id}
                          projectName={p.name}
                          subtitle={p.engine || 'pdflatex'}
                          hasThumb={Boolean(library?.hasThumbnail?.[p.id])}
                          src={library?.hasThumbnail?.[p.id]?"/api/projects/"+encodeURIComponent(p.id)+"/thumbnail":""}
                        />}
                        <span>
                          <strong>{p.name}</strong>
                          <small>
                            {[meta.folder, ...meta.tags].filter(Boolean).join(' · ') ||
                              (viewMode === 'large' ? `${count} ${count === 1 ? 'file' : 'files'} · ${formatBytes(size)}` : p.engine)}
                          </small>
                        </span>
                        {meta.favorite && !bin && <Star className="doc-star-inline" />}
                      </div>
                    )}

                    {viewMode === 'list' ? (
                      <>
                        <span className="doc-col-meta doc-col-kind">{p.engine || 'pdflatex'}</span>
                        <span className="doc-col-meta doc-col-items">{count} {count === 1 ? 'file' : 'files'}</span>
                        <span className="doc-col-meta doc-col-size">{formatBytes(size)}</span>
                        <time dateTime={p.updatedAt}>{new Date(p.updatedAt).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}</time>
                      </>
                    ) : (
                      <time dateTime={p.updatedAt}>{new Date(p.updatedAt).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}</time>
                    )}

                    {bin ? (
                      <div className="doc-row-actions">{paperActions(p)}</div>
                    ) : (
                      <button type="button" className="doc-icon-btn" title="Paper actions" aria-label={'Actions for ' + p.name} onClick={openPaperMenu}>
                        <MoreHorizontal />
                      </button>
                    )}

                    {editing === 'org:' + p.id && (
                      <form
                        onSubmit={e => {
                          e.preventDefault();
                          const f = new FormData(e.currentTarget);
                          void act('organize', [p.id], { folder: String(f.get('folder')), tags: String(f.get('tags')).split(',') });
                        }}
                      >
                        <label>
                          Folder
                          <input name="folder" maxLength={80} defaultValue={meta.folder} />
                        </label>
                        <label>
                          Tags separated by commas
                          <input name="tags" defaultValue={meta.tags.join(', ')} />
                        </label>
                        <button type="submit" className="doc-btn doc-btn-primary">
                          Save organization
                        </button>
                      </form>
                    )}
                  </article>
                );
              })}
            </div></div>
          </section>
        </div>

        <div className="doc-foot">
          <span>{footerParts.join(' · ')}</span>
          <button
            type="button"
            className="doc-btn doc-foot-icon"
            aria-label="New folder"
            title="New folder"
            onClick={() => {
              const currentParent = view === 'All papers' ? folder : '';
              if (view !== 'All papers') navigate('All papers');
              startNewFolder(currentParent);
            }}
          >
            <FolderPlus /> <span className="doc-foot-label">New folder</span>
          </button>
          <Link className="doc-btn doc-foot-icon" href="/vezquill?tool=import" aria-label="Import ZIP" title="Import ZIP">
            <Upload className="doc-foot-import-mob" style={{ display: 'none' }} aria-hidden="true" />
            <span className="doc-foot-label">Import ZIP</span>
          </Link>
          <button
            type="button"
            className="doc-btn-primary doc-foot-new"
            onClick={() => {
              dialog.current?.close();
              onCreate(folder);
            }}
          >
            <Plus aria-hidden="true" />
            <span>New project</span>
          </button>
        </div>

        {menu && (
          <div
            className="doc-menu"
            onClick={e => e.stopPropagation()}
            ref={node => {
              if (!node) return;
              const rect = {width:node.offsetWidth,height:node.offsetHeight};
              const hostRect = dialog.current?.getBoundingClientRect();
              const minX = hostRect ? Math.max(8, hostRect.left + 8) : 8;
              const maxX = hostRect ? Math.min(window.innerWidth - rect.width - 8, hostRect.right - rect.width - 8) : window.innerWidth - rect.width - 8;
              const minY = hostRect ? Math.max(8, hostRect.top + 8) : 8;
              const maxY = hostRect ? Math.min(window.innerHeight - rect.height - 8, hostRect.bottom - rect.height - 8) : window.innerHeight - rect.height - 8;
              const clampedLeft = Math.max(minX, Math.min(menu.x, Math.max(minX, maxX)));
              const clampedTop = Math.max(minY, Math.min(menu.y, Math.max(minY, maxY)));
              node.style.left = `${Math.round(clampedLeft - (hostRect?.left ?? 0))}px`;
              node.style.top = `${Math.round(clampedTop - (hostRect?.top ?? 0))}px`;
              if (!node.contains(document.activeElement)) node.querySelector('button')?.focus();
            }}
            style={{
              left: Math.max(8, menu.x),
              top: Math.max(8, menu.y),
            }}
          >
            {menu.kind === 'canvas' ? (
              bin ? (
                <>
                  {(library?.trash.length || 0) + allRecycledFolders.length > 0 && (
                    <button type="button" className="danger" disabled={busy} onClick={() => { setMenu(null); void emptyBin(); }}>
                      Empty recycle bin
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={!orderedItemKeys.length}
                    onClick={() => {
                      setSelection(orderedItemKeys);
                      setMenu(null);
                    }}
                  >
                    Select all
                  </button>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      setMenu(null);
                      dialog.current?.close();
                      onCreate(folder);
                    }}
                  >
                    {folder ? `New paper in ${folder.split('/').at(-1)}` : 'New project'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const currentParent = view === 'All papers' ? folder : '';
                      if (view !== 'All papers') navigate('All papers');
                      startNewFolder(currentParent);
                    }}
                  >
                    {folder ? 'New subfolder' : 'New folder'}
                  </button>
                  <Link href="/vezquill?tool=import" onClick={() => setMenu(null)}>
                    Import ZIP
                  </Link>
                  <hr />
                  <button type="button" aria-pressed={viewMode === 'list'} onClick={() => { persistViewMode('list'); setMenu(null); }}>
                    View: List
                  </button>
                  <button type="button" aria-pressed={viewMode === 'small'} onClick={() => { persistViewMode('small'); setMenu(null); }}>
                    View: Small grid
                  </button>
                  <button type="button" aria-pressed={viewMode === 'medium'} onClick={() => { persistViewMode('medium'); setMenu(null); }}>
                    View: Medium grid
                  </button>
                  <button type="button" aria-pressed={viewMode === 'large'} onClick={() => { persistViewMode('large'); setMenu(null); }}>
                    View: Large grid
                  </button>
                  <hr />
                  {view === 'All papers' && (
                    <button
                      type="button"
                      aria-pressed={foldersFirst}
                      onClick={() => {
                        const next = !foldersFirst;
                        setFoldersFirst(next);
                        try { localStorage.setItem('vezquill-folders-top', next ? 'yes' : 'no'); } catch { /* Ignore storage error. */ }
                        setMenu(null);
                      }}
                    >
                      {foldersFirst ? '✓ Keep folders on top' : 'Keep folders on top'}
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={!orderedItemKeys.length}
                    onClick={() => {
                      setSelection(orderedItemKeys);
                      setMenu(null);
                    }}
                  >
                    Select all
                  </button>
                </>
              )
            ) : menu.kind === 'paper' ? (
              chosenFolders.length > 0 ? (
                <>
                  <button
                    type="button"
                    className="danger"
                    disabled={busy}
                    onClick={() => {
                      setMenu(null);
                      void recycleSelectedItems(chosenPapers, chosenFolders);
                    }}
                  >
                    {bin ? `Delete permanently (${chosenKeys.length})` : `Move ${chosenKeys.length} items to bin`}
                  </button>
                </>
              ) : (
                paperActions(menu.paper, chosenPapers.includes(menu.paper.id) ? chosenPapers : undefined)
              )
            ) : menu.recycled ? (
              <>
                <button type="button" disabled={busy} onClick={() => void act('restoreFolder', ['folder'], { name: menu.path })}>
                  Restore
                </button>
                <button type="button" className="danger" disabled={busy} onClick={() => void purgeFolderAction(menu.path)}>
                  Delete permanently
                </button>
              </>
            ) : (
              <>
                <button type="button" onClick={() => navigate('All papers', menu.path)}>
                  Open
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    setView('All papers');
                    setFolder(menu.path);
                    setQuery('');
                    setSelection([]);
                    startNewFolder(menu.path);
                  }}
                >
                  New subfolder
                </button>
                <button type="button" disabled={busy} onClick={() => startRenameFolder(menu.path)}>
                  Rename
                </button>
                <button type="button" disabled={busy} onClick={() => startMoveFolder(menu.path)}>
                  Move to…
                </button>
                <hr />
                <div className="doc-menu-colors">
                  <span>Folder color</span>
                  {colors.map(c => (
                    <button
                      key={c}
                      type="button"
                      className="doc-swatch"
                      disabled={busy}
                      aria-label={`Color ${c}`}
                      aria-pressed={(dirs.get(menu.path) || colors[0]).toLowerCase() === c.toLowerCase()}
                      onClick={() => {
                        void saveFolderColor(menu.path, c);
                        setMenu(null);
                      }}
                    >
                      <i style={{ background: c }} />
                    </button>
                  ))}
                  <FolderColorPicker
                    compact
                    ariaLabel="Custom folder color"
                    disabled={busy}
                    value={dirs.get(menu.path) || colors[0]}
                    onChange={hex => void saveFolderColor(menu.path, hex)}
                  />
                </div>
                <hr />
                <button type="button" className="danger" disabled={busy} onClick={() => void deleteFolder(menu.path)}>
                  Delete folder
                </button>
              </>
            )}
          </div>
        )}
      </dialog>
      {confirmDialog}
    </>
  );
}

function PaperCover({
  src,
  alt,
  className,
  projectId,
  projectName,
  subtitle = '',
  hasThumb = false,
}: {
  src: string;
  alt: string;
  className?: string;
  loading?: string;
  projectId: string;
  projectName: string;
  subtitle?: string;
  hasThumb?: boolean;
}) {
  const [failed, setFailed] = useState('');
  const useSample = !hasThumb || !src || failed === src;
  const resolvedSrc = useSample ? buildSampleCoverDataUrl(projectId, projectName, subtitle) : src;
  return (
    <Image
      unoptimized
      width={360}
      height={480}
      className={className}
      src={resolvedSrc}
      alt={useSample ? `${projectName} sample preview` : alt}
      onError={() => {
        if (src) setFailed(src);
      }}
    />
  );
}
