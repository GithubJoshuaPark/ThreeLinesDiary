/**
 * 🪣 버킷리스트 — PR #77 (2단계 화면 · CRUD · 겸손한 미니 대시보드 · Lexical compact)
 *
 *  · 라우트: `?view=bucket` · `/bucket.html` (routing.ts · App.tsx lazy 청크 · MoreSheet `🪣 버킷리스트`).
 *  · 로그인 사용자 전용 가드 — WriteView · TimesheetView 와 동일한 `AuthModal(forced: true)` 패턴.
 *  · 저장소: PR #76 `src/lib/bucketStore.ts` — IndexedDB `tld_bucket_v1` (items · tokenIndex).
 *  · 겸손한 미니 대시보드 `BucketMiniDashboard` — 외부 라이브러리 0B · 순수 SVG/CSS.
 *  · 극단적 단순 UI — TimesheetView / TimesheetManageView 와 같은 좌우 8px 와이드 모바일 UI ·
 *    카드 중첩 0 · 1px hairline 행 · 한 줄 가로 스크롤 칩 바 · 라이트/다크 대응.
 *  · 목록: [기표 1탭 순환] [A/B/C 1탭 순환] 한 줄 제목 + 오른쪽 S·M·A·R·T 5점 미니 도트 + 목표 시점.
 *  · 작성/수정 바텀 시트: 한 줄 제목 · 유연한 targetYear · 접이식 S.M.A.R.T. 5칸 ·
 *    본문 `LexicalForThreeLines (mode="compact")` — `React.lazy()` 별도 청크(메인 번들 Lexical 유입 0).
 *  · 명사 토큰 검색(200ms 디바운스) · Top 12 자주 쓴 명사 토큰 칩 · 동적 연도 필터 칩.
 */
import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import BucketMiniDashboard from '../components/bucket/BucketMiniDashboard';
import MoreDotsIcon from '../components/common/MoreDotsIcon';
import { LazyLexicalForThreeLines } from '../components/editor/lazyLexicalForThreeLines';
import { useApp } from '../context/AppContext';
import { useAuthContext } from '../context/AuthContext';
import {
  countBucketByYear,
  deleteBucketItem,
  getTopBucketTokens,
  listBucketItems,
  saveBucketItem,
} from '../lib/bucketStore';
import {
  BUCKET_SMART_FIELDS,
  TIMESHEET_STATUS_META,
  countSmartFilled,
  emptyBucketSmart,
  isBucketTargetTime,
  isBucketTargetYear,
  nextTimesheetPriority,
  nextTimesheetStatus,
  type BucketItem,
  type BucketSmart,
  type BucketSmartField,
  type BucketTokenCount,
  type BucketYearSummary,
  type TimesheetPriority,
  type TimesheetStatus,
} from '../types/bucket';
import '../styles/bucket.css';

type Phase = 'checking' | 'locked' | 'ready';
type YearFilter = 'all' | number | 'none';
type StatusFilter = 'all' | TimesheetStatus;

const SEARCH_DEBOUNCE_MS = 200;
const TOP_TOKEN_LIMIT = 12;
const BUCKET_BODY_MAX_LENGTH = 2000;
const EMPTY_YEAR_SUMMARY: BucketYearSummary = { total: 0, unset: 0, years: [] };

const SMART_TEXT_FIELDS: ReadonlyArray<{
  field: Exclude<BucketSmartField, 'targetTime'>;
  labelKey: string;
  placeholderKey: string;
  testId: string;
  fallbackLabel: string;
  fallbackPh: string;
}> = [
  {
    field: 'specific',
    labelKey: 'bucketSmartSpecificLabel',
    placeholderKey: 'bucketSmartSpecificPlaceholder',
    testId: 'bucket-smart-specific',
    fallbackLabel: 'S · Specific — 무엇을 구체적으로?',
    fallbackPh: '이루고 싶은 일',
  },
  {
    field: 'measurable',
    labelKey: 'bucketSmartMeasurableLabel',
    placeholderKey: 'bucketSmartMeasurablePlaceholder',
    testId: 'bucket-smart-measurable',
    fallbackLabel: 'M · Measurable — 어떤 기준·숫자로 확인?',
    fallbackPh: '확인할 수 있는 기준이나 숫자',
  },
  {
    field: 'actionable',
    labelKey: 'bucketSmartActionableLabel',
    placeholderKey: 'bucketSmartActionablePlaceholder',
    testId: 'bucket-smart-actionable',
    fallbackLabel: 'A · Actionable — 당장 할 수 있는 행동은?',
    fallbackPh: '바로 시작할 수 있는 첫 행동',
  },
  {
    field: 'reasonable',
    labelKey: 'bucketSmartReasonableLabel',
    placeholderKey: 'bucketSmartReasonablePlaceholder',
    testId: 'bucket-smart-reasonable',
    fallbackLabel: 'R · Reasonable — 왜 나에게 중요한가? (동기)',
    fallbackPh: '나에게 중요한 이유',
  },
];

