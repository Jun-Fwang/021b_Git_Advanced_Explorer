import { useEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type MouseEvent } from 'react';
import { useVirtualizer } from '@tanstack/react-virtual';
import { FileIcon } from './FileIcon';
import { extensionOf, buildRows, formatBytes, formatDate, formatSize, freeName, typeLabel } from '../core/entries';
import { COLUMN_LABELS, gridColumns, totalWidth, type ColumnKey } from '../core/columns';
import { addFavorite, removeFavorite } from '../core/favorites';
import { getMemo } from '../core/memos';
import { baseName, CANCELLED, isWithin, parentPath, samePath, type FolderSize, type FsEntry } from '../core/fs';
import { nextShown, shownSides, type Side } from '../core/workspace';
import { ColumnHeader } from './ColumnHeader';
import { ContextMenu, type MenuItem } from './ContextMenu';
import { PropertiesDialog } from './PropertiesDialog';
import { focusList, onListCommand, useExplorer } from './context';
import { beginDrag, onFilesDropped, useDragState, type DropMode } from './dragging';
import { confirmAction, errorText, showError, showInfo } from './platform';

const ROW_HEIGHT = 24;

/** Space around a value in a cell: padding 8 + 8 and the row border 1 + 1. */
const CELL_CHROME = 18;
/** In the name cell also the indent 2, the fold arrow 12 - 4, the gaps 6 + 6 and the icon 16. */
const NAME_CHROME = CELL_CHROME + 2 + 8 + 12 + 16;
/** Header extra: the sort mark and its margin. */
const SORT_MARK = 14;

let measureCanvas: HTMLCanvasElement | null = null;
function textWidth(texts: string[], font: string): number {
  measureCanvas ??= document.createElement('canvas');
  const ctx = measureCanvas.getContext('2d');
  if (!ctx) return 0;
  ctx.font = font;
  return texts.reduce((max, t) => Math.max(max, ctx.measureText(t).width), 0);
}

interface Props {
  side: Side;
  path: string;
  filter: string;
  focused: boolean;
  onOpenFolder: (path: string) => void;
  onOpenInNewTab: (path: string) => void;
  onOpenInOtherPanel: (path: string) => void;
}

interface Listing {
  path: string;
  entries: FsEntry[] | null;
  error: string | null;
  /** Folders unfolded in place (PRD F-20), by lower-case path, with what they hold. */
  open: ReadonlyMap<string, FsEntry[]>;
}

/** A line of the list: an item of the folder, or of a folder unfolded under it. */
/** "Unfold all" (Ctrl+]) opens at most this many folders at a time, one level per press. */
const UNFOLD_AT_ONCE = 300;

/** Enter on more files than this asks first. */
const OPEN_MANY = 10;

const key = (p: string) => p.toLowerCase();

/** Reads the folders in `paths`; ones that cannot be read (gone, no access) are left out. */
async function readFolders(fs: { listDir(p: string): Promise<FsEntry[]> }, paths: string[]) {
  const read = await Promise.allSettled(paths.map((p) => fs.listDir(p)));
  const found = new Map<string, FsEntry[]>();
  read.forEach((r, i) => {
    if (r.status === 'fulfilled') found.set(key(paths[i]), r.value);
  });
  return found;
}

/** What to select once the folder is read again (new folder, pasted or renamed items). */
interface PendingSelect {
  paths: string[];
  rename: boolean;
}

