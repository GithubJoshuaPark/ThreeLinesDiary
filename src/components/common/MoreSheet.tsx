import { useEffect, useState, type ReactNode } from 'react';
import { LANG_LABEL, UI_LANGS, useApp } from '../../context/AppContext';
import { useAuthContext } from '../../context/AuthContext';
import { useDiaryContext } from '../../context/DiaryContext';
import { CLEAR_CACHE_TOAST, clearScreenCache } from '../../lib/clearCache';
import { useBorderBeamSetting } from '../../hooks/useBorderBeamSetting';
import { cycleFlipSound, FLIP_SOUND_KINDS, getFlipSound, playPageFlipSound, preloadBookFlipAudio, type FlipSoundKind } from '../../lib/typingPulse';
import FlipSoundRow from './FlipSoundRow';

/**
 * MoreSheet — 공통 더보기 시트 1벌 (Step 3 · PR #37 iOS 설정 스타일 4그룹 카드 + 1줄 슬림화)
 *
 * `···` 더보기 시트를 AppLayout 1곳에서 하나로 통합해 세 뷰가 같은 시트를 쓴다.
 * PR #37 부터 항목을 얇은 소제목 라벨(`.app-more-group-title`) + 둥근 글래스 카드(`.app-more-group`) 4그룹으로 묶고,
 * 장황한 2줄 설명(`.app-more-desc`)을 걷어내 모든 행을 1줄 슬림(최소 44px)으로 통일했다. 항목 사이는 1px 헤어라인.
 *
 *   1) 기록 · 이동 — 📖 지난 일기(`view !== 'past'`) · ✍️ 긴 글(`view !== 'blog' && view !== 'write'`) ·
 *                    📊 월간 · 연간 회고(`onOpenAnnualReview` 있을 때) — 보이는 항목이 하나도 없으면 그룹 자체를 숨긴다
 *   2) 공유 · 백업 — 📤 공유하기(`moreShare` 있을 때) · 📦 내보내기
 *   3) 화면 · 감각 — step4Slot(글씨체 고르기 · 글자 크기) · 테마 전환 · 효과음 · 리액션 ·
 *                    카드 넘김 소리(공용 `FlipSoundRow`, `typingFxEnabled` 일 때만 바로 아래) ·
 *                    테두리 라이트링(PR #107 — 공용 `<SaveBorderBeam>` 전역 ON/OFF · `tld_border_beam_enabled`) ·
 *                    UI 언어
 *                    (PR #38 — 이 그룹 6행 왼쪽 아이콘/이모지 제거 · 오른쪽 상태 배지 `🌙 다크`/`☀️ 라이트`는 유지)
 *   4) 앱 · 계정   — 📲 앱 설치 안내 · 🧹 로컬캐시 초기화 · 👤 계정(로그인/로그아웃)
 *
 *  기존 기능·data-testid·role="dialog"·aria-label·aria-pressed·ESC/바깥 클릭 닫기는 100% 유지한다.
 *  마크업은 뷰별 스코프 CSS 와 부딪히지 않도록 자체 `app-more-*` 클래스로 그리고 스타일은 src/styles/app.css 가 맡는다.
 */

export interface MoreSheetProps {
  /** Step 4 글씨체 고르기 · 글자 크기 UI (`글씨체 고르기` 행 + `글자 크기` 토글 행) */
  step4Slot?: ReactNode;
  /** 📊 월간 · 연간 회고 시트 열기 — diary 뷰에서만 전달된다 */
  onOpenAnnualReview?: (() => void) | null;
}

/** PR #31 — 3종 순환 배지의 `N/3` 표시용 */
const FLIP_KIND_INDEX: Record<FlipSoundKind, number> = { default: 1, book: 2, broom: 3 };

