/**
 * 🪣 버킷리스트 — 목록 뷰 (PR #77 2단계 · PR #78 독립 편집 페이지 분리)
 *
 *  · 라우트: `?view=bucket` · `/bucket.html` (routing.ts · App.tsx lazy 청크 · MoreSheet `🪣 버킷리스트`).
 *  · 로그인 사용자 전용 가드 — WriteView · TimesheetView 와 동일한 `AuthModal(forced: true)` 패턴.
 *  · 저장소: PR #76 `src/lib/bucketStore.ts` — IndexedDB `tld_bucket_v1` (items · tokenIndex).
 *  · 겸손한 미니 대시보드 `BucketMiniDashboard` — 외부 라이브러리 0B · 순수 SVG/CSS.
 *  · 극단적 단순 UI — TimesheetView / TimesheetManageView 와 같은 좌우 8px 와이드 모바일 UI ·
 *    카드 중첩 0 · 1px hairline 행 · 한 줄 가로 스크롤 칩 바 · 라이트/다크 대응.
 *  · 목록: [기표 1탭 순환] [A/B/C 1탭 순환] 한 줄 제목 + 오른쪽 S·M·A·R·T 5점 미니 도트 + 목표 시점.
 *  · PR #78: 작성/수정 바텀 시트를 제거하고 독립 편집 페이지(`?view=bucket-edit` · `?view=bucket-edit&id={id}`)
 *    로 옮겼다 — `+ 추가` · `+ 첫 목표 추가` · 목록 행 탭 → `goBucketEdit()` / `goBucketEdit(item.id)`.
 *    이 목록 뷰에는 Lexical·편집 코드가 없다(BucketEditView 별도 lazy 청크).
 *  · 명사 토큰 검색(200ms 디바운스) · Top 12 자주 쓴 명사 토큰 칩 · 동적 연도 필터 칩.
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import BucketMiniDashboard from '../components/bucket/BucketMiniDashboard';
import MoreDotsIcon from '../components/common/MoreDotsIcon';
import { useApp } from '../context/AppContext';
import { useAuthContext } from '../context/AuthContext';
import {
  countBucketByYear,
  getTopBucketTokens,
  listBucketItems,
  saveBucketItem,
} from '../lib/bucketStore';
import {
  BUCKET_SMART_FIELDS,
  TIMESHEET_STATUS_META,
  countSmartFilled,
  nextTimesheetPriority,
  nextTimesheetStatus,
  type BucketItem,
  type BucketTokenCount,
  type BucketYearSummary,
  type TimesheetStatus,
} from '../types/bucket';
import '../styles/bucket.css';

type Phase = 'checking' | 'locked' | 'ready';
type YearFilter = 'all' | number | 'none';
type StatusFilter = 'all' | TimesheetStatus;

const SEARCH_DEBOUNCE_MS = 200;
const TOP_TOKEN_LIMIT = 12;
const EMPTY_YEAR_SUMMARY: BucketYearSummary = { total: 0, unset: 0, years: [] };

/** 목록 오른쪽 목표 시점 표기 — `2028-12` → `2028.12`, `2030` → `2030`, 없으면 `''` */
function targetTextOf(item: BucketItem): string {
  const time = item.smart.targetTime.trim();
  if (time) return time.replace(/-/g, '.');
  if (item.targetYear !== null) return String(item.targetYear);
  return '';
}

