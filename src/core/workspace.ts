import { isWithin, samePath } from './fs/paths';
import type { GroupState } from './tabGroups';

/**
 * The panels and their folder tabs (PRD T-1..T-4, V-11), as pure state changes so they can
 * be tested without a screen. Each tab keeps its own back/forward history. There are always
 * four panels (top-left, top-right, bottom-left, bottom-right); the layout says which are shown,
 * and a hidden panel keeps its tabs.
 */

export interface TabState {
  id: string;
  /** Folders visited in this tab; `index` is the one shown. */
  history: string[];
  index: number;
  /** A name the user gave the tab (PRD T-5); cleared when the tab goes to another folder, as in 021. */
  title?: string;
}

export interface PanelState {
  tabs: TabState[];
  active: number;
}

/** A panel: 0 top-left, 1 top-right, 2 bottom-left, 3 bottom-right. */
export type Side = 0 | 1 | 2 | 3;
export const SIDES: readonly Side[] = [0, 1, 2, 3];

/** One panel, two side by side, two stacked, or four (PRD V-11). */
export type Layout = '1' | '2h' | '2v' | '4';
export const LAYOUTS: readonly Layout[] = ['1', '2h', '2v', '4'];
const LAYOUT_NAME: Record<Layout, string> = { '1': '창 1개', '2h': '좌우 2분할', '2v': '상하 2분할', '4': '4분할' };
export const layoutName = (layout: Layout) => LAYOUT_NAME[layout];
/** The key that picks the layout (PRD V-12). */
export const layoutShortcut = (layout: Layout) => `Ctrl+Alt+${LAYOUTS.indexOf(layout) + 1}`;
export type SplitLayout = Exclude<Layout, '1'>;
const isSplit = (v: unknown): v is SplitLayout => v === '2h' || v === '2v' || v === '4';
export const isLayout = (v: unknown): v is Layout => LAYOUTS.includes(v as Layout);

const SHOWN: Record<Layout, readonly Side[]> = { '1': [0], '2h': [0, 1], '2v': [0, 2], '4': [0, 1, 2, 3] };
export const shownSides = (layout: Layout) => SHOWN[layout];

/** The smallest layout that shows what `layout` shows and `side` too. */
export function withShown(layout: Layout, side: Side): Layout {
  if (SHOWN[layout].includes(side)) return layout;
  const all = [...SHOWN[layout], side];
  if (all.every((s) => s === 0 || s === 1)) return '2h';
  if (all.every((s) => s === 0 || s === 2)) return '2v';
  return '4';
}

/** The "other panel" (Tab-free moves, open there): the one beside it in its row, or above/below when stacked. */
export function pairOf(side: Side, layout: Layout): Side {
  if (layout === '2v' && (side === 0 || side === 2)) return side === 0 ? 2 : 0;
  return (side ^ 1) as Side;
}

/** The shown panel after `side`, in reading order (the Tab key). */
export function nextShown(side: Side, layout: Layout): Side {
  const shown = SHOWN[layout];
  return shown[(shown.indexOf(side) + 1) % shown.length] ?? 0;
}

const NAMES: Record<Layout, readonly string[]> = {
  '1': ['패널', '', '', ''],
  '2h': ['왼쪽', '오른쪽', '', ''],
  '2v': ['위', '', '아래', ''],
  '4': ['왼쪽 위', '오른쪽 위', '왼쪽 아래', '오른쪽 아래'],
};
/** What a panel is called in the layout: 왼쪽, 오른쪽 위… */
export const panelName = (side: Side, layout: Layout) => NAMES[layout][side] || NAMES['4'][side];

export interface Workspace {
  panels: PanelState[];
  /** The panel that keys, the sidebar and paste act on (always a shown one). */
  focused: Side;
  layout: Layout;
  /** The last split layout, where Ctrl+D goes back to from one panel (PRD V-12). */
  split: SplitLayout;
  /** The tab group the window is on (PRD S-6): it keeps what the panels show. */
  group: number;
}

let nextId = 1;
const newId = () => `t${Date.now().toString(36)}-${nextId++}`;

export function newTab(path: string): TabState {
  return { id: newId(), history: [path], index: 0 };
}

