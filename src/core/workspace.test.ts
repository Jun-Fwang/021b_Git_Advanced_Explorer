import { describe, expect, it } from 'vitest';
import { activeTab, createWorkspace, currentPath, fromSaved, reduce, toSaved, type Workspace } from './workspace';

const paths = (ws: Workspace, side: 0 | 1) => ws.panels[side].tabs.map(currentPath);
const shown = (ws: Workspace, side: 0 | 1) => currentPath(activeTab(ws.panels[side]));

describe('workspace', () => {
  const start = createWorkspace(['C:\\'], ['D:\\']);

  it('keeps a history per tab, and going somewhere new drops the forward part', () => {
    let ws = reduce(start, { type: 'navigate', side: 0, path: 'C:\\a' });
    ws = reduce(ws, { type: 'navigate', side: 0, path: 'C:\\a\\b' });
    ws = reduce(ws, { type: 'back', side: 0 });
    expect(shown(ws, 0)).toBe('C:\\a');
    ws = reduce(ws, { type: 'forward', side: 0 });
    expect(shown(ws, 0)).toBe('C:\\a\\b');
    ws = reduce(ws, { type: 'back', side: 0 });
    ws = reduce(ws, { type: 'navigate', side: 0, path: 'C:\\c' });
    ws = reduce(ws, { type: 'forward', side: 0 });
    expect(shown(ws, 0)).toBe('C:\\c');
    expect(shown(ws, 1)).toBe('D:\\');
  });

  it('opens a stored tab at a place in a panel, with its name, and shows that panel (S-4)', () => {
    let ws = createWorkspace(['A:\\', 'B:\\'], ['D:\\'], 0, false);
    ws = reduce(ws, { type: 'openTab', side: 0, index: 1, path: 'C:\\x', title: '보관' });
    expect(paths(ws, 0)).toEqual(['A:\\', 'C:\\x', 'B:\\']);
    expect(ws.panels[0].active).toBe(1);
    expect(ws.panels[0].tabs[1].title).toBe('보관');
    ws = reduce(ws, { type: 'openTab', side: 1, index: 99, path: 'E:\\' });
    expect(paths(ws, 1)).toEqual(['D:\\', 'E:\\']);
    expect(ws.focused).toBe(1);
    expect(ws.rightShown).toBe(true);
  });

  it("opens a tab group in place of a panel's tabs and remembers it (S-5)", () => {
    let ws = createWorkspace(['A:\\', 'B:\\'], ['D:\\'], 0, false);
    expect(reduce(ws, { type: 'openGroup', side: 0, group: 1, tabs: [] })).toBe(ws);
    ws = reduce(ws, { type: 'selectTab', side: 0, index: 1 });
    ws = reduce(ws, {
      type: 'openGroup',
      side: 1,
      group: 2,
      tabs: [{ path: 'X:\\', title: ' 일 ' }, { path: 'Y:\\' }],
    });
    expect(paths(ws, 1)).toEqual(['X:\\', 'Y:\\']);
    expect(ws.panels[1]).toMatchObject({ active: 0, group: 2 });
    expect(ws.panels[1].tabs[0].title).toBe('일');
    expect(ws.focused).toBe(1);
    expect(ws.rightShown).toBe(true);
    // Other changes keep the group; it is saved between runs.
    ws = reduce(ws, { type: 'newTab', side: 1, path: 'Z:\\' });
    ws = reduce(ws, { type: 'closeOtherTabs', side: 1, index: 2 });
    expect(ws.panels[1].group).toBe(2);
    expect(fromSaved(JSON.parse(JSON.stringify(toSaved(ws))), start).panels[1].group).toBe(2);
    expect(reduce(ws, { type: 'setGroup', side: 0, group: 1 }).panels[0].group).toBe(1);
    ws = reduce(ws, { type: 'setGroup', side: 1, group: undefined });
    expect(ws.panels[1].group).toBeUndefined();
    expect(toSaved(ws).panels[1]).not.toHaveProperty('group');
  });

  it('closes the other tabs and keeps a renamed tab name until the tab goes elsewhere (T-5, T-8)', () => {
    let ws = createWorkspace(['A:\\', 'B:\\', 'C:\\'], ['D:\\']);
    ws = reduce(ws, { type: 'renameTab', side: 0, index: 1, title: '  작업  ' });
    expect(ws.panels[0].tabs[1].title).toBe('작업');
    const saved = fromSaved(JSON.parse(JSON.stringify(toSaved(ws))), start);
    expect(saved.panels[0].tabs.map((t) => t.title ?? null)).toEqual([null, '작업', null]);
    ws = reduce(ws, { type: 'closeOtherTabs', side: 0, index: 1 });
    expect(paths(ws, 0)).toEqual(['B:\\']);
    expect(ws.panels[0].active).toBe(0);
    ws = reduce(ws, { type: 'navigate', side: 0, path: 'B:\\x' });
    expect(activeTab(ws.panels[0]).title).toBeUndefined();
    ws = reduce(ws, { type: 'renameTab', side: 0, index: 0, title: '이름' });
    ws = reduce(ws, { type: 'renameTab', side: 0, index: 0, title: ' ' });
    expect(activeTab(ws.panels[0]).title).toBeUndefined();
  });

  it('opening the shown folder again adds no history', () => {
    const ws = reduce(start, { type: 'navigate', side: 0, path: 'c:\\' });
    expect(activeTab(ws.panels[0]).history).toHaveLength(1);
  });

  it('opens and closes tabs, never the last one', () => {
    let ws = reduce(start, { type: 'newTab', side: 0, path: 'C:\\x' });
    expect(paths(ws, 0)).toEqual(['C:\\', 'C:\\x']);
    expect(ws.panels[0].active).toBe(1);
    ws = reduce(ws, { type: 'closeTab', side: 0, index: 1 });
    expect(paths(ws, 0)).toEqual(['C:\\']);
    ws = reduce(ws, { type: 'closeTab', side: 0, index: 0 });
    expect(paths(ws, 0)).toEqual(['C:\\']);
  });

  it('closing a tab before the active one keeps the same tab shown', () => {
    let ws = createWorkspace(['A:\\', 'B:\\', 'C:\\'], ['D:\\']);
    ws = reduce(ws, { type: 'selectTab', side: 0, index: 2 });
    ws = reduce(ws, { type: 'closeTab', side: 0, index: 0 });
    expect(shown(ws, 0)).toBe('C:\\');
  });

  it('moves a tab within a panel and to the other panel', () => {
    let ws = createWorkspace(['A:\\', 'B:\\', 'C:\\'], ['D:\\']);
    ws = reduce(ws, { type: 'moveTab', from: 0, index: 0, to: 0, toIndex: 3 });
    expect(paths(ws, 0)).toEqual(['B:\\', 'C:\\', 'A:\\']);
    ws = reduce(ws, { type: 'moveTab', from: 0, index: 1, to: 1, toIndex: 0 });
    expect(paths(ws, 0)).toEqual(['B:\\', 'A:\\']);
    expect(paths(ws, 1)).toEqual(['C:\\', 'D:\\']);
    expect(ws.focused).toBe(1);
    expect(shown(ws, 1)).toBe('C:\\');
  });

  it('does not move away the only tab of a panel', () => {
    const ws = reduce(start, { type: 'moveTab', from: 0, index: 0, to: 1, toIndex: 0 });
    expect(ws).toBe(start);
  });

  it('hiding the right panel moves focus to the left', () => {
    let ws = reduce(start, { type: 'focus', side: 1 });
    ws = reduce(ws, { type: 'toggleRight' });
    expect(ws).toMatchObject({ rightShown: false, focused: 0 });
  });

  it('saves and restores the open folders, and ignores broken data', () => {
    let ws = reduce(start, { type: 'newTab', side: 1, path: 'D:\\x' });
    ws = reduce(ws, { type: 'toggleRight' });
    const restored = fromSaved(JSON.parse(JSON.stringify(toSaved(ws))), start);
    expect(paths(restored, 1)).toEqual(['D:\\', 'D:\\x']);
    expect(restored.panels[1].active).toBe(1);
    expect(restored.rightShown).toBe(false);
    expect(fromSaved(null, start)).toBe(start);
    expect(fromSaved({ panels: [{ paths: [] }, { paths: [5] }] }, start).panels).toEqual(start.panels);
  });

  it('tabs follow a renamed or moved folder, and folders inside it', () => {
    let ws = createWorkspace(['C:\\a\\b', 'C:\\ab'], ['C:\\A']);
    ws = reduce(ws, { type: 'navigate', side: 1, path: 'D:\\' });
    ws = reduce(ws, { type: 'renamePath', from: 'C:\\a', to: 'E:\\x' });
    expect(paths(ws, 0)).toEqual(['E:\\x\\b', 'C:\\ab']);
    expect(activeTab(ws.panels[1]).history).toEqual(['E:\\x', 'D:\\']);
  });

  it('a removed folder is replaced in place, without a history step', () => {
    let ws = reduce(start, { type: 'navigate', side: 0, path: 'C:\\gone' });
    ws = reduce(ws, { type: 'replaceCurrent', side: 0, path: 'C:\\' });
    expect(activeTab(ws.panels[0]).history).toEqual(['C:\\']);
    ws = reduce(ws, { type: 'navigate', side: 0, path: 'C:\\a' });
    ws = reduce(ws, { type: 'navigate', side: 0, path: 'C:\\a\\gone' });
    ws = reduce(ws, { type: 'replaceCurrent', side: 0, path: 'C:\\b' });
    expect(activeTab(ws.panels[0]).history).toEqual(['C:\\', 'C:\\a', 'C:\\b']);
    expect(shown(ws, 0)).toBe('C:\\b');
  });
});
