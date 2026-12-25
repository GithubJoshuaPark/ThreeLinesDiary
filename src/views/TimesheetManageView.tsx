import { useCallback, useEffect, useMemo, useState } from 'react';
import MoreDotsIcon from '../components/common/MoreDotsIcon';
import { useApp } from '../context/AppContext';
import { useAuthContext } from '../context/AuthContext';
import { dateFromKey, labelOfDate, pad2, todayKey } from '../lib/diaryStorage';
import { tokenizeNouns } from '../lib/nounTokenizer';
import { getTopTimesheetTokens, searchTimesheet } from '../lib/timesheetStore';
import {
  TIMESHEET_STATUS_META,
  type TimesheetPriority,
  type TimesheetSearchHit,
  type TimesheetSearchQuery,
  type TimesheetStatus,
  type TimesheetTokenCount,
} from '../types/timesheet';
import '../styles/timesheet.css';
import '../styles/timesheet-manage.css';

/**
 * 🔎 타임시트 관리 — 명사 토큰 검색 · 필터 · 일자별 결과 (PR #73 · 4단계)
 *
 *  · 라우트: `?view=timesheet-manage` · `/timesheet-manage.html` (routing.ts · App.tsx lazy 청크)
 *  · 로그인 사용자 전용 가드 — TimesheetView 와 동일한 `AuthModal(forced: true)` 패턴(개인 타임시트 기록 보호).
 *  · 모바일 와이드 UI — PR #72 TimesheetView 와 같은 민트 글래스 결 · main padding-inline 8px · 카드 중첩 0.
 *  · 명사 토큰 검색 — 입력 시 ~200ms 디바운스로 `searchTimesheet({ keyword, token, priority, status })` 호출.
 *  · 자주 쓴 명사 토큰 칩(`getTopTimesheetTokens(16)`) — 가로 스크롤 한 줄 · 탭 필터(재탭 해제 · 활성 민트).
 *  · 기표 5종 ○/•/✓/→/× · 우선순위 A/B/C 필터 칩 · 필터가 하나라도 켜지면 한 번에 초기화 버튼.
 *  · 결과는 `dateKey` 최신순 그룹(`YY.MM.DD (요일)` + 건수) · 각 항목은 `[hh24] [기표] [우선순위] [내용 미리보기 + 매칭 토큰 태그]`.
 *  · 항목을 탭하면 `/timesheet.html?date={dateKey}&h={hour}`(SPA `?view=timesheet&date=…&h=…`)로 즉시 이동 —
 *    TimesheetView 가 그 날짜를 열고 해당 시간대 행으로 자동 스크롤한다.
 *  · 빈 상태 — 기록 없음 / 검색 결과 없음 따뜻한 안내 + `오늘 타임시트 열기` 버튼.
 */

type Phase = 'checking' | 'locked' | 'loading' | 'ready';
type PriorityFilter = 'all' | Exclude<TimesheetPriority, null>;
type StatusFilter = 'all' | TimesheetStatus;

const SEARCH_DEBOUNCE_MS = 200;
const TOP_TOKEN_LIMIT = 16;
const HIT_TOKEN_LIMIT = 4;

/** 필터 칩 표시 순서 — 기표 5종 ○ → • ✓ → × → */ 
const STATUS_FILTERS: readonly TimesheetStatus[] = [
  'planned',
  'in_progress',
  'done',
  'forwarded',
  'canceled',
];
const PRIORITY_FILTERS: readonly Exclude<TimesheetPriority, null>[] = ['A', 'B', 'C'];

interface HitGroup {
  dateKey: string;
  hits: TimesheetSearchHit[];
}

interface MiniTokenInfo {
  tokens: string[];
  matched: boolean;
}

