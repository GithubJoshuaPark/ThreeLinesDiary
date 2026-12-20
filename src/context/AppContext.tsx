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
import { buildRouteUrl, parseRoute, sameRoute } from '../lib/routing';
import type {
  AppRoute,
  AppView,
  AuthModalMode,
  I18nMeta,
  I18nSource,
  Theme,
  ToastMessage,
  ToastType,
  UiLang,
} from '../types/diary';

/**
 * 단일 SPA 전역 상태·액션 컨텍스트 — 세 줄 일기 (ThreeLinesDiary) · Step 3
 *
 * Layout + Context 중심 설계: AppProvider 하나가 공통 UI 상태(라우팅 · 테마 · i18n · 시트 · 로그인 모달 · 토스트)를
 * 들고, AppLayout 1벌이 공통 시트/모달/토스트를 그린다.
 *  - route         현재 라우트 `{ view, postId, editId }` — URL 호환 라우팅(?post · #/post/ · ?edit · ?view · /blog.html · /write.html)
 *  - navigate()    라우트 전환 + history.pushState/replaceState + URL query 동기화 (popstate·hashchange 지원)
 *  - theme         라이트(기본) ↔ 다크 — 기존 `tld_theme` 키 공유 · <html data-theme> 동기화
 *  - lang / t      UI 언어 ko | en | ja · `t(key, vars)` (i18n 사전은 ko 정본 + RTDB `/i18n`)
 *  - isMoreOpen    공통 더보기 시트(···) 열림 — 3개 뷰가 같은 MoreSheet 1벌을 쓴다
 *  - isAuthOpen / authForced / openAuth({forced})
 *                  공통 로그인 모달(Firebase Auth). forced:true 는 글쓰기 필수 로그인 가드(닫기 불가)
 *  - toast         공통 유리 토스트(PickleToast 결) — text · type · duration
 */

export type { AppView, Theme, UiLang, ToastMessage, ToastType, AppRoute, AuthModalMode };
export { THEME_STORAGE_KEY } from '../lib/diaryStorage';

/** 토스트 자동 닫힘 기본(ms). */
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

export interface OpenAuthOptions {
  /** 필수 로그인 가드(닫기 불가 + 목록 돌아가기 링크) */
  forced?: boolean;
  mode?: AuthModalMode;
}

export interface NavigateOptions {
  replace?: boolean;
}

export interface AppContextValue {
  // 라우팅
  view: AppView;
  postId: string | null;
  editId: string | null;
  route: AppRoute;
  setView: (view: AppView) => void;
  navigate: (next: Partial<AppRoute>, opts?: NavigateOptions) => void;
  openPost: (id: string) => void;
  goBlogList: () => void;
  openWrite: (editId?: string | null) => void;
  goDiary: () => void;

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
  /** 현재 보고 있는 화면이 시트의 `📤 공유하기` 항목을 제공하면 그 실행 함수, 없으면 null */
  moreShare: (() => void) | null;
  setMoreShare: (fn: (() => void) | null) => void;

  // 공통 로그인 모달
  isAuthOpen: boolean;
  authForced: boolean;
  authInitialMode: AuthModalMode;
  openAuth: (opts?: OpenAuthOptions) => void;
  closeAuth: (force?: boolean) => void;

  // 공통 토스트
  toast: ToastMessage | null;
  showToast: (text: string, opts?: { type?: ToastType; duration?: number }) => void;
  dismissToast: () => void;
}

const AppContext = createContext<AppContextValue | null>(null);

export const UI_LANGS: readonly UiLang[] = ['ko', 'en', 'ja'];

export const LANG_LABEL: Record<UiLang, string> = { ko: '한국어', en: 'English', ja: '日本語' };

export interface AppProviderProps {
  children: ReactNode;
  /** URL 에 아무 힌트가 없을 때의 기본 뷰(테스트용). 기본은 일기('diary'). */
  initialView?: AppView;
}

function readRouteFromLocation(initialView: AppView): AppRoute {
  const parsed = parseRoute(window.location);
  // URL 에 뷰 힌트가 전혀 없으면 initialView 를 쓴다.
  const hasHint =
    window.location.search !== '' || window.location.hash !== '' || /(blog|write)\.html$/i.test(window.location.pathname);
  if (!hasHint && parsed.view === 'diary') return { view: initialView, postId: null, editId: null };
  return parsed;
}

