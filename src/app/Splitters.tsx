import type { MouseEvent as ReactMouseEvent } from 'react';
import { clampSidebar, clampSplit, SPLIT, workspaceColumns, workspaceRows } from '../core/layout';

interface Props {
  sidebar: number;
  split: number;
  splitV: number;
  twoColumns: boolean;
  twoRows: boolean;
  onChange: (change: { sidebarWidth?: number; split?: number; splitV?: number }) => void;
}

/** The browser demo zooms with CSS zoom, where mouse travel is in unzoomed pixels. */
const cssZoom = () => parseFloat(document.documentElement.style.zoom) || 1;

/**
 * Grips on the sidebar's edge, between the left and right panels and between the upper and lower
 * ones (PRD V-11): drag to resize (as in 021), double-click a grip between panels to halve again.
 */
export function Splitters({ sidebar, split, splitV, twoColumns, twoRows, onChange }: Props) {
  function drag(e: ReactMouseEvent<HTMLDivElement>, which: 'sidebar' | 'split' | 'splitV') {
    if (e.button !== 0) return;
    e.preventDefault();
    const main = e.currentTarget.parentElement!;
    const startX = e.clientX;
    const startY = e.clientY;
    let s = sidebar;
    let r = split;
    let v = splitV;
    // While dragging, the grid changes directly so the panels follow without re-rendering.
    const show = () => {
      main.style.gridTemplateColumns = workspaceColumns(s, r, twoColumns);
      main.style.gridTemplateRows = workspaceRows(v, twoRows);
    };
    const move = (ev: MouseEvent) => {
      const box = main.getBoundingClientRect();
      if (which === 'sidebar') s = clampSidebar(sidebar + (ev.clientX - startX) / cssZoom());
      else if (which === 'split') {
        const room = box.width - sidebar * (box.width / main.offsetWidth);
        r = clampSplit(split + (ev.clientX - startX) / room);
      } else v = clampSplit(splitV + (ev.clientY - startY) / box.height);
      show();
    };
    const up = () => {
      window.removeEventListener('mousemove', move);
      window.removeEventListener('mouseup', up);
      document.body.classList.remove('col-resizing', 'row-resizing');
      main.style.gridTemplateColumns = '';
      main.style.gridTemplateRows = '';
      if (s !== sidebar) onChange({ sidebarWidth: s });
      if (r !== split) onChange({ split: r });
      if (v !== splitV) onChange({ splitV: v });
    };
    document.body.classList.add(which === 'splitV' ? 'row-resizing' : 'col-resizing');
    window.addEventListener('mousemove', move);
    window.addEventListener('mouseup', up);
  }

  return (
    <>
      <div
        className="splitter"
        role="separator"
        aria-label="왼쪽 목록 너비"
        aria-orientation="vertical"
        style={{ left: sidebar - 3 }}
        onMouseDown={(e) => drag(e, 'sidebar')}
      />
      {twoColumns && (
        <div
          className="splitter"
          role="separator"
          aria-label="두 패널 사이 경계"
          aria-orientation="vertical"
          style={{ left: `calc(${sidebar}px + (100% - ${sidebar}px) * ${split} - 3px)` }}
          onMouseDown={(e) => drag(e, 'split')}
          onDoubleClick={() => onChange({ split: SPLIT.default })}
        />
      )}
      {twoRows && (
        <div
          className="splitter row"
          role="separator"
          aria-label="위아래 패널 사이 경계"
          aria-orientation="horizontal"
          style={{ left: sidebar, top: `calc(100% * ${splitV} - 3px)` }}
          onMouseDown={(e) => drag(e, 'splitV')}
          onDoubleClick={() => onChange({ splitV: SPLIT.default })}
        />
      )}
    </>
  );
}
