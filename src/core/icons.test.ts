import { describe, expect, it, vi } from 'vitest';
import { createIconStore } from './icons';

const tick = () => new Promise((r) => setTimeout(r, 0));

describe('icon store', () => {
  it('asks for everything a render needs at once and keeps the answers', async () => {
    const load = vi.fn(async (items: { path: string }[]) => items.map((i) => (i.path.endsWith('.txt') ? 'T' : null)));
    const store = createIconStore(load, () => false);
    const seen = vi.fn();
    store.subscribe(seen);
    expect(store.get({ path: 'C:\\a.txt', isDir: false })).toBeUndefined();
    expect(store.get({ path: 'C:\\b', isDir: true })).toBeUndefined();
    expect(store.get({ path: 'C:\\A.TXT', isDir: false })).toBeUndefined();
    await tick();
    await tick();
    expect(load).toHaveBeenCalledTimes(1);
    expect(load.mock.calls[0][0]).toHaveLength(2);
    expect(store.get({ path: 'C:\\a.txt', isDir: false })).toBe('T');
    expect(store.get({ path: 'C:\\b', isDir: true })).toBeNull();
    expect(seen).toHaveBeenCalledTimes(1);
    expect(load).toHaveBeenCalledTimes(1);
  });

  it('a failed load leaves the views on their own shapes', async () => {
    const store = createIconStore(
      () => Promise.reject(new Error('x')),
      () => true,
    );
    store.get({ path: 'C:\\a', isDir: false });
    await tick();
    await tick();
    expect(store.get({ path: 'C:\\a', isDir: false })).toBeNull();
  });
});