export default function BucketView() {
  const { goDiary, goBucketEdit, openMore, isMoreOpen, openAuth, authForced, showToast, t } = useApp();
  const auth = useAuthContext();
  const user = auth.user;
  const uid = user?.uid || null;

  const [phase, setPhase] = useState<Phase>('checking');
  const [items, setItems] = useState<BucketItem[]>([]);
  const [allItems, setAllItems] = useState<BucketItem[]>([]);
  const [yearSummary, setYearSummary] = useState<BucketYearSummary>(EMPTY_YEAR_SUMMARY);
  const [topTokens, setTopTokens] = useState<BucketTokenCount[]>([]);
  const [itemsReady, setItemsReady] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);

  const [keyword, setKeyword] = useState('');
  const [debouncedKeyword, setDebouncedKeyword] = useState('');
  const [yearFilter, setYearFilter] = useState<YearFilter>('all');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');

  const refresh = useCallback(() => setRefreshKey((k) => k + 1), []);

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

  /* ── 로그인 전용 가드 — WriteView · TimesheetView 와 동일한 AuthModal(forced: true) 패턴 ── */
  useEffect(() => {
    if (!auth.state.ready) return;
    if (!uid) {
      setPhase('locked');
      setItemsReady(false);
      if (!authForced) openAuth({ forced: true, reason: 'bucket' });
      return;
    }
    setPhase('ready');
  }, [auth.state.ready, uid, authForced, openAuth]);

  /* ── 검색어 디바운스 (~200ms) ─────────────────────────────────────────── */
  useEffect(() => {
    const id = window.setTimeout(() => setDebouncedKeyword(keyword), SEARCH_DEBOUNCE_MS);
    return () => window.clearTimeout(id);
  }, [keyword]);

  /* ── 목록 불러오기 — 필터(목표 연도 · 상태 · 명사 토큰 검색) AND ───────── */
  useEffect(() => {
    if (phase !== 'ready' || !uid) return undefined;
    let cancelled = false;
    const query = debouncedKeyword.trim();
    listBucketItems({
      targetYear: yearFilter === 'all' ? undefined : yearFilter,
      status: statusFilter === 'all' ? undefined : statusFilter,
      query: query || undefined,
      sort: 'target',
    })
      .then((list) => {
        if (cancelled) return;
        setItems(list);
        setItemsReady(true);
      })
      .catch(() => {
        if (cancelled) return;
        setItems([]);
        setItemsReady(true);
      });
    return () => {
      cancelled = true;
    };
  }, [phase, uid, debouncedKeyword, yearFilter, statusFilter, refreshKey]);

  /* ── 미니 대시보드 · 토큰 칩 · 연도 요약 — 항상 전체 기준으로 갱신 ─────── */
  useEffect(() => {
    if (phase !== 'ready' || !uid) return undefined;
    let cancelled = false;
    Promise.all([listBucketItems({}), countBucketByYear(), getTopBucketTokens(TOP_TOKEN_LIMIT)])
      .then(([all, summary, top]) => {
        if (cancelled) return;
        setAllItems(all);
        setYearSummary(summary);
        setTopTokens(top);
      })
      .catch(() => {
        /* 대시보드 갱신 실패는 조용히 무시 — 목록은 그대로 유지 */
      });
    return () => {
      cancelled = true;
    };
  }, [phase, uid, refreshKey]);

  /* ── 선택한 연도 필터가 데이터에서 사라지면 전체로 되돌린다 ────────────── */
  useEffect(() => {
    if (yearFilter === 'all') return;
    if (yearFilter === 'none') {
      if (yearSummary.unset === 0) setYearFilter('all');
      return;
    }
    if (!yearSummary.years.some((y) => y.year === yearFilter)) setYearFilter('all');
  }, [yearSummary, yearFilter]);

  const toggleStatusFilter = useCallback((status: TimesheetStatus) => {
    setStatusFilter((prev) => (prev === status ? 'all' : status));
  }, []);

  const toggleYearFilter = useCallback((year: number | 'none') => {
    setYearFilter((prev) => (prev === year ? 'all' : year));
  }, []);

  const selectYearChip = useCallback((value: YearFilter) => {
    if (value === 'all') {
      setYearFilter('all');
      return;
    }
    setYearFilter((prev) => (prev === value ? 'all' : value));
  }, []);

  const toggleToken = useCallback((token: string) => {
    setKeyword((prev) => (prev.trim().toLowerCase() === token.toLowerCase() ? '' : token));
  }, []);

  const hasActiveFilter = !!keyword.trim() || statusFilter !== 'all' || yearFilter !== 'all';

  const resetFilters = useCallback(() => {
    setKeyword('');
    setDebouncedKeyword('');
    setStatusFilter('all');
    setYearFilter('all');
  }, []);

  /* ── 기표 · 우선순위 1탭 순환 (목록 행) ───────────────────────────────── */
  const cycleRowStatus = useCallback(
    async (item: BucketItem) => {
      const next = nextTimesheetStatus(item.status);
      try {
        await saveBucketItem({ id: item.id, status: next });
        refresh();
      } catch {
        showToast(t('bucketSaveFailedToast') || '저장하지 못했어요', { type: 'error' });
      }
    },
    [refresh, showToast, t],
  );

  const cycleRowPriority = useCallback(
    async (item: BucketItem) => {
      const next = nextTimesheetPriority(item.priority);
      try {
        await saveBucketItem({ id: item.id, priority: next });
        refresh();
      } catch {
        showToast(t('bucketSaveFailedToast') || '저장하지 못했어요', { type: 'error' });
      }
    },
    [refresh, showToast, t],
  );

  /* ── 화면 표시 값 ─────────────────────────────────────────────────────── */
  const displayName = (user?.displayName || '').trim();
  const titleText = displayName
    ? t('bucketTitleNamed', { name: displayName }) || `${displayName}님 버킷리스트`
    : t('bucketTitle') || '버킷리스트';

  const yearChips = useMemo(() => {
    const chips: Array<{ value: YearFilter; label: string; count: number }> = [
      { value: 'all', label: t('bucketFilterAll') || '전체', count: yearSummary.total },
    ];
    for (const y of yearSummary.years) {
      chips.push({ value: y.year, label: String(y.year), count: y.count });
    }
    if (yearSummary.unset > 0) {
      chips.push({ value: 'none', label: t('bucketYearUnset') || '미지정', count: yearSummary.unset });
    }
    return chips;
  }, [yearSummary, t]);

  const showBody = phase === 'ready' && !!uid;
  const hasAnyItems = allItems.length > 0;
  const resultText = t('bucketResultCount', { count: items.length }) || `${items.length}개`;
  const keywordActiveToken = keyword.trim().toLowerCase();

  return (
    <section
      className="bk-view"
      data-testid="bucket-view"
      data-phase={phase}
      data-ready={showBody && itemsReady ? '1' : '0'}
      aria-label={t('bucketTitle') || '버킷리스트'}
    >
      <header className="bk-head">
        <div className="bk-head-top">
          <a
            className="bk-btn bk-back"
            href="./"
            data-testid="bucket-back"
            onClick={(event) => {
              event.preventDefault();
              goDiary();
            }}
          >
            {t('bucketBackDiary') || '← 세 줄'}
          </a>
          <span className="bk-head-title" data-testid="bucket-title" title={titleText}>
            {titleText}
          </span>
          <button
            type="button"
            className="bk-btn bk-add-btn"
            data-testid="bucket-add-btn"
            aria-label={t('bucketAddAria') || '버킷리스트 항목 추가'}
            disabled={!showBody}
            onClick={() => goBucketEdit()}
          >
            {t('bucketAddBtn') || '+ 추가'}
          </button>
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
        <p className="bk-loading" role="status" data-testid="bucket-checking">
          {t('bucketChecking') || '로그인을 확인하는 중…'}
        </p>
      ) : null}

      {/* 비로그인 잠금 패널 — AuthModal(forced: true) 이 함께 뜬다 */}
      {phase === 'locked' ? (
        <div className="bk-locked" data-testid="bucket-locked">
          <p className="bk-locked-ico" aria-hidden="true">
            🔒
          </p>
          <h2 className="bk-locked-title">{t('bucketTitle') || '버킷리스트'}</h2>
          <p className="bk-locked-desc">
            {t('bucketLoginRequired') || '버킷리스트는 로그인한 사용자만 볼 수 있어요.'}
          </p>
          <button
            type="button"
            className="bk-btn bk-login-btn"
            data-testid="bucket-login-btn"
            onClick={() => openAuth({ forced: true, reason: 'bucket' })}
          >
            {t('timesheetLoginBtn') || '로그인'}
          </button>
        </div>
      ) : null}

      {showBody ? (
        <div className="bk-body" data-testid="bucket-body">
          {!itemsReady ? (
            <p className="bk-loading" role="status" data-testid="bucket-body-loading">
              {t('bucketLoading') || '불러오는 중…'}
            </p>
          ) : (
            <>
              {/* ① 겸손한 미니 대시보드 — 항목이 하나 이상 있을 때만 */}
              {hasAnyItems ? (
                <BucketMiniDashboard
                  items={allItems}
                  yearSummary={yearSummary}
                  statusFilter={statusFilter}
                  yearFilter={yearFilter}
                  statusLabel={statusLabel}
                  t={t}
                  onToggleStatus={toggleStatusFilter}
                  onToggleYear={toggleYearFilter}
                />
              ) : null}

              {/* ② 검색 · 토큰 칩 · 연도 필터 — 항목이 하나 이상 있을 때만 */}
              {hasAnyItems ? (
                <div className="bk-tools" data-testid="bucket-tools">
                  <label className="bk-search">
                    <span className="bk-search-ico" aria-hidden="true">
                      🔍
                    </span>
                    <input
                      type="search"
                      className="bk-search-input"
                      data-testid="bucket-search-input"
                      value={keyword}
                      onChange={(event) => setKeyword(event.target.value)}
                      placeholder={t('bucketSearchPlaceholder') || '명사 토큰으로 검색 (예: 여행)'}
                      aria-label={t('bucketSearchPlaceholder') || '명사 토큰으로 검색'}
                      autoComplete="off"
                      autoCapitalize="off"
                      spellCheck={false}
                      enterKeyHint="search"
                    />
                    {keyword ? (
                      <button
                        type="button"
                        className="bk-btn bk-search-clear"
                        data-testid="bucket-search-clear"
                        aria-label={t('bucketSearchClear') || '검색어 지우기'}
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
                    <div className="bk-section" data-testid="bucket-tokens-section">
                      <div className="bk-sec-label">{t('bucketTopTokens') || '자주 쓴 명사 토큰'}</div>
                      <div className="bk-chipbar" role="group" data-testid="bucket-tokens">
                        {topTokens.map((item) => {
                          const active = keywordActiveToken === item.token.toLowerCase();
                          return (
                            <button
                              key={item.token}
                              type="button"
                              className={`bk-btn bk-chip bk-token-chip${active ? ' is-active' : ''}`}
                              data-token={item.token}
                              data-testid={`bucket-token-${item.token}`}
                              aria-pressed={active}
                              onClick={() => toggleToken(item.token)}
                            >
                              <span className="bk-token-name">{item.token}</span>
                              <span className="bk-token-count" aria-hidden="true">
                                {item.count}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ) : null}

                  <div className="bk-section" data-testid="bucket-year-section">
                    <div className="bk-sec-label">{t('bucketTargetYearLabel') || '목표 연도'}</div>
                    <div
                      className="bk-chipbar"
                      role="group"
                      aria-label={t('bucketYearFilterAria') || '목표 연도 필터'}
                      data-testid="bucket-year-chips"
                    >
                      {yearChips.map((chip) => {
                        const active = yearFilter === chip.value;
                        return (
                          <button
                            key={String(chip.value)}
                            type="button"
                            className={`bk-btn bk-chip bk-year-chip${active ? ' is-active' : ''}`}
                            data-year={chip.value === 'all' ? 'all' : String(chip.value)}
                            data-testid={`bucket-year-chip-${chip.value}`}
                            aria-pressed={active}
                            aria-label={
                              chip.value === 'all'
                                ? t('bucketFilterAll') || '전체'
                                : t('bucketYearChipAria', { year: chip.label }) || `목표 연도 ${chip.label}`
                            }
                            onClick={() => selectYearChip(chip.value)}
                          >
                            <span className="bk-token-name">{chip.label}</span>
                            <span className="bk-token-count" aria-hidden="true">
                              {chip.count}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="bk-summary">
                    <span className="bk-count" data-testid="bucket-count" aria-live="polite">
                      {resultText}
                    </span>
                    {hasActiveFilter ? (
                      <button
                        type="button"
                        className="bk-btn bk-reset"
                        data-testid="bucket-reset"
                        onClick={resetFilters}
                      >
                        {t('bucketResetFilter') || '초기화'}
                      </button>
                    ) : null}
                  </div>
                </div>
              ) : null}

              {/* ③ 초단순 한 줄 CRUD 목록 */}
              {items.length > 0 ? (
                <div
                  className="bk-list"
                  role="list"
                  data-testid="bucket-list"
                  aria-label={t('bucketListAria') || '버킷리스트 목록'}
                >
                  {items.map((item) => {
                    const meta = TIMESHEET_STATUS_META[item.status];
                    const filled = countSmartFilled(item.smart);
                    const targetText = targetTextOf(item);
                    const sLabel = statusLabel(item.status);
                    const pText = item.priority
                      ? t('bucketPriorityAria', { priority: item.priority }) || `우선순위 ${item.priority}`
                      : t('bucketPriorityNone') || '우선순위 없음';
                    const smartAria =
                      t('bucketSmartDotsAria', { count: filled }) || `S.M.A.R.T. ${filled}/5 채움`;
                    return (
                      <div
                        key={item.id}
                        className="bk-row"
                        role="listitem"
                        data-testid={`bucket-row-${item.id}`}
                        data-status={item.status}
                        data-priority={item.priority ?? ''}
                        data-target-year={item.targetYear === null ? '' : String(item.targetYear)}
                        data-smart-count={filled}
                        data-title={item.title}
                      >
                        <button
                          type="button"
                          className="bk-btn bk-badge bk-status"
                          data-status={item.status}
                          data-testid={`bucket-row-status-${item.id}`}
                          aria-label={
                            t('bucketStatusAria', { status: sLabel }) || `기표 ${sLabel} · 탭해서 바꾸기`
                          }
                          title={sLabel}
                          onClick={() => void cycleRowStatus(item)}
                        >
                          <span aria-hidden="true">{meta.glyph}</span>
                        </button>
                        <button
                          type="button"
                          className={`bk-btn bk-badge bk-prio${item.priority ? ' has-prio' : ''}`}
                          data-priority={item.priority ?? ''}
                          data-testid={`bucket-row-prio-${item.id}`}
                          aria-label={
                            item.priority
                              ? `${pText} · 탭해서 바꾸기`
                              : `${t('bucketPriorityNone') || '우선순위 없음'} · 탭해서 바꾸기`
                          }
                          title={item.priority || t('bucketPriorityNone') || '우선순위 없음'}
                          onClick={() => void cycleRowPriority(item)}
                        >
                          <span aria-hidden="true">{item.priority ?? '·'}</span>
                        </button>
                        <button
                          type="button"
                          className="bk-btn bk-row-main"
                          data-testid={`bucket-row-open-${item.id}`}
                          aria-label={`${item.title || '—'} · ${smartAria} · ${targetText || (t('bucketYearUnset') || '미지정')}`}
                          onClick={() => goBucketEdit(item.id)}
                        >
                          <span className="bk-row-title" data-testid={`bucket-row-title-${item.id}`}>
                            {item.title || '—'}
                          </span>
                          <span className="bk-row-meta">
                            <span className="bk-smart-dots" data-count={filled} aria-hidden="true">
                              {BUCKET_SMART_FIELDS.map((field, index) => (
                                <span
                                  key={field}
                                  className={`bk-dot${index < filled ? ' is-on' : ''}`}
                                />
                              ))}
                            </span>
                            <span
                              className={`bk-row-target${targetText ? '' : ' is-unset'}`}
                              data-testid={`bucket-row-target-${item.id}`}
                            >
                              {targetText || t('bucketYearUnset') || '미지정'}
                            </span>
                          </span>
                        </button>
                      </div>
                    );
                  })}
                </div>
              ) : hasAnyItems ? (
                <div className="bk-empty" data-testid="bucket-empty" data-kind="nomatch">
                  <p className="bk-empty-ico" aria-hidden="true">
                    🔍
                  </p>
                  <p className="bk-empty-desc">
                    {t('bucketEmptyNoMatch') ||
                      '조건에 맞는 항목이 없어요. 필터를 바꾸거나 초기화해 보세요.'}
                  </p>
                  <button
                    type="button"
                    className="bk-btn bk-empty-btn"
                    data-testid="bucket-empty-reset"
                    onClick={resetFilters}
                  >
                    {t('bucketResetFilter') || '초기화'}
                  </button>
                </div>
              ) : (
                <div className="bk-empty" data-testid="bucket-empty" data-kind="nodata">
                  <p className="bk-empty-ico" aria-hidden="true">
                    🪣
                  </p>
                  <p className="bk-empty-desc">
                    {t('bucketEmpty') || '아직 버킷리스트 항목이 없어요. 첫 목표를 추가해 보세요.'}
                  </p>
                  <button
                    type="button"
                    className="bk-btn bk-empty-btn"
                    data-testid="bucket-empty-add"
                    onClick={() => goBucketEdit()}
                  >
                    {t('bucketAddFirst') || '+ 첫 목표 추가'}
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      ) : null}
    </section>
  );
}
