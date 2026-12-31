import { useEffect, useState, type ReactNode } from 'react';
import AnnualReviewSheet from '../components/diary/AnnualReviewSheet';
import AuthModal from '../components/common/AuthModal';
import BottomTabBar, { shouldShowBottomNav } from '../components/common/BottomTabBar';
import FontSelectModal from '../components/common/FontSelectModal';
import FontSizeToggle, { FontSizeBadge } from '../components/common/FontSizeToggle';
import MoreSheet from '../components/common/MoreSheet';
import PwaInstallSheet from '../components/common/PwaInstallSheet';
import PwaSplash from '../components/common/PwaSplash';
import Toast from '../components/common/Toast';
import ExportSheet from '../components/diary/ExportSheet';
import { useApp } from '../context/AppContext';
import { useDiaryContext } from '../context/DiaryContext';
import { useFontContext } from '../context/FontContext';
import { fontNameOf } from '../hooks/useFontSelect';
import PrjBtnStyle from '../lib/prjBtnStyle';
import { installAudioUnlock } from '../lib/audioGate';

/**
 * AppLayout — 세 줄 일기 공통 셸 1벌 (Step 3 · Step 4 확장)
 *
 *  · 루트 `.app-shell[data-view]` — 뷰별 스코프 CSS(`[data-view="diary|blog|write"]`)의 키
 *  · 앱 내 2단 스플래시(`PwaSplash` — #pwaSplash, 680ms 페이드아웃 · 380ms 제거 · 2500ms 폴백)
 *  · 배경 빛망울(`.bg` · `.orb`) + `<main class="app-main">` 본문
 *  · 공통 슬롯 1벌: MoreSheet(··· 더보기 — 📖 지난 일기 · 📦 내보내기 · ✍️ 긴 글(PR #16) ·
 *                   Step 4 글씨체 · 글자 크기 슬롯 · 테마 · UI 언어 ·
 *                   월간 비교·연간 회고(diary·past) · 캐시 초기화 · 계정 · 공유) ·
 *                   ExportSheet(📦 내보내기 — AppContext isExportOpen/closeExport 로 어느 뷰에서든 열림 · PR #16) ·
 *                   PwaInstallSheet(📲 앱 설치 안내 — isPwaInstallOpen/openPwaInstall/closePwaInstall · beforeinstallprompt 원클릭 설치 · PR #19) ·
 *                   FontSelectModal(글씨체 7종 — 4개 뷰가 같은 모달 1벌) · FontSizeBadge ·
 *                   AnnualReviewSheet(월간 비교·연간 회고) · AuthModal(로그인 — forced 가드 포함) · Toast
 *  · 글씨체·글자 크기는 FontContext 1벌(`tld_font` · `tld_font_size_step` 공유) — MoreSheet 의 step4Slot 으로 연결
 *  · PrjBtnStyle 초기화(`.prj-btn` 물 수제비 · 솔 눌림음) — MutationObserver 로 새 버튼에도 적용
 *  · PR #40 공용 오디오 게이트(`installAudioUnlock`) — 단일 AudioContext 잠금 해제·복귀 복구를 전역에서 유지
 *  · 테마 색 meta 동기화(라이트 #f5fbf8 / 다크 #0f1218)
 *
 *  화면별 헤더(일기 얼굴·날짜 / 여백의 기록 ←·✍️ 글쓰기 / 글쓰기 ← 목록)는 각 뷰가 라이브 마크업 그대로 그린다.
 */

export interface AppLayoutProps {
  children: ReactNode;
}

