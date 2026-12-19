import { useSyncExternalStore, type ReactNode } from 'react';
import { fileSystem } from '../core/fs';
import { createIconStore } from '../core/icons';

/** Sharp icons on a scaled screen (or zoomed app): Windows' 32px icon drawn at 16px. */
const LARGE = '(min-resolution: 1.5dppx)';
const large = () => window.matchMedia(LARGE).matches;

const icons = createIconStore(fileSystem.icons, large);
window.matchMedia(LARGE).addEventListener('change', () => icons.clear());

/**
 * The icon Windows shows for this item (PRD V-10), like 021. Until it is known, or where
 * there is none (the demo disk), `fallback` is drawn instead.
 */
export function FileIcon({ path, isDir, fallback }: { path: string; isDir: boolean; fallback: ReactNode }) {
  useSyncExternalStore(icons.subscribe, icons.version);
  const url = icons.get({ path, isDir });
  if (!url) return fallback;
  return <img className="shell-icon" src={url} alt="" draggable={false} />;
}
