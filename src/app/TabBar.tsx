import { useEffect, useState } from 'react';
import { baseName } from '../core/fs';
import { currentPath, type PanelState, type Side } from '../core/workspace';
import { ContextMenu, type MenuItem } from './ContextMenu';
import { useExplorer } from './context';
import { beginDrag, onTabDropped, useDragState } from './dragging';

/** The folder tabs of one panel (PRD T-2, T-3): click, middle-click to close, drag to reorder or to the other panel. */
export function TabBar({ side, panel }: { side: Side; panel: PanelState }) {
  const { dispatch } = useExplorer();
  const [menu, setMenu] = useState<{ x: number; y: number; items: MenuItem[] } | null>(null);
  const drag = useDragState();
  /** Where a dragged tab would go in this bar: before the tab at this index. */
  const dropAt = drag.item?.kind === 'tab' && drag.over?.startsWith(`t:${side}:`) ? Number(drag.over.slice(4)) : null;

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
                  'separator',
                  {
                    label: '탭 닫기',
                    shortcut: 'Ctrl+W',
                    disabled: panel.tabs.length <= 1,
                    onClick: () => dispatch({ type: 'closeTab', side, index }),
                  },
                ],
              });
            }}
          >
            <span className="tab-label">{baseName(path)}</span>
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
