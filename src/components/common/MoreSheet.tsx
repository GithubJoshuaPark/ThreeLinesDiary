import { useEffect, useState, type ReactNode } from 'react';
import { LANG_LABEL, UI_LANGS, useApp } from '../../context/AppContext';
import { useAuthContext } from '../../context/AuthContext';
import { useDiaryContext } from '../../context/DiaryContext';
import { CLEAR_CACHE_TOAST, clearScreenCache } from '../../lib/clearCache';
import { cycleFlipSound, getFlipSound, playPageFlipSound, preloadBookFlipAudio, type FlipSoundKind } from '../../lib/typingPulse';

/**
 * MoreSheet — 공통 더보기 시트 1벌 (Step 3)
 *
 * 기존 index.html · blog.html · write.html 에 똑같이 복제돼 있던 `···` 더보기 시트를
 * AppLayout 1곳에서 하나로 통합했다. 세 뷰가 같은 시트를 쓰고, 항목별로:
 *   1) `📤 공유하기`     — 현재 화면이 제공할 때만(moreShare) — 일기 공유 카드 · 공개 글 공유 카드
 *   2) (Step 4 슬롯)     — 글씨체 · 글자 크기 자리는 `step4Slot` prop 으로 준비만 해 둔다 (지금은 비어 있음)
 *   3) `☀️ / 🌙 테마 전환` — 라이트 ↔ 다크 (tld_theme 공유)
 *   3b) `✨ 효과음 · 리액션` — 입력 시 반딧불이·아바타·계이름 + 책장 넘김 소리 on/off (PR #17 · PR #25 · tld_typing_fx_v1)
 *   3b-2) `🃏 카드 넘김 소리` — 효과음 · 리액션이 켜져 있을 때만 바로 아래에 보이는 1줄 순환 행 (PR #31 · tld_flip_sound_v1).
 *         탭할 때마다 기본 → 책 → 빗자루 → 기본 순환 + 저장 + 그 자리에서 바로 미리 듣기 + info 토스트
 *   3c) `📲 앱 설치 안내` — 홈 화면에 바로가기 아이콘 추가 안내 시트 열기 (PR #19 · more-pwa-install)
 *   4) `🌐 UI 언어`       — 한국어 → English → 日本語 순환 (ko → en → ja)
 *   5) `🧹 로컬캐시 초기화` — flush → CacheStorage · SW 만 비움 (일기 · 설정 · 글 · IndexedDB 보존)
 *   6) `👤 계정`          — 로그아웃이면 '로그인'(AuthModal 열기), 로그인이면 이메일 + '로그아웃'
 *
 *  마크업은 뷰별 스코프 CSS 와 부딪히지 않도록 자체 `app-more-*` 클래스로 그리고 스타일은 src/styles/app.css 가 맡는다.
 */

