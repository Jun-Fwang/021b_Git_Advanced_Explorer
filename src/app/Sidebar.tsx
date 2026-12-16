import { baseName, joinPath, samePath } from '../core/fs';
import { activeTab, currentPath } from '../core/workspace';
import { focusList, useExplorer } from './context';

const QUICK = [
  { label: '홈', sub: '' },
  { label: '바탕 화면', sub: 'Desktop' },
  { label: '문서', sub: 'Documents' },
  { label: '다운로드', sub: 'Downloads' },
  { label: '사진', sub: 'Pictures' },
];

/** Quick places and drives (PRD S-1); a click opens it in the focused panel. */
export function Sidebar({ home, drives }: { home: string; drives: string[] }) {
  const { workspace, dispatch } = useExplorer();
  const side = workspace.focused;
  const shown = currentPath(activeTab(workspace.panels[side]));
  const go = (path: string) => {
    dispatch({ type: 'navigate', side, path });
    focusList(side);
  };
  const item = (label: string, path: string, icon: string) => (
    <li key={path}>
      <button className={samePath(shown, path) ? 'current' : ''} title={path} onClick={() => go(path)}>
        <span className="side-icon">{icon}</span>
        {label}
      </button>
    </li>
  );
  return (
    <nav className="sidebar" aria-label="빠른 이동">
      <h2>빠른 이동</h2>
      <ul>{QUICK.map((q) => item(q.label, q.sub ? joinPath(home, q.sub) : home, q.sub ? '📁' : '🏠'))}</ul>
      <h2>드라이브</h2>
      <ul>{drives.map((d) => item(`로컬 디스크 (${baseName(d)})`, d, '💽'))}</ul>
    </nav>
  );
}
