import type { SortKey } from './entries';

/** A column of the file list: the sortable ones and the memo column (PRD F-10). */
export type ColumnKey = SortKey | 'memo';

/** Column order and widths of the file list, kept between runs (PRD F-13). */
export interface ColumnLayout {
  order: ColumnKey[];
  widths: Record<ColumnKey, number>;
}

export const COLUMN_LABELS: Record<ColumnKey, string> = {
  name: '이름',
  size: '크기',
  type: '종류',
  modified: '수정한 날짜',
  memo: '메모',
};

export const COLUMN_KEYS: readonly ColumnKey[] = ['name', 'size', 'type', 'modified', 'memo'];

export const isSortKey = (key: ColumnKey): key is SortKey => key !== 'memo';

export const DEFAULT_COLUMNS: ColumnLayout = {
  order: ['name', 'size', 'type', 'modified', 'memo'],
  widths: { name: 240, size: 80, type: 110, modified: 124, memo: 200 },
};

export const MIN_WIDTH: Record<ColumnKey, number> = { name: 80, size: 40, type: 40, modified: 40, memo: 40 };
export const MAX_WIDTH = 1200;

export function clampWidth(key: ColumnKey, width: number): number {
  return Math.round(Math.min(MAX_WIDTH, Math.max(MIN_WIDTH[key], width)));
}

/**
 * Reads a stored layout; anything missing or broken falls back to the default for that part.
 * A column added in a later version (the memo column) joins at the end of a stored order.
 */
export function parseColumns(value: unknown): ColumnLayout {
  const v = (value ?? {}) as Partial<ColumnLayout>;
  const stored = Array.isArray(v.order) ? v.order.filter((k): k is ColumnKey => COLUMN_KEYS.includes(k)) : [];
  const unique = [...new Set(stored)];
  const order = unique.includes('name')
    ? [...unique, ...COLUMN_KEYS.filter((k) => !unique.includes(k))]
    : [...DEFAULT_COLUMNS.order];
  const widths = { ...DEFAULT_COLUMNS.widths };
  for (const k of COLUMN_KEYS) {
    const w = (v.widths as Record<string, unknown> | undefined)?.[k];
    if (typeof w === 'number' && Number.isFinite(w)) widths[k] = clampWidth(k, w);
  }
  return { order, widths };
}

/** Moves column `key` so it sits before the column now at `to` (`to` = length puts it last). */
export function moveColumn(order: readonly ColumnKey[], key: ColumnKey, to: number): ColumnKey[] {
  const from = order.indexOf(key);
  if (from < 0) return [...order];
  const next = order.filter((k) => k !== key);
  next.splice(from < to ? to - 1 : to, 0, key);
  return next;
}

/** CSS grid columns: each column at its width, then a filler so rows reach the right edge. */
export function gridColumns(layout: ColumnLayout): string {
  return [...layout.order.map((k) => `${layout.widths[k]}px`), 'minmax(0, 1fr)'].join(' ');
}

export function totalWidth(layout: ColumnLayout): number {
  return layout.order.reduce((sum, k) => sum + layout.widths[k], 0);
}
