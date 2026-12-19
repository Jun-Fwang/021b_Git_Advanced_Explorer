import type { IconRequest } from './fs/types';

type Load = (items: IconRequest[], large: boolean) => Promise<(string | null)[]>;

/**
 * Windows' icons for the items on screen (PRD V-10). Asks for every item a render needs in
 * one batch, keeps what came back, and tells the subscribed views to draw again.
 * `undefined` = not known yet, `null` = there is none (the view draws its own shape).
 */
export function createIconStore(load: Load, large: () => boolean) {
  const known = new Map<string, string | null>();
  const wanted = new Map<string, IconRequest>();
  const listeners = new Set<() => void>();
  let version = 0;
  let scheduled = false;

  const flush = async () => {
    scheduled = false;
    const items = [...wanted.values()];
    wanted.clear();
    if (!items.length) return;
    let icons: (string | null)[];
    try {
      icons = await load(items, large());
    } catch {
      icons = items.map(() => null);
    }
    items.forEach((item, i) => known.set(key(item), icons[i] ?? null));
    version++;
    listeners.forEach((l) => l());
  };

  const key = (item: IconRequest) => `${item.isDir ? 'd' : 'f'}:${item.path.toLowerCase()}`;

  return {
    get(item: IconRequest): string | null | undefined {
      const k = key(item);
      if (known.has(k)) return known.get(k);
      if (!wanted.has(k)) {
        wanted.set(k, item);
        if (!scheduled) {
          scheduled = true;
          // After this render has asked for all its rows.
          setTimeout(() => void flush(), 0);
        }
      }
      return undefined;
    },
    /** Changes whenever new icons came in (for useSyncExternalStore). */
    version: () => version,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    /** Forgets everything, e.g. after the screen scale changed. */
    clear() {
      known.clear();
      version++;
      listeners.forEach((l) => l());
    },
  };
}
