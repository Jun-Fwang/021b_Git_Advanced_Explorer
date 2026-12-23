import { isWithin, samePath } from './fs/paths';
import type { GroupState } from './tabGroups';

/**
 * The two panels and their folder tabs (PRD T-1..T-4), as pure state changes so they can
 * be tested without a screen. Each tab keeps its own back/forward history.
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

export type Side = 0 | 1;

export interface Workspace {
  panels: [PanelState, PanelState];
  /** The panel that keys, the sidebar and paste act on. */
  focused: Side;
  rightShown: boolean;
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

export function createWorkspace(left: string[], right: string[], focused: Side = 0, rightShown = true): Workspace {
  const panel = (paths: string[]): PanelState => ({ tabs: paths.map(newTab), active: 0 });
  return { panels: [panel(left), panel(right)], focused, rightShown, group: 0 };
}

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
  | { type: 'toggleRight' }
  | { type: 'replace'; workspace: Workspace };

/** `C:\a\b` with `C:\a` renamed to `C:\x` is `C:\x\b`; paths outside `from` stay. */
export function rebasePath(path: string, from: string, to: string): string {
  if (!isWithin(path, from)) return path;
  const rest = path.slice(from.replace(/\\$/, '').length);
  return to.replace(/\\$/, '') + rest;
}

function withPanel(ws: Workspace, side: Side, change: (panel: PanelState) => PanelState): Workspace {
  const panels: [PanelState, PanelState] = [...ws.panels];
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
      return withActiveTab({ ...ws, focused: action.side }, action.side, (tab) => {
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
      return withPanel({ ...ws, focused: action.side }, action.side, (panel) => ({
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
      return { ...next, rightShown: next.rightShown || action.side === 1 };
    }
    case 'switchGroup': {
      const { state } = action;
      if (!state) return ws.group === action.group ? ws : { ...ws, group: action.group };
      // A side the group kept no tabs for keeps what it shows (a panel always shows a folder).
      const panels = ws.panels.map((panel, side) => {
        const kept = state.panels[side];
        if (!kept.tabs.length) return panel;
        const tabs = kept.tabs.map(({ path, title }) => {
          const tab = newTab(path);
          if (title?.trim()) tab.title = title.trim();
          return tab;
        });
        return { tabs, active: Math.min(Math.max(0, kept.active), tabs.length - 1) };
      }) as [PanelState, PanelState];
      const rightShown = state.rightShown;
      return { panels, rightShown, focused: rightShown ? ws.focused : 0, group: action.group };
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
      return { ...next, focused: to, rightShown: next.rightShown || to === 1 };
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
      const panels = ws.panels.map((panel) => ({ ...panel, tabs: panel.tabs.map(follow) })) as [PanelState, PanelState];
      return { ...ws, panels };
    }
    case 'focus':
      return ws.focused === action.side ? ws : { ...ws, focused: action.side };
    case 'toggleRight': {
      const rightShown = !ws.rightShown;
      return { ...ws, rightShown, focused: rightShown ? ws.focused : 0 };
    }
    case 'replace':
      return action.workspace;
  }
}

/** What is saved between runs: the open folders of each panel, not their histories. */
export interface SavedWorkspace {
  panels: { paths: string[]; active: number; titles?: (string | null)[] }[];
  focused: Side;
  rightShown: boolean;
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
    rightShown: ws.rightShown,
    group: ws.group,
  };
}

/**
 * Rebuilds a saved workspace; anything malformed falls back to `fallback`. With no group saved,
 * the group a panel opened in v0.1.7 is taken, else `pickGroup()`.
 */
export function fromSaved(saved: unknown, fallback: Workspace, pickGroup: () => number = () => 0): Workspace {
  const s = saved as Partial<SavedWorkspace> | null;
  if (!s || !Array.isArray(s.panels) || s.panels.length !== 2) {
    const group = pickGroup();
    return group === fallback.group ? fallback : { ...fallback, group };
  }
  const panels = s.panels.map((p, i) => {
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
  }) as [PanelState, PanelState];
  const rightShown = s.rightShown !== false;
  const focused: Side = s.focused === 1 && rightShown ? 1 : 0;
  const isGroup = (g: unknown): g is number => Number.isInteger(g) && (g as number) >= 0;
  const old = s.panels.map((p) => (p as { group?: unknown } | null)?.group).find(isGroup);
  const group = isGroup(s.group) ? s.group : (old ?? pickGroup());
  return { panels, focused, rightShown, group };
}
