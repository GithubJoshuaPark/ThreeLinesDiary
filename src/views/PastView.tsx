import { useEffect, useRef, useState } from 'react';
import CalendarSheet from '../components/diary/CalendarSheet';
import MissionModal from '../components/common/MissionModal';
import MonthlyReviewSheet from '../components/diary/MonthlyReviewSheet';
import MoreDotsIcon from '../components/common/MoreDotsIcon';
import { useApp } from '../context/AppContext';
import { useDiaryContext } from '../context/DiaryContext';
import { diaryTextOf, formatPastDate, readItem, storageKey } from '../lib/diaryStorage';
import { playMissionSavedTone } from '../lib/typingPulse';
import type { DiaryLineIndex } from '../types/diary';

const LINE_INDEXES: readonly DiaryLineIndex[] = [1, 2, 3];
const SIM_TOP_K = 2;
const SIM_MIN_SCORE = 0.15;

function shortDateKey(dk: string): string {
  return dk && dk.length === 10 ? dk.slice(2).replace(/-/g, '.') : String(dk || '');
}

/**
 * 📖 지난 일기 전용 페이지 — `?view=past` / `/past` (PR #16)
 *
 *  일기 화면 하단에 인라인으로 펼치던 지난 일기 목록·검색·달력 토글을 별도 라우트 페이지로 옮겼다.
 *  `DiaryContext`(지난 일기 목록 · 검색 · 유사도 · 달력 표시)와 `AppContext`(라우팅 · 더보기 · 토스트)를
 *  직접 구독한다.
 *
 *  · 헤더: ← 일기(`goDiary()`) · 제목 `지난 일기` · `📅 달력`(CalendarSheet) · `···` 더보기(`openMore()`)
 *  · 검색어 입력 시 실시간 필터링(`pastVisibleItems`) · 20건씩 점진 로딩(센티넬 + 더 보기)
 *  · 지난 일기 카드 탭 → `selectPastDate(item.id)` 후 `goDiary()` 로 그 날짜 일기 화면으로 바로 이동
 *  · 빈 상태(일기 없음 / 검색 결과 없음) 안내
 */
