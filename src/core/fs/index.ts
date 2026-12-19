import { isTauri } from '@tauri-apps/api/core';
import { createMemoryFs } from './memoryFs';
import { tauriFs } from './tauriFs';
import type { FileSystem } from './types';

export type { Drive, FileSystem, FolderSize, FsEntry, IconRequest, Properties, TransferProgress } from './types';
export { CANCELLED } from './types';
export * from './paths';

/** True when running as the desktop app (real disk access). */
export const isDesktop = isTauri();

export const fileSystem: FileSystem = isDesktop ? tauriFs : createMemoryFs();

// The browser demo and the e2e tests change the demo disk from "outside" through this.
if (!isDesktop) (globalThis as { demoFs?: FileSystem }).demoFs = fileSystem;
