import { normalizePath, samePath } from './fs/paths';
import { rebasePath } from './workspace';

/**
 * Tab groups (PRD S-5): three saved tab sets in the sidebar, one per task ("A 업무", "B 업무"…).
 * Opening a tab from a group leaves it in the group; a group changes only when the user adds,
 * removes, moves or saves into it. Pure state changes so they can be tested without a screen.
 */

/** A folder tab kept in a group: its folder and the name the user gave the tab, if any. */
export interface GroupItem {
  path: string;
  title?: string;
}

export interface TabGroup {
  /** The user's name for the group; empty shows the default `그룹 N`. */
  name: string;
  items: readonly GroupItem[];
  collapsed: boolean;
}

export type TabGroups = readonly TabGroup[];

export const GROUP_COUNT = 3;

/** The sidebar place a group's section is marked with (`data-drop-place`); `-1` for none. */
export const groupPlace = (box: number) => `group${box}`;
export const placeGroup = (place: string | null | undefined) => {
  const box = /^group(\d)$/.exec(place ?? '')?.[1];
  return box !== undefined && Number(box) < GROUP_COUNT ? Number(box) : -1;
};

export const groupName = (groups: TabGroups, box: number) => groups[box]?.name || `그룹 ${box + 1}`;

const emptyGroup = (): TabGroup => ({ name: '', items: [], collapsed: false });

function item(path: string, title?: string): GroupItem {
  const next: GroupItem = { path: normalizePath(path) };
  if (title?.trim()) next.title = title.trim();
  return next;
}

/** One entry per folder, the first one kept. */
function unique(items: readonly GroupItem[]): GroupItem[] {
  return items.filter((x, i) => items.findIndex((y) => samePath(x.path, y.path)) === i);
}

function withGroup(groups: TabGroups, box: number, change: (g: TabGroup) => TabGroup): TabGroups {
  return groups.map((g, i) => (i === box ? change(g) : g));
}

/** Adds a tab at the end of a group; a folder already there keeps its place and takes the new name. */
export function addToGroup(groups: TabGroups, box: number, path: string, title?: string): TabGroups {
  const next = item(path, title);
  return withGroup(groups, box, (g) => {
    const at = g.items.findIndex((x) => samePath(x.path, next.path));
    const items = at < 0 ? [...g.items, next] : g.items.map((x, i) => (i === at ? next : x));
    return { ...g, items };
  });
}

export function removeFromGroup(groups: TabGroups, box: number, index: number): TabGroups {
  return withGroup(groups, box, (g) => ({ ...g, items: g.items.filter((_, i) => i !== index) }));
}

/** Moves an entry to the end of another group. */
export function moveToGroup(groups: TabGroups, from: number, index: number, to: number): TabGroups {
  const moving = groups[from]?.items[index];
  if (!moving || from === to) return groups;
  return addToGroup(removeFromGroup(groups, from, index), to, moving.path, moving.title);
}

/** The group becomes exactly these tabs (a panel's tabs saved into it). */
export function setGroupItems(groups: TabGroups, box: number, items: readonly GroupItem[]): TabGroups {
  return withGroup(groups, box, (g) => ({ ...g, items: unique(items.map((x) => item(x.path, x.title))) }));
}

export function renameGroup(groups: TabGroups, box: number, name: string): TabGroups {
  return withGroup(groups, box, (g) => ({ ...g, name: name.trim() }));
}

export function setCollapsed(groups: TabGroups, box: number, collapsed: boolean): TabGroups {
  return withGroup(groups, box, (g) => ({ ...g, collapsed }));
}

/** A folder was renamed or moved: kept tabs of it, or of a folder inside it, follow. */
export function rebaseGroups(groups: TabGroups, from: string, to: string): TabGroups {
  const next = groups.map((g) => {
    const items = g.items.map((x) => {
      const path = rebasePath(x.path, from, to);
      return path === x.path ? x : { ...x, path };
    });
    return items.every((x, i) => x === g.items[i]) ? g : { ...g, items };
  });
  return next.every((g, i) => g === groups[i]) ? groups : next;
}

function parseItems(value: unknown): GroupItem[] {
  if (!Array.isArray(value)) return [];
  return unique(
    value.flatMap((x): GroupItem[] => {
      if (typeof x !== 'object' || x === null) return [];
      const { path, title } = x as { path?: unknown; title?: unknown };
      if (typeof path !== 'string' || !path.trim()) return [];
      return [item(path, typeof title === 'string' ? title : undefined)];
    }),
  );
}

/**
 * Reads the saved groups. Nothing saved yet: the two stash lists of v0.1.5–0.1.6 (`legacy`)
 * become the first groups, so tabs put away before are not lost.
 */
export function parseGroups(value: unknown, legacy: unknown[] = []): TabGroups {
  const saved = Array.isArray(value) ? value : null;
  return Array.from({ length: GROUP_COUNT }, (_, i): TabGroup => {
    if (!saved) return { ...emptyGroup(), items: parseItems(legacy[i]) };
    const g = saved[i] as Partial<Record<keyof TabGroup, unknown>> | undefined;
    if (typeof g !== 'object' || g === null) return emptyGroup();
    return {
      name: typeof g.name === 'string' ? g.name.trim() : '',
      items: parseItems(g.items),
      collapsed: g.collapsed === true,
    };
  });
}
