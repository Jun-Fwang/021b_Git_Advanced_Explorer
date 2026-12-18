import type { MouseEvent as ReactMouseEvent } from 'react';
import { clampSidebar, clampSplit, SPLIT, workspaceColumns } from '../core/layout';

interface Props {
  sidebar: number;
  split: number;
  twoPanels: boolean;
  onChange: (change: { sidebarWidth?: number; split?: number }) => void;
}

/** The browser demo zooms with CSS zoom, where mouse travel is in unzoomed pixels. */
const cssZoom = () => parseFloat(document.documentElement.style.zoom) || 1;

/**
 * Grips on the sidebar's edge and between the two panels: drag to resize (as in 021),
 * double-click the one between the panels to split them in half again.
 */
export function Splitters({ sidebar, split, twoPanels, onChange }: Props) {
  function drag(e: ReactMouseEvent<HTMLDivElement>, which: 'sidebar' | 'split') {
    if (e.button !== 0) return;
    e.preventDefault();
    const main = e.currentTarget.parentElement!;
    const startX = e.clientX;
    let s = sidebar;
    let r = split;
    // While dragging, the columns go straight to the grid so the panels follow without re-rendering.
    const show = () => (main.style.gridTemplateColumns = workspaceColumns(s, r, twoPanels));
    const move = (ev: MouseEvent) => {
      if (which === 'sidebar') s = clampSidebar(sidebar + (ev.clientX - startX) / cssZoom());
      else {
        const box = main.getBoundingClientRect();
        const room = box.width - sidebar * (box.width / main.offsetWidth);
        r = clampSplit(split + (ev.clientX - startX) / room);
      }
      show();
    };
    const up = () => {
      window.removeEventListener('mousemove', move);
      window.removeEventListener('mouseup', up);
      document.body.classList.remove('col-resizing');
      main.style.gridTemplateColumns = '';
      if (s !== sidebar) onChange({ sidebarWidth: s });
      if (r !== split) onChange({ split: r });
    };
    document.body.classList.add('col-resizing');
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
      {twoPanels && (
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
    </>
  );
}
