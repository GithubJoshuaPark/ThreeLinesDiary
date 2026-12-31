import { useState } from 'react';
import AnnualReviewSheet from '../components/diary/AnnualReviewSheet';
import FlipSoundRow from '../components/common/FlipSoundRow';
import FontSizeToggle from '../components/common/FontSizeToggle';
import { LANG_LABEL, UI_LANGS, useApp } from '../context/AppContext';
import { useAuthContext } from '../context/AuthContext';
import { useDiaryContext } from '../context/DiaryContext';
import { useFontContext } from '../context/FontContext';
import { useBorderBeamSetting } from '../hooks/useBorderBeamSetting';
import { fontNameOf } from '../hooks/useFontSelect';
import { CLEAR_CACHE_TOAST, clearScreenCache } from '../lib/clearCache';
import {
  cycleFlipSound,
  FLIP_SOUND_KINDS,
  getFlipSound,
  playPageFlipSound,
  preloadBookFlipAudio,
  type FlipSoundKind,
} from '../lib/typingPulse';
import '../styles/more-page.css';

/**
 * MorePageView — 더보기 독립 페이지 (`?view=more` · PR #109)
 *
 * PR #37 의 공통 MoreSheet(바텀 시트)를 그대로 옮겨온 **페이지**다 — 시트 오버레이·백드롭·닫기 버튼·
 * 드래그 핸들이 없고, 상단 타이틀(`더보기`) + 하단 5탭바(`더보기` 활성)와 함께 산다.
 * 항목·그룹·data-testid·i18n 키는 시트와 100% 동일(무손실):
 *
 *   1) 기록 · 이동 — 📖 지난 일기 · ⏱️ 타임시트 관리 · ✍️ 긴 글 · 📊 월간 · 연간 회고 · 🪣 버킷리스트 · 🧭 Personal BSC
 *   2) 공유 · 백업 — 📤 공유하기(공유를 제공하는 화면에서 왔을 때) · 📦 내보내기
 *   3) 화면 · 감각 — 글씨체 고르기 · 글자 크기 · 테마 전환 · 효과음 · 리액션 · 카드 넘김 소리 · 테두리 라이트링 · UI 언어
 *   4) 앱 · 계정   — 📲 앱 설치 안내 · 🧹 로컬캐시 초기화 · 👤 계정(로그인/로그아웃)
 *
 * 스타일은 기존 `.app-more-*`(src/styles/app.css)를 그대로 쓰고 페이지 레이아웃만 src/styles/more-page.css 가 맡는다.
 */

/** PR #31 — 3종 순환 배지의 `N/3` 표시용 */
const FLIP_KIND_INDEX: Record<FlipSoundKind, number> = { default: 1, book: 2, broom: 3 };