export const currentPath = (tab: TabState) => tab.history[tab.index];

/** What the tab shows: its own name, or the folder's. */
export const tabTitle = (tab: TabState, folderName: (path: string) => string) =>
  tab.title || folderName(currentPath(tab));

/** The same tab at history step `index`; another folder drops the tab's own name. */
function goTo(tab: TabState, history: string[], index: number): TabState {
  const next: TabState = { ...tab, history, index };
  if (!samePath(history[index], currentPath(tab))) delete next.title;
  return next;
}

export const activeTab = (panel: PanelState) => panel.tabs[panel.active];

/** The lower panels start at the same folders as the upper ones. */
export function createWorkspace(left: string[], right: string[], focused: Side = 0, layout: Layout = '2h'): Workspace {
  const panel = (paths: string[]): PanelState => ({ tabs: paths.map(newTab), active: 0 });
  const split = layout === '1' ? '2h' : layout;
  return { panels: [panel(left), panel(right), panel(left), panel(right)], focused, layout, split, group: 0 };
}

/** The layout changes; the focus moves to the first panel if its panel is hidden now. */
function setLayout(ws: Workspace, layout: Layout): Workspace {
  if (ws.layout === layout) return ws;
  const focused = SHOWN[layout].includes(ws.focused) ? ws.focused : 0;
  return { ...ws, layout, split: layout === '1' ? ws.split : layout, focused };
}

/** Shows `side` if the layout hides it (a tab opened or moved there). */
const reveal = (ws: Workspace, side: Side) => setLayout(ws, withShown(ws.layout, side));

export type Action =
  | { type: 'navigate'; side: Side; path: string }
  | { type: 'back'; side: Side }
  | { type: 'forward'; side: Side }
  | { type: 'newTab'; side: Side; path: string }
  /** Opens a tab at `index` of a panel (a folder of a tab group, PRD S-6). */
  | { type: 'openTab'; side: Side; index: number; path: string; title?: string }
  /** Goes to another tab group and shows what it kept; `null` (nothing kept) keeps the tabs as they are (PRD S-6). */
  | { type: 'switchGroup'; group: number; state: GroupState | null }
  /** Tab group `box` was deleted (not the one the window is on): the groups after it move up (PRD S-7). */
  | { type: 'groupRemoved'; box: number }
  | { type: 'closeTab'; side: Side; index: number }
  | { type: 'closeOtherTabs'; side: Side; index: number }
  | { type: 'renameTab'; side: Side; index: number; title: string }
  | { type: 'selectTab'; side: Side; index: number }
  | { type: 'moveTab'; from: Side; index: number; to: Side; toIndex: number }
  | { type: 'replaceCurrent'; side: Side; path: string }
  | { type: 'renamePath'; from: string; to: string }
  | { type: 'focus'; side: Side }
  | { type: 'setLayout'; layout: Layout }
  /** Ctrl+D: one panel, or back to two side by side. */
  | { type: 'toggleSplit' }
  | { type: 'replace'; workspace: Workspace };

/** `C:\a\b` with `C:\a` renamed to `C:\x` is `C:\x\b`; paths outside `from` stay. */
export function rebasePath(path: string, from: string, to: string): string {
  if (!isWithin(path, from)) return path;
  const rest = path.slice(from.replace(/\\$/, '').length);
  return to.replace(/\\$/, '') + rest;
}

function withPanel(ws: Workspace, side: Side, change: (panel: PanelState) => PanelState): Workspace {
  const panels = [...ws.panels];
  panels[side] = change(panels[side]);
  return { ...ws, panels };
}

function withActiveTab(ws: Workspace, side: Side, change: (tab: TabState) => TabState): Workspace {
  return withPanel(ws, side, (panel) => ({
    ...panel,
    tabs: panel.tabs.map((t, i) => (i === panel.active ? change(t) : t)),
  }));
}