export default function MoreSheet({ step4Slot, onOpenAnnualReview }: MoreSheetProps) {
  const {
    view,
    isMoreOpen,
    closeMore,
    theme,
    toggleTheme,
    lang,
    cycleLang,
    t,
    moreShare,
    openAuth,
    showToast,
    goPast,
    goTimesheetManage,
    goBucket,
    goBsc,
    openExport,
    goBlogList,
    openPwaInstall,
    typingFxEnabled,
    toggleTypingFx,
  } = useApp();
  const auth = useAuthContext();
  const diary = useDiaryContext();
  /* PR #107 — 테두리 라이트링 전역 ON/OFF (`tld_border_beam_enabled` · 모든 `<SaveBorderBeam>` 즉시 반영) */
  const borderBeam = useBorderBeamSetting();
  const isDark = theme === 'dark';
  const user = auth.user;
  const signedIn = !!user;

  // PR #31 — 🃏 카드 넘김 소리: 저장된 선택값(기본 'default')을 표시하고, 탭할 때마다 순환 + 미리 듣기
  const [flipKind, setFlipKind] = useState<FlipSoundKind>(() => getFlipSound());
  const flipLabelOf = (kind: FlipSoundKind): string => {
    if (kind === 'book') return t('flipSoundBook') || '책 넘김';
    if (kind === 'broom') return t('flipSoundBroom') || '빗자루';
    return t('flipSoundDefault') || '기본';
  };
  const flipKindIndex = FLIP_KIND_INDEX[flipKind];
  const onCycleFlipSound = () => {
    const next = cycleFlipSound();
    setFlipKind(next);
    // PR #40: 프리로드는 제스처(click) 안에서만 — 시트를 여는 useEffect(제스처 밖)에서 suspended 컨텍스트를 만들지 않는다
    preloadBookFlipAudio();
    // 미리 듣기 — 스와이프 플립(DiaryView)과 같은 함수에 방금 고른 종류를 넘긴다
    playPageFlipSound(next);
    const name = flipLabelOf(next);
    const raw = t('flipSoundToast', { name });
    showToast(raw && raw !== 'flipSoundToast' ? raw : `넘김 소리 · ${name}`, { type: 'info' });
  };

  // ESC 로 닫기 (로그인 모달이 위에 떠 있으면 그쪽이 먼저 처리한다)
  useEffect(() => {
    if (!isMoreOpen) return undefined;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') closeMore();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isMoreOpen, closeMore]);

  const langIndex = UI_LANGS.indexOf(lang) + 1;

  const onShare = () => {
    if (!moreShare) return;
    closeMore();
    moreShare();
  };

  const onPast = () => {
    closeMore();
    goPast();
  };

  // PR #73 — ⏱️ 타임시트 관리(명사 토큰 검색·필터·일자별 결과)
  const onTimesheetManage = () => {
    closeMore();
    goTimesheetManage();
  };

  // PR #77 — 🪣 버킷리스트(미니 대시보드 · CRUD · S.M.A.R.T. · Lexical compact)
  const onBucket = () => {
    closeMore();
    goBucket();
  };

  // PR #90 — 🧭 Personal BSC 독립 UI(`?view=bsc` · `/bsc.html`)
  const onBsc = () => {
    closeMore();
    goBsc();
  };

  const onExport = () => {
    closeMore();
    diary.flush();
    openExport();
  };

  const onBlog = () => {
    closeMore();
    goBlogList();
  };

  // PR #19 — 📲 앱 설치(홈 화면 추가) 안내 시트
  const onPwaInstall = () => {
    closeMore();
    openPwaInstall();
  };

  const onClearCache = () => {
    closeMore();
    showToast(t('clearCacheToast') || CLEAR_CACHE_TOAST, { type: 'info' });
    void clearScreenCache(() => diary.flush());
  };

  const onLogin = () => {
    closeMore();
    openAuth();
  };

  const onAnnual = () => {
    if (!onOpenAnnualReview) return;
    closeMore();
    onOpenAnnualReview();
  };

  const onLogout = () => {
    void auth.signOut().then((res) => {
      if (res && res.ok) showToast(t('logoutOkToast') || '로그아웃했어요', { type: 'info' });
      else showToast(t('logoutFailToast') || '로그아웃하지 못했어요', { type: 'error' });
    });
  };

  // PR #37 — 그룹 1(기록 · 이동)은 보이는 항목이 하나도 없으면 그룹 자체를 숨긴다
  const showPast = view !== 'past';
  const showTimesheetManage = view !== 'timesheet-manage';
  const showBlog = view !== 'blog' && view !== 'write';
  const showAnnual = !!onOpenAnnualReview;
  const showBucket = view !== 'bucket';
  const showBsc = view !== 'bsc';
  const hasRecordGroup = showPast || showTimesheetManage || showBlog || showAnnual || showBucket || showBsc;

  const recordTitle = t('moreGroupRecord') || '기록 · 이동';
  /* PR #90 — 구버전 i18n 캐시(키 미등록)에서도 키 문자열 대신 기본 라벨로 보인다 */
  const bscMenuRaw = t('bscMenu');
  const bscMenuLabel = bscMenuRaw && bscMenuRaw !== 'bscMenu' ? bscMenuRaw : '🧭 Personal BSC';
  const shareTitle = t('moreGroupShare') || '공유 · 백업';
  const lookTitle = t('moreGroupLook') || '화면 · 감각';
  const appTitle = t('moreGroupApp') || '앱 · 계정';

  return (
    <div
      className={`fs-backdrop app-more-backdrop${isMoreOpen ? ' open' : ''}`}
      id="moreBackdrop"
      role="dialog"
      aria-modal="true"
      aria-label={t('more')}
      aria-hidden={!isMoreOpen}
      data-testid="more-sheet"
      onClick={(event) => {
        if (event.target === event.currentTarget) closeMore();
      }}
    >
      <section className="fs-sheet app-more-sheet">
        <div className="app-more-head">
          <h2 className="app-more-title">{t('more')}</h2>
          <button type="button" className="app-more-close" aria-label={t('close')} onClick={closeMore}>
            {t('close') || '닫기'}
          </button>
        </div>

        <div className="app-more-list" data-step4-slot-anchor="after-share">
          {/* 1) 기록 · 이동 — 지난 일기 · 긴 글 · 월간 · 연간 회고 (하위 항목이 없으면 그룹 숨김) */}
          {hasRecordGroup ? (
            <section className="app-more-section" data-testid="more-group-record">
              <h3 className="app-more-group-title">{recordTitle}</h3>
              <div className="app-more-group" role="group" aria-label={recordTitle}>
                {showPast ? (
                  <button type="button" className="app-more-item" data-testid="more-past" onClick={onPast}>
                    <span className="app-more-label">{t('morePast') || '📖 지난 일기'}</span>
                    <span className="app-more-chev" aria-hidden="true">
                      ›
                    </span>
                  </button>
                ) : null}
                {showTimesheetManage ? (
                  <button type="button" className="app-more-item" data-testid="more-timesheet-manage" onClick={onTimesheetManage}>
                    <span className="app-more-label">{t('timesheetManageMenu') || '⏱️ 타임시트 관리'}</span>
                    <span className="app-more-chev" aria-hidden="true">
                      ›
                    </span>
                  </button>
                ) : null}
                {showBlog ? (
                  <button type="button" className="app-more-item" data-testid="more-blog" onClick={onBlog}>
                    <span className="app-more-label">{t('moreBlog') || '✍️ 긴 글 (여백의 기록)'}</span>
                    <span className="app-more-chev" aria-hidden="true">
                      ›
                    </span>
                  </button>
                ) : null}
                {showAnnual ? (
                  <button type="button" className="app-more-item" data-testid="more-annual" onClick={onAnnual}>
                    <span className="app-more-label">{t('moreAnnual') || '📊 월간 · 연간 회고'}</span>
                    <span className="app-more-chev" aria-hidden="true">
                      ›
                    </span>
                  </button>
                ) : null}
                {showBucket ? (
                  <button type="button" className="app-more-item" data-testid="more-bucket" onClick={onBucket}>
                    <span className="app-more-label">{t('bucketMenu') || '🪣 버킷리스트'}</span>
                    <span className="app-more-chev" aria-hidden="true">
                      ›
                    </span>
                  </button>
                ) : null}
                {showBsc ? (
                  <a
                    className="app-more-item"
                    data-testid="more-bsc"
                    href="bsc.html"
                    onClick={(event) => {
                      event.preventDefault();
                      onBsc();
                    }}
                  >
                    <span className="app-more-label">{bscMenuLabel}</span>
                    <span className="app-more-chev" aria-hidden="true">
                      ›
                    </span>
                  </a>
                ) : null}
              </div>
            </section>
          ) : null}

          {/* 2) 공유 · 백업 — 현재 화면이 공유를 제공할 때(moreShare)만 공유하기 · 내보내기는 항상 */}
          <section className="app-more-section" data-testid="more-group-share">
            <h3 className="app-more-group-title">{shareTitle}</h3>
            <div className="app-more-group" role="group" aria-label={shareTitle}>
              {moreShare ? (
                <button type="button" className="app-more-item" data-testid="more-share" onClick={onShare}>
                  <span className="app-more-label">{t('moreShare') || '📤 공유하기'}</span>
                  <span className="app-more-chev" aria-hidden="true">
                    ›
                  </span>
                </button>
              ) : null}
              <button type="button" className="app-more-item" data-testid="more-export" onClick={onExport}>
                <span className="app-more-label">{t('moreExport') || '📦 내보내기'}</span>
                <span className="app-more-chev" aria-hidden="true">
                  ›
                </span>
              </button>
            </div>
          </section>

          {/* 3) 화면 · 감각 — 글씨체 · 글자 크기(step4Slot) · 테마 · 효과음 · 카드 넘김 소리 · UI 언어 */}
          <section className="app-more-section" data-testid="more-group-look">
            <h3 className="app-more-group-title">{lookTitle}</h3>
            <div className="app-more-group" role="group" aria-label={lookTitle}>
              {/* Step 4 슬롯 — 글씨체 고르기 · 글자 크기 (FontSelect · PickleFontSize) */}
              {step4Slot ? (
                <div className="app-more-step4" data-testid="more-step4-slot">
                  {step4Slot}
                </div>
              ) : null}

              <button
                type="button"
                className="app-more-item"
                data-testid="more-theme"
                aria-pressed={isDark}
                aria-label={t('moreThemeAria') || '화이트/다크 테마 전환'}
                onClick={() => toggleTheme()}
              >
                <span className="app-more-label">{t('moreTheme') || '테마 전환'}</span>
                <span className="app-more-state" data-testid="more-theme-state">
                  {isDark ? t('moreThemeDark') || '🌙 다크' : t('moreThemeLight') || '☀️ 라이트'}
                </span>
              </button>

              {/* PR #17 · PR #25 — ✨ 효과음 · 리액션(입력 반딧불이·아바타·계이름 + 책장 넘김 소리) on/off 토글 */}
              <button
                type="button"
                className="app-more-item"
                data-testid="more-typing-fx"
                aria-pressed={typingFxEnabled}
                aria-label={t('moreTypingFx') || '효과음 · 리액션'}
                onClick={() => toggleTypingFx()}
              >
                <span className="app-more-label">{t('moreTypingFx') || '효과음 · 리액션'}</span>
                <span className="app-more-state" data-testid="more-typing-fx-state">
                  {typingFxEnabled ? t('typingFxOn') || '켜짐' : t('typingFxOff') || '꺼짐'}
                </span>
              </button>

              {/* PR #31 · PR #36 — 🃏 카드 넘김 소리 (효과음 · 리액션이 켜져 있을 때만 바로 아래에 표시 · 꺼지면 숨김) — 공용 FlipSoundRow */}
              <FlipSoundRow
                visible={typingFxEnabled}
                kind={flipKind}
                step={flipKindIndex}
                total={FLIP_SOUND_KINDS.length}
                title={t('flipSoundTitle') || '카드 넘김 소리'}
                desc={t('flipSoundDesc') || '탭해 변경 · 바로 미리 듣기'}
                valueLabel={flipLabelOf(flipKind)}
                onCycle={onCycleFlipSound}
                showIcon={false}
              />

              {/* PR #107 — ✨ 테두리 라이트링(저장 대기 `SaveBorderBeam` 빔) 전역 ON/OFF 토글 — 효과음 · 리액션과 같은 행 패턴 */}
              <button
                type="button"
                className="app-more-item"
                data-testid="more-border-beam"
                aria-pressed={borderBeam.enabled}
                aria-label={t('borderBeamAria') || '테두리 라이트링 켜기/끄기'}
                onClick={() => borderBeam.toggle()}
              >
                <span className="app-more-label">{t('borderBeamLabel') || '테두리 라이트링'}</span>
                <span className="app-more-state" data-testid="more-border-beam-state">
                  {borderBeam.enabled ? t('borderBeamOn') || '켜짐' : t('borderBeamOff') || '꺼짐'}
                </span>
              </button>

              <button
                type="button"
                className="app-more-item"
                data-testid="more-lang"
                aria-label={t('moreLangAria') || 'UI 언어 순환 (한국어 · English · 日本語)'}
                onClick={() => cycleLang()}
              >
                <span className="app-more-label">{t('moreLang') || 'UI 언어'}</span>
                <span className="app-more-state" data-testid="more-lang-state" data-lang={lang}>
                  {LANG_LABEL[lang]} · {langIndex}/3
                </span>
              </button>
            </div>
          </section>

          {/* 4) 앱 · 계정 — 앱 설치 안내 · 로컬캐시 초기화 · 계정(실수로 로그아웃이 눌리지 않도록 맨 아래) */}
          <section className="app-more-section" data-testid="more-group-app">
            <h3 className="app-more-group-title">{appTitle}</h3>
            <div className="app-more-group" role="group" aria-label={appTitle}>
              {/* PR #19 — 📲 앱 설치 안내(홈 화면에 바로가기 아이콘 추가) — iOS·Android 주요 브라우저별 안내 시트 */}
              <button type="button" className="app-more-item" data-testid="more-pwa-install" onClick={onPwaInstall}>
                <span className="app-more-label">{t('morePwaInstall') || '📲 앱 설치 안내'}</span>
                <span className="app-more-chev" aria-hidden="true">
                  ›
                </span>
              </button>

              <button type="button" className="app-more-item" data-testid="more-clear-cache" onClick={onClearCache}>
                <span className="app-more-label">{t('moreClearCache') || '🧹 로컬캐시 초기화'}</span>
                <span className="app-more-chev" aria-hidden="true">
                  ›
                </span>
              </button>

              {/* 👤 계정 — 실수로 로그아웃이 눌리지 않도록 시트 맨 아래 */}
              {signedIn ? (
                <div className="app-more-item app-more-account" data-testid="more-account">
                  <span className="app-more-label app-more-email" title={user?.email || user?.uid || ''}>
                    👤 {user?.email || user?.displayName || user?.uid}
                  </span>
                  <button type="button" className="app-more-logout" data-testid="more-logout" onClick={onLogout}>
                    {t('moreLogout') || '로그아웃'}
                  </button>
                </div>
              ) : (
                <button type="button" className="app-more-item" data-testid="more-login" onClick={onLogin}>
                  <span className="app-more-label">{t('moreLogin') || '👤 로그인'}</span>
                  <span className="app-more-chev" aria-hidden="true">
                    ›
                  </span>
                </button>
              )}
            </div>
          </section>
        </div>
      </section>
    </div>
  );
}
