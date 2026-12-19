import { describe, expect, it } from 'vitest';
import { buildRows, filterEntries, formatBytes, formatSize, freeName, sortEntries, typeLabel } from './entries';
import type { FsEntry } from './fs/types';

const entry = (name: string, isDir = false, size = 0, modified = 0, hidden = false): FsEntry => ({
  name,
  path: `C:\\${name}`,
  isDir,
  size,
  modified,
  hidden,
});

describe('entries', () => {
  const list = [entry('b10.txt', false, 5, 3), entry('Zoo', true), entry('b2.txt', false, 50, 1), entry('apps', true)];

  it('puts folders first and compares numbers like Windows', () => {
    expect(sortEntries(list, { key: 'name', desc: false }).map((e) => e.name)).toEqual([
      'apps',
      'Zoo',
      'b2.txt',
      'b10.txt',
    ]);
  });

  it('keeps folders first when sorting descending or by another column', () => {
    expect(sortEntries(list, { key: 'size', desc: true }).map((e) => e.name)).toEqual([
      'Zoo',
      'apps',
      'b2.txt',
      'b10.txt',
    ]);
    expect(sortEntries(list, { key: 'modified', desc: false }).map((e) => e.name)).toEqual([
      'apps',
      'Zoo',
      'b2.txt',
      'b10.txt',
    ]);
  });

  it('filters by name and hides hidden items unless asked', () => {
    const items = [entry('a.txt'), entry('.git', true, 0, 0, true), entry('B.TXT')];
    expect(filterEntries(items, 'txt', false).map((e) => e.name)).toEqual(['a.txt', 'B.TXT']);
    expect(filterEntries(items, '', true)).toHaveLength(3);
    expect(filterEntries(items, 'b', false).map((e) => e.name)).toEqual(['B.TXT']);
  });

  it('builds rows with unfolded folders, and the filter looks inside them', () => {
    const order = { key: 'name' as const, desc: false };
    const top = [entry('src', true), entry('docs', true), entry('readme.md')];
    const open = new Map([
      ['c:\\src', [entry('main.ts'), entry('util', true)]],
      ['c:\\util', [entry('readme.txt')]],
      ['c:\\docs', [entry('guide.md')]],
    ]);
    const names = (text: string) => buildRows(top, open, text, false, order).map((r) => `${r.depth}${r.entry.name}`);
    expect(names('')).toEqual(['0docs', '1guide.md', '0src', '1util', '2readme.txt', '1main.ts', '0readme.md']);
    // A match deep inside keeps the folders on the way; others go.
    expect(names('readme')).toEqual(['0src', '1util', '2readme.txt', '0readme.md']);
    // A folder whose name matches shows everything it holds.
    expect(names('doc')).toEqual(['0docs', '1guide.md']);
    expect(names('zzz')).toEqual([]);
  });

  it('formats sizes like Windows Explorer', () => {
    expect(formatSize(entry('a', false, 0))).toBe('0 KB');
    expect(formatSize(entry('a', false, 1))).toBe('1 KB');
    expect(formatSize(entry('a', false, 5 * 1024 * 1024))).toBe('5,120 KB');
    expect(formatSize(entry('d', true))).toBe('');
    expect(formatBytes(1536)).toBe('1.5 KB');
    expect(formatBytes(12)).toBe('12 B');
  });

  it('labels types by extension', () => {
    expect(typeLabel(entry('a.docx'))).toBe('DOCX 파일');
    expect(typeLabel(entry('Makefile'))).toBe('파일');
    expect(typeLabel(entry('x.y', true))).toBe('파일 폴더');
  });

  it('numbers a taken name before the extension', () => {
    expect(freeName('새 폴더', true, ['새 폴더', '새 폴더 (2)'])).toBe('새 폴더 (3)');
    expect(freeName('a.txt', false, ['A.TXT'])).toBe('a (2).txt');
    expect(freeName('a.txt', false, [])).toBe('a.txt');
    expect(freeName('v1.0', true, ['v1.0'])).toBe('v1.0 (2)');
  });
});
