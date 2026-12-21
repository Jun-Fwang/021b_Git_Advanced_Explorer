import { createContext, useContext, type Dispatch } from 'react';
import type { FileSystem, TransferProgress } from '../core/fs';
import type { Favorites } from '../core/favorites';
import type { Stash } from '../core/stash';
import type { Memos } from '../core/memos';
import type { UndoStep } from '../core/undo';
import type { Action, Side, Workspace } from '../core/workspace';
import type { Settings } from './settings';

/** Files marked with Ctrl+C / Ctrl+X, pasted with Ctrl+V into any panel (PRD F-4). */
export interface Clipboard {
  mode: 'copy' | 'cut';
  paths: string[];
}

export interface Explorer {
  fs: FileSystem;
  workspace: Workspace;
  dispatch: Dispatch<Action>;
  settings: Settings;
  updateSettings: (change: Partial<Settings>) => void;
  clipboard: Clipboard | null;
  setClipboard: (clipboard: Clipboard | null) => void;
  /** Changes whenever folder listings must be read again (after a file operation, F5, window focus). */
  refreshKey: number;
  refresh: () => void;
  /** A copy or move is running: the progress window is up and other file work waits. */
  busy: boolean;
  /** Runs a copy or move with the progress window (shown when it takes more than a moment). */
  runTransfer: <T>(label: string, work: (onProgress: (p: TransferProgress) => void) => Promise<T>) => Promise<T>;
  /** Remembers file work for Ctrl+Z (PRD F-9). */
  recordUndo: (step: UndoStep) => void;
  /** What Ctrl+Z would take back now, if anything. */
  nextUndo: UndoStep | null;
  undo: () => void;
  /** Notes on files and folders (PRD F-10). */
  memos: Memos;
  setMemo: (path: string, text: string) => void;
  /** The user's favorite folders (PRD S-2). */
  favorites: Favorites;
  setFavorites: (change: (list: Favorites) => Favorites) => void;
  /** The sidebar's stash boxes (`STASH_PLACES` order), each newest first (PRD S-4). */
  stashes: readonly Stash[];
  setStash: (box: number, change: (list: Stash) => Stash) => void;
  /** An item went from `from` to `to` (renamed, moved, or copied): its notes, favorites and stored tabs follow. */
  pathMoved: (from: string, to: string, copy?: boolean) => void;
  /** The folders a panel's list shows (its folder and the unfolded ones), to watch them (PRD F-14). */
  showDirs: (side: Side, dirs: string[]) => void;
}

export const ExplorerContext = createContext<Explorer | null>(null);

export function useExplorer(): Explorer {
  const explorer = useContext(ExplorerContext);
  if (!explorer) throw new Error('ExplorerContext missing');
  return explorer;
}

/** Commands from the menu bar to the file list of a panel (it owns the selection). */
export type ListCommand =
  'newFolder' | 'paste' | 'rename' | 'delete' | 'selectAll' | 'foldAll' | 'unfoldAll' | 'sizeAll';

const COMMAND_EVENT = 'advexp:command';

export function sendListCommand(side: Side, command: ListCommand) {
  window.dispatchEvent(new CustomEvent(COMMAND_EVENT, { detail: { side, command } }));
}

export function onListCommand(side: Side, handler: (command: ListCommand) => void): () => void {
  const listener = (e: Event) => {
    const { detail } = e as CustomEvent<{ side: Side; command: ListCommand }>;
    if (detail.side === side) handler(detail.command);
  };
  window.addEventListener(COMMAND_EVENT, listener);
  return () => window.removeEventListener(COMMAND_EVENT, listener);
}

/** Puts keyboard focus in a panel's file list. */
export function focusList(side: Side) {
  document.querySelector<HTMLElement>(`.file-list[data-side="${side}"]`)?.focus();
}
