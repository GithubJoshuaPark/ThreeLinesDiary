import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import CalendarSheet from '../components/diary/CalendarSheet';
import ExportSheet from '../components/diary/ExportSheet';
import FaceSheet, { DEFAULT_FACE, FACE_KEY, compressFaceImage } from '../components/diary/FaceSheet';
import MissionSheet from '../components/diary/MissionSheet';
import MonthlyReviewSheet from '../components/diary/MonthlyReviewSheet';
import EmojiPopup from '../components/common/EmojiPopup';
import { useApp } from '../context/AppContext';
import { useDiaryContext } from '../context/DiaryContext';
import { useFontContext } from '../context/FontContext';
import ShareCard from '../lib/shareCard';
import {
  addDaysKey,
  dateFromKey,
  diaryTextOf,
  formatPastDate,
  getRank,
  getStatus,
  labelOfDate,
  nextStatus,
  readItem,
  removeItem,
  setRank as setRankStorage,
  setStatus as setStatusStorage,
  storageKey,
  writeItem,
  STATUS_GLYPH,
  STATUS_LABEL,
} from '../lib/diaryStorage';
import type { DiaryLineIndex, DiaryStatus } from '../types/diary';

const LINE_INDEXES: readonly DiaryLineIndex[] = [1, 2, 3];
const SIM_TOP_K = 2;
const SIM_MIN_SCORE = 0.15;

function shortDateKey(dk: string): string {
  return dk && dk.length === 10 ? dk.slice(2).replace(/-/g, '.') : String(dk || '');
}

/**
 * 📔 일기 뷰 — 세 줄 일기 본체 (Step 3 · 라이브 index.html 마크업/동작 이관)
 *
 *  · 오늘의 세 줄 입력(300ms 디바운스 자동 저장 · 줄 위 작은 회색 타이틀 .line-title(PR #15) · 3줄 상한 없는 동적 세로 확장 autoGrow(PR #14) · ✨ 이모지 꾸미기)
 *  · 3번째 줄 우선순위 등급 A→B→C 순환(#rankBtn) · 실행 기호 ○→✓→●→→→× 순환(#statusCycleBtn)
 *  · 어제의 우선순위 단일 배너(#priorityChip) — 탭 순환 ○→✓→●→→→×→○ · 상태별 토스트(success/info/error) · → 이월 시 오늘 3번째 줄로
 *  · 상태별 토스트 타입 매핑(PR #13): 등급 A=success · B=info · C=warning / 배너 done=success · doing·carry·open=info · cancel=error
 *  · 달력/월별 통계/연속 기록(CalendarSheet) · 가치관(사명)(MissionSheet) · 얼굴 바꾸기(FaceSheet)
 *  · 내보내기(copy/txt/json/내일 캘린더 .ics · Google 캘린더)(ExportSheet)
 *  · 지난 일기 — 20건씩 점진 로딩(센티넬 + 더 보기) · 키워드/날짜 검색 · 오늘/지난 기록 닮은 칩
 *  · 공유 카드 — 1080×1350 PNG (src/lib/shareCard.js ← assets/share-card.js 이관, MoreSheet 📤 공유하기)
 */
