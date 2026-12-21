import { useState, type MouseEvent as ReactMouseEvent } from 'react';
import { moveFavorite, removeFavorite } from '../core/favorites';
import { baseName, joinPath, samePath, type Drive } from '../core/fs';
import { activeTab, currentPath } from '../core/workspace';
import { ContextMenu, type MenuItem } from './ContextMenu';
import { FileIcon } from './FileIcon';
import { focusList, useExplorer } from './context';
import { useDragState } from './dragging';
import { errorText, showError } from './platform';
import { TabGroups } from './TabGroups';

const QUICK = [
  { label: '홈', sub: '' },
  { label: '바탕 화면', sub: 'Desktop' },
  { label: '문서', sub: 'Documents' },
  { label: '다운로드', sub: 'Downloads' },
  { label: '사진', sub: 'Pictures' },
];

const DRIVE_ICON: Record<Drive['kind'], string> = { fixed: '💽', removable: '💾', network: '🌐', cdrom: '💿' };

/** Pixels the mouse must travel before a press on a favorite becomes a reorder. */
const MOVE_THRESHOLD = 5;

/**
 * Quick places, the user's favorites, the drives and the tab groups (PRD S-1, S-2, S-5); a click
 * opens it in the focused panel. Favorites are dragged to reorder and have a menu (Explorer, copy
 * path, remove); a tab dragged onto them is added (handled in `TabGroups`).
 */
export function Sidebar({ home, drives }: { home: string; drives: Drive[] }) {
  const { fs, workspace, dispatch, favorites, setFavorites } = useExplorer();
  const drag = useDragState();
  const [menu, setMenu] = useState<{ x: number; y: number; items: MenuItem[] } | null>(null);
  /** A favorite being dragged and the gap it would go to. */
  const [moving, setMoving] = useState<{ from: number; to: number } | null>(null);
  const side = workspace.focused;
  const shown = currentPath(activeTab(workspace.panels[side]));
  const go = (path: string) => {
    dispatch({ type: 'navigate', side, path });
    focusList(side);
  };
  const copyPath = (path: string) => void navigator.clipboard?.writeText(path);

  /** Marks the favorites while a tab is dragged (it is added there), and when the mouse is over them. */
  const favoritesDrop = drag.item?.kind === 'tab' ? ` drop-ready${drag.over === 'p:favorites' ? ' drop-on' : ''}` : '';

  function openMenu(e: ReactMouseEvent, path: string, favorite: boolean) {
    e.preventDefault();
    setMenu({
      x: e.clientX,
      y: e.clientY,
      items: [
        { label: '열기', onClick: () => go(path) },
        {
          label: 'Windows 탐색기에서 열기',
          onClick: () => void fs.open(path).catch((err: unknown) => showError(errorText(err))),
        },
        { label: '경로 복사', shortcut: 'Ctrl+Shift+C', onClick: () => copyPath(path) },
        ...(favorite
          ? ([
              'separator',
              { label: '즐겨찾기에서 제거', onClick: () => setFavorites((f) => removeFavorite(f, path)) },
            ] as MenuItem[])
          : []),
      ],
    });
  }

  /** Drag a favorite up or down to reorder; a short press is a click. */
  function startMove(e: ReactMouseEvent<HTMLButtonElement>, from: number) {
    if (e.button !== 0) return;
    const list = e.currentTarget.closest('ul')!;
    const startY = e.clientY;
    let to: number | null = null;
    const move = (ev: MouseEvent) => {
      if (to === null && Math.abs(ev.clientY - startY) < MOVE_THRESHOLD) return;
      const items = [...list.querySelectorAll<HTMLElement>('li')];
      const at = items.findIndex((li) => {
        const r = li.getBoundingClientRect();
        return ev.clientY < r.top + r.height / 2;
      });
      to = at < 0 ? items.length : at;
      setMoving({ from, to });
    };
    const up = () => {
      window.removeEventListener('mousemove', move);
      window.removeEventListener('mouseup', up);
      setMoving(null);
      if (to === null) return;
      const target = to;
      setFavorites((f) => moveFavorite(f, from, target));
      // The click that follows the drag must not open the favorite.
      const swallow = (ev: Event) => ev.stopPropagation();
      window.addEventListener('click', swallow, { capture: true, once: true });
      setTimeout(() => window.removeEventListener('click', swallow, { capture: true }));
    };
    window.addEventListener('mousemove', move);
    window.addEventListener('mouseup', up);
  }

  const item = (label: string, path: string, icon: string, favorite?: number) => (
    <li
      key={path}
      className={
        moving && favorite !== undefined
          ? `${moving.to === favorite ? 'drop-before' : ''}${moving.to === favorites.length && favorite === favorites.length - 1 ? ' drop-after' : ''}`
          : undefined
      }
    >
      <button
        className={samePath(shown, path) ? 'current' : ''}
        title={path}
        onClick={() => go(path)}
        onContextMenu={(e) => openMenu(e, path, favorite !== undefined)}
        onMouseDown={favorite !== undefined ? (e) => startMove(e, favorite) : undefined}
        onKeyDown={(e) => {
          if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'c') {
            e.preventDefault();
            copyPath(path);
          }
        }}
      >
        <span className="side-icon">
          <FileIcon path={path} isDir fallback={icon} />
        </span>
        {label}
      </button>
    </li>
  );
  return (
    <nav className="sidebar" aria-label="빠른 이동">
      {/* Each section is a titled box, as in 021's left panel. */}
      <h2>📌 빠른 이동</h2>
      <div className="side-section">
        <ul>{QUICK.map((q) => item(q.label, q.sub ? joinPath(home, q.sub) : home, q.sub ? '📁' : '🏠'))}</ul>
      </div>
      <h2 className={favoritesDrop.trim() || undefined} data-drop-place="favorites">
        ⭐ 즐겨찾기
      </h2>
      <div className={`side-section${favoritesDrop}`} data-drop-place="favorites">
        {favorites.length ? (
          <ul aria-label="즐겨찾기">{favorites.map((f, i) => item(baseName(f), f, '⭐', i))}</ul>
        ) : (
          <p className="side-hint">주소줄 왼쪽 ☆ 를 누르거나 폴더를 오른쪽 클릭해 즐겨찾기에 추가하세요.</p>
        )}
      </div>
      <h2>💾 드라이브</h2>
      <div className="side-section">
        <ul>{drives.map((d) => item(`${d.label} (${baseName(d.path)})`, d.path, DRIVE_ICON[d.kind]))}</ul>
      </div>
      <TabGroups />
      {menu && <ContextMenu {...menu} onClose={() => setMenu(null)} />}
    </nav>
  );
}
