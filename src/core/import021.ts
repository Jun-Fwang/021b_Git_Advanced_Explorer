import { normalizePath } from './fs/paths';
import { addFavorite, type Favorites } from './favorites';
import { getMemo, setMemo, type Memos } from './memos';
import type { SavedWorkspace } from './workspace';

/** The raw files of 021's settings folder (`~\.Advance_Explorer`), missing ones left out. */
export interface Legacy021Files {
  favorites?: string;
  tabs?: string;
  memos?: string;
}

/** What 021 had saved, in 021b's shapes (PRD U-4). */
export interface Legacy021 {
  favorites: string[];
  memos: Record<string, string>;
  tabs: SavedWorkspace | null;
}

function json(text: string | undefined): unknown {
  if (!text) return null;
  try {
    return JSON.parse(text.replace(/^\uFEFF/, ''));
  } catch {
    return null;
  }
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/**
 * Reads 021's files: `favorites.json` `{items: [{text, path}]}`, `tabs.json`
 * `{left: {paths, current_index}, right: {…}, active_side}` and `file_memos.json` `{path: text}`.
 * Anything malformed is skipped, never an error.
 */
export function parseLegacy021(files: Legacy021Files): Legacy021 {
  const fav = json(files.favorites);
  const favorites = (isRecord(fav) && Array.isArray(fav.items) ? fav.items : [])
    .map((item) => (isRecord(item) && typeof item.path === 'string' ? item.path.trim() : ''))
    .filter(Boolean)
    .map(normalizePath);

  const memo = json(files.memos);
  const memos: Record<string, string> = {};
  if (isRecord(memo)) {
    for (const [path, text] of Object.entries(memo)) {
      if (path.trim() && typeof text === 'string' && text.trim()) memos[path] = text;
    }
  }

  const tab = json(files.tabs);
  let tabs: SavedWorkspace | null = null;
  if (isRecord(tab)) {
    const side = (key: string) => {
      const info = isRecord(tab[key]) ? tab[key] : {};
      const paths = (Array.isArray(info.paths) ? info.paths : [])
        .filter((p): p is string => typeof p === 'string' && !!p.trim())
        .map(normalizePath);
      const index = typeof info.current_index === 'number' ? info.current_index : 0;
      return { paths, active: Math.min(Math.max(0, Math.trunc(index)), Math.max(0, paths.length - 1)) };
    };
    const left = side('left');
    const right = side('right');
    if (left.paths.length || right.paths.length) {
      tabs = {
        panels: [left, right],
        focused: tab.active_side === 'right' && right.paths.length ? 1 : 0,
        rightShown: right.paths.length > 0,
      };
    }
  }
  return { favorites, memos, tabs };
}

export const isEmptyLegacy = (l: Legacy021) => !l.favorites.length && !Object.keys(l.memos).length && !l.tabs;

/** Adds 021's favorites and memos to 021b's; what 021b already has is kept. */
export function mergeLegacy(
  favorites: Favorites,
  memos: Memos,
  legacy: Legacy021,
): { favorites: Favorites; memos: Memos } {
  let f = favorites;
  for (const path of legacy.favorites) f = addFavorite(f, path);
  let m = memos;
  for (const [path, text] of Object.entries(legacy.memos)) {
    if (!getMemo(m, path)) m = setMemo(m, path, text);
  }
  return { favorites: f, memos: m };
}