export default function AppLayout({ children }: AppLayoutProps) {
  const {
    view,
    theme,
    closeMore,
    t,
    lang,
    isExportOpen,
    closeExport,
    isPwaInstallOpen,
    closePwaInstall,
    canNativeInstall,
    promptNativeInstall,
    showToast,
  } = useApp();
  const diary = useDiaryContext();
  const font = useFontContext();
  const [annualOpen, setAnnualOpen] = useState(false);
  // 하단 5탭 바: 보이는 뷰(diary·past·timesheet·timesheet-manage·blog·bucket·bsc)에서만
  // `.app-shell` 에 data-bottom-nav="on" · has-bottom-nav 를 달아 `.app-main` 하단 여백을 확보한다.
  // 몰입 편집(write · bucket-edit)에서는 바·여백 모두 0.
  const bottomNavVisible = shouldShowBottomNav(view);

  // 테마 색 meta — 기존 index/blog/write 가 함께 쓰던 색과 동일
  useEffect(() => {
    const color = theme === 'dark' ? '#0f1218' : '#f5fbf8';
    document.querySelectorAll('meta[name="theme-color"]').forEach((m) => m.setAttribute('content', color));
  }, [theme]);

  // PR #40: 공용 오디오 게이트 — 단일 AudioContext 잠금 해제·복귀 복구를 페이지 수명 내내 전역에서 유지한다
  // (pointerup · touchend · mousedown · click · keydown capture · visibilitychange · pageshow · statechange)
  useEffect(() => installAudioUnlock(), []);

  // 공통 유리 버튼(.prj-btn) 향상 — 한 번만 초기화(내부 MutationObserver 가 새 버튼도 따라간다)
  useEffect(() => {
    PrjBtnStyle.init({
      // 더보기 시트의 카드 행(.app-more-item · .app-more-close · .app-more-logout)은
      // iOS풍 둥근 카드로 직접 그리므로 prj-btn 유리 사각형을 입히지 않는다 (PR #7).
      // 📲 앱 설치 안내 시트의 세그먼트 탭·버튼(.pwa-*)도 iOS풍 둥근 카드로 직접 그리므로 prj-btn 에서 제외한다 (PR #19).
      // 공용 ConfirmDialog 버튼(.cf-btn)과 반딧불이 컨텍스트 메뉴 항목(.firefly-context-item)도 자체 스타일을 쓰므로 제외한다 (PR #20).
      // 각 줄 라벨 행 우측 끝의 작은 원형 Reset(×) 버튼(.line-clear-btn)도 자체 스타일을 쓰므로 제외한다 (PR #30).
      // 사명 선언문 트리거(.mission-trigger)와 프리미엄 수정 모달(MissionModal · .mm-close·.mm-reset·.mm-cancel·.mm-save)도
      // 자체 유리·골드 스타일을 쓰므로 제외한다 (PR #33).
      // 과거 카드의 `오늘로` 버튼(#backTodayChip)은 민트 틴트 글래스 필 리디자인을 쓰므로 제외한다 (PR #34).
      // PR #68: `처음으로` 버튼(#backFirstChip)까지 같은 유리 필을 쓰므로 `.today-chip` 클래스로 제외한다.
      // 상세 상단 공개 범위 배지 버튼(.vis-badge-btn)과 그 1탭 팝오버 메뉴 항목(.vis-pop-item)도
      // 자체 유리·라운드 스타일을 쓰므로 제외한다 (PR #51).
      // 컴팩트 이모지 팔레트의 이모지 버튼·닫기 버튼(.emoji-pal-btn)도 자체 스타일을 쓰므로 제외한다 (PR #52).
      // 오늘의 우선순위 팝업 메뉴 항목(.priority-menu-item)도 자체 유리·라운드 스타일을 쓰므로 제외한다 (PR #53).
      // PR #92: 오늘의 우선순위 배너 오른쪽 등급 독립 버튼(.priority-rank-btn · #priorityChipRank)도 배너 안쪽 세그먼트라
      // 자체 스타일을 쓰므로 제외한다(prj-btn 유리 사각형·워터링이 붙으면 한 장의 배너로 보이지 않는다).
      // Lexical 인라인 사진 미리보기 카드의 빼기(×) 버튼(.tld-lexical-inline-x)도 어두운 원형 자체 스타일을 쓰므로 제외한다 (PR #66).
      // PR #72: 타임시트 전용 버튼(.ts-btn — 기표·우선순위 배지 · 날짜 이동 · 심야 토글 · 오늘로)도 자체 스타일을 쓰므로 제외한다.
      // PR #77: 버킷리스트 전용 버튼(.bk-btn — 기표·우선순위 배지 · 칩 · 바 · 시트 버튼)도 자체 스타일을 쓰므로 제외한다.
      // PR #101: 공용 우선순위 등급 토글(.prt — PriorityRankToggle: 배너 등급 칸·#rankBtn·버킷·타임시트)도
      // 자체 파스텔·경계 스타일을 쓰므로 제외한다(prj-btn 유리 그라디언트·워터링이 덮지 않는다).
      // 하단 상시 5탭 바 버튼(.btb-btn)도 자체 스타일을 쓰므로 제외한다(prj-btn 유리 그라디언트·워터링이 덮지 않는다).
      selector:
        'button:not(.app-more-item):not(.app-more-close):not(.app-more-logout):not(.pwa-close):not(.pwa-tab):not(.pwa-native-btn):not(.pwa-copy-btn):not(.cf-btn):not(.firefly-context-item):not(.line-clear-btn):not(.mission-trigger):not(.mm-close):not(.mm-reset):not(.mm-cancel):not(.mm-save):not(.today-chip):not(.vis-badge-btn):not(.vis-pop-item):not(.emoji-pal-btn):not(.priority-menu-item):not(.priority-rank-btn):not(.prt):not(.tld-lexical-inline-x):not(.ts-btn):not(.bk-btn):not(.bs-btn):not(.btb-btn), a.prj-btn',
      primarySelector: '.prj-btn-primary, .sc-btn-primary, .share-btn',
      iconSelector: '.sc-close, .icon-btn, .more-menu-btn, .btn-theme',
      soundEnabled: () => true,
    });
  }, []);

  // 뷰를 떠나면 열려 있던 회고 시트·내보내기 시트를 닫는다 (diary · past 뷰 전용 슬롯)
  useEffect(() => {
    setAnnualOpen(false);
    closeExport();
  }, [view, closeExport]);

  const onOpenFontSelect = () => {
    closeMore();
    font.openFontPicker();
  };

  const step4Slot = (
    <>
      <button
        type="button"
        className="app-more-item"
        id="fontSelectBtn"
        data-testid="more-font"
        onClick={onOpenFontSelect}
      >
        <span className="app-more-label">{t('moreFont') || '글씨체 고르기'}</span>
        <span className="app-more-state" data-testid="more-font-state">
          {fontNameOf(font.currentFont, t)}
        </span>
        <span className="app-more-chev" aria-hidden="true">
          ›
        </span>
      </button>
      <div className="app-more-row" data-testid="more-fontsize-row">
        <span className="app-more-label">
          {t('moreFontSize') || '글자 크기'}
          <span className="app-more-fs-val" data-testid="more-fontsize-val" data-delta={font.delta}>
            {' '}· +{font.delta}
          </span>
        </span>
        <FontSizeToggle step={font.step} label={font.label} onCycle={font.cycleFontSize} />
      </div>
    </>
  );

  return (
    <div
      className={`app-shell${bottomNavVisible ? ' has-bottom-nav' : ''}`}
      data-view={view}
      data-bottom-nav={bottomNavVisible ? 'on' : undefined}
    >
      <PwaSplash />

      <div className="bg" aria-hidden="true">
        <span className="orb orb-1" />
        <span className="orb orb-2" />
        <span className="orb orb-3" />
      </div>

      <main className="app-main" id="appMain">
        {children}
      </main>

      {/* 하단 5탭 바 — 단일 SPA 셸에서 1회 마운트 · write/bucket-edit 에서는 자체 숨김 */}
      <BottomTabBar />

      {/* 공통 슬롯 1벌 — 모든 뷰가 같은 시트/모달/토스트를 쓴다 */}
      <MoreSheet
        step4Slot={step4Slot}
        onOpenAnnualReview={view === 'diary' || view === 'past' ? () => setAnnualOpen(true) : null}
      />
      <ExportSheet
        open={isExportOpen}
        onClose={closeExport}
        activeDateKey={diary.activeDateKey}
        today={diary.today}
        lines={diary.lines}
        flush={diary.flush}
      />
      <FontSelectModal
        open={font.fontOpen}
        fonts={font.fonts}
        currentId={font.fontId}
        onSelect={font.applyFont}
        onClose={font.closeFontPicker}
      />
      <FontSizeBadge badge={font.badge} />
      <AnnualReviewSheet open={annualOpen} onClose={() => setAnnualOpen(false)} />
      <PwaInstallSheet
        open={isPwaInstallOpen}
        onClose={closePwaInstall}
        t={t}
        lang={lang}
        canNativeInstall={canNativeInstall}
        onNativeInstall={async () => {
          const outcome = await promptNativeInstall();
          if (outcome === 'accepted') {
            showToast(t('pwaNativeInstallAccepted') || '홈 화면에 추가를 시작했어요', { type: 'success' });
          }
          return outcome;
        }}
        onToast={(text, type) => showToast(text, { type })}
      />
      <AuthModal />
      <Toast />
    </div>
  );
}
