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
import { useLocation, useNavigate } from 'react-router-dom';
import { useRtdbI18n } from '../hooks/useRtdbI18n';
import { useTheme } from '../hooks/useTheme';
import { buildRouteUrl, parseRoute, sameRoute } from '../lib/routing';
import { STORAGE_ERROR_EVENT, type StorageErrorDetail } from '../lib/diaryStorage';
import type {
  AppRoute,
  AppView,
  AuthModalMode,
  AuthReason,
  I18nMeta,
  I18nSource,
  Theme,
  ToastMessage,
  ToastType,
  UiLang,
} from '../types/diary';

/**
 * 단일 SPA 전역 상태·액션 컨텍스트 — 세 줄 일기 (ThreeLinesDiary) · Step 3 · PR #16 react-router-dom
 *
 * Layout + Context 중심 설계: AppProvider 하나가 공통 UI 상태(라우팅 · 테마 · i18n · 시트 · 로그인 모달 · 토스트)를
 * 들고, AppLayout 1벌이 공통 시트/모달/토스트를 그린다.
 *  - route         현재 라우트 `{ view, postId, editId }` — react-router-dom `BrowserRouter` 의 `useLocation()` 을
 *                  `parseRoute()` 로 해석(?post · #/post/ · ?edit · ?view=past|blog|write · /past · /blog.html · /write.html)
 *  - navigate()    react-router-dom `useNavigate()` 로 라우트 전환 + URL query 동기화(뒤로/앞으로는 라우터가 처리)
 *  - theme         라이트(기본) ↔ 다크 — 기존 `tld_theme` 키 공유 · <html data-theme> 동기화
 *  - lang / t      UI 언어 ko | en | ja · `t(key, vars)` (i18n 사전은 ko 정본 + RTDB `/i18n`)
 *  - isMoreOpen · openMore — PR #109 부터 더보기는 시트가 아니라 독립 페이지(`?view=more` · MorePageView)다.
 *                  `isMoreOpen` 은 `view === 'more'`, `openMore()` 는 `goMore()` 와 같다(기존 호출부 호환).
 *  - isExportOpen / openExport / closeExport
 *                  공통 내보내기 시트(📦) — AppLayout 1곳에서 열고, 더보기 메뉴에서 어느 뷰에서든 연다
 *  - isPwaInstallOpen / openPwaInstall / closePwaInstall
 *                  공통 📲 앱 설치(홈 화면 추가) 안내 시트(PwaInstallSheet) — AppLayout 1곳에서 렌더 · 뷰 이동 시 닫힘
 *  - canNativeInstall / deferredPrompt / promptNativeInstall
 *                  전역 `beforeinstallprompt` 캡처 — Chromium 계열 브라우저가 원클릭 설치를 제안하면 저장해 두고
 *                  원클릭 설치 버튼에서 prompt() 를 실행한다(PR #19 · `appinstalled` 시 초기화)
 *  - isAuthOpen / authForced / openAuth({forced})
 *                  공통 로그인 모달(Firebase Auth). forced:true 는 글쓰기 필수 로그인 가드(닫기 불가)
 *  - typingFxEnabled / toggleTypingFx   ✨ 효과음 · 리액션(반딧불이·아바타 후광/파동/까딱·계이름 톤·책장 넘김 소리) on/off
 *                  (PR #17 · 기본 true · localStorage `tld_typing_fx_v1` — '0' 일 때만 꺼짐)
 *  - toast         공통 유리 토스트(PickleToast 결) — text · type · duration
 */

export type { AppView, Theme, UiLang, ToastMessage, ToastType, AppRoute, AuthModalMode };
export type { AuthReason };
export { THEME_STORAGE_KEY } from '../lib/diaryStorage';

/** PR #81 — UI 언어 영속화 키 (`tld_lang` · 'ko' | 'en' | 'ja' · 기본 'ko') */
export const LANG_STORAGE_KEY = 'tld_lang';