export function reduce(ws: Workspace, action: Action): Workspace {
  switch (action.type) {
    case 'navigate':
      return withActiveTab(reveal({ ...ws, focused: action.side }, action.side), action.side, (tab) => {
        if (samePath(currentPath(tab), action.path)) return tab;
        const history = [...tab.history.slice(0, tab.index + 1), action.path];
        return goTo(tab, history, history.length - 1);
      });
    case 'back':
      return withActiveTab(ws, action.side, (tab) => goTo(tab, tab.history, Math.max(0, tab.index - 1)));
    case 'forward':
      return withActiveTab(ws, action.side, (tab) =>
        goTo(tab, tab.history, Math.min(tab.history.length - 1, tab.index + 1)),
      );
    case 'newTab':
      return withPanel(reveal({ ...ws, focused: action.side }, action.side), action.side, (panel) => ({
        tabs: [...panel.tabs, newTab(action.path)],
        active: panel.tabs.length,
      }));
    case 'openTab': {
      const tab = newTab(action.path);
      if (action.title?.trim()) tab.title = action.title.trim();
      const next = withPanel({ ...ws, focused: action.side }, action.side, (panel) => {
        const tabs = [...panel.tabs];
        const index = Math.min(Math.max(0, action.index), tabs.length);
        tabs.splice(index, 0, tab);
        return { tabs, active: index };
      });
      return reveal(next, action.side);
    }
    case 'switchGroup': {
      const { state } = action;
      if (!state) return ws.group === action.group ? ws : { ...ws, group: action.group };
      // A side the group kept no tabs for keeps what it shows (a panel always shows a folder).
      const panels = ws.panels.map((panel, side) => {
        const kept = state.panels[side];
        if (!kept?.tabs.length) return panel;
        const tabs = kept.tabs.map(({ path, title }) => {
          const tab = newTab(path);
          if (title?.trim()) tab.title = title.trim();
          return tab;
        });
        return { tabs, active: Math.min(Math.max(0, kept.active), tabs.length - 1) };
      });
      return setLayout({ ...ws, panels, group: action.group }, state.layout);
    }
    case 'groupRemoved':
      return ws.group > action.box ? { ...ws, group: ws.group - 1 } : ws;
    case 'closeTab':
      return withPanel(ws, action.side, (panel) => {
        // The last tab of a panel stays: a panel always shows a folder.
        if (panel.tabs.length <= 1) return panel;
        const tabs = panel.tabs.filter((_, i) => i !== action.index);
        const active =
          action.index < panel.active || panel.active >= tabs.length ? Math.max(0, panel.active - 1) : panel.active;
        return { tabs, active };
      });
    case 'closeOtherTabs':
      return withPanel(ws, action.side, (panel) => {
        const tab = panel.tabs[action.index];
        return tab ? { tabs: [tab], active: 0 } : panel;
      });
    case 'renameTab':
      return withPanel(ws, action.side, (panel) => ({
        ...panel,
        tabs: panel.tabs.map((t, i) => {
          if (i !== action.index) return t;
          const title = action.title.trim();
          const next: TabState = { ...t, title };
          if (!title) delete next.title;
          return next;
        }),
      }));
    case 'selectTab':
      return withPanel({ ...ws, focused: action.side }, action.side, (panel) => ({
        ...panel,
        active: Math.min(Math.max(0, action.index), panel.tabs.length - 1),
      }));
    case 'moveTab': {
      const { from, index, to } = action;
      const source = ws.panels[from];
      const tab = source.tabs[index];
      if (!tab) return ws;
      if (from === to) {
        const tabs = source.tabs.filter((_, i) => i !== index);
        const toIndex = Math.min(
          Math.max(0, action.toIndex > index ? action.toIndex - 1 : action.toIndex),
          tabs.length,
        );
        tabs.splice(toIndex, 0, tab);
        return withPanel(ws, from, () => ({ tabs, active: toIndex }));
      }
      if (source.tabs.length <= 1) return ws;
      let next = reduce(ws, { type: 'closeTab', side: from, index });
      next = withPanel(next, to, (panel) => {
        const tabs = [...panel.tabs];
        const toIndex = Math.min(Math.max(0, action.toIndex), tabs.length);
        tabs.splice(toIndex, 0, tab);
        return { tabs, active: toIndex };
      });
      return reveal({ ...next, focused: to }, to);
    }
    case 'replaceCurrent':
      // The shown folder is gone: show `path` instead, without a new history step.
      return withActiveTab(ws, action.side, (tab) => {
        // Going back would show the same folder twice: drop the step instead.
        if (tab.index > 0 && samePath(tab.history[tab.index - 1], action.path)) {
          return goTo(
            tab,
            tab.history.filter((_, i) => i !== tab.index),
            tab.index - 1,
          );
        }
        return goTo(
          tab,
          tab.history.map((p, i) => (i === tab.index ? action.path : p)),
          tab.index,
        );
      });
    case 'renamePath': {
      // A folder was renamed or moved: every tab that shows it, or a folder inside it, follows.
      const follow = (tab: TabState): TabState => {
        const history = tab.history.map((p) => rebasePath(p, action.from, action.to));
        return history.every((p, i) => p === tab.history[i]) ? tab : { ...tab, history };
      };
      const panels = ws.panels.map((panel) => ({ ...panel, tabs: panel.tabs.map(follow) }));
      return { ...ws, panels };
    }
    case 'focus':
      return ws.focused === action.side ? ws : { ...ws, focused: action.side };
    case 'setLayout':
      return setLayout(ws, action.layout);
    case 'toggleSplit':
      return setLayout(ws, ws.layout === '1' ? ws.split : '1');
    case 'replace':
      return action.workspace;
  }
}

