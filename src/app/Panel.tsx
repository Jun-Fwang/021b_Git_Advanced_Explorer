import { useState } from 'react';
import { addFavorite, removeFavorite } from '../core/favorites';
import { normalizePath, parentPath, samePath } from '../core/fs';
import { describeStep } from '../core/undo';
import { activeTab, currentPath, type Side } from '../core/workspace';
import { focusList, sendListCommand, useExplorer } from './context';
import { showError } from './platform';
import { FileList } from './FileList';
import { TabBar } from './TabBar';

/** One side of the window: tabs, navigation bar and the file list of the active tab (PRD T-1). */
export function Panel({ side }: { side: Side }) {
  const { fs, workspace, dispatch, refresh, nextUndo, undo, favorites, setFavorites } = useExplorer();
  const panel = workspace.panels[side];
  const tab = activeTab(panel);
  const path = currentPath(tab);
  const focused = workspace.focused === side;
  const [filter, setFilter] = useState({ tabId: '', path: '', text: '' });
  // The name filter belongs to the folder it was typed in.
  const filterText = filter.tabId === tab.id && filter.path === path ? filter.text : '';

  const go = (to: string) => dispatch({ type: 'navigate', side, path: to });
  const up = parentPath(path);
  const starred = favorites.some((f) => samePath(f, path));

  return (
    <section
      className={`panel${focused ? ' focused' : ''}`}
      data-side={side}
      onMouseDown={() => !focused && dispatch({ type: 'focus', side })}
    >
      <TabBar side={side} panel={panel} />
      {/* Two rows laid out as in 021: navigation + address + tools, then fold buttons + name filter. */}
      <div className="nav-bar">
        <button
          title={tab.index > 0 ? `뒤로: ${tab.history[tab.index - 1]} (Alt+←)` : '뒤로 (Alt+←)'}
          aria-label="뒤로"
          disabled={tab.index === 0}
          onClick={() => dispatch({ type: 'back', side })}
        >
          ◀
        </button>
        <button
          title={
            tab.index < tab.history.length - 1 ? `앞으로: ${tab.history[tab.index + 1]} (Alt+→)` : '앞으로 (Alt+→)'
          }
          aria-label="앞으로"
          disabled={tab.index >= tab.history.length - 1}
          onClick={() => dispatch({ type: 'forward', side })}
        >
          ▶
        </button>
        <button
          title={up ? `상위 폴더: ${up} (Alt+↑)` : '상위 폴더 (Alt+↑)'}
          aria-label="상위 폴더"
          disabled={!up}
          onClick={() => up && go(up)}
        >
          ⬆
        </button>
        {/* Adds or removes the open folder in the sidebar's favorites in one click (PRD S-3). */}
        <button
          title={starred ? `즐겨찾기에서 빼기: ${path}` : `즐겨찾기에 추가: ${path}`}
          aria-label="이 폴더 즐겨찾기"
          aria-pressed={starred}
          className={`star-button${starred ? ' on' : ''}`}
          onClick={() => setFavorites((f) => (starred ? removeFavorite(f, path) : addFavorite(f, path)))}
        >
          {starred ? '★' : '☆'}
        </button>
        <AddressBar
          key={`${tab.id}:${path}`}
          path={path}
          onSubmit={async (to) => {
            // A typed folder that is not there stays an error, as in Windows Explorer (no quiet fallback).
            if (!(await fs.isDir(to).catch(() => false))) {
              await showError(`'${to}' 폴더를 찾을 수 없습니다. 주소를 확인해 주세요.`);
              return;
            }
            go(to);
            focusList(side);
          }}
        />
        {side === 0 && (
          <button
            title={workspace.rightShown ? '오른쪽 패널 숨기기 (Ctrl+D)' : '오른쪽 패널 표시 (Ctrl+D)'}
            aria-label="오른쪽 패널 표시"
            aria-pressed={workspace.rightShown}
            className={workspace.rightShown ? 'on' : ''}
            onClick={() => dispatch({ type: 'toggleRight' })}
          >
            ⚡
          </button>
        )}
        <button
          title={nextUndo ? `실행 취소: ${describeStep(nextUndo)} (Ctrl+Z)` : '실행 취소 (Ctrl+Z)'}
          aria-label="실행 취소"
          disabled={!nextUndo}
          onClick={undo}
        >
          ↩️
        </button>
        <button title="새로 고침 (F5)" aria-label="새로 고침" onClick={refresh}>
          🔄
        </button>
      </div>
      <div className="nav-bar tool-bar">
        <button
          title="폴더 모두 접기 (Ctrl+[)"
          aria-label="폴더 모두 접기"
          onClick={() => sendListCommand(side, 'foldAll')}
        >
          ⊟
        </button>
        <button
          title="폴더 한 단계 더 펼치기 (Ctrl+])"
          aria-label="폴더 한 단계 더 펼치기"
          onClick={() => sendListCommand(side, 'unfoldAll')}
        >
          ⊞
        </button>
        <button
          title="폴더 크기 모두 계산"
          aria-label="폴더 크기 모두 계산"
          onClick={() => sendListCommand(side, 'sizeAll')}
        >
          ∑
        </button>
        <span className="tool-sep" aria-hidden="true">
          |
        </span>
        <span className="search-icon" aria-hidden="true">
          🔍
        </span>
        <input
          className="filter-input"
          type="search"
          placeholder="파일/폴더 이름으로 검색... (ESC: 초기화)"
          aria-label="이름 필터"
          title="현재 열린 폴더 안의 파일·폴더 이름으로 검색 (ESC로 초기화)"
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
      title={path}
      // A long path shows its end, the folder that is open, as in Windows Explorer.
      ref={(el) => {
        if (el && document.activeElement !== el) el.scrollLeft = el.scrollWidth;
      }}
      onChange={(e) => setText(e.target.value)}
      onFocus={(e) => e.currentTarget.select()}
      onKeyDown={(e) => {
        if (e.key === 'Enter' && text.trim()) onSubmit(normalizePath(text));
        if (e.key === 'Escape') setText(path);
      }}
      onBlur={(e) => {
        setText(path);
        const el = e.currentTarget;
        requestAnimationFrame(() => (el.scrollLeft = el.scrollWidth));
      }}
    />
  );
}
