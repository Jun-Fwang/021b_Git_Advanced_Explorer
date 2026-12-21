import { normalizePath, samePath } from './fs/paths';
import { rebasePath } from './workspace';

/** A folder tab put away for later: its folder and the name the user gave the tab, if any. */
export interface StashItem {
  path: string;
  title?: string;
}

/** Tabs put away from the tab bars, newest first (PRD S-4). */
export type Stash = readonly StashItem[];

/** The sidebar has two stash boxes (PRD S-4); each is kept on its own under its place name. */
export const STASH_PLACES = ['stash', 'stash2'] as const;
export type StashPlace = (typeof STASH_PLACES)[number];
export const stashName = (box: number) => `임시 보관 ${box + 1}`;

/** Puts a tab away; the same folder stored before moves to the top with the new name. */
export function addToStash(list: Stash, path: string, title?: string): Stash {
  const item: StashItem = { path: normalizePath(path) };
  if (title?.trim()) item.title = title.trim();
  return [item, ...list.filter((s) => !samePath(s.path, item.path))];
}

export function removeFromStash(list: Stash, index: number): Stash {
  return list.filter((_, i) => i !== index);
}

/** A folder was renamed or moved: stored tabs of it, or of a folder inside it, follow. */
export function rebaseStash(list: Stash, from: string, to: string): Stash {
  const next = list.map((s) => {
    const path = rebasePath(s.path, from, to);
    return path === s.path ? s : { ...s, path };
  });
  return next.every((s, i) => s === list[i]) ? list : next;
}

export function parseStash(value: unknown): Stash {
  if (!Array.isArray(value)) return [];
  const items = value.flatMap((x): StashItem[] => {
    if (typeof x !== 'object' || x === null) return [];
    const { path, title } = x as { path?: unknown; title?: unknown };
    if (typeof path !== 'string' || !path.trim()) return [];
    return [typeof title === 'string' && title.trim() ? { path, title } : { path }];
  });
  // Built from the oldest so the first copy of a folder is the one kept, in the stored order.
  return items.reduceRight<Stash>((list, s) => addToStash(list, s.path, s.title), []);
}