function readStoredLang(): UiLang {
  try {
    const saved = window.localStorage.getItem(LANG_STORAGE_KEY);
    if (saved === 'ko' || saved === 'en' || saved === 'ja') return saved;
  } catch {
    /* localStorage 사용 불가 → 기본 한국어 */
  }
  return 'ko';
}

/** `beforeinstallprompt` 이벤트 — 표준 TS DOM 타입에 없어 직접 정의한다 (PR #19). */
export interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice?: Promise<{ outcome: 'accepted' | 'dismissed'; platform?: string }>;
}

/** 원클릭 설치(`promptNativeInstall`) 결과. */
export type PwaInstallOutcome = 'accepted' | 'dismissed' | 'unavailable';

/** 토스트 자동 닫힘 기본(ms). */
export const TOAST_DURATION_MS = 2400;

/** PR #49 — localStorage 저장 실패(용량 초과 등) 경고 토스트 쿨다운(ms). 연속 실패로 토스트가 도배되지 않게 한다. */
export const STORAGE_ERROR_COOLDOWN_MS = 15000;

/** ✨ 효과음 · 리액션 on/off 저장 키 (PR #17 · PR #25) — '0' 이면 꺼짐, 그 외(기본 null)는 켜짐 */
export const TYPING_FX_STORAGE_KEY = 'tld_typing_fx_v1';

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
  /** 필수 로그인 가드(닫기 불가 + 돌아가기 링크) */
  forced?: boolean;
  mode?: AuthModalMode;
  /** PR #81 — 강제 가드 사유: write(긴 글 · 기본) | timesheet | bucket */
  reason?: AuthReason;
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
  /** PR #75: 일기 뷰로 이동 — dateKey 를 넘기면 그 날짜 카드로 바로 연다 (`?date=YYYY-MM-DD`) */
  goDiary: (dateKey?: string | null) => void;
  goPast: () => void;
  /** PR #72: 타임시트 뷰로 이동 (`?view=timesheet&date=YYYY-MM-DD&h=HH`) */
  goTimesheet: (dateKey?: string | null, hour?: number | null) => void;
  /** PR #115: `세 줄` 뷰가 지금 보고 있는 날짜 키(`YYYY-MM-DD`) — DiaryView 가 동기화하고, 하단 `타임시트` 탭이 그 날짜로 연다(기본 null) */
  activeDiaryDateKey: string | null;
  /** PR #115: `세 줄` 표시 날짜 동기화 — `YYYY-MM-DD` 정규식(실제 날짜)이 아니면 null 로 정규화한다 */
  setActiveDiaryDateKey: (dateKey: string | null) => void;
  /** PR #73: 타임시트 관리 뷰로 이동 (`?view=timesheet-manage`) */
  goTimesheetManage: () => void;
  /** PR #77: 버킷리스트 목록 뷰로 이동 (`?view=bucket`) */
  goBucket: () => void;
  /** PR #78: 버킷리스트 독립 편집 페이지로 이동 — id 를 넘기면 수정(`?view=bucket-edit&id={id}`), 없으면 새 항목(`?view=bucket-edit`) */
  goBucketEdit: (bucketId?: string | null) => void;
  /** PR #90: Personal BSC 독립 UI 로 이동 (`?view=bsc` · `/bsc.html`) */
  goBsc: () => void;
  /** 월간 · 연간 회고 독립 페이지로 이동 (`?view=annual` · `/annual.html`) */
  goAnnual: () => void;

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

  /** PR #109: 더보기 독립 페이지로 이동 (`?view=more` · MorePageView) */
  goMore: () => void;
  /** 더보기 페이지에 있는지 (= `view === 'more'`) — 기존 호출부 호환 */
  isMoreOpen: boolean;
  /** `goMore()` 와 같은 이동 헬퍼 — 기존 호출부 호환 (시트 오버레이가 아니라 URL `?view=more` 로 이동한다) */
  openMore: () => void;
  /** 더보기 페이지 상단 `📤 공유하기` — 현재(또는 마지막으로 공유를 제공한) 화면의 공유 실행 함수 */
  moreShare: (() => void) | null;
  /** 공유를 등록한 화면(`diary` | `blog`) — 더보기 페이지에서 공유 카드를 열기 전에 돌아갈 화면 */
  moreShareView: AppView | null;
  /** 공유를 등록한 일기 화면의 날짜 키(일기 공유일 때만) */
  moreShareDateKey: string | null;
  /** 공유를 등록한 《여명의 기록》 상세 글 id(글 공유일 때만) */
  moreSharePostId: string | null;
  setMoreShare: (fn: (() => void) | null, dateKey?: string | null) => void;

  // 공통 내보내기 시트 (📦 — AppLayout 1곳에서 렌더)
  isExportOpen: boolean;
  openExport: () => void;
  closeExport: () => void;

  // 📲 앱 설치(홈 화면 추가) 안내 시트 (PR #19)
  isPwaInstallOpen: boolean;
  openPwaInstall: () => void;
  closePwaInstall: () => void;
  /** beforeinstallprompt 캡처됨 — 브라우저 원클릭 설치가 가능한 상태 */
  canNativeInstall: boolean;
  deferredPrompt: BeforeInstallPromptEvent | null;
  /** 캡처한 beforeinstallprompt 를 실행 — 'accepted' | 'dismissed' | 'unavailable' */
  promptNativeInstall: () => Promise<PwaInstallOutcome>;

  // 공통 로그인 모달
  isAuthOpen: boolean;
  authForced: boolean;
  authReason: AuthReason;
  authInitialMode: AuthModalMode;
  openAuth: (opts?: OpenAuthOptions) => void;
  closeAuth: (force?: boolean) => void;

  // ✨ 효과음 · 리액션 (PR #17 · PR #25 — 반딧불이 · 아바타 후광/파동/까딱 · 계이름 톤 · 책장 넘김 소리)
  typingFxEnabled: boolean;
  toggleTypingFx: () => boolean;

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