export function AppProvider({ children, initialView = 'diary' }: AppProviderProps) {
  const [route, setRoute] = useState<AppRoute>(() => readRouteFromLocation(initialView));
  const routeRef = useRef(route);
  routeRef.current = route;

  const { theme, isDark, setTheme, toggleTheme } = useTheme();
  const [lang, setLang] = useState<UiLang>('ko');
  const i18nHook = useRtdbI18n(lang);
  const [isMoreOpen, setIsMoreOpen] = useState(false);
  const [moreShare, setMoreShareState] = useState<(() => void) | null>(null);
  const setMoreShare = useCallback((fn: (() => void) | null) => {
    setMoreShareState(() => fn);
  }, []);
  const [isAuthOpen, setIsAuthOpen] = useState(false);
  const [authForced, setAuthForced] = useState(false);
  const [authInitialMode, setAuthInitialMode] = useState<AuthModalMode>('login');
  const [toast, setToast] = useState<ToastMessage | null>(null);

  const toastSeq = useRef(0);
  const toastTimer = useRef<number | null>(null);

  const openMore = useCallback(() => setIsMoreOpen(true), []);
  const closeMore = useCallback(() => setIsMoreOpen(false), []);

  const openAuth = useCallback((opts?: OpenAuthOptions) => {
    setIsMoreOpen(false);
    setAuthForced(!!opts?.forced);
    setAuthInitialMode(opts?.mode || 'login');
    setIsAuthOpen(true);
  }, []);

  const closeAuth = useCallback(
    (force = false) => {
      // 강제 모드(글쓰기)에서는 인증 완료(force) 전까지 닫지 않는다.
      if (authForced && !force) return;
      setAuthForced(false);
      setIsAuthOpen(false);
    },
    [authForced],
  );

  const dismissToast = useCallback(() => setToast(null), []);
  const showToast = useCallback((text: string, opts?: { type?: ToastType; duration?: number }) => {
    toastSeq.current += 1;
    setToast({ id: toastSeq.current, text, type: opts?.type || 'info', duration: opts?.duration });
  }, []);

  const cycleLang = useCallback((): UiLang => {
    let next: UiLang = 'en';
    setLang((prev) => {
      next = UI_LANGS[(UI_LANGS.indexOf(prev) + 1) % UI_LANGS.length];
      return next;
    });
    return next;
  }, []);

  /* ── 라우팅: navigate + 브라우저 뒤로/앞으로(popstate · hashchange) ───────── */
  const applyLocation = useCallback((next: AppRoute) => {
    setRoute((prev) => (sameRoute(prev, next) ? prev : next));
  }, []);

  const navigate = useCallback(
    (partial: Partial<AppRoute>, opts?: NavigateOptions) => {
      const cur = routeRef.current;
      const view = partial.view ?? cur.view;
      const next: AppRoute = { view, postId: null, editId: null };
      // 같은 뷰 안에서의 이동이면 기존 하위 경로를 잇고, 뷰가 바뀌면 초기화한다.
      if (view === 'blog') {
        next.postId = partial.postId !== undefined ? partial.postId : cur.view === 'blog' ? cur.postId : null;
      }
      if (view === 'write') {
        next.editId = partial.editId !== undefined ? partial.editId : cur.view === 'write' ? cur.editId : null;
      }
      const url = buildRouteUrl(window.location, next);
      const curUrl = window.location.pathname + window.location.search + window.location.hash;
      if (url !== curUrl) {
        try {
          if (opts?.replace) window.history.replaceState(null, '', url);
          else window.history.pushState(null, '', url);
        } catch {
          /* history 접근 불가 — 상태만 바꾼다 */
        }
      }
      applyLocation(next);
      setIsMoreOpen(false);
      // 뷰를 떠나면 로그인 모달(강제 포함)을 닫는다.
      if (next.view !== cur.view) {
        setIsAuthOpen(false);
        setAuthForced(false);
      }
      if (!sameRoute(cur, next)) {
        try {
          window.scrollTo(0, 0);
        } catch {
          /* ignore */
        }
      }
    },
    [applyLocation],
  );

  const setView = useCallback(
    (view: AppView) => {
      navigate({ view, postId: null, editId: null });
    },
    [navigate],
  );
  const openPost = useCallback((id: string) => navigate({ view: 'blog', postId: id, editId: null }), [navigate]);
  const goBlogList = useCallback(() => navigate({ view: 'blog', postId: null, editId: null }), [navigate]);
  const openWrite = useCallback((editId?: string | null) => navigate({ view: 'write', postId: null, editId: editId || null }), [navigate]);
  const goDiary = useCallback(() => navigate({ view: 'diary', postId: null, editId: null }), [navigate]);

  useEffect(() => {
    const sync = () => {
      const next = parseRoute(window.location);
      const cur = routeRef.current;
      // 사파리 등에서 history.back 으로 hash 만 바뀐 경우도 여기로 들어온다.
      if (!sameRoute(cur, next)) {
        setRoute(next);
        setIsMoreOpen(false);
        setIsAuthOpen(false);
        setAuthForced(false);
      }
    };
    window.addEventListener('popstate', sync);
    window.addEventListener('hashchange', sync);
    return () => {
      window.removeEventListener('popstate', sync);
      window.removeEventListener('hashchange', sync);
    };
  }, []);

  // 첫 진입 URL 이 `#/post/{id}` 처럼 해시면 깔끔한 query 형식으로 정규화한다.
  useEffect(() => {
    if (window.location.hash) {
      const url = buildRouteUrl(window.location, routeRef.current);
      try {
        window.history.replaceState(null, '', url);
      } catch {
        /* ignore */
      }
    }
  }, []);

  // 토스트 자동 닫힘 — 새 토스트가 오면 이전 타이머를 교체한다.
  useEffect(() => {
    if (!toast) return undefined;
    if (toastTimer.current !== null) window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => {
      toastTimer.current = null;
      setToast(null);
    }, toast.duration || TOAST_DURATION_MS);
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
    [
      lang,
      i18nHook.t,
      i18nHook.strings,
      i18nHook.status,
      i18nHook.source,
      i18nHook.version,
      i18nHook.langs,
      i18nHook.meta,
      i18nHook.refresh,
    ],
  );

  const value = useMemo<AppContextValue>(
    () => ({
      view: route.view,
      postId: route.postId,
      editId: route.editId,
      route,
      setView,
      navigate,
      openPost,
      goBlogList,
      openWrite,
      goDiary,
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
      moreShare,
      setMoreShare,
      isAuthOpen,
      authForced,
      authInitialMode,
      openAuth,
      closeAuth,
      toast,
      showToast,
      dismissToast,
    }),
    [
      route,
      setView,
      navigate,
      openPost,
      goBlogList,
      openWrite,
      goDiary,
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
      moreShare,
      setMoreShare,
      isAuthOpen,
      authForced,
      authInitialMode,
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
