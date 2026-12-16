import { describe, expect, it } from 'vitest';
import { createMemoryFs } from './memoryFs';

const names = async (fs: ReturnType<typeof createMemoryFs>, path: string) =>
  (await fs.listDir(path)).map((e) => e.name).sort();

describe('memory disk', () => {
  it('copies with a number on a clash and keeps the source', async () => {
    const fs = createMemoryFs({ 'C:\\': { a: { 'f.txt': 1 }, b: { 'f.txt': 2 } } });
    expect(await fs.copy(['C:\\a\\f.txt'], 'C:\\b')).toEqual(['C:\\b\\f (2).txt']);
    expect(await names(fs, 'C:\\b')).toEqual(['f (2).txt', 'f.txt']);
    expect(await names(fs, 'C:\\a')).toEqual(['f.txt']);
  });

  it('moves, and moving into the same folder changes nothing', async () => {
    const fs = createMemoryFs({ 'C:\\': { a: { 'f.txt': 1 }, b: {} } });
    expect(await fs.move(['C:\\a\\f.txt'], 'C:\\a')).toEqual(['C:\\a\\f.txt']);
    expect(await fs.move(['C:\\a\\f.txt'], 'C:\\b')).toEqual(['C:\\b\\f.txt']);
    expect(await names(fs, 'C:\\a')).toEqual([]);
  });

  it('refuses a folder into itself, a taken name and bad characters', async () => {
    const fs = createMemoryFs({ 'C:\\': { a: { in: {} }, b: {} } });
    await expect(fs.move(['C:\\a'], 'C:\\a\\in')).rejects.toThrow();
    await expect(fs.createDir('C:\\', 'B')).rejects.toThrow();
    await expect(fs.rename('C:\\a', 'b')).rejects.toThrow();
    await expect(fs.rename('C:\\a', 'x?')).rejects.toThrow();
    expect(await fs.rename('C:\\a', 'A')).toBe('C:\\A');
  });

  it('trash removes the items', async () => {
    const fs = createMemoryFs({ 'C:\\': { a: {}, 'b.txt': 1 } });
    await fs.trash(['C:\\a', 'C:\\b.txt']);
    expect(await names(fs, 'C:\\')).toEqual([]);
  });
});
