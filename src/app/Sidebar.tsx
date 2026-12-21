import { Fragment, useEffect, useState, type MouseEvent as ReactMouseEvent } from 'react';
import { addFavorite, moveFavorite, removeFavorite } from '../core/favorites';
import { baseName, joinPath, samePath, type Drive } from '../core/fs';
import { addToStash, removeFromStash, STASH_PLACES, stashName, type StashItem } from '../core/stash';
import { activeTab, currentPath, type Side } from '../core/workspace';
import { ContextMenu, type MenuItem } from './ContextMenu';
import { FileIcon } from './FileIcon';
import { focusList, useExplorer } from './context';
import { beginDrag, onPlaceDropped, onStashDropped, useDragState, type Place } from './dragging';
import { errorText, showError } from './platform';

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
 * Quick places, the user's favorites, the drives and two boxes of tabs put away (PRD S-1, S-2, S-4);
 * a click opens it in the focused panel. Favorites are dragged to reorder and have a menu (Explorer,
 * copy path, remove). A tab dragged onto the favorites is added there; onto a stash box it is put
 * away (closed). A stored tab dragged onto a tab bar, or clicked, opens as a tab again and leaves the
 * box; dragged onto the other box it moves there.
 */
export function Sidebar({ home, drives }: { home: string; drives: Drive[] }) {
  const { fs, workspace, dispatch, favorites, setFavorites, stashes, setStash } = useExplorer();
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

  useEffect(
    () =>
      onPlaceDropped((place, dragged) => {
        const box = STASH_PLACES.indexOf(place as (typeof STASH_PLACES)[number]);
        if (dragged.kind === 'stash') {
          const stored = stashes[dragged.box]?.[dragged.index];
          if (!stored || box < 0) return;
          setStash(dragged.box, (s) => removeFromStash(s, dragged.index));
          return setStash(box, (s) => addToStash(s, stored.path, stored.title));
        }
        const tab = workspace.panels[dragged.side].tabs[dragged.index];
        if (!tab) return;
        const path = currentPath(tab);
        if (box < 0) return setFavorites((f) => addFavorite(f, path));
        setStash(box, (s) => addToStash(s, path, tab.title));
        // A panel keeps its last tab (it always shows a folder): that one is stored but stays open.
        dispatch({ type: 'closeTab', side: dragged.side, index: dragged.index });
      }),
    [workspace, dispatch, setFavorites, stashes, setStash],
  );

  /** Opens a stored tab again (at the end of the focused panel unless dropped somewhere) and takes it out. */
  const takeOut = (box: number, index: number, to: Side = side, at = workspace.panels[to].tabs.length) => {
    const item = stashes[box]?.[index];
    if (!item) return;
    dispatch({ type: 'openTab', side: to, index: at, path: item.path, title: item.title });
    setStash(box, (s) => removeFromStash(s, index));
    focusList(to);
  };
  useEffect(() => onStashDropped((box, index, to, at) => takeOut(box, index, to, at)));

  /** Marks the sections a dragged tab (or stored tab, for the other box) can go to, and the one under the mouse. */
  const dropClass = (place: Place) => {
    const it = drag.item;
    const takes =
      it?.kind === 'tab' || (it?.kind === 'stash' && place !== 'favorites' && place !== STASH_PLACES[it.box]);
    return takes ? ` drop-ready${drag.over === `p:${place}` ? ' drop-on' : ''}` : '';
  };

  function openStashMenu(e: ReactMouseEvent, box: number, index: number, item: StashItem) {
    const other = 1 - box;
    e.preventDefault();
    setMenu({
      x: e.clientX,
      y: e.clientY,
      items: [
        { label: '탭으로 열기', onClick: () => takeOut(box, index) },
        {
          label: 'Windows 탐색기에서 열기',
          onClick: () => void fs.open(item.path).catch((err: unknown) => showError(errorText(err))),
        },
        { label: '경로 복사', shortcut: 'Ctrl+Shift+C', onClick: () => copyPath(item.path) },
        'separator',
        {
          label: `${stashName(other)}(으)로 옮기기`,
          onClick: () => {
            setStash(box, (s) => removeFromStash(s, index));
            setStash(other, (s) => addToStash(s, item.path, item.title));
          },
        },
        { label: `${stashName(box)}에서 제거`, onClick: () => setStash(box, (s) => removeFromStash(s, index)) },
        { label: `${stashName(box)} 모두 비우기`, onClick: () => setStash(box, () => []) },
      ],
    });
  }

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
      <h2 className={dropClass('favorites').trim() || undefined} data-drop-place="favorites">
        ⭐ 즐겨찾기
      </h2>
      <div className={`side-section${dropClass('favorites')}`} data-drop-place="favorites">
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
      {STASH_PLACES.map((place, box) => {
        const stash = stashes[box];
        const name = stashName(box);
        return (
          <Fragment key={place}>
            <h2 className={dropClass(place).trim() || undefined} data-drop-place={place}>
              🗂️ {name}
            </h2>
            <div className={`side-section${dropClass(place)}`} data-drop-place={place}>
              {stash.length ? (
                <ul aria-label={name}>
                  {stash.map((s, i) => {
                    const label = s.title || baseName(s.path);
                    return (
                      <li key={s.path}>
                        <button
                          title={`${s.path}\n클릭하거나 탭 줄로 끌어 놓으면 탭으로 다시 엽니다`}
                          onClick={() => takeOut(box, i)}
                          onMouseDown={(e) => beginDrag(e, () => ({ kind: 'stash', box, index: i, label }))}
                          onContextMenu={(e) => openStashMenu(e, box, i, s)}
                          onKeyDown={(e) => {
                            if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'c') {
                              e.preventDefault();
                              copyPath(s.path);
                            }
                          }}
                        >
                          <span className="side-icon">
                            <FileIcon path={s.path} isDir fallback="🗂️" />
                          </span>
                          {label}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <p className="side-hint">탭을 여기로 끌어 놓으면 탭을 닫고 임시로 보관합니다.</p>
              )}
            </div>
          </Fragment>
        );
      })}
      {menu && <ContextMenu {...menu} onClose={() => setMenu(null)} />}
    </nav>
  );
}
