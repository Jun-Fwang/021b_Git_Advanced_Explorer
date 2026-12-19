import type { FsEntry } from './fs/types';

export type SortKey = 'name' | 'size' | 'type' | 'modified';

export interface SortOrder {
  key: SortKey;
  desc: boolean;
}

const collator = new Intl.Collator('ko', { numeric: true, sensitivity: 'base' });

/** "보고서.DOCX" → "docx"; folders and names without one give "". */
export function extensionOf(entry: Pick<FsEntry, 'name' | 'isDir'>): string {
  if (entry.isDir) return '';
  const i = entry.name.lastIndexOf('.');
  return i > 0 ? entry.name.slice(i + 1).toLowerCase() : '';
}

export function typeLabel(entry: Pick<FsEntry, 'name' | 'isDir'>): string {
  if (entry.isDir) return '파일 폴더';
  const ext = extensionOf(entry);
  return ext ? `${ext.toUpperCase()} 파일` : '파일';
}

/** Folders first, then by the chosen column; names compare like Windows (2 before 10). */
export function sortEntries(entries: readonly FsEntry[], order: SortOrder): FsEntry[] {
  const byName = (a: FsEntry, b: FsEntry) => collator.compare(a.name, b.name);
  const by: Record<SortKey, (a: FsEntry, b: FsEntry) => number> = {
    name: byName,
    size: (a, b) => a.size - b.size || byName(a, b),
    type: (a, b) => collator.compare(typeLabel(a), typeLabel(b)) || byName(a, b),
    modified: (a, b) => (a.modified ?? 0) - (b.modified ?? 0) || byName(a, b),
  };
  const sign = order.desc ? -1 : 1;
  return [...entries].sort((a, b) => {
    if (a.isDir !== b.isDir) return a.isDir ? -1 : 1;
    return sign * by[order.key](a, b);
  });
}

/** Entries whose name contains `text` (any case); hidden ones only when asked. */
export function filterEntries(entries: readonly FsEntry[], text: string, showHidden: boolean): FsEntry[] {
  const needle = text.trim().toLowerCase();
  return entries.filter((e) => (showHidden || !e.hidden) && (!needle || e.name.toLowerCase().includes(needle)));
}

/** A line of the file list: an item and how deep it sits under the shown folder. */
export interface Row {
  entry: FsEntry;
  depth: number;
}

/**
 * The lines of the list: the folder's items with the unfolded folders' contents under them.
 * The name filter looks inside unfolded folders too (as in 021): a folder stays when its name
 * matches or something under it does, and a folder whose name matches shows all it holds.
 * `open` maps a lowercase folder path to what it holds.
 */
export function buildRows(
  entries: readonly FsEntry[],
  open: ReadonlyMap<string, readonly FsEntry[]>,
  text: string,
  showHidden: boolean,
  order: SortOrder,
): Row[] {
  const needle = text.trim().toLowerCase();
  const matches = (e: FsEntry) => e.name.toLowerCase().includes(needle);
  const out: Row[] = [];
  /** Adds the rows of `items`; returns whether any was added. */
  const add = (items: readonly FsEntry[], depth: number, filtered: boolean, into: Row[]): boolean => {
    let any = false;
    for (const entry of sortEntries(filterEntries(items, '', showHidden), order)) {
      const inside = entry.isDir ? open.get(entry.path.toLowerCase()) : undefined;
      const hit = !filtered || matches(entry);
      const below: Row[] = [];
      const anyBelow = inside ? add(inside, depth + 1, filtered && !hit, below) : false;
      if (hit || anyBelow) {
        into.push({ entry, depth }, ...below);
        any = true;
      }
    }
    return any;
  };
  add(entries, 0, needle !== '', out);
  return out;
}

/** Like Windows Explorer: files in whole KB, rounded up; folders show nothing. */
export function formatSize(entry: Pick<FsEntry, 'isDir' | 'size'>): string {
  if (entry.isDir) return '';
  return `${Math.ceil(entry.size / 1024).toLocaleString('en-US')} KB`;
}

/** Total size for the status bar: B, KB, MB, GB. */
export function formatBytes(bytes: number): string {
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit++;
  }
  return `${unit === 0 ? value : value.toFixed(1)} ${units[unit]}`;
}

export function formatDate(ms: number | null): string {
  if (ms == null) return '';
  const d = new Date(ms);
  const two = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())} ${two(d.getHours())}:${two(d.getMinutes())}`;
}

/**
 * `name` if no item in the folder has it (any case), else `name (2)`, `name (3)`…
 * with the number before a file's extension, as Windows Explorer does.
 */
export function freeName(name: string, isDir: boolean, taken: Iterable<string>): string {
  const used = new Set([...taken].map((n) => n.toLowerCase()));
  if (!used.has(name.toLowerCase())) return name;
  const dot = isDir ? -1 : name.lastIndexOf('.');
  const [stem, ext] = dot > 0 ? [name.slice(0, dot), name.slice(dot)] : [name, ''];
  for (let n = 2; ; n++) {
    const candidate = `${stem} (${n})${ext}`;
    if (!used.has(candidate.toLowerCase())) return candidate;
  }
}
