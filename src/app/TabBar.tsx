import { useEffect, useRef, useState } from 'react';
import { addFavorite } from '../core/favorites';
import { baseName } from '../core/fs';
import { addToGroup, groupName, setGroupItems } from '../core/tabGroups';
import { currentPath, tabTitle, type PanelState, type Side } from '../core/workspace';
import { ContextMenu, type MenuItem } from './ContextMenu';
import { useExplorer } from './context';
import { beginDrag, onTabDropped, useDragState } from './dragging';

/**
 * The folder tabs of one panel (PRD T-2, T-3, T-5, T-8, S-5): click, middle-click to close, drag to
 * reorder, to the other panel, or to a sidebar tab group or the favorites; the menu also closes the
 * other tabs, names a tab and adds it to a group. A mark in front shows the group the panel opened.
 */
export function TabBar({ side, panel }: { side: Side; panel: PanelState }) {
  const { dispatch, groups, setGroups, setFavorites } = useExplorer();
  const [menu, setMenu] = useState<{ x: number; y: number; items: MenuItem[] } | null>(null);
  /** The tab whose name is being edited (PRD T-5). */
  const [naming, setNaming] = useState<string | null>(null);
  const drag = useDragState();
  /** Where a dragged tab would go in this bar: before the tab at this index. */
  const dropAt =
    (drag.item?.kind === 'tab' || drag.item?.kind === 'group') && drag.over?.startsWith(`t:${side}:`)
      ? Number(drag.over.slice(4))
      : null;

  useEffect(
    () => onTabDropped((from, index, to, toIndex) => dispatch({ type: 'moveTab', from, index, to, toIndex })),
    [dispatch],
  );

  const newTab = () => dispatch({ type: 'newTab', side, path: currentPath(panel.tabs[panel.active]) });

  return (
    <div
      className="tab-bar"
      role="tablist"
      onDoubleClick={(e) => e.target === e.currentTarget && newTab()}
      data-side={side}
      data-drop-tab={panel.tabs.length}
    >
      {panel.group !== undefined && groups[panel.group] && (
        <button
          className="tab-group-mark"
          title={`이 패널은 '${groupName(groups, panel.group)}' 탭 그룹을 열었습니다.\n다른 그룹을 모두 열면 지금 탭이 이 그룹에 저장됩니다.`}
          onClick={(e) => {
            const box = panel.group!;
            setMenu({
              x: e.clientX,
              y: e.clientY,
              items: [
                {
                  label: `이 패널의 탭 모두 '${groupName(groups, box)}'에 저장`,
                  onClick: () =>
                    setGroups((g) =>
                      setGroupItems(
                        g,
                        box,
                        panel.tabs.map((t) => ({ path: currentPath(t), title: t.title })),
                      ),
                    ),
                },
                {
                  label: '그룹 표시 지우기',
                  onClick: () => dispatch({ type: 'setGroup', side, group: undefined }),
                },
              ],
            });
          }}
        >
          🗂️ {groupName(groups, panel.group)}
        </button>
      )}
      {panel.tabs.map((tab, index) => {
        const path = currentPath(tab);
        const active = index === panel.active;
        return (
          <div
            key={tab.id}
            role="tab"
            aria-selected={active}
            className={`tab${active ? ' active' : ''}${dropAt === index ? ' drop-before' : ''}`}
            title={path}
            data-drop-tab={index}
            onMouseDown={(e) => {
              if (e.button !== 0) return;
              dispatch({ type: 'selectTab', side, index });
              beginDrag(e, () => ({ kind: 'tab', side, index }));
            }}
            onAuxClick={(e) => {
              if (e.button === 1) dispatch({ type: 'closeTab', side, index });
            }}
            onContextMenu={(e) => {
              e.preventDefault();
              setMenu({
                x: e.clientX,
                y: e.clientY,
                items: [
                  { label: '새 탭', shortcut: 'Ctrl+T', onClick: newTab },
                  {
                    label: '반대쪽 패널로 옮기기',
                    disabled: panel.tabs.length <= 1,
                    onClick: () =>
                      dispatch({ type: 'moveTab', from: side, index, to: (1 - side) as Side, toIndex: 999 }),
                  },
                  { label: '탭 이름 바꾸기', onClick: () => setNaming(tab.id) },
                  { label: '즐겨찾기에 추가', onClick: () => setFavorites((f) => addFavorite(f, path)) },
                  'separator',
                  ...groups.map((_, box) => ({
                    label: `'${groupName(groups, box)}'에 추가`,
                    onClick: () => setGroups((g) => addToGroup(g, box, path, tab.title)),
                  })),
                  ...groups.map((_, box) => ({
                    label: `'${groupName(groups, box)}'에 추가하고 닫기`,
                    disabled: panel.tabs.length <= 1,
                    onClick: () => {
                      setGroups((g) => addToGroup(g, box, path, tab.title));
                      dispatch({ type: 'closeTab', side, index });
                    },
                  })),
                  'separator',
                  {
                    label: '탭 닫기',
                    shortcut: 'Ctrl+W',
                    disabled: panel.tabs.length <= 1,
                    onClick: () => dispatch({ type: 'closeTab', side, index }),
                  },
                  {
                    label: '다른 탭 모두 닫기',
                    disabled: panel.tabs.length <= 1,
                    onClick: () => dispatch({ type: 'closeOtherTabs', side, index }),
                  },
                ],
              });
            }}
          >
            {naming === tab.id ? (
              <TabNameInput
                value={tabTitle(tab, baseName)}
                onDone={(title) => {
                  setNaming(null);
                  // An empty name, or the folder's own name, goes back to following the folder.
                  if (title !== null) {
                    dispatch({ type: 'renameTab', side, index, title: title === baseName(path) ? '' : title });
                  }
                }}
              />
            ) : (
              <span className="tab-label">{tabTitle(tab, baseName)}</span>
            )}
            {panel.tabs.length > 1 && (
              <button
                className="tab-close"
                aria-label="탭 닫기"
                onMouseDown={(e) => e.stopPropagation()}
                onClick={() => dispatch({ type: 'closeTab', side, index })}
              >
                ×
              </button>
            )}
          </div>
        );
      })}
      <button className="tab-new" aria-label="새 탭" title="새 탭 (Ctrl+T)" onClick={newTab}>
        +
      </button>
      {menu && <ContextMenu {...menu} onClose={() => setMenu(null)} />}
    </div>
  );
}

/** Edits a tab's name in place: Enter keeps it, Escape (or nothing typed) leaves it. */
function TabNameInput({ value, onDone }: { value: string; onDone: (title: string | null) => void }) {
  const done = useRef(false);
  const finish = (title: string | null) => {
    if (done.current) return;
    done.current = true;
    onDone(title);
  };
  return (
    <input
      className="tab-name-input"
      aria-label="탭 이름"
      defaultValue={value}
      autoFocus
      onFocus={(e) => e.currentTarget.select()}
      onMouseDown={(e) => e.stopPropagation()}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === 'Enter') finish(e.currentTarget.value);
        if (e.key === 'Escape') finish(null);
      }}
      onBlur={(e) => finish(e.currentTarget.value)}
    />
  );
}
