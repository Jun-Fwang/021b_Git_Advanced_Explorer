import { useEffect } from 'react';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { isDesktop } from '../core/fs';

export type ThemePref = 'system' | 'light' | 'dark';

export const THEMES: readonly ThemePref[] = ['system', 'light', 'dark'];

export const THEME_LABEL: Record<ThemePref, string> = { system: '시스템 설정', light: '라이트', dark: '다크' };

/** Applies the theme preference to the page (CSS variables via data-theme) and the native title bar. */
export function useTheme(pref: ThemePref) {
  useEffect(() => {
    const root = document.documentElement;
    if (pref === 'system') delete root.dataset.theme;
    else root.dataset.theme = pref;
    if (isDesktop) void getCurrentWindow().setTheme(pref === 'system' ? null : pref);
  }, [pref]);
}
