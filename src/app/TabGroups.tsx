import { Fragment, useEffect, useRef, useState, type MouseEvent as ReactMouseEvent } from 'react';
import { addFavorite } from '../core/favorites';
import { baseName } from '../core/fs';
import {
  addToGroup,
  groupName,
  groupPlace,
  groupTabCount,
  placeGroup,
  removeFromGroup,
  renameGroup,
  setCollapsed,
  setGroupState,
  type GroupItem,
} from '../core/tabGroups';
import { currentPath, type Side } from '../core/workspace';
import { ContextMenu, type MenuItem } from './ContextMenu';
import { FileIcon } from './FileIcon';
import { focusList, useExplorer } from './context';
import { beginDrag, onGroupItemDropped, onPlaceDropped, useDragState } from './dragging';
import { errorText, showError } from './platform';

const SIDE_NAME = ['왼쪽', '오른쪽'] as const;

/**
 * The sidebar's three tab groups as workspaces (PRD S-6). Each keeps the tabs of both panels; the
 * group the window is on follows the screen (App), and clicking another group's name shows what that
 * one kept. Under each name are its folders: a click sends the focused panel's current tab there,
 * a drag onto a tab bar opens it as a tab. A tab dropped on another group is added to the same side
 * of it. Also takes the tabs dropped on the favorites section, which shares the drop handler.
 */
