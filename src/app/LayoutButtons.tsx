import { LAYOUTS, layoutName, layoutShortcut, type Layout } from '../core/workspace';
import { useExplorer } from './context';

/** A small picture of the layout: the window's frame and the lines between its panels. */
function LayoutIcon({ layout }: { layout: Layout }) {
  return (
    <svg width="18" height="14" viewBox="0 0 18 14" aria-hidden focusable="false">
      <rect x="1" y="1" width="16" height="12" rx="1.5" fill="none" stroke="currentColor" strokeWidth="1.4" />
      {(layout === '2h' || layout === '4') && (
        <line x1="9" y1="1" x2="9" y2="13" stroke="currentColor" strokeWidth="1.4" />
      )}
      {(layout === '2v' || layout === '4') && (
        <line x1="1" y1="7" x2="17" y2="7" stroke="currentColor" strokeWidth="1.4" />
      )}
    </svg>
  );
}

/**
 * The window's layout as a row of picture buttons (PRD V-11): one panel, two side by side, two
 * stacked, or four. A hidden panel keeps its tabs for when it is shown again.
 */
export function LayoutButtons() {
  const { workspace, dispatch } = useExplorer();
  return (
    <span className="layout-buttons" role="group" aria-label="창 나누기">
      {LAYOUTS.map((layout) => {
        const on = workspace.layout === layout;
        return (
          <button
            key={layout}
            className={on ? 'on' : ''}
            aria-label={layoutName(layout)}
            aria-pressed={on}
            title={`${layoutName(layout)} (${layoutShortcut(layout)}) · Ctrl+D: 창 1개 ↔ 마지막 분할 모양`}
            onClick={() => dispatch({ type: 'setLayout', layout })}
          >
            <LayoutIcon layout={layout} />
          </button>
        );
      })}
    </span>
  );
}
