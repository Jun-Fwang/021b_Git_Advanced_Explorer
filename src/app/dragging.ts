import { useSyncExternalStore } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { getCurrentWebview } from '@tauri-apps/api/webview';
import { isDesktop } from '../core/fs';
import { STASH_PLACES, type StashPlace } from '../core/stash';
import type { Side } from '../core/workspace';

/**
 * Dragging with the mouse (PRD F-5, T-3, F-17). The desktop app turns on Windows'
 * own file drops (`dragDropEnabled`) so files can come in from Windows Explorer; with
 * that on, WebView2 no longer runs HTML drag and drop, so drags inside the window are
 * done here with mouse events. A file drag that leaves the window becomes a Windows
 * drag (Rust `start_drag`), which Explorer and other programs accept as a copy.
 *
 * Drop targets are marked in the page: `data-drop-folder="<path>"` inside a
 * `.file-list[data-side]`, `data-drop-tab="<index>"` inside a `.tab-bar[data-side]`, and
 * `data-drop-place="stash|stash2|favorites"` on a sidebar section, which takes a dragged tab; a
 * stored tab can go to the other stash box (PRD S-4).
 */

/** A sidebar section a tab can be dropped on: put away in a stash box, or added as a favorite. */
export type Place = StashPlace | 'favorites';
const PLACES: readonly string[] = [...STASH_PLACES, 'favorites'];

export type DragItem =
  | { kind: 'files'; paths: string[] }
  | { kind: 'tab'; side: Side; index: number }
  | { kind: 'stash'; box: number; index: number; label: string };

export interface DragState {
  item: DragItem | { kind: 'outside' } | null;
  /** The target under the mouse: `f:<side>:<path>`, `t:<side>:<index>` or `p:<place>`. */
  over: string | null;
  x: number;
  y: number;
  copy: boolean;
}

/** `outside`: dropped from another program (or from this one, through Windows); it is copied. */
export type DropMode = 'move' | 'copy' | 'outside';
type FilesDrop = (dest: string, paths: string[], mode: DropMode) => void;
type TabDrop = (from: Side, index: number, to: Side, toIndex: number) => void;
/** A tab, or a stored tab, dropped on a sidebar section. */
type PlaceDrop = (place: Place, item: Extract<DragItem, { kind: 'tab' | 'stash' }>) => void;
type StashDrop = (box: number, stashIndex: number, to: Side, toIndex: number) => void;

/** Moving less than this from the press is still a click. */
const THRESHOLD = 5;

let state: DragState = { item: null, over: null, x: 0, y: 0, copy: false };
const listeners = new Set<() => void>();
const filesDrop = new Map<Side, FilesDrop>();
let tabDrop: TabDrop | null = null;
let placeDrop: PlaceDrop | null = null;
let stashDrop: StashDrop | null = null;

function set(next: Partial<DragState>) {
  state = { ...state, ...next };
  listeners.forEach((l) => l());
}

export function useDragState(): DragState {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => state,
  );
}

/** The file list of a panel takes the files dropped on it. */
export function onFilesDropped(side: Side, handler: FilesDrop): () => void {
  filesDrop.set(side, handler);
  return () => {
    if (filesDrop.get(side) === handler) filesDrop.delete(side);
  };
}

export function onTabDropped(handler: TabDrop): () => void {
  tabDrop = handler;
  return () => {
    if (tabDrop === handler) tabDrop = null;
  };
}

/** A tab dropped on a sidebar section (PRD S-4). */
export function onPlaceDropped(handler: PlaceDrop): () => void {
  placeDrop = handler;
  return () => {
    if (placeDrop === handler) placeDrop = null;
  };
}

/** A stored tab dropped on a tab bar (PRD S-4). */
export function onStashDropped(handler: StashDrop): () => void {
  stashDrop = handler;
  return () => {
    if (stashDrop === handler) stashDrop = null;
  };
}

type Target =
  | { kind: 'folder'; side: Side; path: string }
  | { kind: 'tab'; side: Side; index: number }
  | { kind: 'place'; place: Place };

function targetAt(x: number, y: number, item: DragState['item']): Target | null {
  const el = document.elementFromPoint(x, y);
  if (!(el instanceof Element) || !item) return null;
  if (item.kind === 'tab' || item.kind === 'stash') {
    const place = el.closest<HTMLElement>('[data-drop-place]')?.dataset.dropPlace;
    // A stored tab only moves to the other stash box.
    const takes = item.kind === 'tab' ? PLACES : STASH_PLACES.filter((_, box) => box !== item.box);
    if (place && takes.includes(place)) return { kind: 'place', place: place as Place };
  }
  if (item.kind === 'tab' || item.kind === 'stash') {
    const tab = el.closest<HTMLElement>('[data-drop-tab]');
    const bar = tab?.closest<HTMLElement>('.tab-bar[data-side]');
    return tab && bar
      ? { kind: 'tab', side: Number(bar.dataset.side) as Side, index: Number(tab.dataset.dropTab) }
      : null;
  }
  const folder = el.closest<HTMLElement>('[data-drop-folder]');
  const list = folder?.closest<HTMLElement>('.file-list[data-side]');
  return folder && list
    ? { kind: 'folder', side: Number(list.dataset.side) as Side, path: folder.dataset.dropFolder ?? '' }
    : null;
}