export default function TimesheetManageView() {
  const {
    goDiary,
    goTimesheet,
    openMore,
    isMoreOpen,
    openAuth,
    authForced,
    lang,
    t,
  } = useApp();
  const auth = useAuthContext();
  const user = auth.user;
  const uid = user?.uid || null;

  const today = useMemo(() => todayKey(), []);

  const [phase, setPhase] = useState<Phase>('checking');
  const [topTokens, setTopTokens] = useState<TimesheetTokenCount[]>([]);
  const [hits, setHits] = useState<TimesheetSearchHit[]>([]);

  const [keyword, setKeyword] = useState('');
  const [debouncedKeyword, setDebouncedKeyword] = useState('');
  const [activeToken, setActiveToken] = useState('');
  const [priority, setPriority] = useState<PriorityFilter>('all');
  const [status, setStatus] = useState<StatusFilter>('all');

  /* ── 로그인 전용 가드 — TimesheetView · WriteView 와 동일한 AuthModal(forced: true) 패턴 ── */
  useEffect(() => {
    if (!auth.state.ready) return;
    if (!uid) {
      setPhase('locked');
      if (!authForced) openAuth({ forced: true, reason: 'timesheet' });
    }
  }, [auth.state.ready, uid, authForced, openAuth]);

  /* ── 로그인 완료 → 자주 쓴 명사 토큰 불러오기 ─────────────────────────── */
  useEffect(() => {
    if (!auth.state.ready || !uid) return undefined;
    let cancelled = false;
    setPhase('loading');
    setTopTokens([]);
    getTopTimesheetTokens(TOP_TOKEN_LIMIT)
      .then((list) => {
        if (!cancelled) setTopTokens(list);
      })
      .catch(() => {
        if (!cancelled) setTopTokens([]);
      })
      .finally(() => {
        if (!cancelled) setPhase('ready');
      });
    return () => {
      cancelled = true;
    };
  }, [auth.state.ready, uid]);

  /* ── 검색어 디바운스 (~200ms) ─────────────────────────────────────────── */
  useEffect(() => {
    const id = window.setTimeout(() => setDebouncedKeyword(keyword), SEARCH_DEBOUNCE_MS);
    return () => window.clearTimeout(id);
  }, [keyword]);

  /* ── 검색 실행 — keyword · token · priority · status (AND) ────────────── */
  useEffect(() => {
    if (phase !== 'ready') return undefined;
    let cancelled = false;
    const query: TimesheetSearchQuery = {};
    const kw = debouncedKeyword.trim();
    if (kw) query.keyword = kw;
    if (activeToken) query.token = activeToken;
    if (priority !== 'all') query.priority = priority;
    if (status !== 'all') query.status = status;
    searchTimesheet(query)
      .then((list) => {
        if (!cancelled) setHits(list);
      })
      .catch(() => {
        if (!cancelled) setHits([]);
      });
    return () => {
      cancelled = true;
    };
  }, [phase, uid, debouncedKeyword, activeToken, priority, status]);

  const hasActiveFilter = !!keyword.trim() || !!activeToken || priority !== 'all' || status !== 'all';

  const resetFilters = useCallback(() => {
    setKeyword('');
    setDebouncedKeyword('');
    setActiveToken('');
    setPriority('all');
    setStatus('all');
  }, []);

  const toggleToken = useCallback((token: string) => {
    setActiveToken((prev) => (prev.toLowerCase() === token.toLowerCase() ? '' : token));
  }, []);

  /* ── 결과를 dateKey 최신순 그룹으로 (searchTimesheet 는 이미 dateKey 내림차순 · hour 오름차순) ── */
  const groups = useMemo<HitGroup[]>(() => {
    const out: HitGroup[] = [];
    for (const hit of hits) {
      const last = out[out.length - 1];
      if (last && last.dateKey === hit.dateKey) last.hits.push(hit);
      else out.push({ dateKey: hit.dateKey, hits: [hit] });
    }
    return out;
  }, [hits]);

  /* 매칭 토큰 미니 태그 — 검색 키워드(명사 토큰화) · 활성 토큰과 일치하는 토큰을 우선 표시 */
  const keywordTokens = useMemo(() => {
    const kw = debouncedKeyword.trim();
    return kw ? tokenizeNouns(kw).map((x) => x.toLowerCase()) : [];
  }, [debouncedKeyword]);

  const miniTokensOf = useCallback(
    (hit: TimesheetSearchHit): MiniTokenInfo => {
      const active = activeToken.toLowerCase();
      const kwRaw = debouncedKeyword.trim().toLowerCase();
      const filtering = keywordTokens.length > 0 || !!active || !!kwRaw;
      if (!filtering) {
        return { tokens: hit.tokens.slice(0, HIT_TOKEN_LIMIT), matched: false };
      }
      const exact = hit.tokens.filter((tok) => {
        const low = tok.toLowerCase();
        if (active && low === active) return true;
        if (keywordTokens.includes(low)) return true;
        return false;
      });
      if (exact.length > 0) return { tokens: exact.slice(0, HIT_TOKEN_LIMIT), matched: true };
      if (kwRaw) {
        const partial = hit.tokens.filter((tok) => {
          const low = tok.toLowerCase();
          return low.includes(kwRaw) || kwRaw.includes(low);
        });
        if (partial.length > 0) return { tokens: partial.slice(0, HIT_TOKEN_LIMIT), matched: true };
      }
      return { tokens: [], matched: false };
    },
    [activeToken, debouncedKeyword, keywordTokens],
  );

  const statusLabel = useCallback(
    (s: TimesheetStatus): string => {
      if (s === 'planned') return t('timesheetStatusPlanned') || '계획';
      if (s === 'forwarded') return t('timesheetStatusForwarded') || '이월';
      if (s === 'in_progress') return t('timesheetStatusInProgress') || '진행 중';
      if (s === 'done') return t('timesheetStatusDone') || '완료';
      return t('timesheetStatusCanceled') || '취소';
    },
    [t],
  );

  const showBody = phase === 'ready' && !!uid;
  const filterAllText = t('timesheetManageFilterAll') || '전체';
  const resultText = t('timesheetManageResultCount', { count: hits.length }) || `${hits.length}건`;

  return (
    <section
      className="ts-view tm-view"
      data-testid="timesheet-manage-view"
      data-phase={phase}
      aria-label={t('timesheetManageTitle') || '타임시트 관리'}
    >
      <header className="ts-head">
        <div className="ts-head-top">
          <a
            className="ts-btn ts-back"
            href="./"
            data-testid="timesheet-manage-back"
            onClick={(event) => {
              event.preventDefault();
              goDiary();
            }}
          >
            {t('timesheetBackDiary') || '← 세 줄'}
          </a>
          <span className="ts-head-title" data-testid="timesheet-manage-title">
            {t('timesheetManageTitle') || '타임시트 관리'}
          </span>
          <a
            className="ts-btn tm-today-sheet"
            href={`timesheet.html?date=${today}`}
            data-testid="timesheet-manage-today-sheet"
            onClick={(event) => {
              event.preventDefault();
              goTimesheet(today, null);
            }}
          >
            {t('timesheetManageTodaySheet') || '오늘 시트'}
          </a>
          <button
            type="button"
            className="more-menu-btn prj-btn"
            data-testid="more-btn"
            aria-label={t('more') || '더보기'}
            aria-haspopup="dialog"
            aria-expanded={isMoreOpen}
            onClick={openMore}
          >
            <MoreDotsIcon />
          </button>
        </div>
      </header>

      {phase === 'checking' ? (
        <p className="ts-loading" role="status" data-testid="timesheet-manage-checking">
          {t('bucketChecking') || '로그인을 확인하는 중…'}
        </p>
      ) : null}

      {/* 비로그인 잠금 패널 — AuthModal(forced) 이 함께 뜬다 */}
      {phase === 'locked' ? (
        <div className="ts-locked" data-testid="timesheet-manage-locked">
          <p className="ts-locked-ico" aria-hidden="true">
            🔒
          </p>
          <h2 className="ts-locked-title">{t('timesheetManageTitle') || '타임시트 관리'}</h2>
          <p className="ts-locked-desc">
            {t('timesheetManageLoginRequired') || '타임시트 기록은 로그인한 사용자만 볼 수 있어요.'}
          </p>
          <button
            type="button"
            className="ts-btn ts-login-btn save-btn prj-btn prj-btn-primary"
            data-testid="timesheet-manage-login-btn"
            onClick={() => openAuth({ forced: true, reason: 'timesheet' })}
          >
            {t('timesheetLoginBtn') || '로그인'}
          </button>
        </div>
      ) : null}

      {phase === 'loading' ? (
        <p className="ts-loading" role="status" data-testid="timesheet-manage-loading">
          {t('loading') || '불러오는 중…'}
        </p>
      ) : null}

      {showBody ? (
        <div className="tm-body" data-testid="timesheet-manage-body">
          {/* ── 검색 · 필터 도구 ─────────────────────────────────────────── */}
          <div className="tm-tools">
            <label className="tm-search">
              <span className="tm-search-ico" aria-hidden="true">
                🔍
              </span>
              <input
                type="search"
                className="tm-search-input"
                data-testid="tm-search-input"
                value={keyword}
                onChange={(event) => setKeyword(event.target.value)}
                placeholder={t('timesheetManageSearchPlaceholder') || '명사 토큰으로 검색 (예: 회의)'}
                aria-label={t('timesheetManageSearchPlaceholder') || '명사 토큰으로 검색'}
                autoComplete="off"
                autoCapitalize="off"
                spellCheck={false}
                enterKeyHint="search"
              />
              {keyword ? (
                <button
                  type="button"
                  className="tm-search-clear"
                  data-testid="tm-search-clear"
                  aria-label={t('pastSearchClear') || '검색어 지우기'}
                  onClick={() => {
                    setKeyword('');
                    setDebouncedKeyword('');
                  }}
                >
                  ×
                </button>
              ) : null}
            </label>

            {topTokens.length > 0 ? (
              <div className="tm-section" data-testid="tm-tokens-section">
                <div className="tm-sec-label">
                  {t('timesheetManageTopTokens') || '자주 쓴 명사 토큰'}
                </div>
                <div className="tm-chipbar tm-chipbar-tokens" role="group" data-testid="tm-tokens">
                  {topTokens.map((item) => {
                    const active = !!activeToken && activeToken.toLowerCase() === item.token.toLowerCase();
                    return (
                      <button
                        key={item.token}
                        type="button"
                        className={`tm-chip tm-token-chip${active ? ' is-active' : ''}`}
                        data-token={item.token}
                        data-testid={`tm-token-${item.token}`}
                        aria-pressed={active}
                        onClick={() => toggleToken(item.token)}
                      >
                        <span className="tm-token-name">{item.token}</span>
                        <span className="tm-token-count" aria-hidden="true">
                          {item.count}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : null}

            <div className="tm-filter" data-testid="tm-filter">
              <div
                className="tm-chipbar tm-chipbar-filter"
                role="group"
                aria-label={t('timesheetManagePriorityFilterAria') || '우선순위 필터'}
                data-testid="tm-priority-filter"
              >
                <button
                  type="button"
                  className={`tm-chip tm-filter-chip${priority === 'all' ? ' is-active' : ''}`}
                  data-testid="tm-prio-all"
                  aria-pressed={priority === 'all'}
                  onClick={() => setPriority('all')}
                >
                  {filterAllText}
                </button>
                {PRIORITY_FILTERS.map((p) => {
                  const active = priority === p;
                  return (
                    <button
                      key={p}
                      type="button"
                      className={`tm-chip tm-filter-chip tm-prio-chip${active ? ' is-active' : ''}`}
                      data-priority={p}
                      data-testid={`tm-prio-${p}`}
                      aria-pressed={active}
                      aria-label={t('timesheetManagePriorityChipAria', { priority: p }) || `우선순위 ${p}`}
                      onClick={() => setPriority(p)}
                    >
                      {p}
                    </button>
                  );
                })}
              </div>
              <div
                className="tm-chipbar tm-chipbar-filter"
                role="group"
                aria-label={t('timesheetManageStatusFilterAria') || '기표 필터'}
                data-testid="tm-status-filter"
              >
                <button
                  type="button"
                  className={`tm-chip tm-filter-chip${status === 'all' ? ' is-active' : ''}`}
                  data-testid="tm-status-all"
                  aria-pressed={status === 'all'}
                  onClick={() => setStatus('all')}
                >
                  {filterAllText}
                </button>
                {STATUS_FILTERS.map((s) => {
                  const active = status === s;
                  const meta = TIMESHEET_STATUS_META[s];
                  return (
                    <button
                      key={s}
                      type="button"
                      className={`tm-chip tm-filter-chip tm-status-chip${active ? ' is-active' : ''}`}
                      data-status={s}
                      data-testid={`tm-status-${s}`}
                      aria-pressed={active}
                      aria-label={
                        t('timesheetManageStatusChipAria', { glyph: meta.glyph, status: statusLabel(s) }) ||
                        `기표 ${meta.glyph} · ${statusLabel(s)}`
                      }
                      onClick={() => setStatus(s)}
                    >
                      <span aria-hidden="true">{meta.glyph}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="tm-summary">
              <span className="tm-count" data-testid="tm-count" aria-live="polite">
                {resultText}
              </span>
              {hasActiveFilter ? (
                <button
                  type="button"
                  className="tm-reset"
                  data-testid="tm-reset"
                  onClick={resetFilters}
                >
                  {t('timesheetManageResetFilter') || '초기화'}
                </button>
              ) : null}
            </div>
          </div>

          {/* ── 일자별 결과 리스트 ───────────────────────────────────────── */}
          {groups.length > 0 ? (
            <div className="tm-results" data-testid="tm-results" role="list">
              {groups.map((group) => {
                const dateLabel = labelOfDate(dateFromKey(group.dateKey), lang);
                return (
                  <section
                    key={group.dateKey}
                    className="tm-group"
                    data-testid={`tm-group-${group.dateKey}`}
                    data-date={group.dateKey}
                  >
                    <header className="tm-group-head">
                      <span className="tm-group-date" data-testid={`tm-group-date-${group.dateKey}`}>
                        {dateLabel}
                      </span>
                      <span className="tm-group-count" data-testid={`tm-group-count-${group.dateKey}`}>
                        {group.hits.length}
                      </span>
                    </header>
                    <div className="tm-group-list">
                      {group.hits.map((hit) => {
                        const hourLabel = pad2(hit.hour);
                        const meta = TIMESHEET_STATUS_META[hit.status];
                        const preview = hit.plainText.replace(/\s+/g, ' ').trim();
                        const mini = miniTokensOf(hit);
                        return (
                          <a
                            key={`${hit.dateKey}-${hit.hour}`}
                            className="tm-hit"
                            data-testid={`tm-hit-${hit.dateKey}-${hit.hour}`}
                            data-date={hit.dateKey}
                            data-hour={hit.hour}
                            data-status={hit.status}
                            data-priority={hit.priority ?? ''}
                            href={`timesheet.html?date=${hit.dateKey}&h=${hit.hour}`}
                            aria-label={
                              t('timesheetManageHitAria', {
                                date: dateLabel,
                                hour: hourLabel,
                                preview: preview || t('timesheetManageHitEmpty') || '기록',
                              }) ||
                              `${dateLabel} ${hourLabel}시 — ${preview || '기록'} · 타임시트 열기`
                            }
                            onClick={(event) => {
                              event.preventDefault();
                              goTimesheet(hit.dateKey, hit.hour);
                            }}
                          >
                            <span className="tm-hour" aria-hidden="true">
                              {hourLabel}
                            </span>
                            <span
                              className="ts-badge ts-status tm-badge"
                              data-status={hit.status}
                              role="img"
                              aria-label={statusLabel(hit.status)}
                              title={statusLabel(hit.status)}
                            >
                              <span aria-hidden="true">{meta.glyph}</span>
                            </span>
                            <span
                              className={`ts-badge ts-prio tm-badge${hit.priority ? ' has-prio' : ''}`}
                              data-priority={hit.priority ?? ''}
                              role="img"
                              aria-label={
                                hit.priority
                                  ? t('timesheetManagePriorityChipAria', { priority: hit.priority }) ||
                                    `우선순위 ${hit.priority}`
                                  : t('bucketPriorityNone') || '우선순위 없음'
                              }
                              title={
                                hit.priority
                                  ? t('timesheetManagePriorityChipAria', { priority: hit.priority }) ||
                                    `우선순위 ${hit.priority}`
                                  : t('bucketPriorityNone') || '우선순위 없음'
                              }
                            >
                              <span aria-hidden="true">{hit.priority ?? '·'}</span>
                            </span>
                            <span className="tm-hit-body">
                              <span className="tm-hit-text">{preview || '—'}</span>
                              {mini.tokens.length > 0 ? (
                                <span className="tm-hit-tokens">
                                  {mini.tokens.map((tok) => (
                                    <span
                                      key={tok}
                                      className={`tm-token-tag${mini.matched ? ' is-match' : ''}`}
                                      data-token={tok}
                                    >
                                      {tok}
                                    </span>
                                  ))}
                                </span>
                              ) : null}
                            </span>
                          </a>
                        );
                      })}
                    </div>
                  </section>
                );
              })}
            </div>
          ) : (
            <div
              className="tm-empty"
              data-testid="tm-empty"
              data-kind={hasActiveFilter ? 'nomatch' : 'nodata'}
            >
              <p className="tm-empty-ico" aria-hidden="true">
                {hasActiveFilter ? '🔍' : '⏱️'}
              </p>
              <p className="tm-empty-desc">
                {hasActiveFilter
                  ? t('timesheetManageEmptyNoMatch') || '검색 조건에 맞는 기록이 없어요. 필터를 바꾸거나 초기화해 보세요.'
                  : t('timesheetManageEmptyNoData') || '아직 타임시트 기록이 없어요. 오늘 시트에 첫 기록을 남겨 보세요.'}
              </p>
              <a
                className="ts-btn tm-open-today"
                data-testid="tm-open-today"
                href={`timesheet.html?date=${today}`}
                onClick={(event) => {
                  event.preventDefault();
                  goTimesheet(today, null);
                }}
              >
                {t('timesheetManageOpenToday') || '오늘 타임시트 열기'}
              </a>
            </div>
          )}
        </div>
      ) : null}
    </section>
  );
}