export default function MorePageView() {
  const {
    theme,
    toggleTheme,
    lang,
    cycleLang,
    t,
    moreShare,
    moreShareView,
    moreShareDateKey,
    moreSharePostId,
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
    openAuth,
    goDiary,
    openPost,
  } = useApp();
  const auth = useAuthContext();
  const diary = useDiaryContext();
  const font = useFontContext();
  /* PR #107 — 테두리 라이트링 전역 ON/OFF (`tld_border_beam_enabled` · 모든 `<SaveBorderBeam>` 즉시 반영) */
  const borderBeam = useBorderBeamSetting();
  const [annualOpen, setAnnualOpen] = useState(false);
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
    // PR #40: 프리로드는 제스처(click) 안에서만 — 제스처 밖에서 suspended 컨텍스트를 만들지 않는다
    preloadBookFlipAudio();
    // 미리 듣기 — 스와이프 플립(DiaryView)과 같은 함수에 방금 고른 종류를 넘긴다
    playPageFlipSound(next);
    const name = flipLabelOf(next);
    const raw = t('flipSoundToast', { name });
    showToast(raw && raw !== 'flipSoundToast' ? raw : `넘김 소리 · ${name}`, { type: 'info' });
  };

  const langIndex = UI_LANGS.indexOf(lang) + 1;

  /* PR #109 — 📤 공유하기: 공유 카드는 원래 화면(일기 · 글이 있는 화면)의 DOM 을 쓰므로 그 화면으로 돌아가 연다.
   *  · 일기 공유: 그 날짜의 일기 화면으로 돌아가 ShareCard.open().
   *  · 글 공유: 그 글 상세(`?post={id}`)로 돌아가 BlogShareCard.open(). */
  const onShare = () => {
    const fn = moreShare;
    if (!fn) return;
    const later = () => {
      window.setTimeout(() => {
        try {
          fn();
        } catch {
          /* 공유 카드 실행 실패는 조용히 넘긴다 */
        }
      }, 600);
    };
    if (moreShareView === 'diary') {
      goDiary(moreShareDateKey);
      later();
    } else if (moreShareView === 'blog' && moreSharePostId) {
      openPost(moreSharePostId);
      later();
    } else {
      fn();
    }
  };

  const onExport = () => {
    diary.flush();
    openExport();
  };

  const onClearCache = () => {
    showToast(t('clearCacheToast') || CLEAR_CACHE_TOAST, { type: 'info' });
    void clearScreenCache(() => diary.flush());
  };

  const onLogout = () => {
    void auth.signOut().then((res) => {
      if (res && res.ok) showToast(t('logoutOkToast') || '로그아웃했어요', { type: 'info' });
      else showToast(t('logoutFailToast') || '로그아웃하지 못했어요', { type: 'error' });
    });
  };

  const onOpenFontSelect = () => {
    font.openFontPicker();
  };

  const recordTitle = t('moreGroupRecord') || '기록 · 이동';
  /* PR #90 — 구버전 i18n 캐시(키 미등록)에서도 키 문자열 대신 기본 라벨로 보인다 */
  const bscMenuRaw = t('bscMenu');
  const bscMenuLabel = bscMenuRaw && bscMenuRaw !== 'bscMenu' ? bscMenuRaw : '🧭 Personal BSC';
  const shareTitle = t('moreGroupShare') || '공유 · 백업';
  const lookTitle = t('moreGroupLook') || '화면 · 감각';
  const appTitle = t('moreGroupApp') || '앱 · 계정';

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
    <section className="more-page" data-testid="more-page" aria-label={t('more') || '더보기'}>
      <header className="more-page-head">
        <h1 className="more-page-title" data-testid="more-page-title">
          {t('more') || '더보기'}
        </h1>
      </header>

      <div className="app-more-list" data-testid="more-list">
        {/* 1) 기록 · 이동 — 지난 일기 · 타임시트 관리 · 긴 글 · 월간 · 연간 회고 · 버킷리스트 · Personal BSC */}
        <section className="app-more-section" data-testid="more-group-record">
          <h3 className="app-more-group-title">{recordTitle}</h3>
          <div className="app-more-group" role="group" aria-label={recordTitle}>
            <button type="button" className="app-more-item" data-testid="more-past" onClick={() => goPast()}>
              <span className="app-more-label">{t('morePast') || '📖 지난 일기'}</span>
              <span className="app-more-chev" aria-hidden="true">
                ›
              </span>
            </button>
            <button
              type="button"
              className="app-more-item"
              data-testid="more-timesheet-manage"
              onClick={() => goTimesheetManage()}
            >
              <span className="app-more-label">{t('timesheetManageMenu') || '⏱️ 타임시트 관리'}</span>
              <span className="app-more-chev" aria-hidden="true">
                ›
              </span>
            </button>
            <button type="button" className="app-more-item" data-testid="more-blog" onClick={() => goBlogList()}>
              <span className="app-more-label">{t('moreBlog') || '✍️ 긴 글 (여백의 기록)'}</span>
              <span className="app-more-chev" aria-hidden="true">
                ›
              </span>
            </button>
            <button
              type="button"
              className="app-more-item"
              data-testid="more-annual"
              onClick={() => setAnnualOpen(true)}
            >
              <span className="app-more-label">{t('moreAnnual') || '📊 월간 · 연간 회고'}</span>
              <span className="app-more-chev" aria-hidden="true">
                ›
              </span>
            </button>
            <button type="button" className="app-more-item" data-testid="more-bucket" onClick={() => goBucket()}>
              <span className="app-more-label">{t('bucketMenu') || '🪣 버킷리스트'}</span>
              <span className="app-more-chev" aria-hidden="true">
                ›
              </span>
            </button>
            <a
              className="app-more-item"
              data-testid="more-bsc"
              href="bsc.html"
              onClick={(event) => {
                event.preventDefault();
                goBsc();
              }}
            >
              <span className="app-more-label">{bscMenuLabel}</span>
              <span className="app-more-chev" aria-hidden="true">
                ›
              </span>
            </a>
          </div>
        </section>

        {/* 2) 공유 · 백업 — 공유를 제공하는 화면에서 왔을 때만 공유하기 · 내보내기는 항상 */}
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

        {/* 3) 화면 · 감각 — 글씨체 · 글자 크기 · 테마 · 효과음 · 카드 넘김 소리 · 테두리 라이트링 · UI 언어 */}
        <section className="app-more-section" data-testid="more-group-look">
          <h3 className="app-more-group-title">{lookTitle}</h3>
          <div className="app-more-group" role="group" aria-label={lookTitle}>
            {/* Step 4 슬롯 — 글씨체 고르기 · 글자 크기 (FontSelect · PickleFontSize) */}
            <div className="app-more-step4" data-testid="more-step4-slot">
              {step4Slot}
            </div>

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
            <button type="button" className="app-more-item" data-testid="more-pwa-install" onClick={() => openPwaInstall()}>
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

            {/* 👤 계정 — 실수로 로그아웃이 눌리지 않도록 페이지 맨 아래 */}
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
              <button type="button" className="app-more-item" data-testid="more-login" onClick={() => openAuth()}>
                <span className="app-more-label">{t('moreLogin') || '👤 로그인'}</span>
                <span className="app-more-chev" aria-hidden="true">
                  ›
                </span>
              </button>
            )}
          </div>
        </section>
      </div>

      {/* 📊 월간 · 연간 회고 시트 — 더보기 페이지에서 연다 (시트 자체는 AppLayout 공통 슬롯이 아니라 여기 1곳) */}
      <AnnualReviewSheet open={annualOpen} onClose={() => setAnnualOpen(false)} />
    </section>
  );
}