/** What is saved between runs: the open folders of each panel, not their histories. */
export interface SavedWorkspace {
  panels: { paths: string[]; active: number; titles?: (string | null)[] }[];
  focused: Side;
  /** Missing before v0.1.10, which had two panels and `rightShown`. */
  layout?: Layout;
  /** Missing before v0.1.11. */
  split?: SplitLayout;
  rightShown?: boolean;
  /** Missing before v0.1.8. */
  group?: number;
}

export function toSaved(ws: Workspace): SavedWorkspace {
  return {
    panels: ws.panels.map((p) => ({
      paths: p.tabs.map(currentPath),
      active: p.active,
      ...(p.tabs.some((t) => t.title) ? { titles: p.tabs.map((t) => t.title ?? null) } : {}),
    })),
    focused: ws.focused,
    layout: ws.layout,
    split: ws.split,
    group: ws.group,
  };
}

/**
 * Rebuilds a saved workspace; anything malformed falls back to `fallback`. With no group saved,
 * the group a panel opened in v0.1.7 is taken, else `pickGroup()`.
 */
export function fromSaved(saved: unknown, fallback: Workspace, pickGroup: () => number = () => 0): Workspace {
  const s = saved as Partial<SavedWorkspace> | null;
  if (!s || !Array.isArray(s.panels) || (s.panels.length !== 2 && s.panels.length !== 4)) {
    const group = pickGroup();
    return group === fallback.group ? fallback : { ...fallback, group };
  }
  // Saved before four panels: the lower two start as the fallback's.
  const panels = SIDES.map((i) => {
    const p = s.panels![i];
    if (!p) return fallback.panels[i];
    const raw = Array.isArray(p?.paths) ? p.paths : [];
    const keep = raw.map((_, j) => j).filter((j) => typeof raw[j] === 'string' && !!raw[j]);
    if (!keep.length) return fallback.panels[i];
    const active = Number.isInteger(p.active) ? Math.min(Math.max(0, p.active), keep.length - 1) : 0;
    const titles = Array.isArray(p.titles) ? p.titles : [];
    const tabs = keep.map((j) => {
      const tab = newTab(raw[j]);
      const title = titles[j];
      return typeof title === 'string' && title.trim() ? { ...tab, title: title.trim() } : tab;
    });
    return { tabs, active };
  });
  const layout: Layout = isLayout(s.layout) ? s.layout : s.rightShown === false ? '1' : '2h';
  const focused: Side = SIDES.includes(s.focused as Side) && SHOWN[layout].includes(s.focused as Side) ? s.focused! : 0;
  const isGroup = (g: unknown): g is number => Number.isInteger(g) && (g as number) >= 0;
  const old = s.panels.map((p) => (p as { group?: unknown } | null)?.group).find(isGroup);
  const group = isGroup(s.group) ? s.group : (old ?? pickGroup());
  const split = isSplit(s.split) ? s.split : layout === '1' ? '2h' : layout;
  return { panels, focused, layout, split, group };
}
