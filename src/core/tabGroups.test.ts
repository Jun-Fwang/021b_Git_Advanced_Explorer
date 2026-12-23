import { describe, expect, it } from 'vitest';
import {
  addGroup,
  addToGroup,
  firstEmptyGroup,
  groupName,
  groupTabCount,
  MAX_GROUPS,
  parseGroups,
  placeGroup,
  rebaseGroups,
  removeFromGroup,
  removeGroup,
  renameGroup,
  setCollapsed,
  setGroupState,
  snapshot,
  type GroupState,
} from './tabGroups';
import { createWorkspace, reduce } from './workspace';

const empty = parseGroups(null);
const none = { tabs: [], active: 0 };
const state = (left: string[], right: string[] = [], active = 0): GroupState => ({
  panels: [
    { tabs: left.map((path) => ({ path })), active },
    { tabs: right.map((path) => ({ path })), active: 0 },
    none,
    none,
  ],
  layout: '2h',
});

describe('tab groups (S-6)', () => {
  it('starts with three empty unnamed groups and names them', () => {
    expect(empty).toHaveLength(3);
    expect(empty.every((g) => g.state === null)).toBe(true);
    expect(groupName(empty, 1)).toBe('그룹 2');
    const g = renameGroup(empty, 1, '  알렉산드리아 ');
    expect(groupName(g, 1)).toBe('알렉산드리아');
    expect(groupName(renameGroup(g, 1, ' '), 1)).toBe('그룹 2');
    expect(setCollapsed(g, 2, true)[2].collapsed).toBe(true);
  });

  it('keeps both panels of the window, and the same groups when nothing changed', () => {
    let ws = createWorkspace(['C:\\a', 'D:\\'], ['E:\\']);
    ws = reduce(ws, { type: 'renameTab', side: 0, index: 1, title: '자료' });
    ws = reduce(ws, { type: 'selectTab', side: 0, index: 1 });
    const s = snapshot(ws);
    expect(s).toEqual({
      panels: [
        { tabs: [{ path: 'C:\\a' }, { path: 'D:\\', title: '자료' }], active: 1 },
        { tabs: [{ path: 'E:\\' }], active: 0 },
        { tabs: [{ path: 'C:\\a' }, { path: 'D:\\' }], active: 0 },
        { tabs: [{ path: 'E:\\' }], active: 0 },
      ],
      layout: '2h',
    });
    const g = setGroupState(empty, 0, s);
    // Only the shown panels count.
    expect(groupTabCount(g[0])).toBe(3);
    expect(groupTabCount({ ...g[0], state: { ...s, layout: '4' } })).toBe(6);
    expect(setGroupState(g, 0, snapshot(ws))).toBe(g);
    expect(firstEmptyGroup(g)).toBe(1);
    expect(firstEmptyGroup(g.map((x) => ({ ...x, state: s })))).toBe(0);
  });

  it('adds a tab to one side, removes tabs, and follows a renamed folder', () => {
    let g = addToGroup(empty, 1, 1, 'C:\\a', ' 일 ');
    expect(g[1].state).toEqual({
      panels: [none, { tabs: [{ path: 'C:\\a', title: '일' }], active: 0 }, none, none],
      layout: '2h',
    });
    expect(addToGroup(g, 1, 1, 'c:\\A\\')).toBe(g);
    // A tab added to a lower panel makes the group show it.
    expect(addToGroup(g, 1, 2, 'D:\\')[1].state?.layout).toBe('4');
    g = setGroupState(g, 0, state(['C:\\a\\b', 'D:\\', 'E:\\'], [], 2));
    const removed = removeFromGroup(g, 0, 0, 0);
    expect(removed[0].state?.panels[0]).toEqual({ tabs: [{ path: 'D:\\' }, { path: 'E:\\' }], active: 1 });
    expect(removeFromGroup(g, 1, 1, 0)[1].state).toBeNull();
    const moved = rebaseGroups(g, 'C:\\a', 'C:\\z');
    expect(moved[0].state?.panels[0].tabs[0].path).toBe('C:\\z\\b');
    expect(moved[1].state?.panels[1].tabs[0].path).toBe('C:\\z');
    expect(rebaseGroups(g, 'Q:\\x', 'Q:\\y')).toBe(g);
  });

  it('reads what was saved, and brings older versions in as the left panel', () => {
    const g = parseGroups([
      { name: 'A', state: { panels: [{ tabs: [{ path: 'C:\\a' }, 3], active: 9 }, {}], rightShown: false } },
      { name: 'B', items: [{ path: 'D:\\b', title: '옛' }], collapsed: true },
      { state: { panels: [{ tabs: [] }, { tabs: [] }] } },
    ]);
    expect(g[0]).toEqual({
      name: 'A',
      state: { panels: [{ tabs: [{ path: 'C:\\a' }], active: 0 }, none, none, none], layout: '1' },
      collapsed: false,
    });
    const four = parseGroups([{ state: { panels: [{}, {}, {}, { tabs: [{ path: 'Z:\\' }] }], layout: '4' } }]);
    expect(four[0].state).toEqual({ panels: [none, none, none, { tabs: [{ path: 'Z:\\' }], active: 0 }], layout: '4' });
    expect(g[1].state?.panels[0].tabs).toEqual([{ path: 'D:\\b', title: '옛' }]);
    expect(g[1].collapsed).toBe(true);
    expect(g[2].state).toBeNull();
    const old = parseGroups(undefined, [[{ path: 'C:\\s' }], 'x']);
    expect(old[0].state?.panels[0].tabs).toEqual([{ path: 'C:\\s' }]);
    expect(old[1].state).toBeNull();
  });

  it('adds and deletes groups, and keeps more than three when saved (S-7)', () => {
    let g = addGroup(empty);
    expect(g).toHaveLength(4);
    expect(groupName(g, 3)).toBe('그룹 4');
    g = renameGroup(g, 3, '넷');
    const removed = removeGroup(g, 1);
    expect(removed.map((x) => x.name)).toEqual(['', '', '넷']);
    expect(removeGroup(g, 9)).toBe(g);
    expect(removeGroup([empty[0]], 0)).toHaveLength(1);
    let full = empty;
    while (full.length < MAX_GROUPS) full = addGroup(full);
    expect(addGroup(full)).toBe(full);
    expect(parseGroups(JSON.parse(JSON.stringify(g)))).toHaveLength(4);
    expect(parseGroups([{ name: 'a' }])).toHaveLength(1);
    expect(parseGroups(null)).toHaveLength(3);
    expect(placeGroup('group12')).toBe(12);
    expect(placeGroup('favorites')).toBe(-1);
  });
});
