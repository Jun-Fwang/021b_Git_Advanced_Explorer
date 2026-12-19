import { normalizePath, samePath } from './fs/paths';
import { rebasePath } from './workspace';

/** The user's own favorite folders in the sidebar, in their order (PRD S-2). */
export type Favorites = readonly string[];

export function addFavorite(list: Favorites, path: string): Favorites {
  const p = normalizePath(path);
  return list.some((f) => samePath(f, p)) ? list : [...list, p];
}

export function removeFavorite(list: Favorites, path: string): Favorites {
  return list.filter((f) => !samePath(f, path));
}

/** Moves the favorite at `from` so it sits before the one now at `to` (`to` = length puts it last). */
export function moveFavorite(list: Favorites, from: number, to: number): Favorites {
  const item = list[from];
  if (item === undefined) return list;
  const next = list.filter((_, i) => i !== from);
  next.splice(from < to ? to - 1 : to, 0, item);
  return next;
}

/** A folder was renamed or moved: favorites of it, or of a folder inside it, follow (as in 021). */
export function rebaseFavorites(list: Favorites, from: string, to: string): Favorites {
  const next = list.map((f) => rebasePath(f, from, to));
  return next.every((f, i) => f === list[i]) ? list : next;
}

export function parseFavorites(value: unknown): Favorites {
  if (!Array.isArray(value)) return [];
  return value
    .filter((x): x is string => typeof x === 'string' && !!x.trim())
    .reduce<Favorites>((list, p) => addFavorite(list, p), []);
}