export function TabGroups() {
  const { fs, workspace, dispatch, groups, setGroups, setFavorites } = useExplorer();
  const drag = useDragState();
  const [menu, setMenu] = useState<{ x: number; y: number; items: MenuItem[] } | null>(null);
  /** The group whose name is being edited. */
  const [naming, setNaming] = useState<number | null>(null);
  const side = workspace.focused;
  const current = workspace.group;
  const copyPath = (path: string) => void navigator.clipboard?.writeText(path);

  useEffect(
    () =>
      onPlaceDropped((place, dragged) => {
        const tab = workspace.panels[dragged.side].tabs[dragged.index];
        if (!tab) return;
        const path = currentPath(tab);
        const box = placeGroup(place);
        if (box < 0) setFavorites((f) => addFavorite(f, path));
        else if (box !== workspace.group) setGroups((g) => addToGroup(g, box, dragged.side, path, tab.title));
      }),
    [workspace, setFavorites, setGroups],
  );

  useEffect(() =>
    onGroupItemDropped((dragged, to, at) => {
      const item = groups[dragged.box]?.state?.panels[dragged.side].tabs[dragged.index];
      if (!item) return;
      dispatch({ type: 'openTab', side: to, index: at, path: item.path, title: item.title });
      focusList(to);
    }),
  );

  /** The window goes to another group: the one it is on already keeps what is shown. */
  const switchTo = (box: number) => {
    if (box === current) return;
    dispatch({ type: 'switchGroup', group: box, state: groups[box]?.state ?? null });
    focusList(groups[box]?.state?.rightShown === false ? 0 : side);
  };

  /** The focused panel's current tab goes to the folder (no new tab). */
  const goTo = (path: string) => {
    dispatch({ type: 'navigate', side, path });
    focusList(side);
  };

  /** Marks the groups a dragged tab can be added to (not the one the window is on), and the one under the mouse. */
  const dropClass = (box: number) =>
    drag.item?.kind === 'tab' && box !== current
      ? ` drop-ready${drag.over === `p:${groupPlace(box)}` ? ' drop-on' : ''}`
      : '';

  function openGroupMenu(e: ReactMouseEvent, box: number) {
    e.preventDefault();
    const { collapsed } = groups[box];
    setMenu({
      x: e.clientX,
      y: e.clientY,
      items: [
        { label: '이 그룹으로 전환', disabled: box === current, onClick: () => switchTo(box) },
        { label: '이름 바꾸기', onClick: () => setNaming(box) },
        { label: collapsed ? '펼치기' : '접기', onClick: () => setGroups((g) => setCollapsed(g, box, !collapsed)) },
        'separator',
        {
          label: '그룹 비우기',
          disabled: box === current || !groups[box].state,
          onClick: () => setGroups((g) => setGroupState(g, box, null)),
        },
      ],
    });
  }

  function openItemMenu(e: ReactMouseEvent, box: number, from: Side, index: number, item: GroupItem) {
    e.preventDefault();
    const live = box === current;
    setMenu({
      x: e.clientX,
      y: e.clientY,
      items: [
        { label: '지금 탭에서 열기', onClick: () => goTo(item.path) },
        {
          label: '새 탭으로 열기',
          onClick: () => {
            dispatch({ type: 'newTab', side, path: item.path });
            focusList(side);
          },
        },
        {
          label: 'Windows 탐색기에서 열기',
          onClick: () => void fs.open(item.path).catch((err: unknown) => showError(errorText(err))),
        },
        { label: '경로 복사', shortcut: 'Ctrl+Shift+C', onClick: () => copyPath(item.path) },
        'separator',
        live
          ? {
              label: '탭 닫기',
              disabled: workspace.panels[from].tabs.length <= 1,
              onClick: () => dispatch({ type: 'closeTab', side: from, index }),
            }
          : { label: '그룹에서 제거', onClick: () => setGroups((g) => removeFromGroup(g, box, from, index)) },
      ],
    });
  }

  return (
    <>
      {groups.map((group, box) => {
        const name = groupName(groups, box);
        const place = groupPlace(box);
        const drop = dropClass(box);
        const live = box === current;
        const panels = group.state?.panels;
        return (
          <Fragment key={place}>
            <h2
              className={`group-title${live ? ' current' : ''}${drop}`}
              data-drop-place={live ? undefined : place}
              onContextMenu={(e) => openGroupMenu(e, box)}
            >
              <button
                className="group-toggle"
                aria-label={`${name} ${group.collapsed ? '펼치기' : '접기'}`}
                aria-expanded={!group.collapsed}
                onClick={() => setGroups((g) => setCollapsed(g, box, !group.collapsed))}
              >
                {group.collapsed ? '▸' : '▾'}
              </button>
              {naming === box ? (
                <GroupNameInput
                  value={name}
                  onDone={(value) => {
                    setNaming(null);
                    if (value !== null) setGroups((g) => renameGroup(g, box, value === `그룹 ${box + 1}` ? '' : value));
                  }}
                />
              ) : (
                <button
                  className="group-name"
                  aria-current={live || undefined}
                  title={
                    live
                      ? '지금 작업 중인 그룹입니다 (양쪽 패널의 탭이 여기에 저장됩니다). 두 번 클릭해 이름 바꾸기'
                      : group.state
                        ? '누르면 지금 탭을 저장하고 이 그룹의 양쪽 패널 탭으로 바꿉니다. 두 번 클릭해 이름 바꾸기'
                        : '비어 있는 그룹: 누르면 지금 탭으로 이 그룹을 시작합니다. 두 번 클릭해 이름 바꾸기'
                  }
                  onClick={() => switchTo(box)}
                  onDoubleClick={() => setNaming(box)}
                >
                  {live ? '▶ ' : '🗂️ '}
                  {name}
                </button>
              )}
              <span className="group-count">({groupTabCount(group)})</span>
            </h2>
            {!group.collapsed && (
              <div
                className={`side-section group-body${live ? ' current' : ''}${drop}`}
                data-drop-place={live ? undefined : place}
              >
                {panels ? (
                  ([0, 1] as const).map((from) =>
                    panels[from].tabs.length && (from === 0 || group.state?.rightShown) ? (
                      <ul key={from} aria-label={`${name} ${SIDE_NAME[from]}`} className="group-side">
                        <li className="group-side-name" aria-hidden>
                          {from === 0 ? '◧' : '◨'} {SIDE_NAME[from]} 패널
                        </li>
                        {panels[from].tabs.map((item, i) => {
                          const label = item.title || baseName(item.path);
                          return (
                            <li key={`${i}:${item.path}`}>
                              <button
                                className={i === panels[from].active ? 'group-active' : undefined}
                                title={`${item.path}\n클릭: 지금 탭을 이 폴더로 · 탭 줄로 끌어 놓기: 새 탭`}
                                onClick={() => goTo(item.path)}
                                onMouseDown={(e) =>
                                  beginDrag(e, () => ({ kind: 'group', box, side: from, index: i, label }))
                                }
                                onContextMenu={(e) => openItemMenu(e, box, from, i, item)}
                                onKeyDown={(e) => {
                                  if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'c') {
                                    e.preventDefault();
                                    copyPath(item.path);
                                  }
                                }}
                              >
                                <span className="side-icon">
                                  <FileIcon path={item.path} isDir fallback="📁" />
                                </span>
                                {label}
                              </button>
                            </li>
                          );
                        })}
                      </ul>
                    ) : null,
                  )
                ) : (
                  <p className="side-hint">비어 있음. 이름을 누르면 지금 탭으로 이 그룹을 시작합니다.</p>
                )}
              </div>
            )}
          </Fragment>
        );
      })}
      {menu && <ContextMenu {...menu} onClose={() => setMenu(null)} />}
    </>
  );
}

/** Edits a group's name in place: Enter or leaving keeps it, Escape leaves it as it was. */
function GroupNameInput({ value, onDone }: { value: string; onDone: (name: string | null) => void }) {
  const done = useRef(false);
  const finish = (name: string | null) => {
    if (done.current) return;
    done.current = true;
    onDone(name);
  };
  return (
    <input
      className="group-name-input"
      aria-label="그룹 이름"
      defaultValue={value}
      autoFocus
      onFocus={(e) => e.currentTarget.select()}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === 'Enter') finish(e.currentTarget.value);
        else if (e.key === 'Escape') finish(null);
      }}
      onBlur={(e) => finish(e.currentTarget.value)}
    />
  );
}
