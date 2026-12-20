/**
 * useTheme — 테마 상태 훅 (Step 2)
 *
 * 라이브 `js/diary-app.js` 의 `initTheme/applyTheme` · `assets/font-select.js` · `blog-app.js` 와
 * 같은 localStorage 키 `tld_theme` 을 읽고 쓴다. `<html data-theme="light|dark">` 를 동기화한다.
 * 화이트가 기본이며 `tld_theme === 'dark'` 일 때만 다크다.
 */
import { useCallback, useEffect, useState } from 'react';
import { THEME_STORAGE_KEY } from '../lib/diaryStorage';
import type { Theme } from '../types/diary';

export { THEME_STORAGE_KEY };

export function readStoredTheme(): Theme {
  try {
    const stored = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (stored === 'dark' || stored === 'light') return stored;
  } catch {
    /* localStorage 사용 불가 — 라이트 기본값 유지 */
  }
  return 'light';
}

export interface UseThemeResult {
  theme: Theme;
  isDark: boolean;
  setTheme: (theme: Theme) => void;
  toggleTheme: () => Theme;
}

export function useTheme(): UseThemeResult {
  const [theme, setThemeState] = useState<Theme>(readStoredTheme);

  // <html data-theme> 와 `tld_theme` 를 함께 맞춘다 — 첫 페인트 FOUC 인라인 스크립트와 같은 규칙.
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      /* 저장이 막혀도 이번 화면의 테마는 유지한다 */
    }
  }, [theme]);

  const setTheme = useCallback((next: Theme) => setThemeState(next), []);
  const toggleTheme = useCallback((): Theme => {
    let next: Theme = 'dark';
    setThemeState((prev) => {
      next = prev === 'dark' ? 'light' : 'dark';
      return next;
    });
    return next;
  }, []);

  return { theme, isDark: theme === 'dark', setTheme, toggleTheme };
}
