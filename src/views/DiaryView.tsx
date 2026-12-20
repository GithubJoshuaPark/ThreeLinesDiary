import { useMemo } from 'react';
import { useApp } from '../context/AppContext';
import { useDiaryContext } from '../context/DiaryContext';
import { formatPastDate, STATUS_GLYPH, STATUS_LABEL } from '../lib/diaryStorage';
import type { DiaryLineIndex } from '../types/diary';

const LINE_INDEXES: readonly DiaryLineIndex[] = [1, 2, 3];

/**
 * 📔 일기 뷰 — Step 2 스모크
 *  - 세 줄 textarea 가 useDiaryStore(`j|YYYY-MM-DD|1..3`) 와 실제로 연결돼 300ms 디바운스로 저장된다.
 *  - 등급(A→B→C)·실행 기호(○→✓→●→→→×) 순환 토글 · 미션 저장.
 *  - 지난 일기 20건씩 점진 로딩(loadMorePast) · PickleTextSimilarity 검색 · 오늘과 닮은 기록 칩.
 */
export default function DiaryView() {
  const { t, showToast } = useApp();
  const diary = useDiaryContext();
  const {
    activeDateKey,
    lines,
    setLine,
    rank,
    cycleRank,
    status,
    cycleStatus,
    entryCount,
    indexStats,
    searchQuery,
    setSearchQuery,
    pastFilteredItems,
    pastVisibleItems,
    pastShown,
    pastHasMore,
    loadMorePast,
    similarToday,
    search,
    tokenize,
  } = diary;

  const trimmedQuery = searchQuery.trim();
  const hits = useMemo(
    () => (trimmedQuery ? search(trimmedQuery, { limit: 500 }) : []),
    [trimmedQuery, search],
  );
  const tokenPreview = useMemo(() => (trimmedQuery ? tokenize(trimmedQuery).slice(0, 6).join(' · ') : ''), [trimmedQuery, tokenize]);

  const onSearch = (value: string) => {
    setSearchQuery(value);
  };

  return (
    <section className="view" data-view-panel="diary" aria-label="일기 미리보기">
      <p className="view-date" data-testid="diary-date">
        {formatPastDate(activeDateKey)}
      </p>

      <div className="glass-card diary-card" aria-label={t('todayDiaryAria')}>
        {LINE_INDEXES.map((n) => (
          <label className="diary-field" key={n}>
            <span className="diary-field-no" aria-hidden="true">
              {n}
            </span>
            <textarea
              className="diary-input"
              data-testid={`diary-line-${n}`}
              data-line={n}
              rows={1}
              value={lines[n - 1]}
              placeholder={t(`phLine${n}`)}
              aria-label={t(`phLine${n}`)}
              onChange={(event) => setLine(n, event.target.value)}
            />
          </label>
        ))}
      </div>

      <div className="cycle-row">
        <button type="button" className="glass-btn cycle-btn" data-testid="rank-cycle" onClick={() => cycleRank()}>
          등급 <b>{rank}</b>
        </button>
        <button type="button" className="glass-btn cycle-btn" data-testid="status-cycle" onClick={() => cycleStatus()}>
          상태 <b>{STATUS_GLYPH[status]} {STATUS_LABEL[status]}</b>
        </button>
        <button
          type="button"
          className="glass-btn cycle-btn"
          data-testid="diary-save-toast"
          onClick={() => {
            diary.flush();
            showToast(`${entryCount}일 일기 저장됨 ✓`);
          }}
        >
          지금 저장
        </button>
      </div>

      <p className="view-hint" data-testid="smoke-diary-count">
        저장된 일기 <b>{entryCount}</b>건 · 역인덱스 문서 <b>{indexStats.docs}</b> · 토큰 {indexStats.tokens} · 지난 일기{' '}
        <b>{pastShown}</b>/{pastFilteredItems.length}건
      </p>

      <div className="glass-card search-card">
        <input
          type="search"
          className="search-input"
          data-testid="diary-search"
          value={searchQuery}
          placeholder={t('pastSearchPh')}
          aria-label={t('pastSearchAria')}
          onChange={(event) => onSearch(event.target.value)}
        />
        <p className="search-result" data-testid="smoke-search">
          {trimmedQuery ? `${hits.length}건 · ${hits[0] ? hits[0].id + ' (' + hits[0].matchType + ')' : '일치 없음'}` : '검색어를 입력하세요'}
        </p>
        {tokenPreview ? (
          <p className="search-tokens" data-testid="smoke-tokens">
            토큰: {tokenPreview}
          </p>
        ) : null}
        <p className="search-result" data-testid="smoke-similar">
          오늘과 닮은 기록: {similarToday.length ? similarToday.map((s) => `${s.id} (${s.score.toFixed(2)})`).join(', ') : '없음'}
        </p>
      </div>

      <ul className="past-preview" data-testid="past-list" aria-label="지난 일기 미리보기">
        {pastVisibleItems.length ? (
          pastVisibleItems.map((item) => (
            <li className="past-row" key={item.date} data-date={item.date}>
              <span className="past-row-date">{formatPastDate(item.date)}</span>
              <span className="past-row-text">
                {[item.lines[1], item.lines[2], item.lines[3]].filter(Boolean).join(' / ')}
              </span>
            </li>
          ))
        ) : (
          <li className="past-row past-row-empty">{trimmedQuery ? t('pastNoResult') : '아직 지난 일기가 없어요.'}</li>
        )}
      </ul>
      {pastHasMore ? (
        <button type="button" className="glass-btn" data-testid="past-more" onClick={loadMorePast}>
          {t('pastMore')}
        </button>
      ) : null}
    </section>
  );
}
