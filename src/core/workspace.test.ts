import { describe, expect, it } from 'vitest';
import {
  activeTab,
  createWorkspace,
  currentPath,
  fromSaved,
  nextShown,
  pairOf,
  panelName,
  reduce,
  toSaved,
  withShown,
  type Side,
  type Workspace,
} from './workspace';

const paths = (ws: Workspace, side: Side) => ws.panels[side].tabs.map(currentPath);
const shown = (ws: Workspace, side: Side) => currentPath(activeTab(ws.panels[side]));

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
    let ws = createWorkspace(['A:\\', 'B:\\'], ['D:\\'], 0, '1');
    ws = reduce(ws, { type: 'openTab', side: 0, index: 1, path: 'C:\\x', title: '보관' });
    expect(paths(ws, 0)).toEqual(['A:\\', 'C:\\x', 'B:\\']);
    expect(ws.panels[0].active).toBe(1);
    expect(ws.panels[0].tabs[1].title).toBe('보관');
    ws = reduce(ws, { type: 'openTab', side: 1, index: 99, path: 'E:\\' });
    expect(paths(ws, 1)).toEqual(['D:\\', 'E:\\']);
    expect(ws.focused).toBe(1);
    expect(ws.layout).toBe('2h');
  });

  it('switches to a tab group: both panels show what it kept, and the group is saved (S-6)', () => {
    let ws = createWorkspace(['A:\\', 'B:\\'], ['D:\\'], 1);
    expect(ws.group).toBe(0);
    // Nothing kept: the tabs stay, only the group changes.
    expect(reduce(ws, { type: 'switchGroup', group: 0, state: null })).toBe(ws);
    ws = reduce(ws, { type: 'switchGroup', group: 2, state: null });
    expect(ws.group).toBe(2);
    expect(paths(ws, 0)).toEqual(['A:\\', 'B:\\']);
    ws = reduce(ws, {
      type: 'switchGroup',
      group: 1,
      state: {
        panels: [
          { tabs: [{ path: 'X:\\', title: '일' }, { path: 'Y:\\' }], active: 1 },
          { tabs: [], active: 0 },
        ],
        layout: '1',
      },
    });
    expect(paths(ws, 0)).toEqual(['X:\\', 'Y:\\']);
    expect(ws.panels[0].active).toBe(1);
    expect(ws.panels[0].tabs[0].title).toBe('일');
    // A side the group kept nothing for keeps its tabs; a hidden right panel takes the focus away.
    expect(paths(ws, 1)).toEqual(['D:\\']);
    expect(ws).toMatchObject({ group: 1, layout: '1', focused: 0 });
    const saved = JSON.parse(JSON.stringify(toSaved(ws)));
    expect(fromSaved(saved, start).group).toBe(1);
    // Nothing saved: v0.1.7's panel group, else the given pick.
    delete saved.group;
    expect(fromSaved(saved, start, () => 2).group).toBe(2);
    saved.panels[1].group = 0;
    expect(fromSaved(saved, start, () => 2).group).toBe(0);
    expect(fromSaved(null, start, () => 1).group).toBe(1);
    // A deleted group before the window's moves its index up; one after it changes nothing.
    expect(reduce(ws, { type: 'groupRemoved', box: 0 }).group).toBe(0);
    expect(reduce(ws, { type: 'groupRemoved', box: 2 })).toBe(ws);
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
    ws = reduce(ws, { type: 'toggleSplit' });
    expect(ws).toMatchObject({ layout: '1', focused: 0 });
    expect(reduce(ws, { type: 'toggleSplit' }).layout).toBe('2h');
  });

  it('Ctrl+D goes back to the last split layout, which is saved (V-12)', () => {
    let ws = reduce(start, { type: 'setLayout', layout: '4' });
    ws = reduce(ws, { type: 'toggleSplit' });
    expect(ws).toMatchObject({ layout: '1', split: '4' });
    expect(reduce(ws, { type: 'toggleSplit' }).layout).toBe('4');
    expect(fromSaved(JSON.parse(JSON.stringify(toSaved(ws))), start)).toMatchObject({ layout: '1', split: '4' });
    expect(
      fromSaved({ panels: [{ paths: ['E:\\'] }, { paths: ['F:\\'] }], focused: 0, layout: '2v' }, start).split,
    ).toBe('2v');
    expect(createWorkspace(['C:\\'], ['D:\\'], 0, '1').split).toBe('2h');
  });

  it('splits into up to four panels; hidden ones keep their tabs (V-11)', () => {
    expect(start.panels.map((p) => currentPath(activeTab(p)))).toEqual(['C:\\', 'D:\\', 'C:\\', 'D:\\']);
    let ws = reduce(start, { type: 'newTab', side: 2, path: 'C:\\low' });
    // A tab opened in a hidden panel shows it: the smallest layout with both.
    expect(ws).toMatchObject({ layout: '4', focused: 2 });
    ws = reduce(ws, { type: 'setLayout', layout: '2v' });
    expect(ws.focused).toBe(2);
    ws = reduce(ws, { type: 'setLayout', layout: '2h' });
    expect(ws.focused).toBe(0);
    expect(paths(ws, 2)).toEqual(['C:\\', 'C:\\low']);
    expect(reduce(ws, { type: 'setLayout', layout: '2h' })).toBe(ws);
    expect(withShown('1', 1)).toBe('2h');
    expect(withShown('1', 2)).toBe('2v');
    expect(withShown('2h', 2)).toBe('4');
    expect(withShown('2v', 3)).toBe('4');
    // The other panel is the one beside it, or above/below when stacked; Tab goes in reading order.
    expect([pairOf(0, '4'), pairOf(1, '4'), pairOf(2, '4'), pairOf(3, '4')]).toEqual([1, 0, 3, 2]);
    expect([pairOf(0, '2v'), pairOf(2, '2v'), pairOf(0, '2h')]).toEqual([2, 0, 1]);
    expect([nextShown(0, '4'), nextShown(1, '4'), nextShown(3, '4'), nextShown(0, '2v'), nextShown(0, '1')]).toEqual([
      1, 2, 0, 2, 0,
    ]);
    expect([panelName(0, '2h'), panelName(2, '2v'), panelName(3, '4'), panelName(0, '1')]).toEqual([
      '왼쪽',
      '아래',
      '오른쪽 아래',
      '패널',
    ]);
    // Saved with the layout; a window saved with two panels gets the lower two from the fallback.
    const back = fromSaved(JSON.parse(JSON.stringify(toSaved(reduce(ws, { type: 'setLayout', layout: '4' })))), start);
    expect(back.layout).toBe('4');
    expect(paths(back, 2)).toEqual(['C:\\', 'C:\\low']);
    const old = fromSaved(
      {
        panels: [
          { paths: ['E:\\'], active: 0 },
          { paths: ['F:\\'], active: 0 },
        ],
        focused: 1,
        rightShown: true,
      },
      start,
    );
    expect(old).toMatchObject({ layout: '2h', focused: 1 });
    expect(paths(old, 1)).toEqual(['F:\\']);
    expect(paths(old, 3)).toEqual(['D:\\']);
    expect(
      fromSaved({ panels: [{ paths: ['E:\\'] }, { paths: ['F:\\'] }], focused: 1, rightShown: false }, start),
    ).toMatchObject({
      layout: '1',
      focused: 0,
    });
  });

  it('saves and restores the open folders, and ignores broken data', () => {
    let ws = reduce(start, { type: 'newTab', side: 1, path: 'D:\\x' });
    ws = reduce(ws, { type: 'toggleSplit' });
    const restored = fromSaved(JSON.parse(JSON.stringify(toSaved(ws))), start);
    expect(paths(restored, 1)).toEqual(['D:\\', 'D:\\x']);
    expect(restored.panels[1].active).toBe(1);
    expect(restored.layout).toBe('1');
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
