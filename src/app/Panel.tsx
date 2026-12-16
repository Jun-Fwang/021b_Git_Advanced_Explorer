import { useState } from 'react';
import { normalizePath, parentPath } from '../core/fs';
import { activeTab, currentPath, type Side } from '../core/workspace';
import { focusList, useExplorer } from './context';
import { FileList } from './FileList';
import { TabBar } from './TabBar';

/** One side of the window: tabs, navigation bar and the file list of the active tab (PRD T-1). */
export function Panel({ side }: { side: Side }) {
  const { workspace, dispatch, refresh } = useExplorer();
  const panel = workspace.panels[side];
  const tab = activeTab(panel);
  const path = currentPath(tab);
  const focused = workspace.focused === side;
  const [filter, setFilter] = useState({ tabId: '', path: '', text: '' });
  // The name filter belongs to the folder it was typed in.
  const filterText = filter.tabId === tab.id && filter.path === path ? filter.text : '';

  const go = (to: string) => dispatch({ type: 'navigate', side, path: to });
  const up = parentPath(path);

  return (
    <section
      className={`panel${focused ? ' focused' : ''}`}
      data-side={side}
      onMouseDown={() => !focused && dispatch({ type: 'focus', side })}
    >
      <TabBar side={side} panel={panel} />
      <div className="nav-bar">
        <button
          title="뒤로 (Alt+←)"
          aria-label="뒤로"
          disabled={tab.index === 0}
          onClick={() => dispatch({ type: 'back', side })}
        >
          ←
        </button>
        <button
          title="앞으로 (Alt+→)"
          aria-label="앞으로"
          disabled={tab.index >= tab.history.length - 1}
          onClick={() => dispatch({ type: 'forward', side })}
        >
          →
        </button>
        <button title="상위 폴더 (Alt+↑)" aria-label="상위 폴더" disabled={!up} onClick={() => up && go(up)}>
          ↑
        </button>
        <button title="새로 고침 (F5)" aria-label="새로 고침" onClick={refresh}>
          ⟳
        </button>
        <AddressBar
          key={`${tab.id}:${path}`}
          path={path}
          onSubmit={(to) => {
            go(to);
            focusList(side);
          }}
        />
        <input
          className="filter-input"
          type="search"
          placeholder="이름 필터"
          aria-label="이름 필터"
          value={filterText}
          onChange={(e) => setFilter({ tabId: tab.id, path, text: e.target.value })}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === 'ArrowDown') focusList(side);
            if (e.key === 'Escape') {
              setFilter({ tabId: tab.id, path, text: '' });
              focusList(side);
            }
          }}
        />
      </div>
      <FileList
        side={side}
        path={path}
        filter={filterText}
        focused={focused}
        onOpenFolder={go}
        onOpenInNewTab={(p) => dispatch({ type: 'newTab', side, path: p })}
        onOpenInOtherPanel={(p) => {
          const other = (1 - side) as Side;
          if (!workspace.rightShown) dispatch({ type: 'toggleRight' });
          dispatch({ type: 'navigate', side: other, path: p });
        }}
      />
    </section>
  );
}

/** Address field: shows the folder; Enter opens what was typed, Escape puts the folder back. */
function AddressBar({ path, onSubmit }: { path: string; onSubmit: (path: string) => void }) {
  const [text, setText] = useState(path);
  return (
    <input
      className="address-input"
      aria-label="주소"
      spellCheck={false}
      value={text}
      onChange={(e) => setText(e.target.value)}
      onFocus={(e) => e.currentTarget.select()}
      onKeyDown={(e) => {
        if (e.key === 'Enter' && text.trim()) onSubmit(normalizePath(text));
        if (e.key === 'Escape') setText(path);
      }}
      onBlur={() => setText(path)}
    />
  );
}
