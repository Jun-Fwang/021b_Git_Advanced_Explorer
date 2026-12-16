import { invoke } from '@tauri-apps/api/core';
import { ask, message } from '@tauri-apps/plugin-dialog';
import { check } from '@tauri-apps/plugin-updater';
import { isDesktop } from '../core/fs';

const TITLE = 'Advance Explorer 업데이트';

/**
 * Auto update (PRD U-1, desktop app only): asks GitHub Releases whether a newer
 * version exists. If the user agrees it is downloaded and installed; the installer
 * closes the app and starts the new version. On start (`manual` false) any failure is
 * silent and the app just keeps running; from the menu (`manual` true) the result is shown.
 * The portable exe is never updated: installing would add a second, installed copy.
 */
export async function checkForUpdate(manual = false): Promise<void> {
  const say = (text: string, kind: 'info' | 'error' = 'info') =>
    manual ? message(text, { title: TITLE, kind }) : Promise.resolve();
  if (!isDesktop) {
    if (manual) window.alert('자동 업데이트는 설치한 데스크톱 앱에서만 동작합니다.');
    return;
  }
  try {
    if (await invoke<boolean>('is_portable')) {
      await say(
        '포터블 실행 파일은 자동 업데이트를 하지 않습니다.\nAdvanceExplorer_Run.bat 으로 최신 버전을 받으세요.',
      );
      return;
    }
  } catch {
    return;
  }
  let update;
  try {
    update = await check();
  } catch (e) {
    await say(`업데이트를 확인하지 못했습니다.\n${String(e)}`, 'error'); // offline, GitHub down, ...
    return;
  }
  if (!update) {
    await say('지금 최신 버전입니다.');
    return;
  }

  const notes = update.body?.trim() ? `\n\n${update.body.trim()}` : '';
  const yes = await ask(
    `새 버전 ${update.version}이(가) 있습니다. (지금 ${update.currentVersion})${notes}\n\n지금 업데이트할까요?`,
    { title: TITLE, kind: 'info', okLabel: '업데이트', cancelLabel: '나중에' },
  );
  if (!yes) return;
  try {
    await update.downloadAndInstall(); // runs the installer, which closes and restarts the app
  } catch (e) {
    await message(`업데이트를 설치하지 못했습니다.\n${String(e)}`, { title: TITLE, kind: 'error' });
  }
}
