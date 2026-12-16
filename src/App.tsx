import { useCallback, useEffect, useMemo, useReducer, useState } from 'react';
import { getVersion } from '@tauri-apps/api/app';
import { baseName, fileSystem, isDesktop, parentPath } from './core/fs';
import {
  activeTab,
  createWorkspace,
  currentPath,
  fromSaved,
  reduce,
  toSaved,
  type Side,
  type Workspace,
} from './core/workspace';
import { ExplorerContext, focusList, type Clipboard, type Explorer } from './app/context';
import { MenuBar } from './app/MenuBar';
import { ShortcutsDialog } from './app/ShortcutsDialog';
import { Panel } from './app/Panel';
import { loadJson, saveJson, STORAGE, useSettings } from './app/settings';
import { setWindowTitle } from './app/platform';
import { Sidebar } from './app/Sidebar';
import { useTheme } from './app/theme';
import { checkForUpdate } from './app/updater';

interface Start {
  home: string;
  drives: string[];
  workspace: Workspace;
}

/** Reads the drives and the saved tabs; the first start opens C:\ left and D:\ (or home) right. */
async function loadStart(): Promise<Start> {
  const [home, drives] = await Promise.all([fileSystem.homeDir(), fileSystem.drives()]);
  const has = (d: string) => drives.some((x) => x.toUpperCase() === d);
  const left = has('C:\\') ? 'C:\\' : (drives[0] ?? home);
  const right = has('D:\\') ? 'D:\\' : home;
  const workspace = fromSaved(loadJson(STORAGE.workspace), createWorkspace([left], [right]));
  return { home, drives, workspace };
}

export default function App() {
  const [start, setStart] = useState<Start | null>(null);
  useEffect(() => {
    void loadStart().then(setStart);
  }, []);
  if (!start) return <div className="app-loading">불러오는 중…</div>;
  return <ExplorerApp start={start} />;
}

function ExplorerApp({ start }: { start: Start }) {
  const [workspace, dispatch] = useReducer(reduce, start.workspace);
  const [settings, updateSettings] = useSettings();
  const [clipboard, setClipboard] = useState<Clipboard | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const [showShortcuts, setShowShortcuts] = useState(false);
  const [version, setVersion] = useState(isDesktop ? '' : '(웹 데모)');
  const refresh = useCallback(() => setRefreshKey((k) => k + 1), []);
  useTheme(settings.theme);

  useEffect(() => saveJson(STORAGE.workspace, toSaved(workspace)), [workspace]);

  const focusedPath = currentPath(activeTab(workspace.panels[workspace.focused]));
  useEffect(() => setWindowTitle(`${baseName(focusedPath)} - Advance Explorer`), [focusedPath]);

  useEffect(() => {
    focusList(0);
    if (!isDesktop) return;
    void getVersion().then((v) => setVersion(`v${v}`));
    // Give the window a moment to show before asking GitHub.
    const timer = setTimeout(() => void checkForUpdate(), 3000);
    return () => clearTimeout(timer);
  }, []);

  // Another program may have changed the folders while the window was in the background.
  useEffect(() => {
    window.addEventListener('focus', refresh);
    return () => window.removeEventListener('focus', refresh);
  }, [refresh]);

  useEffect(() => {
    const side = workspace.focused;
    const panel = workspace.panels[side];
    const onKey = (e: KeyboardEvent) => {
      const typing = e.target instanceof HTMLInputElement;
      const ctrl = e.ctrlKey || e.metaKey;
      const key = e.key.toLowerCase();
      const here = currentPath(activeTab(panel));
      const select = (selector: string) =>
        document.querySelector<HTMLInputElement>(`.panel[data-side="${side}"] ${selector}`)?.focus();
      let done = true;
      if (ctrl && key === 't') dispatch({ type: 'newTab', side, path: here });
      else if (ctrl && key === 'w') dispatch({ type: 'closeTab', side, index: panel.active });
      else if (ctrl && key === 'tab') {
        const n = panel.tabs.length;
        dispatch({ type: 'selectTab', side, index: (panel.active + (e.shiftKey ? n - 1 : 1)) % n });
      } else if (ctrl && key === 'd') dispatch({ type: 'toggleRight' });
      else if (ctrl && key === 'h') updateSettings({ showHidden: !settings.showHidden });
      else if (ctrl && key === 'l') select('.address-input');
      else if (ctrl && key === 'f') select('.filter-input');
      else if (key === 'f5') refresh();
      else if (key === 'f1') setShowShortcuts(true);
      else if (e.altKey && key === 'arrowleft') dispatch({ type: 'back', side });
      else if (e.altKey && key === 'arrowright') dispatch({ type: 'forward', side });
      else if (e.altKey && key === 'arrowup') {
        const up = parentPath(here);
        if (up) dispatch({ type: 'navigate', side, path: up });
      } else if (key === 'backspace' && !typing) dispatch({ type: 'back', side });
      else done = false;
      if (done) e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [workspace, settings.showHidden, updateSettings, refresh]);

  const explorer: Explorer = useMemo(
    () => ({
      fs: fileSystem,
      workspace,
      dispatch,
      settings,
      updateSettings,
      clipboard,
      setClipboard,
      refreshKey,
      refresh,
    }),
    [workspace, settings, updateSettings, clipboard, refreshKey, refresh],
  );

  const sides: Side[] = workspace.rightShown ? [0, 1] : [0];
  return (
    <ExplorerContext.Provider value={explorer}>
      <div className="app">
        <MenuBar version={version} onShowShortcuts={() => setShowShortcuts(true)} />
        <main className={`workspace${workspace.rightShown ? '' : ' single'}`}>
          <Sidebar home={start.home} drives={start.drives} />
          {sides.map((side) => (
            <Panel key={side} side={side} />
          ))}
        </main>
        {showShortcuts && <ShortcutsDialog onClose={() => setShowShortcuts(false)} />}
      </div>
    </ExplorerContext.Provider>
  );
}