export default function DiaryView() {
  const {
    t,
    showToast,
    openMore,
    isMoreOpen,
    setMoreShare,
    goBlogList,
  } = useApp();
  const diary = useDiaryContext();
  const font = useFontContext();
  const {
    today,
    activeDateKey,
    setActiveDate,
    lines,
    setLine,
    flush,
    rank,
    cycleRank,
    status,
    cycleStatus,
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
  } = diary;

  const [faceSrc, setFaceSrc] = useState<string>(() => readItem(FACE_KEY) || DEFAULT_FACE);
  const [calendarOpen, setCalendarOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [faceOpen, setFaceOpen] = useState(false);
  const [missionOpen, setMissionOpen] = useState(false);
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [pastOpen, setPastOpen] = useState(false);
  /** 달력 하단 `✨ 이 달 회고 카드` 로 연 달 (null 이면 닫힘) */
  const [monthlyReview, setMonthlyReview] = useState<{ y: number; m: number } | null>(null);

  const lineRefs = useRef<Array<HTMLTextAreaElement | null>>([null, null, null]);
  const lastFocusedLineRef = useRef<HTMLTextAreaElement | null>(null);
  const pastListRef = useRef<HTMLOListElement | null>(null);
  const sentinelRef = useRef<HTMLDivElement | null>(null);

  const isToday = activeDateKey === today;
  const dateLabel = labelOfDate(dateFromKey(activeDateKey));
  const trimmedQuery = searchQuery.trim();

  /* ── autoGrow: 입력 줄 동적 세로 확장 (PR #14) — 3줄 상한·내부 스크롤 없이 내용만큼 늘어난다 ── */
  const autoGrow = useCallback((el: HTMLTextAreaElement | null) => {
    if (!el) return;
    el.style.height = 'auto';
    // box-sizing: border-box + border-bottom 1px 이라 scrollHeight(내용+패딩)에 테두리 두께를 더해
    // scrollHeight === clientHeight 가 되게 한다(내부 스크롤 0).
    const cs = window.getComputedStyle(el);
    const border = (parseFloat(cs.borderTopWidth) || 0) + (parseFloat(cs.borderBottomWidth) || 0);
    el.style.height = el.scrollHeight + border + 'px';
    el.style.overflowY = 'hidden';
  }, []);

  useEffect(() => {
    lineRefs.current.forEach((el) => autoGrow(el));
    // 글씨체·글자 크기가 바뀌면 줄 높이를 다시 맞춘다 (라이브 FontSelect.onChange · PickleFontSize.onChange)
  }, [lines, activeDateKey, autoGrow, font.fontRevision, font.step]);

  /* ── 웹폰트 로드 후 높이 재계산 (PR #14) — 폰트가 늦게 로드되면 줄바꿈이 달라져 높이가 모자랄 수 있어
        document.fonts.ready · loadingdone 에서 다시 펼친다 ── */
  useEffect(() => {
    const regrow = () => lineRefs.current.forEach((el) => autoGrow(el));
    const fonts = document.fonts;
    if (!fonts) return undefined;
    fonts.ready.then(regrow).catch(() => {});
    fonts.addEventListener('loadingdone', regrow);
    return () => {
      fonts.removeEventListener('loadingdone', regrow);
    };
  }, [autoGrow, font.fontRevision]);

  /* ── 공유하기(더보기 시트 📤) — 1080×1350 일기 공유 카드 ──────────────── */
  useEffect(() => {
    setMoreShare(() => {
      void ShareCard?.open();
    });
    return () => setMoreShare(null);
  }, [setMoreShare]);

  /* ── 어제의 우선순위 칩 (오늘 날짜일 때만) ──────────────────────────── */
  const yKey = addDaysKey(today, -1);
  const yText = (readItem(storageKey(yKey, 3)) || '').trim();
  const yStatus = getStatus(yKey);
  const yRank = getRank(yKey);
  void revision;
  const showPriority = isToday && !!yText;
  const yGlyph = STATUS_GLYPH[yStatus] || '○';

  const cycleYesterdayStatus = () => {
    if (!showPriority) return;
    const next: DiaryStatus = nextStatus(yStatus);
    setStatusStorage(yKey, next);
    if (next === 'carry') {
      // → 이월: 어제 우선순위 텍스트와 등급을 오늘 3번째 줄로 (덮어쓰지 않고 줄바꿈으로 덧붙임)
      const curToday = readItem(storageKey(today, 3)) || '';
      const existing = curToday.trim();
      let newVal = curToday;
      if (!existing) newVal = yText;
      else if (existing.indexOf(yText) === -1) newVal = existing.replace(/\s+$/, '') + '\n' + yText;
      const todayRankRaw = readItem('j|' + today + '|rank');
      if (!existing || !todayRankRaw) setRankStorage(today, yRank);
      if (newVal !== curToday) writeItem(storageKey(today, 3), newVal);
    }
    // 단일 배너 — 모든 5개 상태 전환마다 명확한 하단 토스트 (한/En/日 i18n)
    if (next === 'done') showToast(t('priorityToastDone') || '어제 우선순위 · ✓ 완료로 표시했어요', { type: 'success' });
    else if (next === 'doing') showToast(t('priorityToastDoing') || '어제 우선순위 · ● 진행중으로 바꿨어요', { type: 'info' });
    else if (next === 'carry') showToast(t('priorityToastCarry') || '어제 우선순위 · → 오늘로 이월했어요', { type: 'info' });
    else if (next === 'cancel') showToast(t('priorityToastCancel') || '어제 우선순위 · × 취소로 표시했어요', { type: 'error' });
    else showToast(t('priorityToastReset') || '어제 우선순위 · ○ 기본으로 되돌렸어요', { type: 'info' });
    diary.reload();
  };

  /* ── 지난 일기 ─────────────────────────────────────────────────────── */
  const togglePast = () => {
    if (pastOpen) {
      setPastOpen(false);
      setSearchQuery('');
    } else {
      flush();
      setPastOpen(true);
    }
  };

  // 센티넬 — 지난 일기 목록 하단이 보이면 20건 더 붙인다(IntersectionObserver · root=pastList)
  useEffect(() => {
    if (!pastOpen || !pastHasMore) return undefined;
    const sentinel = sentinelRef.current;
    const root = pastListRef.current;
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
      { root, rootMargin: '0px 0px 120px 0px', threshold: 0.01 },
    );
    obs.observe(sentinel);
    return () => obs.disconnect();
  }, [pastOpen, pastHasMore, pastShown, loadMorePast]);

  const openDiaryDate = (dk: string) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dk || '')) return;
    setActiveDate(dk);
    if (pastOpen) {
      setPastOpen(false);
      setSearchQuery('');
    }
    try {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch {
      window.scrollTo(0, 0);
    }
    showToast(formatPastDate(dk) + ' 일기를 열었어요', { type: 'info' });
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
        aria-label={`${t('pastSimilarOpen') || '닮은 일기 열기'}: ${formatPastDate(dk)}`}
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

  /* ── 이모지 꾸미기 대상 (마지막 포커스 줄 · 없으면 1번 줄) ─────────────── */
  const getEmojiTarget = () => lastFocusedLineRef.current || lineRefs.current[0];

  /* ── 얼굴 ─────────────────────────────────────────────────────────── */
  const onFaceFile = (file: File) => {
    compressFaceImage(file)
      .then((dataUrl) => {
        writeItem(FACE_KEY, dataUrl);
        setFaceSrc(dataUrl);
        setFaceOpen(false);
      })
      .catch(() => showToast('사진을 읽지 못했어요', { type: 'warning' }));
  };
  const onFaceReset = () => {
    removeItem(FACE_KEY);
    setFaceSrc(DEFAULT_FACE);
    setFaceOpen(false);
  };

  /* ── 가치관(사명) ──────────────────────────────────────────────────── */
  const onSaveMission = (v: string) => {
    const clean = String(v || '').replace(/\s+/g, ' ').trim();
    if (clean) writeItem('tld_mission_v1', clean);
    else removeItem('tld_mission_v1');
    diary.saveMission(clean);
    setMissionOpen(false);
  };
  const onDeleteMission = () => {
    removeItem('tld_mission_v1');
    diary.saveMission('');
    setMissionOpen(false);
  };

  const visibleSimilar = useMemo(
    () => similarToday.filter((s) => s.id < today),
    [similarToday, today],
  );

  const openCalendar = () => {
    flush();
    setCalendarOpen(true);
  };

  const statusClasses = [
    yStatus === 'done' ? 'is-done' : '',
    yStatus === 'doing' ? 'is-doing' : '',
    yStatus === 'carry' ? 'is-carry' : '',
    yStatus === 'cancel' ? 'is-cancel' : '',
  ]
    .filter(Boolean)
    .join(' ');

  const pastEmpty = pastOpen && pastVisibleItems.length === 0;

  /* ── 줄 입력 필드 (PR #15) — 각 줄 위에 작은 회색 타이틀(.line-title)을 상시 표시하고,
        <textarea> 의 placeholder 는 제거해 빈 칸에서 타이틀과 중복되지 않게 한다(aria-label 유지 ·
        라벨 클릭 시 htmlFor → 해당 textarea 포커스). 3번째 줄은 .line3-wrap 이 textarea 와 #rankBtn 만
        감싸 타이틀이 등급 버튼과 겹치지 않는다. ── */
  const renderLine = (n: DiaryLineIndex, extra?: ReactNode) => {
    const title = t(`phLine${n}`) || ['오늘 마음에 남은 것', '감사한 것 하나', '내일의 우선순위 하나'][n - 1];
    const textarea = (
      <textarea
        key={n}
        id={`diaryLine${n}`}
        ref={(el) => {
          lineRefs.current[n - 1] = el;
        }}
        className="line"
        data-line={n}
        data-testid={`diary-line-${n}`}
        rows={1}
        value={lines[n - 1]}
        aria-label={title}
        autoComplete="off"
        autoCapitalize="off"
        spellCheck={false}
        enterKeyHint={n === 3 ? 'done' : 'next'}
        onFocus={(event) => {
          lastFocusedLineRef.current = event.currentTarget;
        }}
        onChange={(event) => {
          const el = event.currentTarget;
          setLine(n, el.value);
          autoGrow(el);
        }}
      />
    );
    return (
      <div className="line-field" key={n}>
        <label className="line-title" htmlFor={`diaryLine${n}`}>
          {title}
        </label>
        {extra ? (
          <div className="line3-wrap">
            {textarea}
            {extra}
          </div>
        ) : (
          textarea
        )}
      </div>
    );
  };

  return (
    <>
      <header className="head">
        <div className="head-left">
          <div className="face-stage" id="faceStage">
            <span className="face-backlight" aria-hidden="true" />
            <button
              className="face-btn prj-btn"
              id="faceOpenBtn"
              type="button"
              aria-label={t('faceChange') || '얼굴 바꾸기'}
              title={t('faceChange') || '얼굴 바꾸기'}
              onClick={() => setFaceOpen(true)}
            >
              <img id="headerFaceImg" src={faceSrc} alt="내 얼굴" />
            </button>
          </div>
          <div>
            <button
              type="button"
              className="date"
              id="dateLabel"
              aria-label={`${dateLabel} · 달력 열기`}
              data-testid="diary-date"
              onClick={openCalendar}
            >
              {dateLabel}
            </button>
            <h1 className="title">{t('appTitle') || '세 줄'}</h1>
            {diary.mission ? (
              <div className="mission-sub" id="missionSub" title={diary.mission}>
                🧭 {diary.mission}
              </div>
            ) : null}
          </div>
        </div>
        <div className="head-actions">
          <button
            className="btn-theme more-menu-btn prj-btn"
            id="moreMenuBtn"
            type="button"
            aria-label={t('more') || '더보기'}
            title={t('more') || '더보기'}
            aria-haspopup="dialog"
            aria-expanded={isMoreOpen}
            data-testid="more-btn"
            onClick={openMore}
          >
            <span aria-hidden="true">···</span>
          </button>
        </div>
      </header>

      <div className="today">
        {showPriority ? (
          <div className="priority-row" id="priorityRow">
            <button
              id="priorityChip"
              className={`priority-chip priority-banner ${statusClasses}`}
              type="button"
              aria-pressed={yStatus === 'done'}
              aria-label={
                t('priorityChipAria', { glyph: yGlyph }) ||
                '어제의 우선순위 상태 바꾸기 — 현재 ' + yGlyph + ' · 탭해서 바꾸기'
              }
              data-date={yKey}
              data-status={yStatus}
              data-testid="priority-chip"
              onClick={cycleYesterdayStatus}
            >
              <span className="pc-check" aria-hidden="true">
                {yGlyph}
              </span>
              <span className="pc-body">
                <span className="pc-label">{t('yesterdayPriority') || '어제의 우선순위'}</span>
                <span className="pc-text" id="priorityChipText">
                  {yText}
                </span>
              </span>
              <span className={`pc-rank is-${yRank.toLowerCase()}`} id="priorityChipRank" aria-hidden="true">
                {yRank}
              </span>
            </button>
          </div>
        ) : null}

        {!isToday ? (
          <button id="backTodayChip" className="today-chip" type="button" onClick={() => setActiveDate(today)}>
            {t('backToday') || '오늘로 ↩'}
          </button>
        ) : null}

        <section className="glass" aria-label={t('todayDiaryAria') || '오늘의 세 줄 일기'}>
          {renderLine(1)}
          {renderLine(2)}
          {renderLine(
            3,
            <button
              id="rankBtn"
              type="button"
              className={rank === 'A' ? 'is-a' : rank === 'B' ? 'is-b' : 'is-c'}
              aria-label={`우선순위 등급 ${rank} — 탭해서 바꾸기`}
              title="우선순위 등급 (A → B → C)"
              data-testid="rank-cycle"
              onClick={(event) => {
                event.stopPropagation();
                const next = cycleRank();
                if (next === 'A') showToast(t('rankToastA') || '우선순위 등급 · A (오늘 최우선)', { type: 'success' });
                else if (next === 'B') showToast(t('rankToastB') || '우선순위 등급 · B (중요한 일)', { type: 'info' });
                else showToast(t('rankToastC') || '우선순위 등급 · C (여유 있을 때)', { type: 'warning' });
              }}
            >
              {rank}
            </button>,
          )}
          <div className="emoji-deco-row">
            <button
              type="button"
              className={
                'status-cycle-btn prj-btn' +
                (status === 'done' ? ' is-done' : status === 'doing' ? ' is-doing' : status === 'carry' ? ' is-carry' : status === 'cancel' ? ' is-cancel' : '')
              }
              data-testid="status-cycle"
              aria-label={`실행 기호 ${STATUS_GLYPH[status]} ${STATUS_LABEL[status]} — 탭해서 바꾸기`}
              title="실행 기호 (○ → ✓ → ● → → → ×)"
              onClick={() => cycleStatus()}
            >
              <span className="sc-glyph" aria-hidden="true">
                {STATUS_GLYPH[status]}
              </span>
              <span className="sc-label">{STATUS_LABEL[status]}</span>
            </button>
            <button
              className="emoji-deco-btn prj-btn"
              id="emojiDecoBtn"
              type="button"
              aria-label={t('emojiDecoAria') || '이모지 꾸미기'}
              title={t('emojiDecoAria') || '이모지 꾸미기'}
              data-testid="emoji-deco-btn"
              onClick={(event) => {
                event.preventDefault();
                setEmojiOpen(true);
              }}
            >
              <span aria-hidden="true">✨</span>
            </button>
          </div>
        </section>
      </div>

      <div className="past">
        <div className="bottom-links">
          <button
            className="tap past-toggle prj-btn"
            id="pastToggle"
            type="button"
            aria-expanded={pastOpen}
            aria-controls="pastList"
            data-testid="past-toggle"
            onClick={togglePast}
          >
            {t('pastDiary') || '지난 일기'}
          </button>
          <span className="bottom-dot" aria-hidden="true">
            ·
          </span>
          <button
            className="tap past-toggle prj-btn"
            id="exportOpenBtn"
            type="button"
            data-testid="export-open"
            onClick={() => {
              flush();
              setExportOpen(true);
            }}
          >
            {t('exportBtn') || '내보내기'}
          </button>
          <span className="bottom-dot" aria-hidden="true">
            ·
          </span>
          <a
            className="tap past-toggle prj-btn"
            id="blogLinkBtn"
            href="?view=blog"
            data-testid="blog-link"
            onClick={(event) => {
              event.preventDefault();
              goBlogList();
            }}
          >
            {t('blogLink') || '긴 글'}
          </a>
        </div>
        <p className="privacy-footer">{t('privacyFooter') || '*사용자 기기에만 보관되어요'}</p>

        {pastOpen ? (
          <button
            className="tap cal-open-btn prj-btn"
            id="calOpenBtn"
            type="button"
            data-testid="cal-open"
            onClick={() => {
              setPastOpen(false);
              setSearchQuery('');
              openCalendar();
            }}
          >
            📅 달력
          </button>
        ) : null}

        {pastOpen ? (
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
        ) : null}

        {pastOpen && !trimmedQuery && visibleSimilar.length ? (
          <div className="past-sim-today" id="pastSimToday" data-testid="sim-today">
            <span className="past-sim-today-label">{t('pastSimilarToday') || '오늘과 닮은 지난 기록'}</span>
            <span className="past-sim-today-chips">{visibleSimilar.map((s) => renderSimChip(s.id))}</span>
          </div>
        ) : null}

        {pastOpen ? (
          <ol className="past-list" id="pastList" ref={pastListRef} data-testid="past-list">
            {pastEmpty ? (
              <li className="past-empty">{trimmedQuery ? t('pastNoResult') || '검색 결과가 없어요.' : '아직 지난 일기가 없어요.'}</li>
            ) : (
              pastVisibleItems.map((item) => {
                const sims = similarChipsFor(item.date);
                return (
                  <li className="past-item" key={item.date} data-date={item.date}>
                    <p className="past-date">{formatPastDate(item.date)}</p>
                    {LINE_INDEXES.map((n) =>
                      item.lines[n] && String(item.lines[n]).trim() ? (
                        <p className="past-line" key={n}>
                          {item.lines[n]}
                        </p>
                      ) : null,
                    )}
                    {sims.length ? <div className="past-sim-row">{sims.map((s) => renderSimChip(s.id))}</div> : null}
                  </li>
                );
              })
            )}
            {pastHasMore ? <div className="past-sentinel" id="pastSentinel" aria-hidden="true" ref={sentinelRef} /> : null}
          </ol>
        ) : null}

        {pastOpen && pastHasMore ? (
          <button className="past-more prj-btn" id="pastMoreBtn" type="button" data-testid="past-more" onClick={loadMorePast}>
            {t('pastMore') || '더 보기'}
          </button>
        ) : null}

        {pastOpen && (pastShown > 0 || trimmedQuery) ? (
          <p className="past-count" aria-live="polite" data-testid="past-count">
            지난 일기 {pastShown}/{pastFilteredItems.length}건 · 저장된 일기 {entryCount}일
          </p>
        ) : null}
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
        mission={diary.mission}
        escapeSuspended={!!monthlyReview}
        onPickDate={(dk) => {
          setCalendarOpen(false);
          setMonthlyReview(null);
          if (dk !== activeDateKey) setActiveDate(dk);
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

      <ExportSheet
        open={exportOpen}
        onClose={() => setExportOpen(false)}
        activeDateKey={activeDateKey}
        today={today}
        lines={lines}
        flush={flush}
      />

      <FaceSheet
        open={faceOpen}
        faceSrc={faceSrc}
        onClose={() => setFaceOpen(false)}
        onPickFile={onFaceFile}
        onReset={onFaceReset}
      />

      <MissionSheet
        open={missionOpen}
        mission={diary.mission}
        onClose={() => setMissionOpen(false)}
        onSave={onSaveMission}
        onDelete={onDeleteMission}
      />

      <EmojiPopup
        open={emojiOpen}
        getTarget={getEmojiTarget}
        onClose={() => setEmojiOpen(false)}
        onApply={(out) => {
          // 팝업(emoji-decorator.js)은 targetEl.value 를 직접 바꿔 input 이벤트를 보낸다 —
          // React 19 의 controlled textarea 는 값 추적기 때문에 그 이벤트만으로는 onChange 가 불리지 않을 수 있어
          // 여기서 상태를 직접 맞추고 즉시 저장한다.
          const target = getEmojiTarget();
          const idx = lineRefs.current.findIndex((el) => el === target);
          const n = (idx >= 0 ? idx + 1 : 1) as DiaryLineIndex;
          setLine(n, out);
          flush();
          if (target) autoGrow(target);
          setEmojiOpen(false);
        }}
      />
    </>
  );
}
