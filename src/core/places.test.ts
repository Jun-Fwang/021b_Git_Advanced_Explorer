import { describe, expect, it } from 'vitest';
import { addFavorite, moveFavorite, parseFavorites, rebaseFavorites, removeFavorite } from './favorites';
import { getMemo, parseMemos, remapMemos, setMemo } from './memos';

describe('memos', () => {
  it('sets, reads (any case) and removes a note', () => {
    let m = setMemo({}, 'C:\\Work\\a.txt', '  할 일\n다음 주 ');
    expect(getMemo(m, 'c:\\work\\A.TXT')).toBe('할 일 다음 주');
    m = setMemo(m, 'C:\\Work\\a.txt', ' ');
    expect(m).toEqual({});
  });

  it('follows a renamed or moved folder with the notes inside it; a copy keeps both', () => {
    let m = setMemo({}, 'C:\\Work', '폴더');
    m = setMemo(m, 'C:\\Work\\a.txt', '파일');
    m = setMemo(m, 'C:\\Workshop', '다른 폴더');
    const moved = remapMemos(m, 'C:\\Work', 'D:\\Done');
    expect(getMemo(moved, 'D:\\Done')).toBe('폴더');
    expect(getMemo(moved, 'D:\\Done\\a.txt')).toBe('파일');
    expect(getMemo(moved, 'C:\\Work\\a.txt')).toBe('');
    expect(getMemo(moved, 'C:\\Workshop')).toBe('다른 폴더');
    const copied = remapMemos(m, 'C:\\Work\\a.txt', 'C:\\Work\\a (2).txt', true);
    expect(getMemo(copied, 'C:\\Work\\a.txt')).toBe('파일');
    expect(getMemo(copied, 'C:\\Work\\a (2).txt')).toBe('파일');
    expect(remapMemos(m, 'C:\\none', 'C:\\x')).toBe(m);
  });

  it('reads stored notes and skips junk', () => {
    expect(parseMemos({ 'C:/A/b.txt': ' x ', 'C:\\c': 3, '': 'y' })).toEqual({ 'c:\\a\\b.txt': 'x' });
    expect(parseMemos(null)).toEqual({});
  });
});

describe('favorites', () => {
  it('adds once, removes, reorders', () => {
    let f = addFavorite([], 'C:\\a');
    f = addFavorite(f, 'c:\\A\\');
    f = addFavorite(f, 'D:\\b');
    f = addFavorite(f, 'D:\\c');
    expect(f).toEqual(['C:\\a', 'D:\\b', 'D:\\c']);
    expect(moveFavorite(f, 2, 0)).toEqual(['D:\\c', 'C:\\a', 'D:\\b']);
    expect(moveFavorite(f, 0, 3)).toEqual(['D:\\b', 'D:\\c', 'C:\\a']);
    expect(removeFavorite(f, 'd:\\B')).toEqual(['C:\\a', 'D:\\c']);
  });

  it('follows a renamed folder and reads stored lists', () => {
    expect(rebaseFavorites(['C:\\a\\b', 'C:\\ab'], 'C:\\a', 'C:\\z')).toEqual(['C:\\z\\b', 'C:\\ab']);
    expect(parseFavorites(['C:\\a', 3, 'c:\\a', 'D:\\'])).toEqual(['C:\\a', 'D:\\']);
  });
});
