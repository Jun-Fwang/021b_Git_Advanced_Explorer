import { describe, expect, it } from 'vitest';
import {
  addToGroup,
  groupName,
  moveToGroup,
  parseGroups,
  rebaseGroups,
  removeFromGroup,
  renameGroup,
  setCollapsed,
  setGroupItems,
} from './tabGroups';

const empty = parseGroups(null);

describe('tab groups (S-5)', () => {
  it('starts with three unnamed groups and names them', () => {
    expect(empty).toHaveLength(3);
    expect(groupName(empty, 1)).toBe('그룹 2');
    const g = renameGroup(empty, 1, '  A 업무 ');
    expect(groupName(g, 1)).toBe('A 업무');
    expect(groupName(renameGroup(g, 1, ' '), 1)).toBe('그룹 2');
  });

  it('adds at the end, keeps one entry per folder, removes, moves and saves a whole panel', () => {
    let g = addToGroup(empty, 0, 'C:\\a');
    g = addToGroup(g, 0, 'D:\\b', ' 일 ');
    g = addToGroup(g, 0, 'c:\\A\\', '새 이름');
    expect(g[0].items).toEqual([
      { path: 'C:\\A', title: '새 이름' },
      { path: 'D:\\b', title: '일' },
    ]);
    expect(removeFromGroup(g, 0, 0)[0].items).toEqual([{ path: 'D:\\b', title: '일' }]);
    const moved = moveToGroup(g, 0, 1, 2);
    expect(moved[0].items.map((x) => x.path)).toEqual(['C:\\A']);
    expect(moved[2].items).toEqual([{ path: 'D:\\b', title: '일' }]);
    expect(moveToGroup(g, 0, 0, 0)).toBe(g);
    const saved = setGroupItems(g, 1, [{ path: 'E:\\' }, { path: 'e:\\', title: 'x' }, { path: 'F:\\', title: ' ' }]);
    expect(saved[1].items).toEqual([{ path: 'E:\\' }, { path: 'F:\\' }]);
    expect(setCollapsed(g, 2, true)[2].collapsed).toBe(true);
  });

  it('follows a renamed folder', () => {
    const g = setGroupItems(empty, 2, [{ path: 'C:\\a\\b' }, { path: 'C:\\ab' }]);
    const next = rebaseGroups(g, 'C:\\a', 'C:\\z');
    expect(next[2].items).toEqual([{ path: 'C:\\z\\b' }, { path: 'C:\\ab' }]);
    expect(next[0]).toBe(g[0]);
    expect(rebaseGroups(g, 'D:\\x', 'D:\\y')).toBe(g);
  });

  it('reads what was saved, and brings the old stash lists into the first groups', () => {
    const g = parseGroups([{ name: 'A', items: [{ path: 'C:\\a' }, { path: 'c:\\a' }, 3, {}], collapsed: true }, 'x']);
    expect(g[0]).toEqual({ name: 'A', items: [{ path: 'C:\\a' }], collapsed: true });
    expect(g[1]).toEqual({ name: '', items: [], collapsed: false });
    const old = parseGroups(undefined, [[{ path: 'C:\\s', title: '보관' }], [{ path: 'D:\\t' }]]);
    expect(old.map((x) => x.items)).toEqual([[{ path: 'C:\\s', title: '보관' }], [{ path: 'D:\\t' }], []]);
    // Once groups are saved, the old lists are not read again.
    expect(parseGroups([], [[{ path: 'C:\\s' }]])[0].items).toEqual([]);
  });
});
