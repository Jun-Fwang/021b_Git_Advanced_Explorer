import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { getVersion } from '@tauri-apps/api/app';
import { getCurrentWebview } from '@tauri-apps/api/webview';
import { baseName, CANCELLED, fileSystem, isDesktop, parentPath, type Drive, type TransferProgress } from './core/fs';
import {
  activeTab,
  createWorkspace,
  currentPath,
  fromSaved,
  LAYOUTS,
  panelName,
  reduce,
  shownSides,
  SIDES,
  toSaved,
  type Side,
  type Workspace,
} from './core/workspace';
import { describeStep, moveBack, pushStep, type UndoStep } from './core/undo';
import { stepZoom, zoomKey } from './core/zoom';
import { ExplorerContext, focusList, type Clipboard, type Explorer } from './app/context';
import { MenuBar } from './app/MenuBar';
import { ShortcutsDialog } from './app/ShortcutsDialog';
import { Panel } from './app/Panel';
import { loadJson, saveJson, STORAGE, useSettings, useStored } from './app/settings';
import { parseFavorites, rebaseFavorites } from './core/favorites';
import { isEmptyLegacy, mergeLegacy, parseLegacy021 } from './core/import021';
import { parseMemos, remapMemos, setMemo as withMemo } from './core/memos';
import { firstEmptyGroup, parseGroups, rebaseGroups, setGroupState, snapshot } from './core/tabGroups';
import { confirmAction, errorText, setWindowTitle, showError, showInfo } from './app/platform';
import { Sidebar } from './app/Sidebar';
import { useTheme } from './app/theme';
import { TransferDialog } from './app/TransferDialog';
import { checkForUpdate } from './app/updater';
import { ViewErrorBoundary } from './app/ViewErrorBoundary';
import { DragGhost } from './app/DragGhost';
import { listenForOutsideDrops } from './app/dragging';
import { Splitters } from './app/Splitters';
import { workspaceColumns, workspaceRows } from './core/layout';

/** Ctrl+wheel travel for one zoom step (as in 802). */
const WHEEL_STEP = 60;
/** A copy or move shorter than this shows no progress window, so quick ones do not flash. */
const TRANSFER_DIALOG_DELAY = 300;

interface Start {
  home: string;
  drives: Drive[];
  workspace: Workspace;
}

const loadGroups = () => parseGroups(loadJson(STORAGE.tabGroups), [loadJson(STORAGE.stash), loadJson(STORAGE.stash2)]);

