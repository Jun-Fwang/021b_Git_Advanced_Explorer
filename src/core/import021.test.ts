import { describe, expect, it } from 'vitest';
import { isEmptyLegacy, mergeLegacy, parseLegacy021 } from './import021';

describe('import from 021 (U-4)', () => {
  it('reads favorites, tabs and memos in 021 file formats', () => {
    const got = parseLegacy021({
      favorites: JSON.stringify({ version: 1, items: [{ text: '📁 작업', path: 'D:/작업' }, { text: 'x' }, 3] }),
      tabs: JSON.stringify({
        version: 1,
        left: { paths: ['C:/Users', 'D:/작업/'], current_index: 1 },
        right: { paths: [], current_index: 0 },
        active_side: 'right',
      }),
      memos: '\uFEFF' + JSON.stringify({ 'D:/작업/a.txt': '중요', 'D:/b': '', 'D:/c': 5 }),
    });
    expect(got.favorites).toEqual(['D:\\작업']);
    expect(got.memos).toEqual({ 'D:/작업/a.txt': '중요' });
    expect(got.tabs).toEqual({
      panels: [
        { paths: ['C:\\Users', 'D:\\작업'], active: 1 },
        { paths: [], active: 0 },
      ],
      focused: 0,
      rightShown: false,
    });
  });

  it('skips broken or missing files', () => {
    const got = parseLegacy021({ favorites: '{not json', tabs: '[]' });
    expect(isEmptyLegacy(got)).toBe(true);
  });

  it('merges without overwriting what 021b already has', () => {
    const legacy = parseLegacy021({
      favorites: JSON.stringify({ items: [{ path: 'D:\\작업' }, { path: 'E:\\사진' }] }),
      memos: JSON.stringify({ 'D:/a.txt': '021 메모', 'D:/b.txt': '새 메모' }),
    });
    const got = mergeLegacy(['d:\\작업'], { 'd:\\a.txt': '021b 메모' }, legacy);
    expect(got.favorites).toEqual(['d:\\작업', 'E:\\사진']);
    expect(got.memos).toEqual({ 'd:\\a.txt': '021b 메모', 'd:\\b.txt': '새 메모' });
  });
});
