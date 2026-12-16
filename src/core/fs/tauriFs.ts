import { invoke } from '@tauri-apps/api/core';
import type { FileSystem, FsEntry } from './types';

/** Rust commands reject with a plain message string; turn it into an Error. */
async function call<T>(command: string, args?: Record<string, unknown>): Promise<T> {
  try {
    return await invoke<T>(command, args);
  } catch (e) {
    throw new Error(typeof e === 'string' ? e : String(e), { cause: e });
  }
}

/** The real disk, through the commands in `src-tauri/src/lib.rs`. */
export const tauriFs: FileSystem = {
  listDir: (path) => call<FsEntry[]>('list_dir', { path }),
  drives: () => call<string[]>('drives'),
  homeDir: () => call<string>('home_dir'),
  createDir: (parent, name) => call<string>('create_dir', { parent, name }),
  rename: (path, newName) => call<string>('rename', { path, newName }),
  copy: (sources, dest) => call<string[]>('copy_paths', { sources, dest }),
  move: (sources, dest) => call<string[]>('move_paths', { sources, dest }),
  trash: (paths) => call<void>('trash_paths', { paths }),
  open: (path) => call<void>('open_path', { path }),
  reveal: (path) => call<void>('reveal_path', { path }),
};