/** BrowserRouter 의 basename(`import.meta.env.BASE_URL`)을 뺀 라우터 상대 경로로 바꾼다. */
function toRouterPath(url: string): string {
  const base = import.meta.env.BASE_URL || '/';
  if (base !== '/' && url.startsWith(base)) return '/' + url.slice(base.length);
  return url;
}

function routeFromLocation(
  location: { pathname: string; search: string; hash: string },
  initialView: AppView,
): AppRoute {
  const parsed = parseRoute({ pathname: location.pathname, search: location.search, hash: location.hash });
  // URL 에 뷰 힌트가 전혀 없으면 initialView 를 쓴다.
  const hasHint =
    location.search !== '' ||
    location.hash !== '' ||
    /(blog|write|timesheet|timesheet-manage|bucket-edit|bucket|bsc|annual)\.html$/i.test(location.pathname) ||
    /(^|\/)past\/?$/i.test(location.pathname);
  if (!hasHint && parsed.view === 'diary') return { view: initialView, postId: null, editId: null };
  return parsed;
}

export function AppProvider({ children, initialView = 'diary' }: AppProviderProps) {
  const location = useLocation();
  const routerNavigate = useNavigate();
  const route = useMemo(() => routeFromLocation(location, initialView), [location, initialView]);
  const routeRef = useRef(route);
  routeRef.current = route;
  const prevRouteRef = useRef(route);

  const { theme, isDark, setTheme, toggleTheme } = useTheme();
  const [lang, setLangState] = useState<UiLang>(readStoredLang);
  const i18nHook = useRtdbI18n(lang);

  // PR #81 — UI 언어를 `tld_lang` 에 저장하고 <html lang> 을 사전 언어 키와 동기화한다.
  useEffect(() => {
    document.documentElement.lang = lang;
    try {
      window.localStorage.setItem(LANG_STORAGE_KEY, lang);
    } catch {
      /* 저장이 막혀도 이번 화면의 언어는 유지한다 */
    }
  }, [lang]);

  const setLang = useCallback((next: UiLang) => {
    if (next === 'ko' || next === 'en' || next === 'ja') setLangState(next);
  }, []);
  const [moreShareState, setMoreShareState] = useState<{
    fn: (() => void) | null;
    view: AppView | null;
    dateKey: string | null;
    postId: string | null;
  }>({ fn: null, view: null, dateKey: null, postId: null });
  /* PR #109 — 더보기 페이지로 이동하면 공유를 등록한 원래 화면이 언마운트되며 `setMoreShare(null)` 을 부른다.
   * 더보기 페이지에 있는 동안에는 그 비우기를 무시해 `📤 공유하기` 를 기억한다(공유 실행은 원래 화면 기준). */
  const setMoreShare = useCallback((fn: (() => void) | null, dateKey?: string | null) => {
    const cur = routeRef.current;
    if (fn === null && cur.view === 'more') return;
    if (fn) {
      setMoreShareState({
        fn,
        view: cur.view,
        dateKey: dateKey ?? cur.dateKey ?? null,
        postId: cur.postId ?? null,
      });
    } else {
      setMoreShareState({ fn: null, view: null, dateKey: null, postId: null });
    }
  }, []);
  const [isExportOpen, setIsExportOpen] = useState(false);
  // 📲 앱 설치 안내 시트 + beforeinstallprompt 캡처 (PR #19)
  const [isPwaInstallOpen, setIsPwaInstallOpen] = useState(false);
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [canNativeInstall, setCanNativeInstall] = useState(false);
  const deferredPromptRef = useRef<BeforeInstallPromptEvent | null>(null);
  const [isAuthOpen, setIsAuthOpen] = useState(false);
  const [authForced, setAuthForced] = useState(false);
  const [authReason, setAuthReason] = useState<AuthReason>('write');
  const [authInitialMode, setAuthInitialMode] = useState<AuthModalMode>('login');
  const [toast, setToast] = useState<ToastMessage | null>(null);
  /* PR #115 — `세 줄` 뷰가 지금 보고 있는 날짜 키(하단 `타임시트` 탭 날짜 연동용). DiaryView 가 activeDateKey 를 동기화한다. */
  const [activeDiaryDateKey, setActiveDiaryDateKeyState] = useState<string | null>(null);
  const setActiveDiaryDateKey = useCallback((dateKey: string | null) => {
    const valid = typeof dateKey === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(dateKey) ? dateKey : null;
    setActiveDiaryDateKeyState((prev) => (prev === valid ? prev : valid));
  }, []);

  // ✨ 타이핑 리액션 on/off — 기본 켜짐, localStorage '0' 일 때만 꺼짐 (PR #17)
  const [typingFxEnabled, setTypingFxEnabled] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem(TYPING_FX_STORAGE_KEY) !== '0';
    } catch {
      return true;
    }
  });
  const typingFxRef = useRef(typingFxEnabled);
  typingFxRef.current = typingFxEnabled;
  const toggleTypingFx = useCallback((): boolean => {
    const next = !typingFxRef.current;
    typingFxRef.current = next;
    setTypingFxEnabled(next);
    try {
      window.localStorage.setItem(TYPING_FX_STORAGE_KEY, next ? '1' : '0');
    } catch {
      /* 저장 실패해도 이번 세션 상태는 반영한다 */
    }
    return next;
  }, []);

  const toastSeq = useRef(0);
  const toastTimer = useRef<number | null>(null);

  const openExport = useCallback(() => {
    setIsPwaInstallOpen(false);
    setIsExportOpen(true);
  }, []);
  const closeExport = useCallback(() => setIsExportOpen(false), []);

  // 📲 앱 설치 안내 시트 — 더보기 `📲 앱 설치 안내` 행에서 연다 (PR #19)
  const openPwaInstall = useCallback(() => {
    setIsPwaInstallOpen(true);
  }, []);
  const closePwaInstall = useCallback(() => setIsPwaInstallOpen(false), []);

  // 전역 beforeinstallprompt 캡처 — Chromium 계열이 원클릭 설치를 제안하면 저장해 둔다 (PR #19)
  useEffect(() => {
    const onBeforeInstallPrompt = (event: Event) => {
      event.preventDefault();
      const bip = event as BeforeInstallPromptEvent;
      deferredPromptRef.current = bip;
      setDeferredPrompt(bip);
      setCanNativeInstall(true);
    };
    const onAppInstalled = () => {
      deferredPromptRef.current = null;
      setDeferredPrompt(null);
      setCanNativeInstall(false);
    };
    window.addEventListener('beforeinstallprompt', onBeforeInstallPrompt);
    window.addEventListener('appinstalled', onAppInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstallPrompt);
      window.removeEventListener('appinstalled', onAppInstalled);
    };
  }, []);

  const promptNativeInstall = useCallback(async (): Promise<PwaInstallOutcome> => {
    const ev = deferredPromptRef.current;
    if (!ev || typeof ev.prompt !== 'function') return 'unavailable';
    try {
      await ev.prompt();
      const choice = ev.userChoice ? await ev.userChoice : null;
      // beforeinstallprompt 이벤트는 한 번만 prompt() 할 수 있다 — 사용한 뒤 비운다.
      deferredPromptRef.current = null;
      setDeferredPrompt(null);
      setCanNativeInstall(false);
      return choice && choice.outcome === 'accepted' ? 'accepted' : 'dismissed';
    } catch {
      return 'unavailable';
    }
  }, []);

  const openAuth = useCallback((opts?: OpenAuthOptions) => {
    setIsPwaInstallOpen(false);
    setAuthForced(!!opts?.forced);
    setAuthReason(opts?.reason || 'write');
    setAuthInitialMode(opts?.mode || 'login');
    setIsAuthOpen(true);
  }, []);

  const closeAuth = useCallback(
    (force = false) => {
      // 강제 모드(글쓰기)에서는 인증 완료(force) 전까지 닫지 않는다.
      if (authForced && !force) return;
      setAuthForced(false);
      setAuthReason('write');
      setIsAuthOpen(false);
    },
    [authForced],
  );

  const dismissToast = useCallback(() => setToast(null), []);
  const showToast = useCallback((text: string, opts?: { type?: ToastType; duration?: number }) => {
    toastSeq.current += 1;
    setToast({ id: toastSeq.current, text, type: opts?.type || 'info', duration: opts?.duration });
  }, []);

  /* ── PR #49: localStorage 저장 실패(QuotaExceededError 등) → warning 토스트 (15초 쿨다운) ──
   * `diaryStorage.writeItem` 이 `tld:storage-error` CustomEvent 를 발사하면 수신한다.
   * 쿨다운 안의 연속 실패는 조용히 묶어 중복 토스트 폭탄을 막는다. */
  const storageErrorAtRef = useRef(0);
  const i18nT = i18nHook.t;
  useEffect(() => {
    const onStorageError = (event: Event) => {
      const now = Date.now();
      if (now - storageErrorAtRef.current < STORAGE_ERROR_COOLDOWN_MS) return;
      storageErrorAtRef.current = now;
      try {
        const detail = (event as CustomEvent<StorageErrorDetail>).detail;
        if (detail && detail.key) {
          /* 진단용 — 마지막 실패 구분(quota | write)만 DOM 에 남긴다(키 값·내용은 남기지 않음) */
          document.documentElement.setAttribute('data-storage-error', detail.quota ? 'quota' : 'write');
        }
      } catch {
        /* ignore */
      }
      const raw = i18nT('storageFullToast');
      const text = raw && raw !== 'storageFullToast' ? raw : '저장 공간이 가득 차 일부 내용을 저장하지 못했어요';
      showToast(text, { type: 'warning', duration: 4200 });
    };
    window.addEventListener(STORAGE_ERROR_EVENT, onStorageError);
    return () => window.removeEventListener(STORAGE_ERROR_EVENT, onStorageError);
  }, [i18nT, showToast]);

  const cycleLang = useCallback((): UiLang => {
    let next: UiLang = 'en';
    setLangState((prev) => {
      next = UI_LANGS[(UI_LANGS.indexOf(prev) + 1) % UI_LANGS.length];
      return next;
    });
    return next;
  }, []);

  /* ── 라우팅: react-router-dom `useNavigate` 로 전환, 뒤로/앞으로(popstate)는 라우터가 useLocation 을 갱신 ── */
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
      if (view === 'diary') {
        /* PR #75: 일기 뷰 날짜 힌트 — dateKey 를 넘길 때만 `?date=` 를 들고 간다 */
        next.dateKey = partial.dateKey ?? null;
      }
      if (view === 'bucket-edit') {
        /* PR #78: 버킷리스트 편집 대상 id — 새 항목이면 null, 같은 뷰 안에서는 유지 */
        next.bucketId =
          partial.bucketId !== undefined
            ? partial.bucketId ?? null
            : cur.view === 'bucket-edit'
              ? cur.bucketId ?? null
              : null;
      }
      if (view === 'timesheet') {
        /* PR #72: 타임시트 날짜·시각 — 날짜를 바꿀 때 시각 힌트(hour)는 기본 초기화
         * PR #115: partial.dateKey 가 명시되면 그 값을 그대로 쓰고(하단 탭의 세 줄 날짜 연동),
         *          같은 타임시트 뷰에서 dateKey 가 생략(undefined)되면 현재 타임시트 날짜를 유지한다. */
        if (partial.dateKey !== undefined) {
          next.dateKey = partial.dateKey ?? null;
          next.hour = partial.hour !== undefined ? partial.hour ?? null : null;
        } else if (cur.view === 'timesheet') {
          next.dateKey = cur.dateKey ?? null;
          next.hour = partial.hour !== undefined ? partial.hour ?? null : cur.hour ?? null;
        } else {
          next.dateKey = null;
          next.hour = partial.hour ?? null;
        }
      }
      // 현재 pathname·무관한 쿼리를 보존하고, 화면을 떠나면 쿼리를 깔끔하게 다시 쓴다.
      const url = buildRouteUrl(location, next);
      routerNavigate(toRouterPath(url), { replace: !!opts?.replace });
      setIsExportOpen(false);
      setIsPwaInstallOpen(false);
      // 뷰를 떠나면 로그인 모달(강제 포함)을 닫는다.
      if (next.view !== cur.view) {
        setIsAuthOpen(false);
        setAuthForced(false);
        setAuthReason('write');
      }
      // 다음 navigate 가 같은 틱에 이어져도 최신 라우트를 보도록 즉시 반영
      routeRef.current = next;
    },
    [location, routerNavigate],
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
  const goDiary = useCallback(
    (dateKey?: string | null) =>
      navigate({ view: 'diary', postId: null, editId: null, dateKey: dateKey ?? null }),
    [navigate],
  );
  const goPast = useCallback(() => navigate({ view: 'past', postId: null, editId: null }), [navigate]);
  const goTimesheet = useCallback(
    (dateKey?: string | null, hour?: number | null) =>
      navigate({ view: 'timesheet', postId: null, editId: null, dateKey: dateKey ?? null, hour: hour ?? null }),
    [navigate],
  );
  const goTimesheetManage = useCallback(
    () => navigate({ view: 'timesheet-manage', postId: null, editId: null }),
    [navigate],
  );
  const goBucket = useCallback(
    () => navigate({ view: 'bucket', postId: null, editId: null }),
    [navigate],
  );
  const goBucketEdit = useCallback(
    (bucketId?: string | null) =>
      navigate({ view: 'bucket-edit', postId: null, editId: null, bucketId: bucketId || null }),
    [navigate],
  );
  const goBsc = useCallback(
    () => navigate({ view: 'bsc', postId: null, editId: null }),
    [navigate],
  );
  /* 월간 · 연간 회고 독립 페이지(`?view=annual`) — 더보기 `📊 월간 · 연간 회고` 에서 이동 */
  const goAnnual = useCallback(
    () => navigate({ view: 'annual', postId: null, editId: null }),
    [navigate],
  );
  /* PR #109 — 더보기 독립 페이지(`?view=more`) · openMore 는 같은 이동의 기존 이름(호환) */
  const goMore = useCallback(
    () => navigate({ view: 'more', postId: null, editId: null }),
    [navigate],
  );
  const openMore = goMore;

  // 라우트가 바뀌면(뒤로/앞으로 포함) 시트·모달을 닫고 새 화면 맨 위로 올린다.
  useEffect(() => {
    const prev = prevRouteRef.current;
    prevRouteRef.current = route;
    if (!sameRoute(prev, route)) {
      setIsPwaInstallOpen(false);
      setIsAuthOpen(false);
      setAuthForced(false);
      setAuthReason('write');
      /* PR #109 — 더보기 페이지(공유 기억 유지)와 공유를 제공하는 화면(diary · blog) 밖으로 나가면 공유 기억을 비운다 */
      if (route.view !== 'more' && route.view !== 'diary' && route.view !== 'blog') {
        setMoreShareState({ fn: null, view: null, dateKey: null, postId: null });
      }
      try {
        window.scrollTo(0, 0);
      } catch {
        /* ignore */
      }
    }
  }, [route]);

  // 첫 진입 URL 이 `#/post/{id}` 처럼 해시면 깔끔한 query 형식으로 정규화한다.
  useEffect(() => {
    if (location.hash) {
      const url = buildRouteUrl(window.location, routeRef.current);
      routerNavigate(toRouterPath(url), { replace: true });
    }
    // 첫 마운트 1회만 — 이후 해시 변화는 라우터/parseRoute 가 처리한다.
    // eslint-disable-next-line react-hooks/exhaustive-deps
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
      goPast,
      goTimesheet,
      activeDiaryDateKey,
      setActiveDiaryDateKey,
      goTimesheetManage,
      goBucket,
      goBucketEdit,
      goBsc,
      goAnnual,
      goMore,
      theme,
      isDark,
      setTheme,
      toggleTheme,
      lang,
      setLang,
      cycleLang,
      t: i18nHook.t,
      i18n,
      isMoreOpen: route.view === 'more',
      openMore,
      moreShare: moreShareState.fn,
      moreShareView: moreShareState.view,
      moreShareDateKey: moreShareState.dateKey,
      moreSharePostId: moreShareState.postId,
      setMoreShare,
      isExportOpen,
      openExport,
      closeExport,
      isPwaInstallOpen,
      openPwaInstall,
      closePwaInstall,
      canNativeInstall,
      deferredPrompt,
      promptNativeInstall,
      isAuthOpen,
      authForced,
      authReason,
      authInitialMode,
      openAuth,
      closeAuth,
      typingFxEnabled,
      toggleTypingFx,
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
      goPast,
      goTimesheet,
      activeDiaryDateKey,
      setActiveDiaryDateKey,
      goTimesheetManage,
      goBucket,
      goBucketEdit,
      goBsc,
      goAnnual,
      goMore,
      theme,
      isDark,
      setTheme,
      toggleTheme,
      lang,
      setLang,
      cycleLang,
      i18nHook.t,
      i18n,
      moreShareState,
      openMore,
      setMoreShare,
      isExportOpen,
      openExport,
      closeExport,
      isPwaInstallOpen,
      openPwaInstall,
      closePwaInstall,
      canNativeInstall,
      deferredPrompt,
      promptNativeInstall,
      isAuthOpen,
      authForced,
      authReason,
      authInitialMode,
      openAuth,
      closeAuth,
      typingFxEnabled,
      toggleTypingFx,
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
