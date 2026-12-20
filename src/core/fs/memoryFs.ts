import type { Legacy021Files } from '../import021';
import { freeName } from '../entries';
import { baseName, isWithin, joinPath, normalizePath, parentPath, samePath } from './paths';
import type { Drive, FileSystem, FsEntry } from './types';

/**
 * An in-memory disk for the browser build (`pnpm dev`) and the e2e tests: the same
 * operations as the desktop app, on demo drives instead of the real disk.
 */

export interface MemoryNode {
  name: string;
  isDir: boolean;
  size: number;
  modified: number;
  hidden?: boolean;
  children?: MemoryNode[];
  /** What a demo `.zip` holds. */
  archive?: MemoryNode[];
}

/** Tree description: an object is a folder, a number is a file of that many bytes. */
export type TreeSpec = { [name: string]: TreeSpec | number };

const DEMO_TIME = Date.UTC(2026, 11, 1, 3, 0);

/** Demo items with the Windows hidden attribute (a leading dot does not hide, as on Windows). */
const HIDDEN = new Set(['appdata', 'desktop.ini']);
const hidden = (name: string) => HIDDEN.has(name.toLowerCase());

/** What the demo archives hold. */
const DEMO_ARCHIVES: Record<string, TreeSpec> = { 'setup.zip': { 'setup.exe': 5_000_000, '읽어 보기.txt': 2_000 } };

function build(name: string, spec: TreeSpec | number, time: number): MemoryNode {
  if (typeof spec === 'number') {
    const node: MemoryNode = { name, isDir: false, size: spec, modified: time, hidden: hidden(name) };
    const inside = DEMO_ARCHIVES[name.toLowerCase()];
    if (inside) node.archive = Object.entries(inside).map(([n, s]) => build(n, s, time));
    return node;
  }
  return {
    name,
    isDir: true,
    size: 0,
    modified: time,
    hidden: hidden(name),
    children: Object.entries(spec).map(([n, s], i) => build(n, s, time + i * 60_000)),
  };
}

export const demoDrives: Record<string, TreeSpec> = {
  'C:\\': {
    Users: {
      demo: {
        Desktop: { '바로 가기 메모.txt': 1200 },
        Documents: { '보고서.docx': 48_000, '회의록 2.txt': 900, '회의록 10.txt': 1100, 예산: { '2026.xlsx': 23_000 } },
        Downloads: { 'setup.zip': 5_400_000, '사진.png': 320_000 },
        Pictures: {},
        '.config': { 'settings.json': 120 },
        AppData: { Local: {}, Roaming: {} },
        'desktop.ini': 280,
      },
    },
    Windows: { 'notepad.exe': 360_000 },
  },
  'D:\\': {
    프로젝트: { '설계 검토.pdf': 2_100_000, 'README.md': 3_000, src: { 'main.ts': 4_000 } },
    백업: {},
  },
};

class FsError extends Error {}

const DEMO_LABELS: Record<string, string> = { 'D:\\': '자료' };

/** The demo disk, plus a way to change it as another program would (to show folder watching). */
export type MemoryFs = FileSystem & {
  /** Puts a file at `path` from outside the app; watched folders are told. */
  outsideWrite(path: string, size?: number): void;
};

