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

/**
 * 단일 SPA 전역 상태·액션 컨텍스트 — 세 줄 일기 (ThreeLinesDiary)
 *
 * 기존 3개 HTML(index.html · blog.html · write.html)에 각각 복붙돼 있던 공통 상태를
 * AppProvider 하나로 모은다. Step 1에서는 골격만 세우고, Step 2~3에서 실제 훅·기능을 연결한다.
 *  - view          현재 뷰 'diary' | 'blog' | 'write' (기존 3페이지 이동을 대체)
 *  - theme         라이트(기본) ↔ 다크, localStorage `tld_theme` 공유
 *  - lang          UI 언어 (정본 i18n 은 현재 ko 단일 — 언어를 늘릴 때 langs 에 추가)
 *  - isMoreOpen    공통 더보기 시트(···) 열림
 *  - isAuthOpen    공통 로그인 모달(Firebase Auth) 열림
 *  - toast         공통 토스트 슬롯 메시지
 */

export type AppView = 'diary' | 'blog' | 'write';

/** 라이트가 기본값 — 기존 세 페이지와 같은 `tld_theme` 키를 쓴다. */
export type Theme = 'light' | 'dark';

/** UI 언어 — 2026-12-20 정본 `data/three-lines-diary_i18n.json` 은 `langs: ["ko"]`. */
export type UiLang = 'ko' | 'en' | 'ja';

export interface ToastMessage {
  id: number;
  text: string;
}

export interface AppContextValue {
  // 뷰(라우팅)
  view: AppView;
  setView: (view: AppView) => void;

  // 테마
  theme: Theme;
  setTheme: (theme: Theme) => void;
  toggleTheme: () => void;

  // UI 언어
  lang: UiLang;
  setLang: (lang: UiLang) => void;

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

/** 기존 index.html·blog.html·write.html 과 공유하는 테마 저장 키. */
export const THEME_STORAGE_KEY = 'tld_theme';

/** 토스트 자동 닫힘(ms). */
export const TOAST_DURATION_MS = 2400;

const AppContext = createContext<AppContextValue | null>(null);

function readStoredTheme(): Theme {
  try {
    const stored = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (stored === 'dark' || stored === 'light') return stored;
  } catch {
    /* localStorage 사용 불가 — 라이트 기본값 유지 */
  }
  return 'light';
}

export interface AppProviderProps {
  children: ReactNode;
  /** 미리보기·테스트용 초기 뷰. 기본은 일기('diary'). */
  initialView?: AppView;
}

export function AppProvider({ children, initialView = 'diary' }: AppProviderProps) {
  const [view, setView] = useState<AppView>(initialView);
  const [theme, setThemeState] = useState<Theme>(readStoredTheme);
  const [lang, setLang] = useState<UiLang>('ko');
  const [isMoreOpen, setIsMoreOpen] = useState(false);
  const [isAuthOpen, setIsAuthOpen] = useState(false);
  const [toast, setToast] = useState<ToastMessage | null>(null);

  const toastSeq = useRef(0);
  const toastTimer = useRef<number | null>(null);

  // <html data-theme> 와 `tld_theme` 를 함께 맞춘다 — 첫 페인트 FOUC 스크립트와 같은 규칙.
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      /* 저장이 막혀도 이번 화면의 테마는 유지한다 */
    }
  }, [theme]);

  const setTheme = useCallback((next: Theme) => setThemeState(next), []);
  const toggleTheme = useCallback(
    () => setThemeState((prev) => (prev === 'dark' ? 'light' : 'dark')),
    [],
  );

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

  const value = useMemo<AppContextValue>(
    () => ({
      view,
      setView,
      theme,
      setTheme,
      toggleTheme,
      lang,
      setLang,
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
      setTheme,
      toggleTheme,
      lang,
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
