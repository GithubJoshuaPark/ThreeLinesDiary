import { useEffect, useMemo, type ReactNode } from 'react';
import { useApp, UI_LANGS, type AppView } from '../context/AppContext';
import { useAuthContext } from '../context/AuthContext';
import { useDiaryContext } from '../context/DiaryContext';
import { useEmojiContext } from '../context/EmojiContext';
import { useEssayContext } from '../context/EssayContext';

/**
 * AppLayout — 세 줄 일기 공통 셸 (Step 2)
 *
 * 상단 브랜드 + 뷰 전환 내비게이션(일기 · 여백의 기록 · 글쓰기) + 공통 더보기 `···` 버튼,
 * 본문 children, Context 연결 상태를 보여 주는 Step 2 스모크 패널,
 * 그리고 공통 슬롯 자리(더보기 시트 · 로그인 모달 · 토스트)로 이루어진다.
 * 루트의 `data-view` 는 src/styles/{diary,blog,write}.css 의 스코프 키다.
 */

export interface AppLayoutProps {
  children: ReactNode;
  /** 공통 더보기 시트 슬롯. 비우면 기본 골격(MoreSheetSkeleton)이 뜬다. */
  moreSlot?: ReactNode;
  /** 공통 로그인 모달 슬롯. 비우면 기본 골격(AuthSheetSkeleton)이 뜬다. */
  authSlot?: ReactNode;
  /** 공통 토스트 슬롯. 비우면 기본 토스트 자리(ToastSlot)가 뜬다. */
  toastSlot?: ReactNode;
}

const VIEW_TABS: ReadonlyArray<{ id: AppView; labelKey: string; fallback: string; icon: string }> = [
  { id: 'diary', labelKey: 'appTitle', fallback: '일기', icon: '📔' },
  { id: 'blog', labelKey: 'blogTitle', fallback: '여백의 기록', icon: '📖' },
  { id: 'write', labelKey: 'writeTitle', fallback: '✍️ 긴 글 쓰기', icon: '✍️' },
];

function SheetBackdrop({
  sheet,
  label,
  onClose,
  children,
}: {
  sheet: 'more' | 'auth';
  label: string;
  onClose: () => void;
  children: ReactNode;
}) {
  return (
    <div
      className="sheet-backdrop"
      data-sheet={sheet}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section className="sheet" role="dialog" aria-modal="true" aria-label={label}>
        {children}
      </section>
    </div>
  );
}

/** 기본 더보기 시트 골격 — 테마 전환은 실제 useTheme 에 연결돼 있다. */
export function MoreSheetSkeleton() {
  const { isMoreOpen, closeMore, theme, toggleTheme, lang, cycleLang } = useApp();
  if (!isMoreOpen) return null;

  return (
    <SheetBackdrop sheet="more" label="더보기" onClose={closeMore}>
      <div className="sheet-head">
        <h2 className="sheet-title">더보기</h2>
        <button type="button" className="sheet-close" aria-label="닫기" onClick={closeMore}>
          <span aria-hidden="true">✕</span>
        </button>
      </div>
      <ul className="sheet-list">
        <li>
          <button type="button" className="sheet-row" data-testid="more-theme-toggle" onClick={() => toggleTheme()}>
            <span>☀️ / 🌙 테마 전환</span>
            <span className="sheet-row-value" data-testid="theme-state">
              {theme === 'dark' ? '다크' : '라이트'}
            </span>
          </button>
        </li>
        <li>
          <button type="button" className="sheet-row" data-testid="more-lang-cycle" onClick={() => cycleLang()}>
            <span>🌐 UI 언어</span>
            <span className="sheet-row-value" data-testid="lang-state">
              {UI_LANGS.indexOf(lang) + 1}/3 · {lang}
            </span>
          </button>
        </li>
        <li className="sheet-note">
          공유하기 · 글씨체 · 글자 크기 · 월간 비교 · 캐시 초기화는 Step 3에서 이 공통 시트에 연결됩니다.
        </li>
      </ul>
    </SheetBackdrop>
  );
}

/** 기본 로그인 모달 골격 — Step 3에서 Firebase Auth(TldFirebaseAuth) 로그인 모달로 교체한다. */
export function AuthSheetSkeleton() {
  const { isAuthOpen, closeAuth } = useApp();
  if (!isAuthOpen) return null;

  return (
    <SheetBackdrop sheet="auth" label="로그인" onClose={closeAuth}>
      <div className="sheet-head">
        <h2 className="sheet-title">로그인</h2>
        <button type="button" className="sheet-close" aria-label="닫기" onClick={closeAuth}>
          <span aria-hidden="true">✕</span>
        </button>
      </div>
      <p className="sheet-note">
        Step 3에서 Firebase Auth(TldFirebaseAuth) 로그인 모달이 이 슬롯에 연결됩니다.
        글쓰기·수정·삭제·공개 범위 전환은 로그인 후에만 가능합니다.
      </p>
      <button type="button" className="glass-btn sheet-action" onClick={closeAuth}>
        닫기
      </button>
    </SheetBackdrop>
  );
}

/** 기본 토스트 자리 — PickleToast 결의 유리 토스트 슬롯. */
export function ToastSlot() {
  const { toast } = useApp();
  if (!toast) return null;

  return (
    <div className="app-toast" role="status" aria-live="polite" data-testid="app-toast">
      {toast.text}
    </div>
  );
}

const EMOJI_SAMPLE = '아내와 교회 예배 후 따뜻한 커피 한잔 감사';

