import { useState } from 'react';
import { activeTab, currentPath, LAYOUTS, layoutName, layoutShortcut } from '../core/workspace';
import { ContextMenu, type MenuItem } from './ContextMenu';
import { sendListCommand, useExplorer } from './context';
import { THEME_LABEL, THEMES } from './theme';
import { describeStep } from '../core/undo';
import { stepZoom } from '../core/zoom';
import { checkForUpdate } from './updater';

interface Props {
  version: string;
  onShowShortcuts: () => void;
  onImport021: () => void;
}

/** File / View / Help menus (PRD V-1..V-4). */
export function MenuBar({ version, onShowShortcuts, onImport021 }: Props) {
  const { workspace, dispatch, settings, updateSettings, clipboard, refresh, nextUndo, undo } = useExplorer();
  const [open, setOpen] = useState<{ name: string; x: number; y: number } | null>(null);
  const side = workspace.focused;
  const panel = workspace.panels[side];

  const menus: Record<string, MenuItem[]> = {
    파일: [
      {
        label: '새 탭',
        shortcut: 'Ctrl+T',
        onClick: () => dispatch({ type: 'newTab', side, path: currentPath(activeTab(panel)) }),
      },
      {
        label: '탭 닫기',
        shortcut: 'Ctrl+W',
        disabled: panel.tabs.length <= 1,
        onClick: () => dispatch({ type: 'closeTab', side, index: panel.active }),
      },
      'separator',
      {
        label: nextUndo ? `실행 취소: ${describeStep(nextUndo)}` : '실행 취소',
        shortcut: 'Ctrl+Z',
        disabled: !nextUndo,
        onClick: undo,
      },
      { label: '새 폴더', shortcut: 'Ctrl+Shift+N', onClick: () => sendListCommand(side, 'newFolder') },
      { label: '붙여넣기', shortcut: 'Ctrl+V', disabled: !clipboard, onClick: () => sendListCommand(side, 'paste') },
      { label: '이름 바꾸기', shortcut: 'F2', onClick: () => sendListCommand(side, 'rename') },
      { label: '휴지통으로 삭제', shortcut: 'Delete', onClick: () => sendListCommand(side, 'delete') },
      { label: '모두 선택', shortcut: 'Ctrl+A', onClick: () => sendListCommand(side, 'selectAll') },
    ],
    보기: [
      ...LAYOUTS.map((layout) => ({
        label: layoutName(layout),
        shortcut: layoutShortcut(layout),
        checked: workspace.layout === layout,
        onClick: () => dispatch({ type: 'setLayout', layout }),
      })),
      {
        label: '창 1개 ↔ 마지막 분할 모양',
        shortcut: 'Ctrl+D',
        onClick: () => dispatch({ type: 'toggleSplit' }),
      },
      'separator' as const,
      {
        label: '숨김 파일 표시',
        shortcut: 'Ctrl+H',
        checked: settings.showHidden,
        onClick: () => updateSettings({ showHidden: !settings.showHidden }),
      },
      { label: '폴더 모두 접기', shortcut: 'Ctrl+[', onClick: () => sendListCommand(side, 'foldAll') },
      { label: '폴더 한 단계 더 펼치기', shortcut: 'Ctrl+]', onClick: () => sendListCommand(side, 'unfoldAll') },
      'separator',
      ...THEMES.map((theme) => ({
        label: `테마: ${THEME_LABEL[theme]}`,
        checked: settings.theme === theme,
        onClick: () => updateSettings({ theme }),
      })),
      'separator',
      { label: '확대', shortcut: 'Ctrl++', onClick: () => updateSettings({ zoom: stepZoom(settings.zoom, 1) }) },
      { label: '축소', shortcut: 'Ctrl+-', onClick: () => updateSettings({ zoom: stepZoom(settings.zoom, -1) }) },
      {
        label: `원래 크기 (지금 ${Math.round(settings.zoom * 100)}%)`,
        shortcut: 'Ctrl+0',
        onClick: () => updateSettings({ zoom: 1 }),
      },
      'separator',
      { label: '새로 고침', shortcut: 'F5', onClick: refresh },
    ],
    도움말: [
      { label: '단축키', shortcut: 'F1', onClick: onShowShortcuts },
      { label: '업데이트 확인', onClick: () => void checkForUpdate(true) },
      { label: '021 설정 가져오기 (즐겨찾기·메모·탭)', onClick: onImport021 },
      'separator',
      { label: `Advance Explorer ${version}`, disabled: true, onClick: () => {} },
    ],
  };

  return (
    <header className="menubar" role="menubar">
      {Object.keys(menus).map((name) => (
        <button
          key={name}
          className={open?.name === name ? 'open' : ''}
          onMouseDown={(e) => {
            e.preventDefault();
            e.stopPropagation();
            const r = e.currentTarget.getBoundingClientRect();
            setOpen(open?.name === name ? null : { name, x: r.left, y: r.bottom + 2 });
          }}
          onMouseEnter={(e) => {
            if (!open || open.name === name) return;
            const r = e.currentTarget.getBoundingClientRect();
            setOpen({ name, x: r.left, y: r.bottom + 2 });
          }}
        >
          {name}
        </button>
      ))}
      {open && (
        <ContextMenu key={open.name} x={open.x} y={open.y} items={menus[open.name]} onClose={() => setOpen(null)} />
      )}
    </header>
  );
}
