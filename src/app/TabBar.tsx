import { useState, type DragEvent } from 'react';
import { baseName } from '../core/fs';
import { currentPath, type PanelState, type Side } from '../core/workspace';
import { ContextMenu, type MenuItem } from './ContextMenu';
import { useExplorer } from './context';

/** A dragged tab: which panel and position it comes from. */
const DRAG_TAB = 'application/x-advexp-tab';

/** The folder tabs of one panel (PRD T-2, T-3): click, middle-click to close, drag to reorder or to the other panel. */
export function TabBar({ side, panel }: { side: Side; panel: PanelState }) {
  const { dispatch } = useExplorer();
  const [dropAt, setDropAt] = useState<number | null>(null);
  const [menu, setMenu] = useState<{ x: number; y: number; items: MenuItem[] } | null>(null);

  const onDragOver = (e: DragEvent, index: number) => {
    if (!e.dataTransfer.types.includes(DRAG_TAB)) return;
    e.preventDefault();
    e.stopPropagation();
    e.dataTransfer.dropEffect = 'move';
    setDropAt(index);
  };

  const onDrop = (e: DragEvent, toIndex: number) => {
    e.preventDefault();
    e.stopPropagation();
    setDropAt(null);
    const raw = e.dataTransfer.getData(DRAG_TAB);
    if (!raw) return;
    const from = JSON.parse(raw) as { side: Side; index: number };
    dispatch({ type: 'moveTab', from: from.side, index: from.index, to: side, toIndex });
  };

  const newTab = () => dispatch({ type: 'newTab', side, path: currentPath(panel.tabs[panel.active]) });

  return (
    <div
      className="tab-bar"
      role="tablist"
      onDoubleClick={(e) => e.target === e.currentTarget && newTab()}
      onDragOver={(e) => onDragOver(e, panel.tabs.length)}
      onDragLeave={() => setDropAt(null)}
      onDrop={(e) => onDrop(e, panel.tabs.length)}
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
            draggable
            onDragStart={(e) => {
              e.dataTransfer.setData(DRAG_TAB, JSON.stringify({ side, index }));
              e.dataTransfer.effectAllowed = 'move';
            }}
            onDragOver={(e) => onDragOver(e, index)}
            onDrop={(e) => onDrop(e, index)}
            onMouseDown={(e) => {
              if (e.button === 0) dispatch({ type: 'selectTab', side, index });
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