/**
 * Step 2 스모크 패널 — 6종 핵심 훅/Context 가 실제 저장소에 연결돼 살아 있는지 한눈에 확인한다.
 *  · 테마(useTheme) · i18n(useRtdbI18n) · 로그인(useAuth) · 일기(useDiaryStore)
 *  · 에세이(useEssayStore) · 이모지 변환(useEmojiDecorator)
 */
function Step2SmokePanel() {
  const { t, lang, cycleLang, theme, i18n } = useApp();
  const auth = useAuthContext();
  const diary = useDiaryContext();
  const essay = useEssayContext();
  const emoji = useEmojiContext();

  const emojiResult = useMemo(() => emoji.decorate(EMOJI_SAMPLE), [emoji]);
  const emojiStats = useMemo(() => emoji.stats(), [emoji]);
  const userLabel = auth.user ? auth.user.email || auth.user.uid : 'signed-out';
  const authLabel = `${auth.state.ready ? 'ready' : 'loading'} · ${auth.state.status} · ${userLabel}`;
  const diaryLabel = `${diary.entryCount}건 · 색인 ${diary.indexStats.docs}개 · 지난 ${diary.pastShown}/${diary.pastFilteredItems.length}`;
  const essayLabel = `${essay.total}편 · public ${essay.summary.counts.public} · static ${essay.summary.counts.static} · cloud ${essay.summary.firestore.status}`;

  return (
    <section className="glass-card smoke-card" aria-label="Step 2 Context 연결 상태" data-testid="smoke-panel">
      <h2 className="smoke-title">Step 2 · Context / Hook 연결 상태</h2>
      <dl className="smoke-grid">
        <div className="smoke-item">
          <dt className="smoke-label">i18n · ko/En/日</dt>
          <dd className="smoke-value" data-testid="smoke-i18n" data-i18n-key="appTitle" data-i18n-version={i18n.version}>
            <span data-testid="smoke-i18n-text">{t('appTitle')}</span> · {i18n.source} v{i18n.version}
            <button
              type="button"
              className="smoke-chip"
              data-testid="lang-cycle"
              aria-label="UI 언어 순환"
              onClick={() => cycleLang()}
            >
              {lang} ({UI_LANGS.indexOf(lang) + 1}/3)
            </button>
          </dd>
        </div>
        <div className="smoke-item">
          <dt className="smoke-label">테마 · tld_theme</dt>
          <dd className="smoke-value" data-testid="smoke-theme">
            {theme} · data-theme={theme}
          </dd>
        </div>
        <div className="smoke-item">
          <dt className="smoke-label">로그인 · Firebase Auth</dt>
          <dd className="smoke-value" data-testid="smoke-auth">
            {authLabel}
          </dd>
        </div>
        <div className="smoke-item">
          <dt className="smoke-label">일기 · localStorage + 유사도</dt>
          <dd className="smoke-value" data-testid="smoke-diary">
            {diaryLabel}
          </dd>
        </div>
        <div className="smoke-item">
          <dt className="smoke-label">여백의 기록 · Firestore</dt>
          <dd className="smoke-value" data-testid="smoke-essay">
            {essayLabel}
          </dd>
        </div>
        <div className="smoke-item">
          <dt className="smoke-label">✨ 이모지 · keyword {emojiStats ? emojiStats.keywords : 0}</dt>
          <dd className="smoke-value" data-testid="smoke-emoji">
            {emojiResult}
          </dd>
        </div>
      </dl>
    </section>
  );
}

export default function AppLayout({ children, moreSlot, authSlot, toastSlot }: AppLayoutProps) {
  const { view, setView, t, isMoreOpen, openMore, closeMore, isAuthOpen, closeAuth } = useApp();

  // ESC 로 열린 시트·모달을 닫는다.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      if (isMoreOpen) closeMore();
      if (isAuthOpen) closeAuth();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isMoreOpen, isAuthOpen, closeMore, closeAuth]);

  return (
    <div className="app-shell" data-view={view}>
      <div className="bg" aria-hidden="true">
        <span className="orb orb-1" />
        <span className="orb orb-2" />
        <span className="orb orb-3" />
      </div>

      <header className="app-header">
        <div className="app-brand">
          <span className="brand-mark" aria-hidden="true" data-i18n="appTitle">
            {t('appTitle')}
          </span>
          <div className="brand-text">
            <p className="brand-eyebrow">Step 2 · Vite + React + TypeScript</p>
            <h1 className="brand-title">세 줄 일기</h1>
          </div>
        </div>
        <button
          type="button"
          className="more-btn"
          data-testid="more-btn"
          aria-label={t('more')}
          aria-haspopup="dialog"
          aria-expanded={isMoreOpen}
          onClick={openMore}
        >
          <span aria-hidden="true">···</span>
        </button>
      </header>

      <nav className="view-nav" aria-label="뷰 전환">
        {VIEW_TABS.map((tab) => {
          const active = view === tab.id;
          const label = tab.id === 'diary' ? '일기' : t(tab.labelKey) || tab.fallback;
          return (
            <button
              key={tab.id}
              type="button"
              className="view-tab"
              data-view-tab={tab.id}
              aria-current={active ? 'page' : undefined}
              aria-pressed={active}
              onClick={() => setView(tab.id)}
            >
              <span className="view-tab-icon" aria-hidden="true">
                {tab.icon}
              </span>
              <span className="view-tab-label">{label}</span>
            </button>
          );
        })}
      </nav>

      <main className="app-main" id="appMain">
        {children}
      </main>

      <Step2SmokePanel />

      {/* 공통 슬롯 자리 — Step 3에서 실제 공통 컴포넌트로 교체 */}
      {moreSlot ?? <MoreSheetSkeleton />}
      {authSlot ?? <AuthSheetSkeleton />}
      {toastSlot ?? <ToastSlot />}
    </div>
  );
}
