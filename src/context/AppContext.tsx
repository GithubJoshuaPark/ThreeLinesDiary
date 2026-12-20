import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { useRtdbI18n } from '../hooks/useRtdbI18n';
import { useTheme } from '../hooks/useTheme';
import type { AppView, I18nMeta, I18nSource, Theme, ToastMessage, UiLang } from '../types/diary';

/**
 * 단일 SPA 전역 상태·액션 컨텍스트 — 세 줄 일기 (ThreeLinesDiary) · Step 2
 *
 * Layout + Context 중심 설계: AppProvider 하나가 공통 UI 상태를 들고,
 * 테마(`useTheme` → localStorage `tld_theme`)와 UI 다국어(`useRtdbI18n` → data JSON + RTDB `/i18n` + 캐시)를
 * 실제 훅으로 연결한다. 로그인·일기·에세이·이모지 상태는 각각의 Context 가 맡는다.
 *  - view          현재 뷰 'diary' | 'blog' | 'write'
 *  - theme         라이트(기본) ↔ 다크 — 기존 `tld_theme` 키 공유 · <html data-theme> 동기화
 *  - lang / t      UI 언어 ko | en | ja · `t(key, vars)`
 *  - isMoreOpen    공통 더보기 시트(···) 열림
 *  - isAuthOpen    공통 로그인 모달(Firebase Auth) 열림
 *  - toast         공통 토스트 슬롯 메시지
 */

export type { AppView, Theme, UiLang, ToastMessage };
export { THEME_STORAGE_KEY } from '../lib/diaryStorage';

/** 토스트 자동 닫힘(ms). */
export const TOAST_DURATION_MS = 2400;

export interface I18nState {
  lang: UiLang;
  t: (key: string, vars?: Record<string, unknown>) => string;
  strings: Record<string, string>;
  status: string;
  source: I18nSource;
  version: number;
  langs: string[];
  meta: I18nMeta;
  refresh: () => Promise<I18nMeta>;
}

export interface AppContextValue {
  // 뷰(라우팅)
  view: AppView;
  setView: (view: AppView) => void;

  // 테마
  theme: Theme;
  isDark: boolean;
  setTheme: (theme: Theme) => void;
  toggleTheme: () => Theme;

  // UI 언어 (i18n)
  lang: UiLang;
  setLang: (lang: UiLang) => void;
  cycleLang: () => UiLang;
  t: (key: string, vars?: Record<string, unknown>) => string;
  i18n: I18nState;

  // 공통 더보기 시트
  isMoreOpen: boolean;
  openMore: () => void;
  closeMore: () => void;

  // 공통 로그인 모달
  isAuthOpen: boolean;
  openAuth: () => void;
  closeAuth: () => void;

  // 공통 토스트
  toast: ToastMessage | null;
  showToast: (text: string) => void;
  dismissToast: () => void;
}

const AppContext = createContext<AppContextValue | null>(null);

export const UI_LANGS: readonly UiLang[] = ['ko', 'en', 'ja'];

export interface AppProviderProps {
  children: ReactNode;
  /** 미리보기·테스트용 초기 뷰. 기본은 일기('diary'). */
  initialView?: AppView;
}

export function AppProvider({ children, initialView = 'diary' }: AppProviderProps) {
  const [view, setView] = useState<AppView>(initialView);
  const { theme, isDark, setTheme, toggleTheme } = useTheme();
  const [lang, setLang] = useState<UiLang>('ko');
  const i18nHook = useRtdbI18n(lang);
  const [isMoreOpen, setIsMoreOpen] = useState(false);
  const [isAuthOpen, setIsAuthOpen] = useState(false);
  const [toast, setToast] = useState<ToastMessage | null>(null);

  const toastSeq = useRef(0);
  const toastTimer = useRef<number | null>(null);

  const openMore = useCallback(() => setIsMoreOpen(true), []);
  const closeMore = useCallback(() => setIsMoreOpen(false), []);

  const openAuth = useCallback(() => {
    setIsMoreOpen(false);
    setIsAuthOpen(true);
  }, []);
  const closeAuth = useCallback(() => setIsAuthOpen(false), []);

  const dismissToast = useCallback(() => setToast(null), []);
  const showToast = useCallback((text: string) => {
    toastSeq.current += 1;
    setToast({ id: toastSeq.current, text });
  }, []);

  const cycleLang = useCallback((): UiLang => {
    let next: UiLang = 'en';
    setLang((prev) => {
      next = UI_LANGS[(UI_LANGS.indexOf(prev) + 1) % UI_LANGS.length];
      return next;
    });
    return next;
  }, []);

  // 토스트 자동 닫힘 — 새 토스트가 오면 이전 타이머를 교체한다.
  useEffect(() => {
    if (!toast) return undefined;
    if (toastTimer.current !== null) window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => {
      toastTimer.current = null;
      setToast(null);
    }, TOAST_DURATION_MS);
    return () => {
      if (toastTimer.current !== null) {
        window.clearTimeout(toastTimer.current);
        toastTimer.current = null;
      }
    };
  }, [toast]);

  const i18n = useMemo<I18nState>(
    () => ({
      lang,
      t: i18nHook.t,
      strings: i18nHook.strings,
      status: i18nHook.status,
      source: i18nHook.source,
      version: i18nHook.version,
      langs: i18nHook.langs,
      meta: i18nHook.meta,
      refresh: i18nHook.refresh,
    }),
    [lang, i18nHook.t, i18nHook.strings, i18nHook.status, i18nHook.source, i18nHook.version, i18nHook.langs, i18nHook.meta, i18nHook.refresh],
  );

  const value = useMemo<AppContextValue>(
    () => ({
      view,
      setView,
      theme,
      isDark,
      setTheme,
      toggleTheme,
      lang,
      setLang,
      cycleLang,
      t: i18nHook.t,
      i18n,
      isMoreOpen,
      openMore,
      closeMore,
      isAuthOpen,
      openAuth,
      closeAuth,
      toast,
      showToast,
      dismissToast,
    }),
    [
      view,
      theme,
      isDark,
      setTheme,
      toggleTheme,
      lang,
      cycleLang,
      i18nHook.t,
      i18n,
      isMoreOpen,
      openMore,
      closeMore,
      isAuthOpen,
      openAuth,
      closeAuth,
      toast,
      showToast,
      dismissToast,
    ],
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

/** AppProvider 안에서만 쓸 수 있다. */
export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) {
    throw new Error('useApp 은 AppProvider 안에서만 사용할 수 있습니다.');
  }
  return ctx;
}
