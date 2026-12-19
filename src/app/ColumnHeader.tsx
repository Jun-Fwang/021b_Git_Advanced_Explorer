import { useRef, useState, type MouseEvent as ReactMouseEvent } from 'react';
import {
  clampWidth,
  COLUMN_LABELS,
  isSortKey,
  type ColumnKey,
  gridColumns,
  moveColumn,
  totalWidth,
  type ColumnLayout,
} from '../core/columns';
import type { SortOrder } from '../core/entries';

interface Props {
  layout: ColumnLayout;
  sort: SortOrder;
  onSort: (sort: SortOrder) => void;
  onLayout: (layout: ColumnLayout) => void;
  /** Width that fits the column's widest value in the folder (header double-click). */
  fitWidth: (key: ColumnKey) => number;
  headerRef: React.Ref<HTMLDivElement>;
}

/** Pixels the mouse must travel before a press on a header becomes a column move. */
const MOVE_THRESHOLD = 5;

/** The browser demo zooms with CSS zoom, where mouse travel is in unzoomed pixels. */
const cssZoom = () => parseFloat(document.documentElement.style.zoom) || 1;

/**
 * Column headers of the file list (PRD F-13): click sorts, the right edge drags the width,
 * double-click (title or edge) fits the width to the contents, dragging a title moves the column.
 */
export function ColumnHeader({ layout, sort, onSort, onLayout, fitWidth, headerRef }: Props) {
  const [moving, setMoving] = useState<{ key: ColumnKey; to: number } | null>(null);
  const sortBeforeClick = useRef<SortOrder | null>(null);
  const swallowClick = useRef(false);

  function fit(key: ColumnKey) {
    onLayout({ ...layout, widths: { ...layout.widths, [key]: clampWidth(key, fitWidth(key)) } });
  }

  function startResize(e: ReactMouseEvent, key: ColumnKey) {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    const startX = e.clientX;
    const start = layout.widths[key];
    const wrap = (e.currentTarget as HTMLElement).closest<HTMLElement>('.file-list-wrap');
    let last = layout;
    // While dragging, the widths go straight to the list's CSS variables so rows follow without re-rendering.
    const show = (l: ColumnLayout) => {
      wrap?.style.setProperty('--cols', gridColumns(l));
      wrap?.style.setProperty('--cols-width', `${totalWidth(l)}px`);
    };
    const move = (ev: MouseEvent) => {
      last = {
        ...layout,
        widths: { ...layout.widths, [key]: clampWidth(key, start + (ev.clientX - startX) / cssZoom()) },
      };
      show(last);
    };
    const up = () => {
      window.removeEventListener('mousemove', move);
      window.removeEventListener('mouseup', up);
      document.body.classList.remove('col-resizing');
      if (last !== layout) onLayout(last);
      else show(layout);
    };
    document.body.classList.add('col-resizing');
    window.addEventListener('mousemove', move);
    window.addEventListener('mouseup', up);
  }

  /** Index (0..length) of the gap nearest the mouse among the header cells. */
  function dropIndex(cells: HTMLElement[], x: number) {
    let to = cells.length;
    cells.some((cell, i) => {
      const r = cell.getBoundingClientRect();
      if (x < r.left + r.width / 2) {
        to = i;
        return true;
      }
      return false;
    });
    return to;
  }

  function startMove(e: ReactMouseEvent<HTMLButtonElement>, key: ColumnKey) {
    if (e.button !== 0) return;
    const row = e.currentTarget.parentElement!;
    const startX = e.clientX;
    let to: number | null = null;
    const move = (ev: MouseEvent) => {
      if (to === null && Math.abs(ev.clientX - startX) < MOVE_THRESHOLD) return;
      const cells = [...row.querySelectorAll<HTMLElement>('[role="columnheader"]')];
      to = dropIndex(cells, ev.clientX);
      setMoving({ key, to });
    };
    const up = () => {
      window.removeEventListener('mousemove', move);
      window.removeEventListener('mouseup', up);
      setMoving(null);
      if (to === null) return;
      // The click that follows this mouseup must not sort; if none comes (released elsewhere) forget it.
      swallowClick.current = true;
      setTimeout(() => (swallowClick.current = false));
      const order = moveColumn(layout.order, key, to);
      if (order.join() !== layout.order.join()) onLayout({ ...layout, order });
    };
    window.addEventListener('mousemove', move);
    window.addEventListener('mouseup', up);
  }

  function onClick(e: ReactMouseEvent, key: ColumnKey) {
    if (swallowClick.current) {
      swallowClick.current = false;
      return;
    }
    // A double-click only fits the width: the sort its first click changed goes back (as in 021).
    if (e.detail >= 2) {
      if (sortBeforeClick.current) onSort(sortBeforeClick.current);
      sortBeforeClick.current = null;
      fit(key);
      return;
    }
    // The memo column does not sort.
    if (!isSortKey(key)) return;
    sortBeforeClick.current = sort;
    onSort({ key, desc: sort.key === key ? !sort.desc : false });
  }

  return (
    <div className="file-header" ref={headerRef}>
      <div className="file-header-row" role="row">
        {layout.order.map((key, i) => (
          <button
            key={key}
            role="columnheader"
            className={`col-${key}${moving && moving.to === i && moving.key !== key ? ' drop-before' : ''}${
              moving && moving.to === layout.order.length && i === layout.order.length - 1 ? ' drop-after' : ''
            }${moving?.key === key ? ' moving' : ''}`}
            aria-label={COLUMN_LABELS[key]}
            aria-sort={sort.key === key ? (sort.desc ? 'descending' : 'ascending') : 'none'}
            onMouseDown={(e) => startMove(e, key)}
            onClick={(e) => onClick(e, key)}
          >
            <span className="col-title">{COLUMN_LABELS[key]}</span>
            {sort.key === key && <span className="sort-mark">{sort.desc ? '▼' : '▲'}</span>}
            <span
              className="col-resizer"
              role="separator"
              aria-label={`${COLUMN_LABELS[key]} 열 너비`}
              onMouseDown={(e) => startResize(e, key)}
              onClick={(e) => e.stopPropagation()}
              onDoubleClick={(e) => {
                e.stopPropagation();
                fit(key);
              }}
            />
          </button>
        ))}
      </div>
    </div>
  );
}
