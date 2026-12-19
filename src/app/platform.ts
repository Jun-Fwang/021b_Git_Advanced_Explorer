import { ask, message } from '@tauri-apps/plugin-dialog';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { isDesktop } from '../core/fs';

const TITLE = 'Advance Explorer';

/** Yes/no question: a native dialog in the desktop app, `confirm` in the browser demo. */
export async function confirmAction(text: string, okLabel = '확인'): Promise<boolean> {
  if (!isDesktop) return window.confirm(text);
  return ask(text, { title: TITLE, kind: 'warning', okLabel, cancelLabel: '취소' });
}

/** A plain note (not an error), e.g. that there was nothing to do. */
export async function showInfo(text: string): Promise<void> {
  if (!isDesktop) {
    window.alert(text);
    return;
  }
  await message(text, { title: TITLE, kind: 'info' });
}

export async function showError(text: string): Promise<void> {
  if (!isDesktop) {
    window.alert(text);
    return;
  }
  await message(text, { title: TITLE, kind: 'error' });
}

export function setWindowTitle(title: string) {
  document.title = title;
  if (isDesktop) void getCurrentWindow().setTitle(title);
}

export const errorText = (e: unknown) => (e instanceof Error ? e.message : String(e));
