import { useEffect, type ReactNode } from 'react';
import { useApp, type AppView } from '../context/AppContext';

/**
 * AppLayout — 세 줄 일기 공통 셸 골격 (Step 1)
 *
 * 상단 브랜드 + 뷰 전환 내비게이션(일기 · 여백의 기록 · 글쓰기) + 공통 더보기 `···` 버튼,
 * 본문 children, 그리고 공통 슬롯 자리(더보기 시트 · 로그인 모달 · 토스트)로 이루어진다.
 * 슬롯은 Step 3에서 실제 공통 컴포넌트(MoreSheet · AuthModal · PickleToast)로 갈아 끼운다.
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

const VIEW_TABS: ReadonlyArray<{ id: AppView; label: string; icon: string }> = [
  { id: 'diary', label: '일기', icon: '📔' },
  { id: 'blog', label: '여백의 기록', icon: '📖' },
  { id: 'write', label: '글쓰기', icon: '✍️' },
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

/** 기본 더보기 시트 골격 — Step 1에서는 테마 전환만 실제로 동작하고 나머지 항목은 자리만 잡는다. */
export function MoreSheetSkeleton() {
  const { isMoreOpen, closeMore, theme, toggleTheme } = useApp();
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
          <button type="button" className="sheet-row" onClick={toggleTheme}>
            <span>☀️ / 🌙 테마 전환</span>
            <span className="sheet-row-value" data-testid="theme-state">
              {theme === 'dark' ? '다크' : '라이트'}
            </span>
          </button>
        </li>
        <li className="sheet-note">
          공유하기 · 글씨체 · 글자 크기 · 월간 비교 · 캐시 초기화는 Step 2~3에서 이 공통 시트에 연결됩니다.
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

export default function AppLayout({ children, moreSlot, authSlot, toastSlot }: AppLayoutProps) {
  const { view, setView, isMoreOpen, openMore, closeMore, isAuthOpen, closeAuth } = useApp();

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
    <div className="app-shell">
      <div className="bg" aria-hidden="true">
        <span className="orb orb-1" />
        <span className="orb orb-2" />
        <span className="orb orb-3" />
      </div>

      <header className="app-header">
        <div className="app-brand">
          <span className="brand-mark" aria-hidden="true">
            세 줄
          </span>
          <div className="brand-text">
            <p className="brand-eyebrow">Step 1 · Vite + React + TypeScript</p>
            <h1 className="brand-title">세 줄 일기</h1>
          </div>
        </div>
        <button
          type="button"
          className="more-btn"
          aria-label="더보기"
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
          return (
            <button
              key={tab.id}
              type="button"
              className="view-tab"
              data-view={tab.id}
              aria-current={active ? 'page' : undefined}
              aria-pressed={active}
              onClick={() => setView(tab.id)}
            >
              <span className="view-tab-icon" aria-hidden="true">
                {tab.icon}
              </span>
              <span className="view-tab-label">{tab.label}</span>
            </button>
          );
        })}
      </nav>

      <main className="app-main" id="appMain">
        {children}
      </main>

      {/* 공통 슬롯 자리 — Step 3에서 실제 공통 컴포넌트로 교체 */}
      {moreSlot ?? <MoreSheetSkeleton />}
      {authSlot ?? <AuthSheetSkeleton />}
      {toastSlot ?? <ToastSlot />}
    </div>
  );
}