export function createMemoryFs(drives: Record<string, TreeSpec> = demoDrives, home = 'C:\\Users\\demo'): MemoryFs {
  const roots = new Map(
    Object.entries(drives).map(([root, spec]) => [root.toLowerCase(), build(root, spec, DEMO_TIME)]),
  );
  let clock = DEMO_TIME + 86_400_000;
  const now = () => (clock += 1000);

  function find(path: string): MemoryNode | undefined {
    const p = normalizePath(path);
    const root = roots.get(p.slice(0, 3).toLowerCase());
    if (!root) return undefined;
    let node: MemoryNode | undefined = root;
    for (const part of p.slice(3).split('\\').filter(Boolean)) {
      node = node?.children?.find((c) => c.name.toLowerCase() === part.toLowerCase());
    }
    return node;
  }

  function folder(path: string): MemoryNode {
    const node = find(path);
    if (!node?.isDir) throw new FsError(`폴더를 찾을 수 없습니다: ${path}`);
    return node;
  }

  function detach(path: string): MemoryNode {
    const parent = folder(parentPath(path) ?? '');
    const node = find(path);
    if (!node || !parent.children) throw new FsError(`항목을 찾을 수 없습니다: ${path}`);
    parent.children = parent.children.filter((c) => c !== node);
    return node;
  }

  const clone = (n: MemoryNode): MemoryNode => ({ ...n, children: n.children?.map(clone) });

  function checkName(name: string) {
    if (!name.trim() || /[\\/:*?"<>|]/.test(name) || /[. ]$/.test(name)) {
      throw new FsError('이름에 쓸 수 없는 문자가 있습니다.');
    }
  }

  const run = <T>(work: () => T): Promise<T> => {
    try {
      return Promise.resolve(work());
    } catch (e) {
      return Promise.reject(e);
    }
  };

  function transfer(sources: string[], dest: string, keepSource: boolean): string[] {
    const target = folder(dest);
    return sources.map((src) => {
      const node = find(src);
      if (!node) throw new FsError(`항목을 찾을 수 없습니다: ${src}`);
      if (node.isDir && isWithin(dest, src)) throw new FsError(`폴더를 자기 안으로 넣을 수 없습니다: ${node.name}`);
      const parent = parentPath(src);
      if (!keepSource && parent && find(parent) === target) return src;
      const name = freeName(node.name, node.isDir, target.children?.map((c) => c.name) ?? []);
      const moved = keepSource ? clone(node) : detach(src);
      moved.name = name;
      target.children = [...(target.children ?? []), moved];
      target.modified = now();
      return joinPath(normalizePath(dest), name);
    });
  }

  const listeners = new Set<(dirs: string[]) => void>();
  let watched: string[] = [];

  return {
    properties: (path) =>
      run(() => {
        const node = find(path);
        if (!node) throw new FsError(`항목을 찾을 수 없습니다: ${path}`);
        const p = normalizePath(path);
        return {
          name: node.name.replace(/\\$/, '') || p,
          path: p,
          isDir: node.isDir,
          size: node.isDir ? 0 : node.size,
          created: DEMO_TIME,
          modified: node.modified,
          accessed: node.modified,
          hidden: !!node.hidden,
          readonly: false,
          system: false,
        };
      }),
    // The e2e tests put 021 files here to try the import; the demo has none.
    read021Settings: () => run(() => (globalThis as { demo021?: Legacy021Files }).demo021 ?? {}),
    icons: (items) => run(() => items.map(() => null)),
    watch: (dirs) => run(() => void (watched = dirs.map(normalizePath))),
    onChange: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    outsideWrite: (path, size = 1000) => {
      const dir = parentPath(path);
      if (!dir) return;
      const parent = folder(dir);
      const name = baseName(path);
      parent.children = [
        ...(parent.children ?? []).filter((c) => c.name !== name),
        { name, isDir: false, size, modified: now() },
      ];
      if (watched.some((w) => samePath(w, dir))) setTimeout(() => listeners.forEach((l) => l([dir])), 50);
    },
    listDir: (path) =>
      run(() =>
        (folder(path).children ?? []).map((c): FsEntry => ({
          name: c.name,
          path: joinPath(normalizePath(path), c.name),
          isDir: c.isDir,
          size: c.isDir ? 0 : c.size,
          modified: c.modified,
          hidden: !!c.hidden,
        })),
      ),
    drives: () =>
      run(() =>
        [...roots.values()].map((r): Drive => ({
          path: r.name,
          label: DEMO_LABELS[r.name] ?? '로컬 디스크',
          kind: 'fixed',
        })),
      ),
    isDir: (path) => run(() => !!find(path)?.isDir),
    homeDir: () => run(() => home),
    createDir: (parent, name) =>
      run(() => {
        checkName(name);
        const dir = folder(parent);
        if (dir.children?.some((c) => c.name.toLowerCase() === name.toLowerCase())) {
          throw new FsError(`같은 이름이 이미 있습니다: ${name}`);
        }
        dir.children = [...(dir.children ?? []), { name, isDir: true, size: 0, modified: now(), children: [] }];
        return joinPath(normalizePath(parent), name);
      }),
    rename: (path, newName) =>
      run(() => {
        checkName(newName);
        const node = find(path);
        const parent = parentPath(path);
        if (!node || !parent) throw new FsError(`항목을 찾을 수 없습니다: ${path}`);
        const clash = folder(parent).children?.some(
          (c) => c !== node && c.name.toLowerCase() === newName.toLowerCase(),
        );
        if (clash) throw new FsError(`같은 이름이 이미 있습니다: ${newName}`);
        node.name = newName;
        return joinPath(parent, newName);
      }),
    copy: (sources, dest) => run(() => transfer(sources, dest, true)),
    move: (sources, dest) => run(() => transfer(sources, dest, false)),
    cancelTransfer: () => Promise.resolve(),
    zip: (sources, dir, name) =>
      run(() => {
        checkName(name);
        const target = folder(dir);
        const nodes = sources.map((src) => {
          const node = find(src);
          if (!node) throw new FsError(`항목을 찾을 수 없습니다: ${src}`);
          return clone(node);
        });
        const zipName = freeName(`${name.trim()}.zip`, false, target.children?.map((c) => c.name) ?? []);
        const total = (n: MemoryNode): number =>
          n.isDir ? (n.children ?? []).reduce((s, c) => s + total(c), 0) : n.size;
        const size = Math.round(nodes.reduce((s, n) => s + total(n), 0) * 0.6);
        target.children = [
          ...(target.children ?? []),
          { name: zipName, isDir: false, size, modified: now(), archive: nodes },
        ];
        return joinPath(normalizePath(dir), zipName);
      }),
    unzip: (path, intoFolder) =>
      run(() => {
        const node = find(path);
        const dir = parentPath(path);
        if (!node?.archive || !dir) throw new FsError(`ZIP 파일을 읽을 수 없습니다: ${path}`);
        const parent = folder(dir);
        let base = parent;
        let basePath = normalizePath(dir);
        if (intoFolder) {
          const stem = node.name.replace(/\.zip$/i, '');
          const name = freeName(stem, true, parent.children?.map((c) => c.name) ?? []);
          base = { name, isDir: true, size: 0, modified: now(), children: [] };
          parent.children = [...(parent.children ?? []), base];
          basePath = joinPath(basePath, name);
          for (const item of node.archive) base.children!.push(clone(item));
          return [basePath];
        }
        return node.archive.map((item) => {
          const copy = clone(item);
          copy.name = freeName(item.name, item.isDir, base.children?.map((c) => c.name) ?? []);
          base.children = [...(base.children ?? []), copy];
          return joinPath(basePath, copy.name);
        });
      }),
    folderSize: (path) =>
      run(() => {
        const sum = (n: MemoryNode): { bytes: number; files: number; folders: number } =>
          n.isDir
            ? (n.children ?? [])
                .map(sum)
                .reduce(
                  (a, b) => ({ bytes: a.bytes + b.bytes, files: a.files + b.files, folders: a.folders + b.folders }),
                  { bytes: 0, files: 0, folders: 1 },
                )
            : { bytes: n.size, files: 1, folders: 0 };
        return { ...sum(folder(path)), errors: 0 };
      }),
    cancelSizes: () => Promise.resolve(),
    trash: (paths) =>
      run(() => {
        for (const p of paths) detach(p);
      }),
    open: () => Promise.resolve(),
    openWith: () =>
      Promise.reject(new Error('연결 프로그램은 설치한 앱에서만 됩니다 (데모 디스크에는 앱이 없습니다).')),
    reveal: () => Promise.resolve(),
  };
}
