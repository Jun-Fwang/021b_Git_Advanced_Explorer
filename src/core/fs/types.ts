import type { Legacy021Files } from '../import021';
/** One file or folder in a folder listing. */
export interface FsEntry {
  name: string;
  path: string;
  isDir: boolean;
  /** Bytes; 0 for folders. */
  size: number;
  /** Milliseconds since 1970, or null when unknown. */
  modified: number | null;
  /** Has the Windows hidden or system attribute (a leading dot does not hide). */
  hidden: boolean;
}

export interface Drive {
  /** `C:\` */
  path: string;
  /** The volume name, or a name for the kind of drive ("로컬 디스크", "USB 드라이브"…). */
  label: string;
  kind: 'fixed' | 'removable' | 'network' | 'cdrom';
}

/** Progress of a copy or move (PRD F-19). `total` is 0 when unknown (a move). */
export interface TransferProgress {
  done: number;
  total: number;
  current: string;
}

/** What a folder holds (PRD F-12). */
export interface FolderSize {
  bytes: number;
  files: number;
  /** Folders inside, the folder itself included. */
  folders: number;
  /** Items that could not be read. */
  errors: number;
}

/** What the properties window shows (PRD F-18). Times are milliseconds since 1970. */
export interface Properties {
  name: string;
  path: string;
  isDir: boolean;
  /** The file's size; 0 for a folder (its total comes from `folderSize`). */
  size: number;
  created: number | null;
  modified: number | null;
  accessed: number | null;
  hidden: boolean;
  readonly: boolean;
  system: boolean;
}

/** One item to get an icon for (PRD V-10). */
export interface IconRequest {
  path: string;
  isDir: boolean;
}

/** Error message of a copy or move the user cancelled: not shown as an error. */
export const CANCELLED = '취소했습니다.';

/**
 * Everything the explorer does to the disk. The desktop app uses the real disk
 * (Rust commands, `tauriFs`); the browser build uses an in-memory demo disk (`memoryFs`),
 * which the e2e tests drive.
 */
export interface FileSystem {
  listDir(path: string): Promise<FsEntry[]>;
  drives(): Promise<Drive[]>;
  /** Whether the folder exists (to tell a removed folder from one that cannot be read). */
  isDir(path: string): Promise<boolean>;
  homeDir(): Promise<string>;
  /** Creates `parent\name` and returns its path; fails when the name is taken. */
  createDir(parent: string, name: string): Promise<string>;
  /** Renames in place and returns the new path. */
  rename(path: string, newName: string): Promise<string>;
  /** Copies into `dest` (a taken name gets " (2)"); returns the new paths. */
  copy(sources: string[], dest: string, onProgress?: (p: TransferProgress) => void): Promise<string[]>;
  /** Moves into `dest`; returns the new paths. */
  move(sources: string[], dest: string, onProgress?: (p: TransferProgress) => void): Promise<string[]>;
  /** Stops the running copy or move; it then fails with `CANCELLED`. */
  cancelTransfer(): Promise<void>;
  /** Packs `sources` into `dir\name.zip` (" (2)" when taken) and returns its path (PRD F-11). Cancel: `cancelTransfer`. */
  zip(sources: string[], dir: string, name: string, onProgress?: (p: TransferProgress) => void): Promise<string>;
  /** Unpacks next to the archive, or into a new folder named after it; returns what was made at the top. */
  unzip(path: string, intoFolder: boolean, onProgress?: (p: TransferProgress) => void): Promise<string[]>;
  /** Adds up a folder (PRD F-12); `cancelSizes` stops it with `CANCELLED`. */
  folderSize(path: string): Promise<FolderSize>;
  cancelSizes(): Promise<void>;
  /** Watches exactly these folders, not their subfolders (PRD F-14). */
  watch(dirs: string[]): Promise<void>;
  /** Calls `listener` with the folders whose contents changed (by any program); returns the unsubscribe. */
  onChange(listener: (dirs: string[]) => void): () => void;
  properties(path: string): Promise<Properties>;
  /** 021's settings files from `~\.Advance_Explorer`, read only (PRD U-4). */
  read021Settings(): Promise<Legacy021Files>;
  /**
   * The icon Windows shows for each item, as an image URL, in order (PRD V-10). null where
   * there is none (the demo disk has none: the list then draws its own folder and file shapes).
   */
  icons(items: IconRequest[], large: boolean): Promise<(string | null)[]>;
  /** Sends to the recycle bin. */
  trash(paths: string[]): Promise<void>;
  /** Opens a file with its default program. */
  open(path: string): Promise<void>;
  /** Windows' "choose an app" dialog for one file; the picked app opens it (PRD F-23). */
  openWith(path: string): Promise<void>;
  /** Shows the item in Windows Explorer. */
  reveal(path: string): Promise<void>;
}