/** The files of one folder: sortable columns, selection, keys, drag and drop, right-click menu (PRD F-1..F-8). */
export function FileList({ side, path, filter, focused, onOpenFolder, onOpenInNewTab, onOpenInOtherPanel }: Props) {
  const {
    fs,
    settings,
    updateSettings,
    clipboard,
    setClipboard,
    refreshKey,
    refresh,
    dispatch,
    workspace,
    busy,
    runTransfer,
    recordUndo,
    memos,
    setMemo,
    favorites,
    setFavorites,
    pathMoved,
    showDirs,
  } = useExplorer();
  const [listing, setListing] = useState<Listing>({ path: '', entries: null, error: null, open: new Map() });
  /** The unfolded folders, read again when the folder is refreshed. */
  const openRef = useRef(listing.open);
  openRef.current = listing.open;
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  // Cursor and range anchor are kept by path, so they stay on their item when the list re-sorts.
  const [cursorPath, setCursorPath] = useState<string | null>(null);
  const [anchorPath, setAnchorPath] = useState<string | null>(null);
  const [renaming, setRenaming] = useState<string | null>(null);
  /** Folder sizes worked out in this folder, by path; 'busy' while one is being added up (PRD F-12). */
  const [sizes, setSizes] = useState<ReadonlyMap<string, FolderSize | 'busy'>>(new Map());
  /** Folders left to add up after "calculate all", and whether the stop button was pressed. */
  const [sizing, setSizing] = useState<{ done: number; total: number } | null>(null);
  const stopSizing = useRef(false);
  useEffect(() => {
    setSizes(new Map());
    stopSizing.current = true;
  }, [path]);
  /** The item whose properties window is open (PRD F-18). */
  const [propsFor, setPropsFor] = useState<string | null>(null);
  /** The item whose memo is being edited (PRD F-10). */
  const [memoEditing, setMemoEditing] = useState<string | null>(null);
  const [menu, setMenu] = useState<{ x: number; y: number; items: MenuItem[] } | null>(null);
  const drag = useDragState();
  /** The folder a drag is over in this list, if any. */
  const dropTarget = drag.item && drag.over?.startsWith(`f:${side}:`) ? drag.over.slice(4) : null;
  /** A note in the status bar about the folder `path` (e.g. why it was opened instead of another). */
  const [notice, setNotice] = useState<{ path: string; text: string } | null>(null);
  const pending = useRef<PendingSelect | null>(null);
  /** The folder whose entries are shown, to tell a refresh from opening another folder. */
  const shownPath = useRef<string | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const typeAhead = useRef({ text: '', at: 0 });

  useEffect(() => {
    let live = true;
    const sameFolder = () => shownPath.current !== null && samePath(shownPath.current, path);
    fs.listDir(path).then(
      async (entries) => {
        // A refresh reads the unfolded folders again; one that is gone folds away.
        const unfolded = sameFolder() ? [...openRef.current.keys()] : [];
        const open = unfolded.length ? await readFolders(fs, unfolded) : new Map<string, FsEntry[]>();
        if (!live) return;
        const same = sameFolder();
        shownPath.current = path;
        const want = pending.current;
        pending.current = null;
        const exists = new Set([...entries, ...[...open.values()].flat()].map((e) => key(e.path)));
        const present = (paths: Iterable<string>) => [...paths].filter((p) => exists.has(p.toLowerCase()));
        if (want) {
          const paths = present(want.paths);
          setSelected(new Set(paths));
          setCursorPath(paths[0] ?? null);
          setAnchorPath(paths[0] ?? null);
          if (want.rename && paths.length === 1) setRenaming(paths[0]);
        } else if (same) {
          setSelected((old) => new Set(present(old)));
        } else {
          setSelected(new Set());
          setCursorPath(null);
          setAnchorPath(null);
          scrollRef.current?.scrollTo({ top: 0 });
        }
        setListing({ path, entries, error: null, open });
      },
      async (e) => {
        if (!live) return;
        // A folder that is gone (deleted, moved, USB drive removed) opens its nearest existing
        // parent instead of an error; one that exists but cannot be read shows the error.
        if (!(await fs.isDir(path).catch(() => true))) {
          let missing = path;
          let up = parentPath(path);
          while (up && !(await fs.isDir(up).catch(() => false))) {
            missing = up;
            up = parentPath(up);
          }
          if (!live) return;
          if (up) {
            setNotice({ path: up, text: `'${baseName(missing)}' 폴더가 없어 상위 폴더를 열었습니다.` });
            dispatch({ type: 'replaceCurrent', side, path: up });
            return;
          }
        }
        if (!live) return;
        shownPath.current = path;
        setListing({ path, entries: null, error: errorText(e), open: new Map() });
      },
    );
    return () => {
      live = false;
    };
  }, [fs, path, refreshKey, dispatch, side]);

  const openDirs = [...listing.open.keys()].join('|');
  useEffect(() => showDirs(side, [path, ...(openDirs ? openDirs.split('|') : [])]), [side, path, openDirs, showDirs]);

  // The name filter also looks inside unfolded folders (as in 021).
  const rows = useMemo(
    () => buildRows(listing.entries ?? [], listing.open, filter, settings.showHidden, settings.sort),
    [listing.entries, listing.open, filter, settings.showHidden, settings.sort],
  );
  const view = useMemo(() => rows.map((r) => r.entry), [rows]);
  const indexOf = (p: string | null) => (p ? view.findIndex((e) => e.path === p) : -1);
  const cursor = Math.max(0, indexOf(cursorPath));
  const anchor = Math.max(0, indexOf(anchorPath));

  const virtualizer = useVirtualizer({
    count: view.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => ROW_HEIGHT,
    overscan: 12,
  });

  const selection = () => view.filter((e) => selected.has(e.path));

  function moveCursor(index: number, extend: boolean) {
    if (!view.length) return;
    const i = Math.max(0, Math.min(view.length - 1, index));
    setCursorPath(view[i].path);
    if (extend) {
      const [a, b] = anchor < i ? [anchor, i] : [i, anchor];
      setSelected(new Set(view.slice(a, b + 1).map((e) => e.path)));
    } else {
      setAnchorPath(view[i].path);
      setSelected(new Set([view[i].path]));
    }
    virtualizer.scrollToIndex(i);
  }

  async function attempt(work: () => Promise<unknown>) {
    try {
      await work();
    } catch (e) {
      if (errorText(e) !== CANCELLED) await showError(errorText(e));
    } finally {
      refresh();
    }
  }

  const isOpen = (entry: FsEntry) => entry.isDir && listing.open.has(key(entry.path));

  /** Shows what the folder holds under it, in place (PRD F-20). */
  async function unfold(entry: FsEntry) {
    const at = listing.path;
    try {
      const inside = await fs.listDir(entry.path);
      setListing((l) => (samePath(l.path, at) ? { ...l, open: new Map(l.open).set(key(entry.path), inside) } : l));
    } catch (e) {
      await showError(errorText(e));
    }
  }

  /** Folds the folder and every folder unfolded inside it. */
  function fold(entry: FsEntry) {
    setListing((l) => {
      const open = new Map(l.open);
      for (const p of open.keys()) if (isWithin(p, entry.path)) open.delete(p);
      return { ...l, open };
    });
  }

  /** Ctrl+]: unfolds every folder that shows, one more level each press, like 021. */
  async function unfoldAll() {
    const at = listing.path;
    const folders = view.filter((e) => e.isDir && !listing.open.has(key(e.path))).slice(0, UNFOLD_AT_ONCE);
    if (!folders.length) return;
    const found = await readFolders(
      fs,
      folders.map((e) => e.path),
    );
    setListing((l) => (samePath(l.path, at) ? { ...l, open: new Map([...l.open, ...found]) } : l));
  }

  const foldAll = () => setListing((l) => ({ ...l, open: new Map() }));

  function open(entry: FsEntry) {
    if (entry.isDir) onOpenFolder(entry.path);
    else void attempt(() => fs.open(entry.path));
  }

  /** Enter: one item opens; several open every file and go into the first folder (as in 021). */
  async function openChosen() {
    const items = selected.size > 1 ? selection() : view[cursor] ? [view[cursor]] : [];
    if (items.length <= 1) return items[0] && open(items[0]);
    const files = items.filter((e) => !e.isDir);
    const folder = items.find((e) => e.isDir);
    if (files.length > OPEN_MANY && !(await confirmAction(`파일 ${files.length}개를 모두 열까요?`, '열기'))) return;
    for (const f of files) await attempt(() => fs.open(f.path));
    if (folder) onOpenFolder(folder.path);
  }

  function newFolder(parent = path) {
    void attempt(async () => {
      const taken = samePath(parent, path) ? listing.entries : await fs.listDir(parent);
      const name = freeName('새 폴더', true, taken?.map((e) => e.name) ?? []);
      const created = await fs.createDir(parent, name);
      // A folder made inside another one unfolds it, so the new name can be typed in place (PRD F-21).
      if (!samePath(parent, path)) setListing((l) => ({ ...l, open: new Map(l.open).set(key(parent), []) }));
      pending.current = { paths: [created], rename: true };
    });
  }

  /** 동일 폴더 생성: a new folder next to `entry` with its name (" (2)"), to be renamed (PRD F-21). */
  function sameFolder(entry: FsEntry) {
    const dir = parentPath(entry.path) ?? path;
    void attempt(async () => {
      const siblings = await fs.listDir(dir);
      const created = await fs.createDir(
        dir,
        freeName(
          entry.name,
          true,
          siblings.map((e) => e.name),
        ),
      );
      pending.current = { paths: [created], rename: true };
    });
  }

  /** 폴더 비우기: everything inside goes to the recycle bin, after asking (PRD F-21). */
  async function emptyFolder(entry: FsEntry) {
    let inside: FsEntry[];
    try {
      inside = await fs.listDir(entry.path);
    } catch (e) {
      await showError(errorText(e));
      return;
    }
    if (!inside.length) {
      await showInfo(`'${entry.name}' 폴더는 이미 비어 있습니다.`);
      return;
    }
    const ok = await confirmAction(
      `'${entry.name}' 폴더 안의 ${inside.length}개 항목을 휴지통으로 보낼까요?`,
      '비우기',
    );
    if (ok) await attempt(() => fs.trash(inside.map((e) => e.path)));
  }

  /** Adds up folders one by one for the size column; the status bar shows how far and can stop it (PRD F-12). */
  async function sizeFolders(folders: string[]) {
    const todo = folders.filter((f) => !sizes.has(key(f)));
    if (!todo.length || sizing) return;
    stopSizing.current = false;
    setSizing({ done: 0, total: todo.length });
    for (const [i, folder] of todo.entries()) {
      if (stopSizing.current) break;
      setSizes((m) => new Map(m).set(key(folder), 'busy'));
      try {
        const size = await fs.folderSize(folder);
        setSizes((m) => new Map(m).set(key(folder), size));
      } catch (e) {
        setSizes((m) => {
          const next = new Map(m);
          next.delete(key(folder));
          return next;
        });
        if (errorText(e) === CANCELLED) break;
        if (todo.length === 1) await showError(errorText(e));
      }
      setSizing({ done: i + 1, total: todo.length });
    }
    setSizing(null);
  }

  function stopSizes() {
    stopSizing.current = true;
    void fs.cancelSizes();
  }

  /** Packs the items into a ZIP next to them, then lets the user name it (PRD F-11). */
  async function zipItems(items: FsEntry[]) {
    const first = items[0];
    const name =
      items.length === 1 ? (first.isDir ? first.name : first.name.replace(/\.[^.]+$/, '')) : baseName(path) || '압축';
    const what = items.length === 1 ? `'${first.name}'` : `${items.length}개 항목`;
    const made = await runTransfer(`${what}을(를) 압축하는 중`, (onProgress) =>
      fs.zip(
        items.map((e) => e.path),
        path,
        name,
        onProgress,
      ),
    );
    // No focus back to the list here: the name editor that opens next takes it.
    recordUndo({ kind: 'copy', created: [made] });
    pending.current = { paths: [made], rename: true };
  }

  async function unzipItem(entry: FsEntry, intoFolder: boolean) {
    const made = await runTransfer(`'${entry.name}' 압축을 푸는 중`, (onProgress) =>
      fs.unzip(entry.path, intoFolder, onProgress),
    ).finally(() => setTimeout(() => focusList(side)));
    recordUndo({ kind: 'copy', created: made });
    pending.current = { paths: made, rename: false };
  }

  /** Copies or moves with the progress window; moved folders keep their tabs (PRD F-19, T-4). */
  async function transfer(mode: 'copy' | 'move', paths: string[], dest: string) {
    const what = paths.length === 1 ? `'${baseName(paths[0])}'` : `${paths.length}개 항목`;
    const label = `${what}을(를) ${baseName(dest)}(으)로 ${mode === 'copy' ? '복사' : '이동'}하는 중`;
    const done = await runTransfer(label, (onProgress) =>
      mode === 'copy' ? fs.copy(paths, dest, onProgress) : fs.move(paths, dest, onProgress),
    ).finally(() => setTimeout(() => focusList(side)));
    paths.forEach((from, i) => done[i] && pathMoved(from, done[i], mode === 'copy'));
    recordUndo(
      mode === 'move'
        ? { kind: 'move', moves: paths.map((from, i) => ({ from, to: done[i] ?? from })) }
        : { kind: 'copy', created: done },
    );
    if (mode === 'move') {
      paths.forEach((from, i) => {
        if (done[i] && !samePath(from, done[i])) dispatch({ type: 'renamePath', from, to: done[i] });
      });
    }
    if (samePath(dest, path)) pending.current = { paths: done, rename: false };
  }

  function paste(dest = path) {
    if (!clipboard) return;
    const { mode, paths } = clipboard;
    void attempt(async () => {
      await transfer(mode === 'copy' ? 'copy' : 'move', paths, dest);
      if (mode === 'cut') setClipboard(null);
    });
  }

  async function trash(items: FsEntry[]) {
    if (!items.length) return;
    const what = items.length === 1 ? `'${items[0].name}'을(를)` : `${items.length}개 항목을`;
    if (!(await confirmAction(`${what} 휴지통으로 보낼까요?`, '삭제'))) return;
    await attempt(() => fs.trash(items.map((e) => e.path)));
  }

  /** F3: edits the memo of the item at the cursor. */
  function startMemo() {
    const entry = view[cursor];
    if (entry && selected.has(entry.path)) setMemoEditing(entry.path);
  }

  function commitMemo(entry: FsEntry, text: string | null, byKey: boolean) {
    if (byKey) focusList(side);
    setMemoEditing(null);
    if (text !== null) setMemo(entry.path, text);
  }

  const isFavorite = (p: string) => favorites.some((f) => samePath(f, p));
  const favoriteItem = (p: string, label: string): MenuItem =>
    isFavorite(p)
      ? { label: '즐겨찾기에서 빼기', onClick: () => setFavorites((f) => removeFavorite(f, p)) }
      : { label, onClick: () => setFavorites((f) => addFavorite(f, p)) };

  function startRename() {
    const entry = view[cursor];
    if (entry && selected.has(entry.path)) setRenaming(entry.path);
  }

  /** Ends a rename; `byKey` (Enter, Escape) gives the keys back to the list at once, so a key
   *  pressed right after is not lost. A click elsewhere keeps the focus where it went. */
  function commitRename(entry: FsEntry, name: string, byKey: boolean) {
    if (byKey) focusList(side);
    setRenaming(null);
    if (!name || name === entry.name) return;
    void attempt(async () => {
      const renamed = await fs.rename(entry.path, name);
      recordUndo({ kind: 'rename', path: renamed, oldName: entry.name, isDir: entry.isDir });
      pathMoved(entry.path, renamed);
      pending.current = { paths: [renamed], rename: false };
      // Tabs that show the folder, or a folder inside it, follow the new name; so does an unfolded one.
      if (entry.isDir) {
        dispatch({ type: 'renamePath', from: entry.path, to: renamed });
        if (listing.open.has(key(entry.path))) {
          const inside = await fs.listDir(renamed).catch(() => null);
          setListing((l) => {
            const open = new Map(l.open);
            for (const p of open.keys()) if (isWithin(p, entry.path)) open.delete(p);
            if (inside) open.set(key(renamed), inside);
            return { ...l, open };
          });
        }
      }
    });
  }

  const copyText = (text: string) => void navigator.clipboard?.writeText(text);
  /** Ctrl+Shift+C: the chosen items' paths, one per line; with nothing chosen, the folder's own path. */
  const copyPaths = (items: FsEntry[]) => copyText(items.length ? items.map((e) => e.path).join('\r\n') : path);

  const mark = (mode: 'copy' | 'cut', items: FsEntry[]) => {
    if (items.length) setClipboard({ mode, paths: items.map((e) => e.path) });
  };

  useEffect(() =>
    onListCommand(side, (command) => {
      if (command === 'newFolder') newFolder();
      else if (command === 'paste') paste();
      else if (command === 'rename') startRename();
      else if (command === 'delete') void trash(selection());
      else if (command === 'selectAll') setSelected(new Set(view.map((e) => e.path)));
      else if (command === 'foldAll') foldAll();
      else if (command === 'unfoldAll') void unfoldAll();
      else if (command === 'sizeAll') void sizeFolders(view.filter((e) => e.isDir).map((e) => e.path));
    }),
  );

  function onKeyDown(e: KeyboardEvent) {
    if (renaming || memoEditing || busy) return;
    const ctrl = e.ctrlKey || e.metaKey;
    const key = e.key;
    const page = Math.max(1, Math.floor((scrollRef.current?.clientHeight ?? 240) / ROW_HEIGHT) - 1);
    const handled = () => e.preventDefault();
    if (key === 'ArrowDown') moveCursor(cursor + 1, e.shiftKey);
    else if (key === 'ArrowUp') moveCursor(cursor - 1, e.shiftKey);
    else if (key === 'PageDown') moveCursor(cursor + page, e.shiftKey);
    else if (key === 'PageUp') moveCursor(cursor - page, e.shiftKey);
    else if (key === 'Home') moveCursor(0, e.shiftKey);
    else if (key === 'End') moveCursor(view.length - 1, e.shiftKey);
    else if (key === 'Enter' && e.altKey)
      setPropsFor(view[cursor] && selected.has(view[cursor].path) ? view[cursor].path : path);
    else if (key === 'Enter' && view[cursor]) void openChosen();
    else if (key === 'ArrowRight' && !e.altKey && view[cursor]) {
      // Unfolds a folder; on an unfolded one, goes to what it holds.
      const entry = view[cursor];
      if (entry.isDir && !isOpen(entry)) void unfold(entry);
      else if (rows[cursor + 1]?.depth > rows[cursor].depth) moveCursor(cursor + 1, false);
    } else if (key === 'ArrowLeft' && !e.altKey && view[cursor]) {
      // Folds an unfolded folder; otherwise goes to the folder the item is in.
      const entry = view[cursor];
      if (isOpen(entry)) fold(entry);
      else if (rows[cursor].depth > 0) {
        let i = cursor - 1;
        while (i > 0 && rows[i].depth >= rows[cursor].depth) i--;
        moveCursor(i, false);
      }
    } else if (ctrl && (e.code === 'BracketLeft' || key === '[')) foldAll();
    else if (ctrl && (e.code === 'BracketRight' || key === ']')) void unfoldAll();
    else if (key === 'F2') startRename();
    else if (key === 'F3') startMemo();
    else if (key === 'Delete') void trash(selection());
    else if (ctrl && e.shiftKey && key.toLowerCase() === 'n') newFolder();
    else if (ctrl && e.shiftKey && key.toLowerCase() === 'c') copyPaths(selection());
    else if (ctrl && key.toLowerCase() === 'a') setSelected(new Set(view.map((x) => x.path)));
    else if (ctrl && key.toLowerCase() === 'c') mark('copy', selection());
    else if (ctrl && key.toLowerCase() === 'x') mark('cut', selection());
    else if (ctrl && key.toLowerCase() === 'v') paste();
    else if (key === 'Tab' && !ctrl && shownSides(workspace.layout).length > 1) {
      const other = nextShown(side, workspace.layout);
      dispatch({ type: 'focus', side: other });
      focusList(other);
    } else if (key === 'Escape') setSelected(new Set());
    else if (key.length === 1 && !ctrl && !e.altKey && key !== ' ') {
      // Typing a name jumps to the first item that starts with it.
      const now = Date.now();
      const t = typeAhead.current;
      t.text = now - t.at < 800 ? t.text + key.toLowerCase() : key.toLowerCase();
      t.at = now;
      const index = view.findIndex((x) => x.name.toLowerCase().startsWith(t.text));
      if (index >= 0) moveCursor(index, false);
      return;
    } else return;
    handled();
  }

  function onRowClick(e: MouseEvent, index: number) {
    const entry = view[index];
    setCursorPath(entry.path);
    if (e.shiftKey) {
      const [a, b] = anchor < index ? [anchor, index] : [index, anchor];
      setSelected(new Set(view.slice(a, b + 1).map((x) => x.path)));
      return;
    }
    setAnchorPath(entry.path);
    if (e.ctrlKey || e.metaKey) {
      const next = new Set(selected);
      if (next.has(entry.path)) next.delete(entry.path);
      else next.add(entry.path);
      setSelected(next);
    } else setSelected(new Set([entry.path]));
  }

  function onRowMenu(e: MouseEvent, index: number) {
    e.preventDefault();
    e.stopPropagation();
    const entry = view[index];
    let items = selection();
    if (!selected.has(entry.path)) {
      setSelected(new Set([entry.path]));
      setCursorPath(entry.path);
      setAnchorPath(entry.path);
      items = [entry];
    }
    const one = items.length === 1 ? items[0] : null;
    setMenu({
      x: e.clientX,
      y: e.clientY,
      items: [
        { label: '열기', shortcut: 'Enter', disabled: !one, onClick: () => one && open(one) },
        ...(one && !one.isDir
          ? [{ label: '연결 프로그램...', onClick: () => void attempt(() => fs.openWith(one.path)) }]
          : []),
        ...(one?.isDir
          ? [
              { label: '새 탭에서 열기', onClick: () => onOpenInNewTab(one.path) },
              { label: '반대쪽 패널에서 열기', onClick: () => onOpenInOtherPanel(one.path) },
            ]
          : []),
        'separator',
        { label: '잘라내기', shortcut: 'Ctrl+X', onClick: () => mark('cut', items) },
        { label: '복사', shortcut: 'Ctrl+C', onClick: () => mark('copy', items) },
        {
          label: one?.isDir ? '이 폴더에 붙여넣기' : '붙여넣기',
          shortcut: one?.isDir ? undefined : 'Ctrl+V',
          disabled: !clipboard,
          onClick: () => paste(one?.isDir ? one.path : path),
        },
        'separator',
        { label: '이름 바꾸기', shortcut: 'F2', disabled: !one, onClick: () => one && setRenaming(one.path) },
        { label: '메모 편집', shortcut: 'F3', disabled: !one, onClick: () => one && setMemoEditing(one.path) },
        { label: '휴지통으로 삭제', shortcut: 'Delete', onClick: () => void trash(items) },
        ...(one?.isDir
          ? ([
              'separator',
              { label: '하위 새 폴더 만들기', onClick: () => newFolder(one.path) },
              { label: '동일 폴더 만들기', onClick: () => sameFolder(one) },
              { label: '폴더 비우기', onClick: () => void emptyFolder(one) },
              { label: '폴더 크기 계산', onClick: () => void sizeFolders([one.path]) },
              favoriteItem(one.path, '즐겨찾기에 추가'),
            ] as MenuItem[])
          : []),
        'separator',
        { label: 'ZIP으로 압축', onClick: () => void attempt(() => zipItems(items)) },
        ...(one && !one.isDir && /\.zip$/i.test(one.name)
          ? [
              { label: '여기에 압축 풀기', onClick: () => void attempt(() => unzipItem(one, false)) },
              {
                label: `'${one.name.replace(/\.zip$/i, '')}' 폴더에 압축 풀기`,
                onClick: () => void attempt(() => unzipItem(one, true)),
              },
            ]
          : []),
        'separator',
        { label: '전체 경로 복사', shortcut: 'Ctrl+Shift+C', onClick: () => copyPaths(items) },
        {
          label: 'Windows 탐색기에서 보기',
          disabled: !one,
          onClick: () => one && void attempt(() => fs.reveal(one.path)),
        },
        'separator',
        { label: '속성', shortcut: 'Alt+Enter', disabled: !one, onClick: () => one && setPropsFor(one.path) },
      ],
    });
  }

  function onBackgroundMenu(e: MouseEvent) {
    e.preventDefault();
    setSelected(new Set());
    setMenu({
      x: e.clientX,
      y: e.clientY,
      items: [
        { label: '새 폴더', shortcut: 'Ctrl+Shift+N', onClick: () => newFolder() },
        { label: '붙여넣기', shortcut: 'Ctrl+V', disabled: !clipboard, onClick: () => paste() },
        'separator',
        { label: '새로 고침', shortcut: 'F5', onClick: refresh },
        { label: '이 폴더 경로 복사', shortcut: 'Ctrl+Shift+C', onClick: () => copyText(path) },
        favoriteItem(path, '이 폴더를 즐겨찾기에 추가'),
        {
          label: '폴더 크기 모두 계산',
          onClick: () => void sizeFolders(view.filter((e) => e.isDir).map((e) => e.path)),
        },
        { label: 'Windows 탐색기에서 열기', onClick: () => void attempt(() => fs.open(path)) },
        'separator',
        { label: '이 폴더 속성', shortcut: 'Alt+Enter', onClick: () => setPropsFor(path) },
      ],
    });
  }

  /** What a drag that starts on the item carries: the selection if the item is in it. */
  function dragItems(entry: FsEntry) {
    const items = selected.has(entry.path) ? selection() : [entry];
    return { kind: 'files' as const, paths: items.map((x) => x.path) };
  }

  /** Files dropped on a folder row go in that folder; elsewhere in the list, in this folder (PRD F-5, F-17). */
  function dropFiles(dest: string, dropped: string[], mode: DropMode) {
    const paths = dropped.filter((p) => !isWithin(dest, p));
    const fromHere = paths.every((p) => samePath(parentPath(p) ?? '', dest));
    if (!paths.length || (fromHere && mode !== 'copy')) return;
    void attempt(() => transfer(mode === 'move' ? 'move' : 'copy', paths, dest));
  }

  useEffect(() => onFilesDropped(side, dropFiles));

  const headerRef = useRef<HTMLDivElement>(null);
  const cellText: Record<ColumnKey, (e: FsEntry) => string> = {
    name: (e) => e.name,
    size: formatSize,
    type: typeLabel,
    modified: (e) => formatDate(e.modified),
    memo: (e) => getMemo(memos, e.path),
  };

  /** Width that shows the column's widest value among all rows of the list (PRD F-13). */
  function fitWidth(col: ColumnKey) {
    const el = scrollRef.current;
    const font = el ? getComputedStyle(el).font : '13px sans-serif';
    let width = textWidth([COLUMN_LABELS[col]], font) + CELL_CHROME + SORT_MARK;
    if (col === 'name') {
      const deepest = rows.reduce((d, r) => Math.max(d, r.depth), 0);
      for (let depth = 0; depth <= deepest; depth++) {
        const names = rows.filter((r) => r.depth === depth).map((r) => r.entry.name);
        width = Math.max(width, textWidth(names, font) + NAME_CHROME + depth * 16);
      }
    } else width = Math.max(width, textWidth(view.map(cellText[col]), font) + CELL_CHROME);
    return Math.ceil(width);
  }

  const columns = settings.columns;

  const cutPaths = useMemo(
    () => new Set(clipboard?.mode === 'cut' ? clipboard.paths.map((p) => p.toLowerCase()) : []),
    [clipboard],
  );
  const chosen = selection();
  const folderBytes = (e: FsEntry) => {
    const s = sizes.get(key(e.path));
    return s && s !== 'busy' ? s.bytes : 0;
  };
  const chosenBytes = chosen.reduce((sum, e) => sum + (e.isDir ? folderBytes(e) : e.size), 0);
  const loading = !samePath(listing.path, path);

  return (
    <div
      className="file-list-wrap"
      style={{ '--cols': gridColumns(columns), '--cols-width': `${totalWidth(columns)}px` } as CSSProperties}
    >
      <ColumnHeader
        layout={columns}
        sort={settings.sort}
        onSort={(sort) => updateSettings({ sort })}
        onLayout={(layout) => updateSettings({ columns: layout })}
        fitWidth={fitWidth}
        headerRef={headerRef}
      />
      <div
        ref={scrollRef}
        className={`file-list${dropTarget === path ? ' drop-here' : ''}`}
        data-drop-folder={path}
        data-side={side}
        tabIndex={0}
        role="grid"
        aria-label={`${baseName(path)} 파일 목록`}
        onKeyDown={onKeyDown}
        onFocus={() => !focused && dispatch({ type: 'focus', side })}
        onMouseDown={(e) => {
          if (e.target === e.currentTarget) setSelected(new Set());
        }}
        onContextMenu={onBackgroundMenu}
        onDoubleClick={(e) => {
          if (e.target === e.currentTarget && (e.ctrlKey || e.metaKey)) void attempt(() => fs.open(path));
        }}
        onScroll={(e) => {
          if (headerRef.current) headerRef.current.scrollLeft = e.currentTarget.scrollLeft;
        }}
      >
        {listing.error && !loading && <div className="list-message error">{listing.error}</div>}
        {listing.entries && !loading && view.length === 0 && (
          <div className="list-message">{filter ? '이름이 맞는 항목이 없습니다.' : '빈 폴더입니다.'}</div>
        )}
        <div style={{ height: virtualizer.getTotalSize(), position: 'relative', minWidth: 'var(--cols-width)' }}>
          {virtualizer.getVirtualItems().map((row) => {
            const { entry, depth } = rows[row.index];
            const isSelected = selected.has(entry.path);
            const classes = ['file-row'];
            if (isSelected) classes.push('selected');
            if (row.index === cursor && focused) classes.push('cursor');
            if (entry.hidden) classes.push('hidden-item');
            if (cutPaths.has(entry.path.toLowerCase())) classes.push('cut');
            if (dropTarget === entry.path) classes.push('drop-here');
            return (
              <div
                key={entry.path}
                className={classes.join(' ')}
                role="row"
                aria-selected={isSelected}
                data-drop-folder={entry.isDir ? entry.path : undefined}
                style={{ transform: `translateY(${row.start}px)`, height: ROW_HEIGHT }}
                // A press on a selected item keeps the selection so several items can be dragged;
                // a plain click (no drag) then selects that item alone.
                onMouseDown={(e) => {
                  if (e.button !== 0 || renaming === entry.path) return;
                  if (!isSelected || e.shiftKey || e.ctrlKey || e.metaKey) onRowClick(e, row.index);
                  if (!e.shiftKey && !e.ctrlKey && !e.metaKey) beginDrag(e, () => dragItems(entry));
                }}
                onClick={(e) => {
                  if (isSelected && !e.shiftKey && !e.ctrlKey && !e.metaKey) onRowClick(e, row.index);
                }}
                // Ctrl+double-click shows the item in Windows Explorer instead (as in 021).
                onDoubleClick={(e) => {
                  if (e.ctrlKey || e.metaKey) void attempt(() => fs.reveal(entry.path));
                  else open(entry);
                }}
                onContextMenu={(e) => onRowMenu(e, row.index)}
              >
                {columns.order.map((col) =>
                  col === 'name' ? (
                    <span key="name" className="col-name" title={entry.name} style={{ paddingLeft: 2 + depth * 16 }}>
                      {entry.isDir ? (
                        <span
                          className={`twisty${isOpen(entry) ? ' open' : ''}`}
                          role="button"
                          aria-label={isOpen(entry) ? '접기' : '펼치기'}
                          aria-expanded={isOpen(entry)}
                          onMouseDown={(e) => {
                            e.stopPropagation();
                            if (e.button !== 0) return;
                            e.preventDefault();
                            onRowClick(e, row.index);
                            if (isOpen(entry)) fold(entry);
                            else void unfold(entry);
                          }}
                          onClick={(e) => e.stopPropagation()}
                          onDoubleClick={(e) => e.stopPropagation()}
                        />
                      ) : (
                        <span className="twisty" />
                      )}
                      <FileIcon
                        path={entry.path}
                        isDir={entry.isDir}
                        fallback={
                          <span
                            className={`file-icon ${entry.isDir ? 'folder' : 'file'}`}
                            data-ext={extensionOf(entry)}
                          />
                        }
                      />
                      {renaming === entry.path ? (
                        <RenameInput entry={entry} onDone={(name, byKey) => commitRename(entry, name, byKey)} />
                      ) : (
                        <span className="file-name">{entry.name}</span>
                      )}
                    </span>
                  ) : col === 'size' && entry.isDir ? (
                    <span key={col} className="col-size">
                      <FolderSizeCell
                        size={sizes.get(key(entry.path))}
                        onCount={() => void sizeFolders([entry.path])}
                      />
                    </span>
                  ) : col === 'memo' ? (
                    <span
                      key={col}
                      className="col-memo"
                      title={cellText.memo(entry) || undefined}
                      // Double-click on the memo edits it instead of opening the item (as in 021).
                      onDoubleClick={(e) => {
                        e.stopPropagation();
                        setMemoEditing(entry.path);
                      }}
                    >
                      {memoEditing === entry.path ? (
                        <MemoInput
                          value={cellText.memo(entry)}
                          onDone={(text, byKey) => commitMemo(entry, text, byKey)}
                        />
                      ) : (
                        cellText.memo(entry)
                      )}
                    </span>
                  ) : (
                    <span key={col} className={`col-${col}`}>
                      {cellText[col](entry)}
                    </span>
                  ),
                )}
              </div>
            );
          })}
        </div>
      </div>
      <div className="panel-status">
        {listing.entries ? `항목 ${rows.filter((r) => r.depth === 0).length}개` : loading ? '읽는 중…' : ''}
        {notice && samePath(notice.path, path) && ` · ${notice.text}`}
        {chosen.length > 0 && ` · ${chosen.length}개 선택${chosenBytes ? ` (${formatBytes(chosenBytes)})` : ''}`}
        {sizing && (
          <>
            {` · 폴더 크기 계산 중 ${sizing.done}/${sizing.total} `}
            <button className="status-stop" aria-label="폴더 크기 계산 중지" title="중지" onClick={stopSizes}>
              ■
            </button>
          </>
        )}
      </div>
      {menu && <ContextMenu {...menu} onClose={() => setMenu(null)} />}
      {propsFor && (
        <PropertiesDialog
          path={propsFor}
          onClose={() => {
            setPropsFor(null);
            focusList(side);
          }}
        />
      )}
    </div>
  );
}

