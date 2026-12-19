import { isWithin, normalizePath } from './fs/paths';
import { rebasePath } from './workspace';

/**
 * Notes on files and folders (PRD F-10), by lower-case path, as Windows paths ignore case.
 * They follow their item when it is renamed, moved or copied (a folder's notes inside it too).
 */
export type Memos = Readonly<Record<string, string>>;

const memoKey = (path: string) => normalizePath(path).toLowerCase();

export function getMemo(memos: Memos, path: string): string {
  return memos[memoKey(path)] ?? '';
}

/** Sets the note; an empty one removes it. */
export function setMemo(memos: Memos, path: string, text: string): Memos {
  const next = { ...memos };
  const value = text.replace(/[\r\n]+/g, ' ').trim();
  if (value) next[memoKey(path)] = value;
  else delete next[memoKey(path)];
  return next;
}

/** `from` (and what it holds) is now at `to`; a copy keeps the notes at `from` as well. */
export function remapMemos(memos: Memos, from: string, to: string, copy = false): Memos {
  const f = memoKey(from);
  const t = memoKey(to);
  if (f === t) return memos;
  let changed = false;
  const next: Record<string, string> = { ...memos };
  for (const [k, v] of Object.entries(memos)) {
    if (!isWithin(k, f)) continue;
    changed = true;
    if (!copy) delete next[k];
    next[rebasePath(k, f, t)] = v;
  }
  return changed ? next : memos;
}

export function parseMemos(value: unknown): Memos {
  if (!value || typeof value !== 'object') return {};
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    if (typeof v === 'string' && v.trim() && k) out[memoKey(k)] = v.trim();
  }
  return out;
}
