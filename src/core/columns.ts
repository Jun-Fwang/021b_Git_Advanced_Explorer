import type { SortKey } from './entries';

/** Column order and widths of the file list, kept between runs (PRD F-13). */
export interface ColumnLayout {
  order: SortKey[];
  widths: Record<SortKey, number>;
}

export const COLUMN_LABELS: Record<SortKey, string> = {
  name: '이름',
  size: '크기',
  type: '종류',
  modified: '수정한 날짜',
};

export const COLUMN_KEYS: readonly SortKey[] = ['name', 'size', 'type', 'modified'];

export const DEFAULT_COLUMNS: ColumnLayout = {
  order: ['name', 'size', 'type', 'modified'],
  widths: { name: 240, size: 80, type: 110, modified: 124 },
};

export const MIN_WIDTH: Record<SortKey, number> = { name: 80, size: 40, type: 40, modified: 40 };
export const MAX_WIDTH = 1200;

export function clampWidth(key: SortKey, width: number): number {
  return Math.round(Math.min(MAX_WIDTH, Math.max(MIN_WIDTH[key], width)));
}

/** Reads a stored layout; anything missing or broken falls back to the default for that part. */
export function parseColumns(value: unknown): ColumnLayout {
  const v = (value ?? {}) as Partial<ColumnLayout>;
  const order =
    Array.isArray(v.order) && v.order.length === COLUMN_KEYS.length && COLUMN_KEYS.every((k) => v.order!.includes(k))
      ? [...v.order]
      : [...DEFAULT_COLUMNS.order];
  const widths = { ...DEFAULT_COLUMNS.widths };
  for (const k of COLUMN_KEYS) {
    const w = (v.widths as Record<string, unknown> | undefined)?.[k];
    if (typeof w === 'number' && Number.isFinite(w)) widths[k] = clampWidth(k, w);
  }
  return { order, widths };
}

/** Moves column `key` so it sits before the column now at `to` (`to` = length puts it last). */
export function moveColumn(order: readonly SortKey[], key: SortKey, to: number): SortKey[] {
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