/** Inline name editor (F2): the name without its extension starts selected, like Windows. */
function RenameInput({ entry, onDone }: { entry: FsEntry; onDone: (name: string, byKey: boolean) => void }) {
  const ref = useRef<HTMLInputElement>(null);
  const done = useRef(false);
  useEffect(() => {
    const input = ref.current;
    if (!input) return;
    input.focus();
    const dot = entry.isDir ? -1 : entry.name.lastIndexOf('.');
    input.setSelectionRange(0, dot > 0 ? dot : entry.name.length);
  }, [entry]);
  const finish = (name: string, byKey: boolean) => {
    if (done.current) return;
    done.current = true;
    onDone(name, byKey);
  };
  return (
    <input
      ref={ref}
      className="rename-input"
      defaultValue={entry.name}
      aria-label="새 이름"
      onMouseDown={(e) => e.stopPropagation()}
      onDoubleClick={(e) => e.stopPropagation()}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === 'Enter') finish(e.currentTarget.value.trim(), true);
        if (e.key === 'Escape') finish(entry.name, true);
      }}
      onBlur={(e) => finish(e.currentTarget.value.trim(), false)}
    />
  );
}

/** Inline memo editor (F3): Enter keeps the text, Escape leaves the memo as it was. */
function MemoInput({ value, onDone }: { value: string; onDone: (text: string | null, byKey: boolean) => void }) {
  const done = useRef(false);
  const finish = (text: string | null, byKey: boolean) => {
    if (done.current) return;
    done.current = true;
    onDone(text, byKey);
  };
  return (
    <input
      className="rename-input memo-input"
      defaultValue={value}
      aria-label="메모"
      autoFocus
      onFocus={(e) => e.currentTarget.select()}
      onMouseDown={(e) => e.stopPropagation()}
      onDoubleClick={(e) => e.stopPropagation()}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === 'Enter') finish(e.currentTarget.value, true);
        if (e.key === 'Escape') finish(null, true);
      }}
      onBlur={(e) => finish(e.currentTarget.value, false)}
    />
  );
}

/** A folder's size cell: a button until it is added up, then the total (PRD F-12). */
function FolderSizeCell({ size, onCount }: { size: FolderSize | 'busy' | undefined; onCount: () => void }) {
  if (size === 'busy') return <span className="size-busy">계산 중…</span>;
  if (size) {
    const note = `파일 ${size.files.toLocaleString()}개, 폴더 ${(size.folders - 1).toLocaleString()}개${size.errors ? `, 읽지 못한 항목 ${size.errors}개` : ''}`;
    return <span title={note}>{formatBytes(size.bytes)}</span>;
  }
  return (
    <button
      className="size-count"
      title="폴더 크기 계산"
      aria-label="폴더 크기 계산"
      onMouseDown={(e) => e.stopPropagation()}
      onDoubleClick={(e) => e.stopPropagation()}
      onClick={(e) => {
        e.stopPropagation();
        onCount();
      }}
    >
      계산
    </button>
  );
}
