import { Channel, invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import type { Legacy021Files } from '../import021';
import type { Drive, FileSystem, FolderSize, FsEntry, IconRequest, Properties, TransferProgress } from './types';

/** Rust commands reject with a plain message string; turn it into an Error. */
async function call<T>(command: string, args?: Record<string, unknown>): Promise<T> {
  try {
    return await invoke<T>(command, args);
  } catch (e) {
    throw new Error(typeof e === 'string' ? e : String(e), { cause: e });
  }
}

function progressChannel(onProgress?: (p: TransferProgress) => void) {
  const channel = new Channel<TransferProgress>();
  if (onProgress) channel.onmessage = onProgress;
  return channel;
}

/** The real disk, through the commands in `src-tauri/src/lib.rs`. */
export const tauriFs: FileSystem = {
  listDir: (path) => call<FsEntry[]>('list_dir', { path }),
  drives: () => call<Drive[]>('drives'),
  isDir: (path) => call<boolean>('is_dir', { path }),
  homeDir: () => call<string>('home_dir'),
  createDir: (parent, name) => call<string>('create_dir', { parent, name }),
  rename: (path, newName) => call<string>('rename', { path, newName }),
  copy: (sources, dest, onProgress) =>
    call<string[]>('copy_paths', { sources, dest, onProgress: progressChannel(onProgress) }),
  move: (sources, dest, onProgress) =>
    call<string[]>('move_paths', { sources, dest, onProgress: progressChannel(onProgress) }),
  cancelTransfer: () => call<void>('cancel_transfer'),
  zip: (sources, dir, name, onProgress) =>
    call<string>('zip_paths', { sources, dir, name, onProgress: progressChannel(onProgress) }),
  unzip: (path, intoFolder, onProgress) =>
    call<string[]>('unzip', { path, intoFolder, onProgress: progressChannel(onProgress) }),
  folderSize: (path) => call<FolderSize>('folder_size', { path }),
  cancelSizes: () => call<void>('cancel_sizes'),
  properties: (path) => call<Properties>('properties', { path }),
  read021Settings: () => call<Legacy021Files>('read_021_settings'),
  icons: (items: IconRequest[], large) => call<(string | null)[]>('file_icons', { items, large }),
  watch: (dirs) => call<void>('watch_dirs', { dirs }),
  onChange: (listener) => {
    const stop = listen<string[]>('fs-changed', (e) => listener(e.payload));
    return () => void stop.then((unlisten) => unlisten());
  },
  trash: (paths) => call<void>('trash_paths', { paths }),
  open: (path) => call<void>('open_path', { path }),
  openWith: (path) => call<void>('open_with', { path }),
  reveal: (path) => call<void>('reveal_path', { path }),
};