const keyOf = (t: Target | null) =>
  !t
    ? null
    : t.kind === 'folder'
      ? `f:${t.side}:${t.path}`
      : t.kind === 'tab'
        ? `t:${t.side}:${t.index}`
        : `p:${t.place}`;

/** Swallows the click that follows the mouse-up of a drag, so it does not select the item under it. */
function swallowNextClick() {
  const stop = (e: Event) => {
    e.stopPropagation();
    e.preventDefault();
  };
  window.addEventListener('click', stop, { capture: true, once: true });
  setTimeout(() => window.removeEventListener('click', stop, { capture: true }), 0);
}

/**
 * Call from a left mouse press on a draggable thing. Nothing happens until the mouse
 * moves a few pixels with the button down; `item` is asked for then (the selection may
 * change on the press itself).
 */
export function beginDrag(press: { clientX: number; clientY: number; button: number }, item: () => DragItem | null) {
  if (press.button !== 0 || state.item) return;
  const { clientX: x0, clientY: y0 } = press;
  let dragged: DragItem | null = null;

  const end = () => {
    window.removeEventListener('mousemove', move, true);
    window.removeEventListener('mouseup', up, true);
    window.removeEventListener('keydown', key, true);
    document.body.classList.remove('dragging');
    set({ item: null, over: null });
  };
  const move = (e: MouseEvent) => {
    if (!dragged) {
      if (Math.hypot(e.clientX - x0, e.clientY - y0) < THRESHOLD) return;
      dragged = item();
      if (!dragged) return end();
      document.body.classList.add('dragging');
    }
    const outside = e.clientX < 0 || e.clientY < 0 || e.clientX >= innerWidth || e.clientY >= innerHeight;
    if (outside && dragged.kind === 'files' && isDesktop) {
      // Leaving the window: Windows takes the drag from here (Explorer, desktop, mail…).
      const paths = dragged.paths;
      end();
      void invoke('start_drag', { paths }).catch(() => {});
      return;
    }
    set({
      item: dragged,
      over: keyOf(targetAt(e.clientX, e.clientY, dragged)),
      x: e.clientX,
      y: e.clientY,
      copy: e.ctrlKey,
    });
  };
  const up = (e: MouseEvent) => {
    const done = dragged;
    const target = done ? targetAt(e.clientX, e.clientY, done) : null;
    end();
    if (!done) return;
    swallowNextClick();
    if (done.kind === 'files' && target?.kind === 'folder') {
      filesDrop.get(target.side)?.(target.path, done.paths, e.ctrlKey ? 'copy' : 'move');
    } else if (done.kind === 'tab' && target?.kind === 'tab') {
      tabDrop?.(done.side, done.index, target.side, target.index);
    } else if ((done.kind === 'tab' || done.kind === 'stash') && target?.kind === 'place') {
      placeDrop?.(target.place, done);
    } else if (done.kind === 'stash' && target?.kind === 'tab') {
      stashDrop?.(done.box, done.index, target.side, target.index);
    }
  };
  const key = (e: KeyboardEvent) => {
    if (e.key === 'Escape' && dragged) {
      e.preventDefault();
      e.stopPropagation();
      end();
    } else if (e.key === 'Control' && dragged) set({ copy: true });
  };
  window.addEventListener('mousemove', move, true);
  window.addEventListener('mouseup', up, true);
  window.addEventListener('keydown', key, true);
}

/**
 * Desktop app: files dragged in from Windows Explorer or another program (F-17).
 * They are copied into the folder they are dropped on (the files stay where they came
 * from). Returns the function that stops listening.
 */
export async function listenForOutsideDrops(): Promise<() => void> {
  if (!isDesktop) return () => {};
  // Positions come in physical pixels; the page works in CSS pixels (zoom included).
  const at = (p: { x: number; y: number }) => ({ x: p.x / devicePixelRatio, y: p.y / devicePixelRatio });
  const outside = { kind: 'outside' } as const;
  return getCurrentWebview().onDragDropEvent(({ payload }) => {
    if (payload.type === 'leave') return set({ item: null, over: null });
    const { x, y } = at(payload.position);
    const target = targetAt(x, y, { kind: 'files', paths: [] });
    if (payload.type === 'drop') {
      set({ item: null, over: null });
      if (target?.kind === 'folder' && payload.paths.length) {
        filesDrop.get(target.side)?.(target.path, payload.paths, 'outside');
      }
      return;
    }
    set({ item: outside, over: keyOf(target), x, y, copy: true });
  });
}
