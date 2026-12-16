/** One file or folder in a folder listing. */
export interface FsEntry {
  name: string;
  path: string;
  isDir: boolean;
  /** Bytes; 0 for folders. */
  size: number;
  /** Milliseconds since 1970, or null when unknown. */
  modified: number | null;
  /** Hidden or system item (or a dot-file). */
  hidden: boolean;
}

/**
 * Everything the explorer does to the disk. The desktop app uses the real disk
 * (Rust commands, `tauriFs`); the browser build uses an in-memory demo disk (`memoryFs`),
 * which the e2e tests drive.
 */
export interface FileSystem {
  listDir(path: string): Promise<FsEntry[]>;
  drives(): Promise<string[]>;
  homeDir(): Promise<string>;
  /** Creates `parent\name` and returns its path; fails when the name is taken. */
  createDir(parent: string, name: string): Promise<string>;
  /** Renames in place and returns the new path. */
  rename(path: string, newName: string): Promise<string>;
  /** Copies into `dest` (a taken name gets " (2)"); returns the new paths. */
  copy(sources: string[], dest: string): Promise<string[]>;
  /** Moves into `dest`; returns the new paths. */
  move(sources: string[], dest: string): Promise<string[]>;
  /** Sends to the recycle bin. */
  trash(paths: string[]): Promise<void>;
  /** Opens a file with its default program. */
  open(path: string): Promise<void>;
  /** Shows the item in Windows Explorer. */
  reveal(path: string): Promise<void>;
}