/** 목록 오른쪽 목표 시점 표기 — `2028-12` → `2028.12`, `2030` → `2030`, 없으면 `''` */
function targetTextOf(item: BucketItem): string {
  const time = item.smart.targetTime.trim();
  if (time) return time.replace(/-/g, '.');
  if (item.targetYear !== null) return String(item.targetYear);
  return '';
}

export default function BucketView() {
  const {
    goDiary,
    openMore,
    isMoreOpen,
    openAuth,
    authForced,
    typingFxEnabled,
    showToast,
    t,
  } = useApp();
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

  /* ── 작성/수정 바텀 시트 상태 ─────────────────────────────────────────── */
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [targetYearInput, setTargetYearInput] = useState('');
  const [draftStatus, setDraftStatus] = useState<TimesheetStatus>('planned');
  const [draftPriority, setDraftPriority] = useState<TimesheetPriority>(null);
  const [smart, setSmart] = useState<BucketSmart>(() => emptyBucketSmart());
  const [smartOpen, setSmartOpen] = useState(false);
  const [initialBody, setInitialBody] = useState<{ plainText: string; lexicalJson: string }>({
    plainText: '',
    lexicalJson: '',
  });
  const bodyRef = useRef<{ plainText: string; lexicalJson: string }>({ plainText: '', lexicalJson: '' });
  const [saving, setSaving] = useState(false);
  const [deleteArmed, setDeleteArmed] = useState(false);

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
      if (!authForced) openAuth({ forced: true });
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

  /* ── 삭제 2탭 확인 — 4초 뒤 자동 해제 ────────────────────────────────── */
  useEffect(() => {
    if (!deleteArmed) return undefined;
    const id = window.setTimeout(() => setDeleteArmed(false), 4000);
    return () => window.clearTimeout(id);
  }, [deleteArmed]);

  /* ── 시트 ESC 닫기 ──────────────────────────────────────────────────── */
  useEffect(() => {
    if (!editorOpen) return undefined;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !saving) setEditorOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [editorOpen, saving]);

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

  /* ── 작성/수정 바텀 시트 열기 ─────────────────────────────────────────── */
  const openEditor = useCallback((item: BucketItem | null) => {
    const nextSmart = item ? { ...item.smart } : emptyBucketSmart();
    setEditingId(item?.id ?? null);
    setTitle(item?.title ?? '');
    setTargetYearInput(item && item.targetYear !== null ? String(item.targetYear) : '');
    setDraftStatus(item?.status ?? 'planned');
    setDraftPriority(item?.priority ?? null);
    setSmart(nextSmart);
    setSmartOpen(!!item && countSmartFilled(nextSmart) > 0);
    setDeleteArmed(false);
    setInitialBody({
      plainText: item?.plainText ?? '',
      lexicalJson: item?.lexicalJson ?? '',
    });
    bodyRef.current = {
      plainText: item?.plainText ?? '',
      lexicalJson: item?.lexicalJson ?? '',
    };
    setEditorOpen(true);
  }, []);

  const closeEditor = useCallback(() => {
    if (saving) return;
    setEditorOpen(false);
    setDeleteArmed(false);
  }, [saving]);

  const updateSmart = useCallback((field: BucketSmartField, value: string) => {
    setSmart((prev) => ({ ...prev, [field]: value }));
  }, []);

  /* ── 저장 (생성/수정) ─────────────────────────────────────────────────── */
  const handleSave = useCallback(async () => {
    if (saving) return;
    const titleTrim = title.trim();
    if (!titleTrim) {
      showToast(t('bucketTitleRequired') || '제목을 적어 주세요.', { type: 'warning' });
      return;
    }

    const tyRaw = targetYearInput.trim();
    let targetYearParam: number | null | undefined;
    if (tyRaw === '') {
      /* 비우면 S.M.A.R.T. Time 의 연도를 따라간다(Time 도 비면 미지정 null) */
      targetYearParam = smart.targetTime.trim() ? undefined : null;
    } else {
      const n = Number(tyRaw);
      if (!isBucketTargetYear(n)) {
        showToast(t('bucketTargetYearInvalid') || '목표 연도는 1900~2200 사이의 네 자리 숫자여야 해요.', {
          type: 'warning',
        });
        return;
      }
      targetYearParam = n;
    }

    if (!isBucketTargetTime(smart.targetTime)) {
      showToast(
        t('bucketTargetTimeInvalid') || '목표 시점은 YYYY · YYYY-MM · YYYY-MM-DD 형식이어야 해요.',
        { type: 'warning' },
      );
      return;
    }

    setSaving(true);
    try {
      await saveBucketItem({
        ...(editingId ? { id: editingId } : {}),
        title: titleTrim,
        plainText: bodyRef.current.plainText,
        lexicalJson: bodyRef.current.lexicalJson,
        ...(targetYearParam !== undefined ? { targetYear: targetYearParam } : {}),
        status: draftStatus,
        priority: draftPriority,
        smart: { ...smart },
      });
      setEditorOpen(false);
      setDeleteArmed(false);
      refresh();
      showToast(t('bucketSavedToast') || '버킷리스트에 저장했어요', { type: 'success' });
    } catch {
      showToast(t('bucketSaveFailedToast') || '저장하지 못했어요', { type: 'error' });
    } finally {
      setSaving(false);
    }
  }, [saving, title, targetYearInput, smart, editingId, draftStatus, draftPriority, refresh, showToast, t]);

  /* ── 삭제 — 인라인 2탭 확인 ──────────────────────────────────────────── */
  const handleDeleteTap = useCallback(async () => {
    if (!editingId || saving) return;
    if (!deleteArmed) {
      setDeleteArmed(true);
      return;
    }
    setSaving(true);
    try {
      await deleteBucketItem(editingId);
      setEditorOpen(false);
      setDeleteArmed(false);
      refresh();
      showToast(t('bucketDeletedToast') || '버킷리스트에서 삭제했어요', { type: 'info' });
    } catch {
      showToast(t('bucketDeleteFailedToast') || '삭제하지 못했어요', { type: 'error' });
    } finally {
      setSaving(false);
    }
  }, [editingId, saving, deleteArmed, refresh, showToast, t]);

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

  const smartFilled = countSmartFilled(smart);
  const showBody = phase === 'ready' && !!uid;
  const hasAnyItems = allItems.length > 0;
  const resultText = t('bucketResultCount', { count: items.length }) || `${items.length}개`;
  const editing = editingId !== null;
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
            onClick={() => openEditor(null)}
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
            onClick={() => openAuth({ forced: true })}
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
                          onClick={() => openEditor(item)}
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
                    onClick={() => openEditor(null)}
                  >
                    {t('bucketAddFirst') || '+ 첫 목표 추가'}
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      ) : null}

      {/* ── 작성/수정 바텀 시트 ───────────────────────────────────────────── */}
      <div
        className={`fs-backdrop bk-sheet-backdrop${editorOpen ? ' open' : ''}`}
        data-testid="bucket-editor-backdrop"
        aria-hidden={!editorOpen}
        onClick={(event) => {
          if (event.target === event.currentTarget) closeEditor();
        }}
      >
        <section
          className="fs-sheet bk-sheet"
          role="dialog"
          aria-modal="true"
          aria-label={editing ? t('bucketEditorEdit') || '버킷리스트 수정' : t('bucketEditorNew') || '새 버킷리스트'}
          data-testid="bucket-editor"
          data-editing={editing ? '1' : '0'}
          data-menu-bold="1"
        >
          {editorOpen ? (
            <>
              <header className="bk-sheet-head">
                <h2 className="bk-sheet-title" data-testid="bucket-editor-title">
                  {editing
                    ? t('bucketEditorEdit') || '버킷리스트 수정'
                    : t('bucketEditorNew') || '새 버킷리스트'}
                </h2>
                <button
                  type="button"
                  className="bk-btn bk-sheet-close"
                  data-testid="bucket-editor-close"
                  aria-label={t('close') || '닫기'}
                  onClick={closeEditor}
                  disabled={saving}
                >
                  {t('close') || '닫기'}
                </button>
              </header>

              <div className="bk-sheet-body">
                <label className="bk-field">
                  <span className="bk-field-label">{t('bucketTitleInputLabel') || '제목'}</span>
                  <input
                    type="text"
                    className="bk-input"
                    data-testid="bucket-title-input"
                    value={title}
                    onChange={(event) => setTitle(event.target.value)}
                    placeholder={t('bucketTitlePlaceholder') || '예: 가족과 성지순례 다녀오기'}
                    maxLength={120}
                    autoComplete="off"
                  />
                </label>

                <label className="bk-field">
                  <span className="bk-field-label">{t('bucketTargetYearLabel') || '목표 연도'}</span>
                  <input
                    type="text"
                    inputMode="numeric"
                    pattern="[0-9]*"
                    className="bk-input bk-input-year"
                    data-testid="bucket-target-year-input"
                    value={targetYearInput}
                    onChange={(event) => setTargetYearInput(event.target.value)}
                    placeholder={t('bucketTargetYearPlaceholder') || '예: 2030 (비우면 미지정)'}
                    maxLength={4}
                    autoComplete="off"
                  />
                  <span className="bk-field-hint">
                    {t('bucketTargetYearHint') || '비워 두면 S.M.A.R.T. Time 의 연도를 따라가요'}
                  </span>
                </label>

                <div className="bk-edit-badges">
                  <button
                    type="button"
                    className="bk-btn bk-cycle-btn bk-cycle-status"
                    data-testid="bucket-edit-status"
                    data-status={draftStatus}
                    aria-label={
                      t('bucketStatusAria', { status: statusLabel(draftStatus) }) ||
                      `기표 ${statusLabel(draftStatus)} · 탭해서 바꾸기`
                    }
                    onClick={() => setDraftStatus((s) => nextTimesheetStatus(s))}
                  >
                    <span className="bk-cycle-glyph" aria-hidden="true">
                      {TIMESHEET_STATUS_META[draftStatus].glyph}
                    </span>
                    <span>{statusLabel(draftStatus)}</span>
                  </button>
                  <button
                    type="button"
                    className={`bk-btn bk-cycle-btn bk-cycle-prio${draftPriority ? ' has-prio' : ''}`}
                    data-testid="bucket-edit-priority"
                    data-priority={draftPriority ?? ''}
                    aria-label={
                      draftPriority
                        ? `${t('bucketPriorityAria', { priority: draftPriority }) || `우선순위 ${draftPriority}`}`
                        : `${t('bucketPriorityNone') || '우선순위 없음'} · 탭해서 바꾸기`
                    }
                    onClick={() => setDraftPriority((p) => nextTimesheetPriority(p))}
                  >
                    {draftPriority ? null : (
                      <span className="bk-cycle-glyph" aria-hidden="true">
                        ·
                      </span>
                    )}
                    <span>
                      {draftPriority
                        ? `${t('bucketPriorityLabel') || '우선순위'} ${draftPriority}`
                        : t('bucketPriorityNone') || '우선순위 없음'}
                    </span>
                  </button>
                </div>

                <div className="bk-field">
                  <span className="bk-field-label">{t('bucketBodyLabel') || '본문'}</span>
                  <div className="bk-lexical" data-testid="bucket-lexical">
                    <Suspense fallback={<div className="bk-lexical-fallback" aria-hidden="true" />}>
                      <LazyLexicalForThreeLines
                        mode="compact"
                        compactToolbarHideDelay={280}
                        initialPlainText={initialBody.plainText}
                        initialLexicalJson={initialBody.lexicalJson || undefined}
                        placeholder={t('bucketBodyPlaceholder') || '이루고 싶은 일을 자유롭게 적어 보세요…'}
                        maxLength={BUCKET_BODY_MAX_LENGTH}
                        ariaLabel={t('bucketBodyAria') || '버킷리스트 본문'}
                        className="bk-lexical-editor"
                        typingFxEnabled={typingFxEnabled}
                        onChange={(payload) => {
                          bodyRef.current = {
                            plainText: payload.plainText,
                            lexicalJson: payload.lexicalJson,
                          };
                        }}
                      />
                    </Suspense>
                  </div>
                </div>

                {/* 접이식 S.M.A.R.T. 5칸 */}
                <div className="bk-smart" data-testid="bucket-smart" data-open={smartOpen ? '1' : '0'}>
                  <button
                    type="button"
                    className="bk-btn bk-smart-toggle"
                    data-testid="bucket-smart-toggle"
                    aria-expanded={smartOpen}
                    aria-controls="bucketSmartPanel"
                    onClick={() => setSmartOpen((v) => !v)}
                  >
                    <span className="bk-smart-toggle-label">
                      {t('bucketSmartTitle') || 'S.M.A.R.T. 지표'}
                    </span>
                    <span className="bk-smart-toggle-count" data-testid="bucket-smart-count">
                      {t('bucketSmartCount', { count: smartFilled }) || `${smartFilled}/5`}
                    </span>
                    <span className={`bk-smart-chev${smartOpen ? ' is-open' : ''}`} aria-hidden="true">
                      ›
                    </span>
                    <span className="bk-sr-only">
                      {smartOpen
                        ? t('bucketSmartHide') || 'S.M.A.R.T. 접기'
                        : t('bucketSmartShow') || 'S.M.A.R.T. 펼치기'}
                    </span>
                  </button>

                  {smartOpen ? (
                    <div className="bk-smart-panel" id="bucketSmartPanel" data-testid="bucket-smart-panel">
                      {SMART_TEXT_FIELDS.map((cfg) => (
                        <label key={cfg.field} className="bk-field bk-smart-field">
                          <span className="bk-field-label">
                            {t(cfg.labelKey) || cfg.fallbackLabel}
                          </span>
                          <input
                            type="text"
                            className="bk-input"
                            data-testid={cfg.testId}
                            value={smart[cfg.field]}
                            onChange={(event) => updateSmart(cfg.field, event.target.value)}
                            placeholder={t(cfg.placeholderKey) || cfg.fallbackPh}
                            maxLength={240}
                            autoComplete="off"
                          />
                        </label>
                      ))}
                      <label className="bk-field bk-smart-field">
                        <span className="bk-field-label">
                          {t('bucketSmartTimeLabel') ||
                            'T · Time — 성취 체크 목표 시점 (YYYY · YYYY-MM · YYYY-MM-DD)'}
                        </span>
                        <input
                          type="text"
                          className="bk-input"
                          data-testid="bucket-smart-targetTime"
                          value={smart.targetTime}
                          onChange={(event) => updateSmart('targetTime', event.target.value)}
                          placeholder={t('bucketSmartTimePlaceholder') || '예: 2030 · 2030-12 · 2030-12-31'}
                          maxLength={10}
                          inputMode="numeric"
                          autoComplete="off"
                        />
                      </label>
                    </div>
                  ) : null}
                </div>
              </div>

              <footer className="bk-sheet-footer">
                {editing ? (
                  <button
                    type="button"
                    className={`bk-btn bk-delete-btn${deleteArmed ? ' is-armed' : ''}`}
                    data-testid="bucket-delete-btn"
                    data-confirm={deleteArmed ? '1' : '0'}
                    disabled={saving}
                    onClick={() => void handleDeleteTap()}
                  >
                    {deleteArmed
                      ? t('bucketDeleteConfirm') || '정말 삭제할까요? 다시 탭하면 삭제'
                      : t('bucketDelete') || '삭제'}
                  </button>
                ) : null}
                <button
                  type="button"
                  className="bk-btn bk-cancel-btn"
                  data-testid="bucket-cancel-btn"
                  disabled={saving}
                  onClick={closeEditor}
                >
                  {t('bucketCancel') || '취소'}
                </button>
                <button
                  type="button"
                  className="bk-btn bk-save-btn"
                  data-testid="bucket-save-btn"
                  disabled={saving}
                  onClick={() => void handleSave()}
                >
                  {t('bucketSave') || '저장'}
                </button>
              </footer>
            </>
          ) : null}
        </section>
      </div>
    </section>
  );
}
