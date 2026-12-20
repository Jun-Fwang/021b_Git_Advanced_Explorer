import { describe, expect, it } from 'vitest';
import { addToStash, parseStash, rebaseStash, removeFromStash } from './stash';

describe('stash', () => {
  it('puts tabs on top, keeps a name, and keeps one entry per folder', () => {
    let s = addToStash([], 'C:\\a');
    s = addToStash(s, 'D:\\b', '  일 ');
    expect(s).toEqual([{ path: 'D:\\b', title: '일' }, { path: 'C:\\a' }]);
    s = addToStash(s, 'c:\\A\\');
    expect(s.map((x) => x.path)).toEqual(['C:\\A', 'D:\\b']);
    expect(removeFromStash(s, 0)).toEqual([{ path: 'D:\\b', title: '일' }]);
  });

  it('follows a renamed folder and reads what was saved', () => {
    const s = [{ path: 'C:\\a\\b' }, { path: 'C:\\ab' }];
    expect(rebaseStash(s, 'C:\\a', 'C:\\z')).toEqual([{ path: 'C:\\z\\b' }, { path: 'C:\\ab' }]);
    expect(rebaseStash(s, 'D:\\x', 'D:\\y')).toBe(s);
    expect(
      parseStash([{ path: 'C:\\a', title: '이름' }, { path: 'c:\\a' }, 3, { title: 'x' }, { path: 'D:\\' }]),
    ).toEqual([{ path: 'C:\\a', title: '이름' }, { path: 'D:\\' }]);
    expect(parseStash('nope')).toEqual([]);
  });
});
