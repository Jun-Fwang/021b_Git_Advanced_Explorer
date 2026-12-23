import { normalizePath, samePath } from './fs/paths';
import { currentPath, rebasePath, type Workspace } from './workspace';

/**
 * Tab groups as workspaces (PRD S-6): each of the three groups keeps the folder tabs of both
 * panels, which tab is active on each side and whether the right panel is shown. The group the
 * window is on follows the screen as it changes; clicking another group's name puts that group's
 * tabs back. Pure state changes so they can be tested without a screen.
 */

/** A folder tab kept in a group: its folder and the name the user gave the tab, if any. */
export interface GroupItem {
  path: string;
  title?: string;
}

export interface GroupPanel {
  tabs: readonly GroupItem[];
  active: number;
}

/** Both panels of a group, as they were last. */
export interface GroupState {
  panels: readonly [GroupPanel, GroupPanel];
  rightShown: boolean;
}

export interface TabGroup {
  /** The user's name for the group; empty shows the default `그룹 N`. */
  name: string;
  /** `null`: nothing kept yet. */
  state: GroupState | null;
  collapsed: boolean;
}

export type TabGroups = readonly TabGroup[];

/** Groups there are at first; more are added with the sidebar's + button (PRD S-7). */
export const DEFAULT_GROUPS = 3;
export const MAX_GROUPS = 20;

/** The sidebar place a group's section is marked with (`data-drop-place`). */
export const groupPlace = (box: number) => `group${box}`;
/** The group of a sidebar place, or `-1`. */
export const placeGroup = (place: string | null | undefined) => {
  const box = /^group(\d+)$/.exec(place ?? '')?.[1];
  return box !== undefined ? Number(box) : -1;
};

export const groupName = (groups: TabGroups, box: number) => groups[box]?.name || `그룹 ${box + 1}`;

/** How many tabs a group keeps, both panels together. */
export const groupTabCount = (group: TabGroup | undefined) =>
  group?.state ? group.state.panels[0].tabs.length + group.state.panels[1].tabs.length : 0;

/** The first group with nothing kept, or the first group. */
export const firstEmptyGroup = (groups: TabGroups) =>
  Math.max(
    0,
    groups.findIndex((g) => !g.state),
  );

function item(path: string, title?: string): GroupItem {
  const next: GroupItem = { path: normalizePath(path) };
  if (title?.trim()) next.title = title.trim();
  return next;
}

function withGroup(groups: TabGroups, box: number, change: (g: TabGroup) => TabGroup): TabGroups {
  return groups.map((g, i) => (i === box ? change(g) : g));
}

/** What the window shows now, as a group keeps it. */
export function snapshot(ws: Workspace): GroupState {
  const panel = (side: 0 | 1): GroupPanel => ({
    tabs: ws.panels[side].tabs.map((t) => item(currentPath(t), t.title)),
    active: ws.panels[side].active,
  });
  return { panels: [panel(0), panel(1)], rightShown: ws.rightShown };
}

/** Keeps `state` in a group; the same groups come back when nothing changed (so saving can follow the screen). */
export function setGroupState(groups: TabGroups, box: number, state: GroupState | null): TabGroups {
  const group = groups[box];
  if (!group || JSON.stringify(group.state) === JSON.stringify(state)) return groups;
  return withGroup(groups, box, (g) => ({ ...g, state }));
}

/** Adds a tab to the end of one panel of a group (a group with nothing kept starts with it). */
export function addToGroup(groups: TabGroups, box: number, side: 0 | 1, path: string, title?: string): TabGroups {
  const next = item(path, title);
  const state: GroupState = groups[box]?.state ?? {
    panels: [
      { tabs: [], active: 0 },
      { tabs: [], active: 0 },
    ],
    rightShown: side === 1,
  };
  const panels = state.panels.map((p, i) =>
    i === side && !p.tabs.some((t) => samePath(t.path, next.path)) ? { ...p, tabs: [...p.tabs, next] } : p,
  ) as [GroupPanel, GroupPanel];
  return setGroupState(groups, box, { panels, rightShown: state.rightShown || side === 1 });
}

/** Takes one tab out of one panel of a group; a group left with no tabs keeps nothing. */
export function removeFromGroup(groups: TabGroups, box: number, side: 0 | 1, index: number): TabGroups {
  const state = groups[box]?.state;
  if (!state) return groups;
  const panels = state.panels.map((p, i) => {
    if (i !== side) return p;
    const tabs = p.tabs.filter((_, j) => j !== index);
    const active = index < p.active ? p.active - 1 : Math.min(p.active, Math.max(0, tabs.length - 1));
    return { tabs, active };
  }) as [GroupPanel, GroupPanel];
  const empty = !panels[0].tabs.length && !panels[1].tabs.length;
  return setGroupState(groups, box, empty ? null : { ...state, panels });
}