/** Reads the drives and the saved tabs; the first start opens C:\ left and D:\ (or home) right. */
async function loadStart(): Promise<Start> {
  const [home, drives] = await Promise.all([fileSystem.homeDir(), fileSystem.drives()]);
  const has = (d: string) => drives.some((x) => x.path.toUpperCase() === d);
  const left = has('C:\\') ? 'C:\\' : (drives[0]?.path ?? home);
  const right = has('D:\\') ? 'D:\\' : home;
  // Coming from a version without workspace groups, the window starts on a group with nothing kept.
  const groups = loadGroups();
  const saved = fromSaved(loadJson(STORAGE.workspace), createWorkspace([left], [right]), () => firstEmptyGroup(groups));
  // A group the saved window was on may be gone (deleted, or the saved groups were broken).
  const workspace = saved.group < groups.length ? saved : { ...saved, group: firstEmptyGroup(groups) };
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

interface Transfer {
  label: string;
  progress: TransferProgress | null;
  /** False during the first moment, so a quick job shows no window. */
  visible: boolean;
  cancelling: boolean;
}

function ExplorerApp({ start }: { start: Start }) {
  const [workspace, dispatch] = useReducer(reduce, start.workspace);
  const [settings, updateSettings] = useSettings();
  const [clipboard, setClipboard] = useState<Clipboard | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const [showShortcuts, setShowShortcuts] = useState(false);
  const [transfer, setTransfer] = useState<Transfer | null>(null);
  const [version, setVersion] = useState(isDesktop ? '' : '(웹 데모)');
  const refresh = useCallback(() => setRefreshKey((k) => k + 1), []);
  const busy = transfer !== null;
  const busyRef = useRef(false);
  useTheme(settings.theme);

  useEffect(() => saveJson(STORAGE.workspace, toSaved(workspace)), [workspace]);

  const focusedPath = currentPath(activeTab(workspace.panels[workspace.focused]));
  useEffect(() => setWindowTitle(`${baseName(focusedPath)} - Advance Explorer`), [focusedPath]);

  useEffect(() => {
    let stop: (() => void) | null = null;
    let live = true;
    void listenForOutsideDrops().then((unlisten) => (live ? (stop = unlisten) : unlisten()));
    return () => {
      live = false;
      stop?.();
    };
  }, []);

  useEffect(() => {
    focusList(0);
    if (!isDesktop) return;
    void getVersion().then((v) => setVersion(`v${v}`));
    // Give the window a moment to show before asking GitHub.
    const timer = setTimeout(() => void checkForUpdate(), 3000);
    return () => clearTimeout(timer);
  }, []);

  // Window zoom (PRD V-5, as in 802): the webview's own zoom in the app, CSS zoom in the browser demo.
  const { zoom } = settings;
  useEffect(() => {
    if (isDesktop)
      void getCurrentWebview()
        .setZoom(zoom)
        .catch(() => {});
    else document.documentElement.style.zoom = zoom === 1 ? '' : String(zoom);
  }, [zoom]);
  const changeZoom = useCallback(
    (dir: 1 | -1 | 0) => updateSettings({ zoom: dir === 0 ? 1 : stepZoom(zoom, dir) }),
    [zoom, updateSettings],
  );

  useEffect(() => {
    let travel = 0;
    let last = 0;
    const onWheel = (e: WheelEvent) => {
      if (!(e.ctrlKey || e.metaKey)) return;
      e.preventDefault();
      if (e.timeStamp - last > 300) travel = 0;
      last = e.timeStamp;
      travel += e.deltaMode === 0 ? e.deltaY : e.deltaY * 40;
      if (Math.abs(travel) < WHEEL_STEP) return;
      changeZoom(travel < 0 ? 1 : -1);
      travel = 0;
    };
    window.addEventListener('wheel', onWheel, { passive: false });
    return () => window.removeEventListener('wheel', onWheel);
  }, [changeZoom]);

  // Folder watching (PRD F-14): the folders both lists show; a change made by another program
  // refreshes them. Not during a copy or move: it refreshes when it ends anyway.
  const [shownDirs, setShownDirs] = useState<string[][]>(() => SIDES.map(() => []));
  const showDirs = useCallback(
    (side: Side, dirs: string[]) =>
      setShownDirs((old) => {
        if (old[side].join('|') === dirs.join('|')) return old;
        const next = [...old];
        next[side] = dirs;
        return next;
      }),
    [],
  );
  const sides = shownSides(workspace.layout);
  const watchList = [...new Set(sides.flatMap((s) => shownDirs[s]))].join('|');
  useEffect(() => {
    fileSystem.watch(watchList ? watchList.split('|') : []).catch(() => {});
  }, [watchList]);
  useEffect(
    () =>
      fileSystem.onChange(() => {
        if (!busyRef.current) refresh();
      }),
    [refresh],
  );

  // Another program may have changed the folders while the window was in the background.
  useEffect(() => {
    window.addEventListener('focus', refresh);
    return () => window.removeEventListener('focus', refresh);
  }, [refresh]);

  const runTransfer = useCallback(
    async <T,>(label: string, work: (onProgress: (p: TransferProgress) => void) => Promise<T>): Promise<T> => {
      if (busyRef.current) throw new Error('다른 복사·이동이 끝난 뒤에 다시 해 주세요.');
      busyRef.current = true;
      setTransfer({ label, progress: null, visible: false, cancelling: false });
      const timer = setTimeout(() => setTransfer((t) => t && { ...t, visible: true }), TRANSFER_DIALOG_DELAY);
      try {
        return await work((progress) => setTransfer((t) => t && { ...t, progress }));
      } finally {
        clearTimeout(timer);
        busyRef.current = false;
        setTransfer(null);
      }
    },
    [],
  );

  const [memos, setMemos] = useStored(STORAGE.memos, parseMemos);
  const [favorites, setFavoritesState] = useStored(STORAGE.favorites, parseFavorites);
  const [groups, setGroups] = useStored(STORAGE.tabGroups, (v) =>
    parseGroups(v, [loadJson(STORAGE.stash), loadJson(STORAGE.stash2)]),
  );
  // The group the window is on keeps what the panels show, as it changes (PRD S-6).
  useEffect(() => setGroups((g) => setGroupState(g, workspace.group, snapshot(workspace))), [workspace, setGroups]);
  const setMemo = useCallback((path: string, text: string) => setMemos((m) => withMemo(m, path, text)), [setMemos]);
  const pathMoved = useCallback(
    (from: string, to: string, copy = false) => {
      setMemos((m) => remapMemos(m, from, to, copy));
      if (!copy) {
        setFavoritesState((f) => rebaseFavorites(f, from, to));
        setGroups((g) => rebaseGroups(g, from, to));
      }
    },
    [setMemos, setFavoritesState, setGroups],
  );

  /**
   * Brings over 021's favorites, memos and tabs after asking (PRD U-4): by itself once on the
   * first run when 021 left any, or from the Help menu. What 021b already has is kept.
   */
  const import021 = useCallback(
    async (asked: boolean) => {
      try {
        const legacy = parseLegacy021(await fileSystem.read021Settings());
        if (isEmptyLegacy(legacy)) {
          if (asked) await showInfo('가져올 021 설정이 없습니다 (사용자 폴더의 .Advance_Explorer).');
          return;
        }
        const tabCount = legacy.tabs ? legacy.tabs.panels.reduce((n, p) => n + p.paths.length, 0) : 0;
        const what = [
          legacy.favorites.length && `즐겨찾기 ${legacy.favorites.length}개`,
          Object.keys(legacy.memos).length && `메모 ${Object.keys(legacy.memos).length}개`,
          tabCount && `탭 ${tabCount}개`,
        ]
          .filter(Boolean)
          .join(', ');
        const ask = `021(이전 Advance Explorer)에 저장된 ${what}을(를) 가져올까요?\n이미 있는 즐겨찾기·메모는 그대로 두고, 탭은 021 의 탭으로 바뀝니다.`;
        if (!(await confirmAction(ask, '가져오기'))) return;
        const merged = mergeLegacy(favorites, memos, legacy);
        setFavoritesState(merged.favorites);
        setMemos(merged.memos);
        if (legacy.tabs) {
          // Folders that are gone since are left out.
          const panels = await Promise.all(
            legacy.tabs.panels.map(async (p) => {
              const there = await Promise.all(p.paths.map((x) => fileSystem.isDir(x).catch(() => false)));
              const paths = p.paths.filter((_, i) => there[i]);
              return { paths, active: Math.min(p.active, Math.max(0, paths.length - 1)) };
            }),
          );
          if (panels.some((p) => p.paths.length)) {
            // 021 has two panels: they go to the upper two, and the right one is shown if it has tabs.
            const ws = fromSaved({ ...legacy.tabs, panels, layout: workspace.layout }, workspace);
            const layout = panels[1].paths.length && workspace.layout === '1' ? '2h' : workspace.layout;
            dispatch({ type: 'replace', workspace: { ...ws, layout } });
          }
        }
      } catch (e) {
        await showError(`021 설정을 가져오지 못했습니다: ${errorText(e)}`);
      }
    },
    [favorites, memos, setFavoritesState, setMemos, workspace],
  );
  const offered021 = useRef(false);
  useEffect(() => {
    if (offered021.current || loadJson(STORAGE.imported021)) return;
    offered021.current = true;
    saveJson(STORAGE.imported021, true);
    void import021(false);
  }, [import021]);

  const [undoStack, setUndoStack] = useState<UndoStep[]>([]);
  const recordUndo = useCallback((step: UndoStep) => setUndoStack((s) => pushStep(s, step)), []);
  const nextUndo = undoStack.at(-1) ?? null;

  /** Ctrl+Z: takes back the last rename, move or copy (PRD F-9). */
  const undo = useCallback(async () => {
    const step = undoStack.at(-1);
    if (!step || busyRef.current) return;
    setUndoStack((s) => s.slice(0, -1));
    const fs = fileSystem;
    try {
      if (step.kind === 'rename') {
        const back = await fs.rename(step.path, step.oldName);
        pathMoved(step.path, back);
        if (step.isDir) dispatch({ type: 'renamePath', from: step.path, to: back });
      } else if (step.kind === 'move') {
        for (const group of moveBack(step.moves)) {
          const back = await runTransfer(`${describeStep(step)} 되돌리는 중`, (onProgress) =>
            fs.move(group.sources, group.dest, onProgress),
          );
          for (const [i, now] of back.entries()) {
            // The name was taken where it went (" (2)"): give it its own name back.
            const original = baseName(group.from[i]);
            const final = baseName(now) === original ? now : await fs.rename(now, original).catch(() => now);
            pathMoved(group.sources[i], final);
            dispatch({ type: 'renamePath', from: group.sources[i], to: final });
          }
        }
      } else {
        // A copy is taken back by sending the copies to the recycle bin, after asking.
        if (!(await confirmAction(`${describeStep(step)}을(를) 되돌릴까요? 복사본은 휴지통으로 갑니다.`, '되돌리기'))) {
          setUndoStack((s) => [...s, step]);
          return;
        }
        await fs.trash(step.created);
      }
    } catch (e) {
      if (errorText(e) !== CANCELLED) await showError(`되돌리지 못했습니다: ${errorText(e)}`);
    } finally {
      refresh();
    }
  }, [undoStack, runTransfer, refresh, pathMoved]);

  const cancelTransfer = () => {
    setTransfer((t) => t && { ...t, cancelling: true });
    void fileSystem.cancelTransfer();
  };

  useEffect(() => {
    const side = workspace.focused;
    const panel = workspace.panels[side];
    const onKey = (e: KeyboardEvent) => {
      // While a copy runs, or a name is being edited, the keys belong to that.
      if (busy || (e.target instanceof HTMLElement && e.target.classList.contains('rename-input'))) return;
      const typing = e.target instanceof HTMLInputElement;
      const ctrl = e.ctrlKey || e.metaKey;
      const key = e.key.toLowerCase();
      const here = currentPath(activeTab(panel));
      const select = (selector: string) =>
        document.querySelector<HTMLInputElement>(`.panel[data-side="${side}"] ${selector}`)?.focus();
      const zoomDir = ctrl && !e.altKey ? zoomKey(e) : null;
      let done = true;
      if (zoomDir !== null) changeZoom(zoomDir);
      else if (ctrl && key === 't') dispatch({ type: 'newTab', side, path: here });
      else if (ctrl && key === 'w') dispatch({ type: 'closeTab', side, index: panel.active });
      else if (ctrl && key === 'tab') {
        const n = panel.tabs.length;
        dispatch({ type: 'selectTab', side, index: (panel.active + (e.shiftKey ? n - 1 : 1)) % n });
      } else if (ctrl && key === 'd' && !e.altKey) dispatch({ type: 'toggleSplit' });
      // Ctrl+Alt+1~4 pick a layout (PRD V-12); by code, as Alt can change the key's character.
      else if (ctrl && e.altKey && /^Digit[1-4]$/.test(e.code))
        dispatch({ type: 'setLayout', layout: LAYOUTS[Number(e.code[5]) - 1] });
      else if (ctrl && key === 'h') updateSettings({ showHidden: !settings.showHidden });
      else if (ctrl && key === 'l') select('.address-input');
      else if (ctrl && key === 'f') select('.filter-input');
      else if (ctrl && key === 'z' && !typing) void undo();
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
  }, [workspace, settings.showHidden, updateSettings, refresh, busy, changeZoom, undo]);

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
      busy,
      runTransfer,
      recordUndo,
      nextUndo,
      undo: () => void undo(),
      memos,
      setMemo,
      favorites,
      setFavorites: setFavoritesState,
      groups,
      setGroups,
      pathMoved,
      showDirs,
    }),
    [
      workspace,
      settings,
      updateSettings,
      clipboard,
      refreshKey,
      refresh,
      busy,
      runTransfer,
      recordUndo,
      nextUndo,
      undo,
      memos,
      setMemo,
      favorites,
      setFavoritesState,
      groups,
      setGroups,
      pathMoved,
      showDirs,
    ],
  );

  const twoColumns = sides.some((s) => s % 2 === 1);
  const twoRows = sides.some((s) => s >= 2);
  return (
    <ExplorerContext.Provider value={explorer}>
      <div className="app">
        <MenuBar
          version={version}
          onShowShortcuts={() => setShowShortcuts(true)}
          onImport021={() => void import021(true)}
        />
        <main
          className="workspace"
          style={{
            gridTemplateColumns: workspaceColumns(settings.sidebarWidth, settings.split, twoColumns),
            gridTemplateRows: workspaceRows(settings.splitV, twoRows),
          }}
        >
          <ViewErrorBoundary label="왼쪽 목록">
            <Sidebar home={start.home} drives={start.drives} />
          </ViewErrorBoundary>
          {sides.map((side) => (
            <ViewErrorBoundary key={side} label={`${panelName(side, workspace.layout)} 패널`}>
              <Panel side={side} />
            </ViewErrorBoundary>
          ))}
          <Splitters
            sidebar={settings.sidebarWidth}
            split={settings.split}
            splitV={settings.splitV}
            twoColumns={twoColumns}
            twoRows={twoRows}
            onChange={updateSettings}
          />
        </main>
        <DragGhost />
        {showShortcuts && <ShortcutsDialog onClose={() => setShowShortcuts(false)} />}
        {transfer?.visible && (
          <TransferDialog
            label={transfer.label}
            progress={transfer.progress}
            cancelling={transfer.cancelling}
            onCancel={cancelTransfer}
          />
        )}
      </div>
    </ExplorerContext.Provider>
  );
}
