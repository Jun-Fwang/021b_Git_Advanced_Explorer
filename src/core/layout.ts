/** Widths of the window's parts that the user drags (sidebar, border between the panels). */

export const SIDEBAR = { min: 120, max: 480, default: 190 } as const;
export const SPLIT = { min: 0.15, max: 0.85, default: 0.5 } as const;

export function clampSidebar(width: unknown): number {
  const w = typeof width === 'number' && Number.isFinite(width) ? width : SIDEBAR.default;
  return Math.round(Math.min(SIDEBAR.max, Math.max(SIDEBAR.min, w)));
}

/** Share of the space right of the sidebar that the left panel gets. */
export function clampSplit(ratio: unknown): number {
  const r = typeof ratio === 'number' && Number.isFinite(ratio) ? ratio : SPLIT.default;
  return Math.round(Math.min(SPLIT.max, Math.max(SPLIT.min, r)) * 1000) / 1000;
}

const rest = (r: number) => Math.round((1 - r) * 1000) / 1000;

/** CSS grid columns of the window: sidebar, then one column of panels or two split by `split`. */
export function workspaceColumns(sidebar: number, split: number, twoColumns: boolean): string {
  if (!twoColumns) return `${sidebar}px minmax(0, 1fr)`;
  return `${sidebar}px minmax(0, ${split}fr) minmax(0, ${rest(split)}fr)`;
}

/** CSS grid rows of the window: one row of panels, or two split by `splitV` (the upper row's share, PRD V-11). */
export function workspaceRows(splitV: number, twoRows: boolean): string {
  return twoRows ? `minmax(0, ${splitV}fr) minmax(0, ${rest(splitV)}fr)` : 'minmax(0, 1fr)';
}
