import { useCallback, useEffect, useState } from 'react';
import { DEFAULT_COLUMNS, parseColumns, type ColumnLayout } from '../core/columns';
import type { SortOrder } from '../core/entries';
import { clampSidebar, clampSplit, SIDEBAR, SPLIT } from '../core/layout';
import { parseZoom } from '../core/zoom';
import type { ThemePref } from './theme';

/** View settings kept between runs (PRD V-1..V-3). */
export interface Settings {
  theme: ThemePref;
  showHidden: boolean;
  sort: SortOrder;
  /** Window zoom, 1 = 100 % (PRD V-5). */
  zoom: number;
  /** File list column order and widths (PRD F-13). */
  columns: ColumnLayout;
  /** Sidebar width in px and the left panel's share of the rest, dragged by the user. */
  sidebarWidth: number;
  split: number;
  /** The upper panels' share of the height when the panels are stacked (PRD V-11). */
  splitV: number;
}

export const DEFAULT_SETTINGS: Settings = {
  theme: 'system',
  showHidden: false,
  sort: { key: 'name', desc: false },
  zoom: 1,
  columns: DEFAULT_COLUMNS,
  sidebarWidth: SIDEBAR.default,
  split: SPLIT.default,
  splitV: SPLIT.default,
};

export const STORAGE = {
  settings: 'advexp.settings',
  workspace: 'advexp.workspace',
  favorites: 'advexp.favorites',
  /** The sidebar's tab groups (PRD S-6). */
  tabGroups: 'advexp.tabGroups',
  /** Stash lists of v0.1.5–0.1.6, read once into the first tab groups. */
  stash: 'advexp.stash',
  stash2: 'advexp.stash2',
  memos: 'advexp.memos',
  /** Set once 021's settings were offered on the first run (PRD U-4). */
  imported021: 'advexp.imported021',
} as const;

export function loadJson(key: string): unknown {
  try {
    const text = localStorage.getItem(key);
    return text ? JSON.parse(text) : null;
  } catch {
    return null;
  }
}

export function saveJson(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // storage full or blocked: settings simply are not kept
  }
}

function loadSettings(): Settings {
  const s = (loadJson(STORAGE.settings) ?? {}) as Partial<Settings>;
  const theme = s.theme === 'light' || s.theme === 'dark' ? s.theme : 'system';
  const sortKeys = ['name', 'size', 'type', 'modified'];
  const sort =
    s.sort && sortKeys.includes(s.sort.key) ? { key: s.sort.key, desc: !!s.sort.desc } : DEFAULT_SETTINGS.sort;
  const zoom = parseZoom(String(s.zoom ?? '')) ?? 1;
  return {
    theme,
    showHidden: s.showHidden === true,
    sort,
    zoom,
    columns: parseColumns(s.columns),
    sidebarWidth: clampSidebar(s.sidebarWidth),
    split: clampSplit(s.split),
    splitV: clampSplit(s.splitV),
  };
}

export function useSettings() {
  const [settings, setSettings] = useState(loadSettings);
  useEffect(() => saveJson(STORAGE.settings, settings), [settings]);
  const update = useCallback((change: Partial<Settings>) => setSettings((s) => ({ ...s, ...change })), []);
  return [settings, update] as const;
}

/** State kept in localStorage under `key`, read through `parse` (which drops anything malformed). */
export function useStored<T>(key: string, parse: (value: unknown) => T) {
  const [value, setValue] = useState(() => parse(loadJson(key)));
  useEffect(() => saveJson(key, value), [key, value]);
  return [value, setValue] as const;
}