/** Adds an empty group at the end (up to `MAX_GROUPS`). */
export function addGroup(groups: TabGroups): TabGroups {
  return groups.length >= MAX_GROUPS ? groups : [...groups, { name: '', state: null, collapsed: false }];
}

/** Deletes a group; the last one stays. The workspace's own group index follows (`groupRemoved`). */
export function removeGroup(groups: TabGroups, box: number): TabGroups {
  return groups.length <= 1 || !groups[box] ? groups : groups.filter((_, i) => i !== box);
}

export function renameGroup(groups: TabGroups, box: number, name: string): TabGroups {
  return withGroup(groups, box, (g) => ({ ...g, name: name.trim() }));
}

export function setCollapsed(groups: TabGroups, box: number, collapsed: boolean): TabGroups {
  return withGroup(groups, box, (g) => ({ ...g, collapsed }));
}

/** A folder was renamed or moved: kept tabs of it, or of a folder inside it, follow. */
export function rebaseGroups(groups: TabGroups, from: string, to: string): TabGroups {
  let next = groups;
  groups.forEach((g, box) => {
    if (!g.state) return;
    const follow = (p: GroupPanel): GroupPanel => ({
      ...p,
      tabs: p.tabs.map((t) => {
        const path = rebasePath(t.path, from, to);
        return path === t.path ? t : { ...t, path };
      }),
    });
    const panels = [follow(g.state.panels[0]), follow(g.state.panels[1])] as const;
    next = setGroupState(next, box, { ...g.state, panels });
  });
  return next;
}

function parseItems(value: unknown): GroupItem[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((x): GroupItem[] => {
    if (typeof x !== 'object' || x === null) return [];
    const { path, title } = x as { path?: unknown; title?: unknown };
    if (typeof path !== 'string' || !path.trim()) return [];
    return [item(path, typeof title === 'string' ? title : undefined)];
  });
}

function parsePanel(value: unknown): GroupPanel {
  const p = (typeof value === 'object' && value !== null ? value : {}) as { tabs?: unknown; active?: unknown };
  const tabs = parseItems(p.tabs);
  const active = Number.isInteger(p.active)
    ? Math.min(Math.max(0, p.active as number), Math.max(0, tabs.length - 1))
    : 0;
  return { tabs, active };
}

/** A list of tabs from an older version: they become the left panel of the group. */
function fromList(items: GroupItem[]): GroupState | null {
  return items.length
    ? {
        panels: [
          { tabs: items, active: 0 },
          { tabs: [], active: 0 },
        ],
        rightShown: true,
      }
    : null;
}

function parseState(value: unknown): GroupState | null {
  if (typeof value !== 'object' || value === null) return null;
  const s = value as { panels?: unknown; rightShown?: unknown };
  if (!Array.isArray(s.panels) || s.panels.length !== 2) return null;
  const panels = [parsePanel(s.panels[0]), parsePanel(s.panels[1])] as const;
  if (!panels[0].tabs.length && !panels[1].tabs.length) return null;
  return { panels, rightShown: s.rightShown !== false };
}

/**
 * Reads the saved groups. Groups of v0.1.7 (a tab list each) and, with nothing saved, the stash
 * lists of v0.1.5–0.1.6 (`legacy`) become groups whose left panel has those tabs.
 */
export function parseGroups(value: unknown, legacy: unknown[] = []): TabGroups {
  const saved = Array.isArray(value) ? value : null;
  // As many as were saved (at least one); three on the first run.
  const count = saved ? Math.min(MAX_GROUPS, Math.max(1, saved.length)) : DEFAULT_GROUPS;
  return Array.from({ length: count }, (_, i): TabGroup => {
    if (!saved) return { name: '', state: fromList(parseItems(legacy[i])), collapsed: false };
    const g = saved[i] as { name?: unknown; state?: unknown; items?: unknown; collapsed?: unknown } | undefined;
    if (typeof g !== 'object' || g === null) return { name: '', state: null, collapsed: false };
    return {
      name: typeof g.name === 'string' ? g.name.trim() : '',
      state: 'state' in g ? parseState(g.state) : fromList(parseItems(g.items)),
      collapsed: g.collapsed === true,
    };
  });
}
