import { Fragment, useEffect, useRef, useState, type MouseEvent as ReactMouseEvent } from 'react';
import { addFavorite } from '../core/favorites';
import { baseName } from '../core/fs';
import {
  addToGroup,
  groupName,
  groupPlace,
  moveToGroup,
  placeGroup,
  removeFromGroup,
  renameGroup,
  setCollapsed,
  setGroupItems,
  type GroupItem,
} from '../core/tabGroups';
import { currentPath, type Side } from '../core/workspace';
import { ContextMenu, type MenuItem } from './ContextMenu';
import { FileIcon } from './FileIcon';
import { focusList, useExplorer } from './context';
import { beginDrag, onGroupItemDropped, onPlaceDropped, useDragState } from './dragging';
import { errorText, showError } from './platform';

/**
 * The sidebar's three tab groups (PRD S-5), saved tab sets for separate tasks. A tab dropped on a
 * group is added (the tab stays open); a group's tab clicked or dropped on a tab bar opens there and
 * stays in the group; dropped on another group it moves. "모두 열기" puts a group's tabs in place of
 * the focused panel's, after saving those into the group that panel opened before. Also takes the
 * tabs dropped on the favorites section, which shares the same drop handler.
 */
export function TabGroups() {
  const { fs, workspace, dispatch, groups, setGroups, setFavorites } = useExplorer();
  const drag = useDragState();
  const [menu, setMenu] = useState<{ x: number; y: number; items: MenuItem[] } | null>(null);
  /** The group whose name is being edited. */
  const [naming, setNaming] = useState<number | null>(null);
  const side = workspace.focused;
  const sideName = side === 0 ? '왼쪽' : '오른쪽';
  const copyPath = (path: string) => void navigator.clipboard?.writeText(path);
  const panelTabs = (s: Side): GroupItem[] =>
    workspace.panels[s].tabs.map((t) => ({ path: currentPath(t), ...(t.title ? { title: t.title } : {}) }));

  useEffect(
    () =>
      onPlaceDropped((place, dragged) => {
        const box = placeGroup(place);
        if (dragged.kind === 'group') {
          if (box >= 0) setGroups((g) => moveToGroup(g, dragged.box, dragged.index, box));
          return;
        }
        const tab = workspace.panels[dragged.side].tabs[dragged.index];
        if (!tab) return;
        const path = currentPath(tab);
        if (box < 0) setFavorites((f) => addFavorite(f, path));
        else setGroups((g) => addToGroup(g, box, path, tab.title));
      }),
    [workspace, setFavorites, setGroups],
  );

  /** Opens one of a group's tabs (at the end of the focused panel unless dropped somewhere); it stays in the group. */
  const openItem = (box: number, index: number, to: Side = side, at = workspace.panels[to].tabs.length) => {
    const item = groups[box]?.items[index];
    if (!item) return;
    dispatch({ type: 'openTab', side: to, index: at, path: item.path, title: item.title });
    focusList(to);
  };
  useEffect(() => onGroupItemDropped(openItem));

  /** Switches the focused panel to a group: its tabs are saved into the group it was on first. */
  const openAll = (box: number) => {
    const items = groups[box]?.items ?? [];
    if (!items.length) return;
    const prev = workspace.panels[side].group;
    if (prev !== undefined && prev !== box) {
      const tabs = panelTabs(side);
      setGroups((g) => setGroupItems(g, prev, tabs));
    }
    dispatch({ type: 'openGroup', side, group: box, tabs: [...items] });
    focusList(side);
  };

  /** The group becomes the focused panel's tabs, and the panel is on that group from now on. */
  const saveAll = (box: number) => {
    const tabs = panelTabs(side);
    setGroups((g) => setGroupItems(g, box, tabs));
    dispatch({ type: 'setGroup', side, group: box });
  };

  /** Marks the groups a dragged tab (or a group's tab, for the other groups) can go to, and the one under the mouse. */
  const dropClass = (box: number) => {
    const it = drag.item;
    const takes = it?.kind === 'tab' || (it?.kind === 'group' && it.box !== box);
    return takes ? ` drop-ready${drag.over === `p:${groupPlace(box)}` ? ' drop-on' : ''}` : '';
  };

  function openGroupMenu(e: ReactMouseEvent, box: number) {
    e.preventDefault();
    const { items, collapsed } = groups[box];
    setMenu({
      x: e.clientX,
      y: e.clientY,
      items: [
        { label: '모두 열기', disabled: !items.length, onClick: () => openAll(box) },
        { label: `${sideName} 패널의 탭 모두 저장`, onClick: () => saveAll(box) },
        'separator',
        { label: '이름 바꾸기', onClick: () => setNaming(box) },
        { label: collapsed ? '펼치기' : '접기', onClick: () => setGroups((g) => setCollapsed(g, box, !collapsed)) },
        'separator',
        {
          label: '모두 비우기',
          disabled: !items.length,
          onClick: () => setGroups((g) => setGroupItems(g, box, [])),
        },
      ],
    });
  }

  function openItemMenu(e: ReactMouseEvent, box: number, index: number, item: GroupItem) {
    e.preventDefault();
    setMenu({
      x: e.clientX,
      y: e.clientY,
      items: [
        { label: '탭으로 열기', onClick: () => openItem(box, index) },
        {
          label: 'Windows 탐색기에서 열기',
          onClick: () => void fs.open(item.path).catch((err: unknown) => showError(errorText(err))),
        },
        { label: '경로 복사', shortcut: 'Ctrl+Shift+C', onClick: () => copyPath(item.path) },
        'separator',
        ...groups.flatMap((_, to): MenuItem[] =>
          to === box
            ? []
            : [
                {
                  label: `'${groupName(groups, to)}'(으)로 옮기기`,
                  onClick: () => setGroups((g) => moveToGroup(g, box, index, to)),
                },
              ],
        ),
        { label: '그룹에서 제거', onClick: () => setGroups((g) => removeFromGroup(g, box, index)) },
      ],
    });
  }

  return (
    <>
      {groups.map((group, box) => {
        const name = groupName(groups, box);
        const place = groupPlace(box);
        const drop = dropClass(box);
        return (
          <Fragment key={place}>
            <h2
              className={`group-title${drop}`}
              data-drop-place={place}
              onContextMenu={(e) => openGroupMenu(e, box)}
              onDoubleClick={(e) => e.target === e.currentTarget && setNaming(box)}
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
                  value={group.name || name}
                  onDone={(value) => {
                    setNaming(null);
                    if (value !== null) setGroups((g) => renameGroup(g, box, value === `그룹 ${box + 1}` ? '' : value));
                  }}
                />
              ) : (
                <span className="group-name" title="두 번 클릭해 이름 바꾸기" onDoubleClick={() => setNaming(box)}>
                  🗂️ {name}
                </span>
              )}
              <span className="group-count">({group.items.length})</span>
              <button
                className="group-open"
                title={`'${name}' 탭을 ${sideName} 패널에 모두 엽니다 (지금 탭 대신)`}
                disabled={!group.items.length}
                onClick={() => openAll(box)}
              >
                모두 열기
              </button>
            </h2>
            {!group.collapsed && (
              <div className={`side-section${drop}`} data-drop-place={place}>
                {group.items.length ? (
                  <ul aria-label={name}>
                    {group.items.map((item, i) => {
                      const label = item.title || baseName(item.path);
                      return (
                        <li key={item.path}>
                          <button
                            title={`${item.path}\n클릭하거나 탭 줄로 끌어 놓으면 탭으로 엽니다 (그룹에는 남습니다)`}
                            onClick={() => openItem(box, i)}
                            onMouseDown={(e) => beginDrag(e, () => ({ kind: 'group', box, index: i, label }))}
                            onContextMenu={(e) => openItemMenu(e, box, i, item)}
                            onKeyDown={(e) => {
                              if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'c') {
                                e.preventDefault();
                                copyPath(item.path);
                              }
                            }}
                          >
                            <span className="side-icon">
                              <FileIcon path={item.path} isDir fallback="🗂️" />
                            </span>
                            {label}
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                ) : (
                  <p className="side-hint">
                    탭을 여기로 끌어 놓거나, 오른쪽 클릭 → "패널의 탭 모두 저장"으로 담으세요.
                  </p>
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