export interface MoreSheetProps {
  /** Step 4 글씨체 고르기 · 글자 크기 UI (`가 글씨체 고르기` 행 + `🔠 글자 크기` 토글 행) */
  step4Slot?: ReactNode;
  /** 📊 월간 비교 · 연간 회고 시트 열기 — diary 뷰에서만 전달된다 */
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
    openExport,
    goBlogList,
    openPwaInstall,
    typingFxEnabled,
    toggleTypingFx,
  } = useApp();
  const auth = useAuthContext();
  const diary = useDiaryContext();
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

  // PR #32 — 더보기 시트를 여는 순간 실제 책 넘김 파일(약 12KB)을 미리 받아 디코드해 두어 '책 넘김' 미리듣기가 0ms 로 재생되게 한다
  useEffect(() => {
    if (!isMoreOpen || !typingFxEnabled) return;
    preloadBookFlipAudio();
  }, [isMoreOpen, typingFxEnabled]);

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
    showToast(CLEAR_CACHE_TOAST, { type: 'info' });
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
      if (res && res.ok) showToast('로그아웃했어요', { type: 'info' });
      else showToast('로그아웃하지 못했어요', { type: 'error' });
    });
  };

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
            닫기
          </button>
        </div>

        <div className="app-more-list" data-step4-slot-anchor="after-share">
          {moreShare ? (
            <button type="button" className="app-more-item" data-testid="more-share" onClick={onShare}>
              <span className="app-more-main">
                <span className="app-more-label">{t('moreShare') || '📤 공유하기'}</span>
                <span className="app-more-desc">{t('moreShareDesc') || '카드 이미지와 링크를 친구에게 보내요'}</span>
              </span>
              <span className="app-more-chev" aria-hidden="true">
                ›
              </span>
            </button>
          ) : null}

          {/* PR #16 이동 메뉴 — 일기 화면 하단 링크 3개(지난 일기 · 내보내기 · 긴 글)를 더보기로 통합 */}
          {view !== 'past' ? (
            <button type="button" className="app-more-item" data-testid="more-past" onClick={onPast}>
              <span className="app-more-main">
                <span className="app-more-label">{t('morePast') || '📖 지난 일기'}</span>
                <span className="app-more-desc">{t('morePastDesc') || '날짜별로 지난 세 줄을 찾아보고 검색해요'}</span>
              </span>
              <span className="app-more-chev" aria-hidden="true">
                ›
              </span>
            </button>
          ) : null}

          <button type="button" className="app-more-item" data-testid="more-export" onClick={onExport}>
            <span className="app-more-main">
              <span className="app-more-label">{t('moreExport') || '📦 내보내기'}</span>
              <span className="app-more-desc">{t('moreExportDesc') || '텍스트·JSON 백업 · 내일 캘린더에 넣기'}</span>
            </span>
            <span className="app-more-chev" aria-hidden="true">
              ›
            </span>
          </button>

          {view !== 'blog' && view !== 'write' ? (
            <button type="button" className="app-more-item" data-testid="more-blog" onClick={onBlog}>
              <span className="app-more-main">
                <span className="app-more-label">{t('moreBlog') || '✍️ 긴 글'}</span>
                <span className="app-more-desc">{t('moreBlogDesc') || '여백의 기록 — 긴 글을 읽고 써요'}</span>
              </span>
              <span className="app-more-chev" aria-hidden="true">
                ›
              </span>
            </button>
          ) : null}

          {/* PR #19 — 📲 앱 설치 안내(홈 화면에 바로가기 아이콘 추가) — iOS·Android 주요 브라우저별 안내 시트 */}
          <button type="button" className="app-more-item" data-testid="more-pwa-install" onClick={onPwaInstall}>
            <span className="app-more-main">
              <span className="app-more-label">{t('morePwaInstall') || '📲 앱 설치 안내'}</span>
              <span className="app-more-desc">{t('morePwaInstallDesc') || '홈 화면에 바로가기 아이콘 추가'}</span>
            </span>
            <span className="app-more-chev" aria-hidden="true">
              ›
            </span>
          </button>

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
            aria-label="화이트/다크 테마 전환"
            onClick={() => toggleTheme()}
          >
            <span className="app-more-main">
              <span className="app-more-label">{t('moreTheme') || '☀️ / 🌙 테마 전환'}</span>
              <span className="app-more-desc">{t('moreThemeDesc') || '화이트 ↔ 다크 모드'}</span>
            </span>
            <span className="app-more-state" data-testid="more-theme-state">
              {isDark ? '🌙 다크' : '☀️ 라이트'}
            </span>
          </button>

          {/* PR #17 · PR #25 — ✨ 효과음 · 리액션(입력 반딧불이·아바타·계이름 + 책장 넘김 소리) on/off 토글 */}
          <button
            type="button"
            className="app-more-item"
            data-testid="more-typing-fx"
            aria-pressed={typingFxEnabled}
            aria-label={t('moreTypingFx') || '✨ 효과음 · 리액션'}
            onClick={() => toggleTypingFx()}
          >
            <span className="app-more-main">
              <span className="app-more-label">{t('moreTypingFx') || '✨ 효과음 · 리액션'}</span>
              <span className="app-more-desc">
                {t('moreTypingFxDesc') || '입력 반딧불이·아바타·책장 넘김 소리'}
              </span>
            </span>
            <span className="app-more-state" data-testid="more-typing-fx-state">
              {typingFxEnabled ? t('typingFxOn') || '켜짐' : t('typingFxOff') || '꺼짐'}
            </span>
          </button>

          {/* PR #31 — 🃏 카드 넘김 소리 (효과음 · 리액션이 켜져 있을 때만 바로 아래에 표시 · 꺼지면 숨김) */}
          {typingFxEnabled ? (
            <button
              type="button"
              className="app-more-item app-more-flip-sound"
              data-testid="flip-sound-cycle"
              data-kind={flipKind}
              data-step={flipKindIndex}
              aria-label={`${t('flipSoundTitle') || '카드 넘김 소리'} — ${t('flipSoundDesc') || '탭해 변경 · 바로 미리 듣기'}`}
              title={t('flipSoundDesc') || '탭해 변경 · 바로 미리 듣기'}
              onClick={onCycleFlipSound}
            >
              <span className="app-more-main">
                <span className="app-more-label">
                  <span aria-hidden="true">🃏</span> {t('flipSoundTitle') || '카드 넘김 소리'}
                </span>
                <span className="app-more-desc">{t('flipSoundDesc') || '탭해 변경 · 바로 미리 듣기'}</span>
              </span>
              <span className="app-more-state app-more-flip-state" data-testid="flip-sound-state">
                <span className="app-more-flip-name" data-testid="flip-sound-name">
                  {flipLabelOf(flipKind)}
                </span>
                <span className="app-more-flip-step" aria-hidden="true">
                  {flipKindIndex}/3
                </span>
              </span>
            </button>
          ) : null}

          <button
            type="button"
            className="app-more-item"
            data-testid="more-lang"
            aria-label="UI 언어 순환 (한국어 · English · 日本語)"
            onClick={() => cycleLang()}
          >
            <span className="app-more-main">
              <span className="app-more-label">🌐 UI 언어</span>
              <span className="app-more-desc">한국어 → English → 日本語</span>
            </span>
            <span className="app-more-state" data-testid="more-lang-state" data-lang={lang}>
              {LANG_LABEL[lang]} · {langIndex}/3
            </span>
          </button>

          {/* 📊 월간 비교 · 연간 회고 — diary 뷰에서 6번째 항목 (공유 · 글씨체 · 글자 크기 · 테마 · UI 언어 다음) */}
          {onOpenAnnualReview ? (
            <button type="button" className="app-more-item" data-testid="more-annual" onClick={onAnnual}>
              <span className="app-more-main">
                <span className="app-more-label">{t('moreAnnual') || '📊 월간 비교 · 연간 회고'}</span>
                <span className="app-more-desc">
                  {t('moreAnnualDesc') || '이번 달 vs 지난 달 · 12개월 그래프 · 연간 카드'}
                </span>
              </span>
              <span className="app-more-chev" aria-hidden="true">
                ›
              </span>
            </button>
          ) : null}

          <button type="button" className="app-more-item" data-testid="more-clear-cache" onClick={onClearCache}>
            <span className="app-more-main">
              <span className="app-more-label">{t('moreClearCache') || '🧹 로컬캐시 초기화'}</span>
              <span className="app-more-desc">{t('moreClearCacheDesc') || '일기·설정은 남기고 화면 캐시만 새로고침'}</span>
            </span>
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
                로그아웃
              </button>
            </div>
          ) : (
            <button type="button" className="app-more-item" data-testid="more-login" onClick={onLogin}>
              <span className="app-more-main">
                <span className="app-more-label">👤 로그인</span>
                <span className="app-more-desc">Google · 이메일</span>
              </span>
              <span className="app-more-chev" aria-hidden="true">
                ›
              </span>
            </button>
          )}
        </div>
      </section>
    </div>
  );
}
