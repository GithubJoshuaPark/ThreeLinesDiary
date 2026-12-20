import { useEffect, type ReactNode } from 'react';
import AuthModal from '../components/common/AuthModal';
import MoreSheet from '../components/common/MoreSheet';
import Toast from '../components/common/Toast';
import { useApp } from '../context/AppContext';
import PrjBtnStyle from '../lib/prjBtnStyle';

/**
 * AppLayout — 세 줄 일기 공통 셸 1벌 (Step 3)
 *
 *  · 루트 `.app-shell[data-view]` — 뷰별 스코프 CSS(`[data-view="diary|blog|write"]`)의 키
 *  · 배경 빛망울(`.bg` · `.orb`) + `<main class="app-main">` 본문
 *  · 공통 슬롯 1벌: MoreSheet(··· 더보기 — 테마 · UI 언어 · 캐시 초기화 · 계정 · 공유) ·
 *                   AuthModal(로그인 — forced 가드 포함) · Toast(유리 토스트)
 *  · PrjBtnStyle 초기화(`.prj-btn` 물 수제비 · 솔 눌림음) — MutationObserver 로 새 버튼에도 적용
 *  · 테마 색 meta 동기화(라이트 #f5fbf8 / 다크 #0f1218)
 *
 *  화면별 헤더(일기 얼굴·날짜 / 여백의 기록 ←·✍️ 글쓰기 / 글쓰기 ← 목록)는 각 뷰가 라이브 마크업 그대로 그린다.
 */

export interface AppLayoutProps {
  children: ReactNode;
  /** Step 4 글씨체 · 글자 크기 슬롯 자리 (지금은 비어 있음) */
  moreStep4Slot?: ReactNode;
}

export default function AppLayout({ children, moreStep4Slot }: AppLayoutProps) {
  const { view, theme } = useApp();

  // 테마 색 meta — 기존 index/blog/write 가 함께 쓰던 색과 동일
  useEffect(() => {
    const color = theme === 'dark' ? '#0f1218' : '#f5fbf8';
    document.querySelectorAll('meta[name="theme-color"]').forEach((m) => m.setAttribute('content', color));
  }, [theme]);

  // 공통 유리 버튼(.prj-btn) 향상 — 한 번만 초기화(내부 MutationObserver 가 새 버튼도 따라간다)
  useEffect(() => {
    PrjBtnStyle.init({
      selector: 'button, a.prj-btn',
      primarySelector: '.prj-btn-primary, .sc-btn-primary, .share-btn',
      iconSelector: '.sc-close, .icon-btn, .more-menu-btn, .btn-theme',
      soundEnabled: () => true,
    });
  }, []);

  return (
    <div className="app-shell" data-view={view}>
      <div className="bg" aria-hidden="true">
        <span className="orb orb-1" />
        <span className="orb orb-2" />
        <span className="orb orb-3" />
      </div>

      <main className="app-main" id="appMain">
        {children}
      </main>

      {/* 공통 슬롯 1벌 — 모든 뷰가 같은 시트/모달/토스트를 쓴다 */}
      <MoreSheet step4Slot={moreStep4Slot} />
      <AuthModal />
      <Toast />
    </div>
  );
}