export default function PastView() {
  const { t, lang, showToast, openMore, isMoreOpen, goDiary, typingFxEnabled } = useApp();
  const diary = useDiaryContext();
  const {
    today,
    activeDateKey,
    selectPastDate,
    flush,
    dayMarks,
    revision,
    entryCount,
    searchQuery,
    setSearchQuery,
    pastVisibleItems,
    pastFilteredItems,
    pastShown,
    pastHasMore,
    loadMorePast,
    similarToday,
    findSimilar,
    mission: diaryMission,
    saveMission: saveDiaryMission,
  } = diary;

  const [calendarOpen, setCalendarOpen] = useState(false);
  const [missionOpen, setMissionOpen] = useState(false);
  /** 달력 하단 `✨ 이 달 회고 카드` 로 연 달 (null 이면 닫힘) */
  const [monthlyReview, setMonthlyReview] = useState<{ y: number; m: number } | null>(null);

  const pastListRef = useRef<HTMLOListElement | null>(null);
  const sentinelRef = useRef<HTMLLIElement | null>(null);

  const trimmedQuery = searchQuery.trim();

  // 센티넬 — 목록 하단이 보이면 20건 더 붙인다(페이지 스크롤 기준)
  useEffect(() => {
    if (!pastHasMore) return undefined;
    const sentinel = sentinelRef.current;
    if (!sentinel || typeof IntersectionObserver === 'undefined') return undefined;
    const obs = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            loadMorePast();
            break;
          }
        }
      },
      { root: null, rootMargin: '0px 0px 200px 0px', threshold: 0.01 },
    );
    obs.observe(sentinel);
    return () => obs.disconnect();
  }, [pastHasMore, pastShown, loadMorePast]);

  /** 지난 일기 카드/칩 탭 — 그 날짜를 활성 날짜로 고르고 일기 화면으로 바로 이동 */
  const openDiaryDate = (dk: string) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dk || '')) return;
    flush();
    selectPastDate(dk);
    showToast(
      t('pastOpenedToast', { date: formatPastDate(dk, lang) }) || formatPastDate(dk, lang) + ' 일기를 열었어요',
      { type: 'info' },
    );
    goDiary();
  };

  const similarChipsFor = (dk: string) => {
    const sims = findSimilar(dk, { topK: SIM_TOP_K, minScore: SIM_MIN_SCORE });
    return sims.filter((s) => s.id !== dk && s.id < today && !!diaryTextOf(s.id)).slice(0, SIM_TOP_K);
  };

  const renderSimChip = (dk: string) => {
    const text = [readItem(storageKey(dk, 1)), readItem(storageKey(dk, 2)), readItem(storageKey(dk, 3))]
      .filter((v) => v && v.trim())
      .join(' ')
      .replace(/\s+/g, ' ')
      .trim();
    const snippet = text.length > 12 ? text.slice(0, 12) + '…' : text;
    return (
      <button
        key={dk}
        type="button"
        className="sim-chip"
        data-date={dk}
        aria-label={`${t('pastSimilarOpen') || '닮은 일기 열기'}: ${formatPastDate(dk, lang)}`}
        onClick={(event) => {
          event.preventDefault();
          event.stopPropagation();
          openDiaryDate(dk);
        }}
      >
        🔗 {shortDateKey(dk)} · {snippet}
      </button>
    );
  };

  const onSaveMission = (v: string) => {
    const clean = String(v || '').replace(/\s+/g, ' ').trim();
    saveDiaryMission(clean);
    setMissionOpen(false);
    if (typingFxEnabled) playMissionSavedTone();
    const savedMsg = t('missionSavedToast');
    showToast(savedMsg && savedMsg !== 'missionSavedToast' ? savedMsg : '🧭 사명 선언문을 새겼어요', { type: 'success' });
  };

  const visibleSimilar = similarToday.filter((s) => s.id < today);
  const pastEmpty = pastVisibleItems.length === 0;

  return (
    <>
      <header className="head past-head">
        <div className="head-left">
          <button
            type="button"
            className="past-back-btn prj-btn"
            id="pastBackBtn"
            data-testid="past-back"
            aria-label={t('pastPageBack') || '일기'}
            onClick={() => goDiary()}
          >
            <span aria-hidden="true">←</span>
            <span>{t('pastPageBack') || '일기'}</span>
          </button>
          <h1 className="past-title">{t('pastDiary') || '지난 일기'}</h1>
        </div>
        <div className="past-head-actions">
          <button
            type="button"
            className="past-cal-btn prj-btn"
            id="calOpenBtn"
            data-testid="cal-open"
            aria-label={t('calendarTitle') || '월간 달력'}
            onClick={() => {
              flush();
              setCalendarOpen(true);
            }}
          >
            {t('pastCalendarBtn') || '📅 달력'}
          </button>
          <button
            type="button"
            className="btn-theme more-menu-btn prj-btn"
            id="moreMenuBtn"
            aria-label={t('more') || '더보기'}
            title={t('more') || '더보기'}
            aria-haspopup="dialog"
            aria-expanded={isMoreOpen}
            data-testid="more-btn"
            onClick={openMore}
          >
            <MoreDotsIcon />
          </button>
        </div>
      </header>

      <div className="past-page">
        <div className="past-search" id="pastSearchWrap">
          <span className="past-search-ico" aria-hidden="true">
            🔍
          </span>
          <input
            className="past-search-input"
            id="pastSearchInput"
            type="search"
            inputMode="search"
            placeholder={t('pastSearchPh') || '키워드·날짜 검색'}
            aria-label={t('pastSearchAria') || '지난 일기 검색'}
            autoComplete="off"
            autoCorrect="off"
            autoCapitalize="off"
            spellCheck={false}
            enterKeyHint="search"
            data-testid="past-search"
            value={searchQuery}
            onChange={(event) => setSearchQuery(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault();
                event.currentTarget.blur();
              } else if (event.key === 'Escape' && searchQuery) {
                event.preventDefault();
                setSearchQuery('');
              }
            }}
          />
          {searchQuery ? (
            <button
              className="past-search-clear"
              id="pastSearchClear"
              type="button"
              aria-label={t('pastSearchClear') || '검색어 지우기'}
              onClick={() => setSearchQuery('')}
            >
              ×
            </button>
          ) : null}
        </div>

        {!trimmedQuery && visibleSimilar.length ? (
          <div className="past-sim-today" id="pastSimToday" data-testid="sim-today">
            <span className="past-sim-today-label">{t('pastSimilarToday') || '오늘과 닮은 지난 기록'}</span>
            <span className="past-sim-chips">{visibleSimilar.map((s) => renderSimChip(s.id))}</span>
          </div>
        ) : null}

        <ol className="past-list" id="pastList" ref={pastListRef} data-testid="past-list">
          {pastEmpty ? (
            <li className="past-empty">
              {trimmedQuery
                ? t('pastNoResult') || '검색 결과가 없어요.'
                : t('pastEmpty') || '아직 지난 일기가 없어요.'}
            </li>
          ) : (
            pastVisibleItems.map((item) => {
              const sims = similarChipsFor(item.date);
              return (
                <li className="past-item" key={item.date} data-date={item.date}>
                  <button
                    type="button"
                    className="past-card"
                    data-testid="past-card"
                    data-date={item.date}
                    aria-label={`${formatPastDate(item.date, lang)} · ${t('pastOpenAria') || '일기 열기'}`}
                    onClick={() => openDiaryDate(item.date)}
                  >
                    <span className="past-date">{formatPastDate(item.date, lang)}</span>
                    {LINE_INDEXES.map((n) =>
                      item.lines[n] && String(item.lines[n]).trim() ? (
                        <span className="past-line" key={n}>
                          {item.lines[n]}
                        </span>
                      ) : null,
                    )}
                  </button>
                  {sims.length ? <div className="past-sim-row">{sims.map((s) => renderSimChip(s.id))}</div> : null}
                </li>
              );
            })
          )}
          {pastHasMore ? <li className="past-sentinel" id="pastSentinel" aria-hidden="true" ref={sentinelRef} /> : null}
        </ol>

        {pastHasMore ? (
          <button className="past-more prj-btn" id="pastMoreBtn" type="button" data-testid="past-more" onClick={loadMorePast}>
            {t('pastMore') || '더 보기'}
          </button>
        ) : null}

        {pastShown > 0 || trimmedQuery ? (
          <p className="past-count" aria-live="polite" data-testid="past-count">
            {t('pastCount', { shown: pastShown, filtered: pastFilteredItems.length, total: entryCount }) ||
              `지난 일기 ${pastShown}/${pastFilteredItems.length}건 · 저장된 일기 ${entryCount}일`}
          </p>
        ) : null}

        <p className="privacy-footer">{t('privacyFooter') || '*사용자 기기에만 보관되어요'}</p>
      </div>

      {/* ── 시트 ─────────────────────────────────────────────────────── */}
      <CalendarSheet
        open={calendarOpen}
        onClose={() => {
          setCalendarOpen(false);
          setMonthlyReview(null);
        }}
        today={today}
        activeDateKey={activeDateKey}
        dayMarks={dayMarks}
        revision={revision}
        mission={diaryMission}
        escapeSuspended={!!monthlyReview}
        onPickDate={(dk) => {
          setCalendarOpen(false);
          setMonthlyReview(null);
          openDiaryDate(dk);
        }}
        onOpenMission={() => {
          setCalendarOpen(false);
          setMonthlyReview(null);
          setMissionOpen(true);
        }}
        onOpenMonthlyReview={(year, month) => setMonthlyReview({ y: year, m: month })}
      />

      <MonthlyReviewSheet
        open={!!monthlyReview}
        year={monthlyReview?.y ?? 0}
        month={monthlyReview?.m ?? 0}
        onClose={() => setMonthlyReview(null)}
      />

      <MissionModal
        open={missionOpen}
        mission={diaryMission}
        onClose={() => setMissionOpen(false)}
        onSave={onSaveMission}
      />
    </>
  );
}
