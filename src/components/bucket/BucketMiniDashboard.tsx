/**
 * 버킷리스트 겸손한 미니 대시보드 — PR #77
 *
 *  · 외부 차트 라이브러리 0B — 순수 SVG(달성 링) + CSS(상태 스택 바 · 연도별 타임라인 미니 바).
 *  · ① 달성 링(52px SVG): `✓ 완료 / 전체` 은은한 민트 링 + 가운데 퍼센트.
 *  · ② 상태 5종 얇은 스택 바(6px): `○ 예정 · • 진행 · ✓ 완료 · → 이월 · × 취소` 비율.
 *       막대 조각(또는 아래 범례)을 탭하면 그 상태 필터를 즉시 토글한다(활성 조각은 민트 링).
 *  · ③ 연도별 타임라인 미니 바: `countBucketByYear()` 가 실제 저장된 연도만 동적으로 넘긴다.
 *       바를 탭하면 해당 연도(또는 `미지정`) 필터를 즉시 토글한다.
 *  · ④ `📊 현황 보기` 원탭 접기/펼치기 — 목록에만 집중하고 싶을 때 가볍게 접는다.
 *
 *  색·스타일은 모두 `src/styles/bucket.css` 의 `[data-view="bucket"]` 스코프(.bk-*)에만 둔다.
 */
import { useState } from 'react';
import { TIMESHEET_STATUS_META } from '../../types/bucket';
import type { BucketItem, BucketYearSummary, TimesheetStatus } from '../../types/bucket';

/** 스택 바 · 범례 표시 순서 — ○ 예정 → • 진행 → ✓ 완료 → → 이월 → × 취소 */
export const BUCKET_DASHBOARD_STATUS_ORDER: readonly TimesheetStatus[] = [
  'planned',
  'in_progress',
  'done',
  'forwarded',
  'canceled',
];

export interface BucketMiniDashboardProps {
  /** 전체 버킷 항목(필터 무관) — 링·스택 바·연도 바는 항상 전체 현황을 보여 준다. */
  items: BucketItem[];
  /** `countBucketByYear()` 결과 — 실제 저장된 연도만 오름차순 + 미지정 건수. */
  yearSummary: BucketYearSummary;
  /** 현재 적용된 상태 필터 (`all` 또는 기표 5종 하나) */
  statusFilter: 'all' | TimesheetStatus;
  /** 현재 적용된 목표 연도 필터 (`all` · 정수 · `'none'`) */
  yearFilter: 'all' | number | 'none';
  /** 기표 5종의 표시 이름(현재 UI 언어) */
  statusLabel: (status: TimesheetStatus) => string;
  t: (key: string, vars?: Record<string, unknown>) => string;
  onToggleStatus: (status: TimesheetStatus) => void;
  onToggleYear: (year: number | 'none') => void;
}

export default function BucketMiniDashboard({
  items,
  yearSummary,
  statusFilter,
  yearFilter,
  statusLabel,
  t,
  onToggleStatus,
  onToggleYear,
}: BucketMiniDashboardProps) {
  const [open, setOpen] = useState(true);

  const total = items.length;
  const counts: Record<TimesheetStatus, number> = {
    planned: 0,
    in_progress: 0,
    done: 0,
    forwarded: 0,
    canceled: 0,
  };
  for (const item of items) counts[item.status] += 1;
  const done = counts.done;
  const percent = total > 0 ? Math.round((done / total) * 100) : 0;

  /* 달성 링 — 반지름 21 · 둘레 2πr (viewBox 52×52 · stroke 5) */
  const RING_R = 21;
  const RING_C = 2 * Math.PI * RING_R;
  const ringDash = total > 0 ? (RING_C * done) / total : 0;

  const years = yearSummary.years;
  const hasUnset = yearSummary.unset > 0;
  const maxYearCount = Math.max(
    1,
    ...years.map((y) => y.count),
    hasUnset ? yearSummary.unset : 0,
  );
  const barHeight = (count: number) => Math.max(6, Math.round((count / maxYearCount) * 30));

  const ringAria =
    t('bucketDashboardRingAria', { percent, done, total }) ||
    `달성률 ${percent}% — 완료 ${done} / 전체 ${total}`;
  const statusFilterAria = t('bucketStatusFilterAria') || '상태 필터';
  const yearFilterAria = t('bucketYearFilterAria') || '목표 연도 필터';

  return (
    <section
      className="bk-dash"
      data-testid="bucket-dashboard"
      data-open={open ? '1' : '0'}
      data-total={total}
      data-done={done}
      data-percent={percent}
      aria-labelledby="bucketDashTitle"
    >
      <header className="bk-dash-head">
        <div className="bk-dash-ring" role="img" data-testid="bucket-dash-ring" aria-label={ringAria}>
          <svg viewBox="0 0 52 52" width="52" height="52" aria-hidden="true" focusable="false">
            <circle className="bk-ring-track" cx="26" cy="26" r={RING_R} />
            <circle
              className="bk-ring-fill"
              data-testid="bucket-dash-ring-arc"
              cx="26"
              cy="26"
              r={RING_R}
              strokeDasharray={`${RING_C} ${RING_C}`}
              strokeDashoffset={RING_C - ringDash}
              transform="rotate(-90 26 26)"
            />
          </svg>
          <span className="bk-ring-pct" data-testid="bucket-dash-percent">
            {percent}%
          </span>
        </div>

        <div className="bk-dash-summary">
          <h2 className="bk-dash-title" id="bucketDashTitle">
            {t('bucketDashboardTitle') || '현황'}
          </h2>
          <p className="bk-dash-achv">
            <span>{t('bucketDashboardAchievement') || '✓ 완료 / 전체'}</span>{' '}
            <b data-testid="bucket-dash-done">{done}</b>
            <span aria-hidden="true"> / </span>
            <b data-testid="bucket-dash-total">{total}</b>
          </p>
        </div>

        <button
          type="button"
          className="bk-btn bk-dash-toggle"
          data-testid="bucket-dash-toggle"
          aria-expanded={open}
          aria-controls="bucketDashBody"
          onClick={() => setOpen((v) => !v)}
        >
          {open
            ? t('bucketDashboardToggleClose') || '📊 현황 접기'
            : t('bucketDashboardToggleOpen') || '📊 현황 보기'}
        </button>
      </header>

      {open ? (
        <div className="bk-dash-body" id="bucketDashBody" data-testid="bucket-dash-body">
          {/* ② 상태 5종 얇은 스택 바 — 조각 탭 → 상태 필터 토글 */}
          <div className="bk-dash-row">
            <div className="bk-dash-label">{t('bucketDashboardStatusTitle') || '상태'}</div>
            <div className="bk-stack" role="group" aria-label={statusFilterAria} data-testid="bucket-stack-bar">
              {BUCKET_DASHBOARD_STATUS_ORDER.map((status) => {
                const count = counts[status];
                if (count <= 0) return null;
                const active = statusFilter === status;
                const label = statusLabel(status);
                return (
                  <button
                    key={status}
                    type="button"
                    className={`bk-btn bk-stack-seg${active ? ' is-active' : ''}`}
                    style={{ flexGrow: count, flexBasis: 0 }}
                    data-testid={`bucket-status-seg-${status}`}
                    data-status={status}
                    data-count={count}
                    aria-pressed={active}
                    aria-label={
                      t('bucketDashboardStatusAria', { status: label, count }) || `${label} · ${count}개`
                    }
                    title={`${TIMESHEET_STATUS_META[status].glyph} ${label} · ${count}`}
                    onClick={() => onToggleStatus(status)}
                  >
                    <span className={`bk-stack-piece bk-piece-${status}`} aria-hidden="true" />
                  </button>
                );
              })}
            </div>
            <div className="bk-status-legend" role="group" aria-label={statusFilterAria}>
              {BUCKET_DASHBOARD_STATUS_ORDER.map((status) => {
                const count = counts[status];
                const active = statusFilter === status;
                const label = statusLabel(status);
                return (
                  <button
                    key={status}
                    type="button"
                    className={`bk-btn bk-legend-item${active ? ' is-active' : ''}${count === 0 ? ' is-zero' : ''}`}
                    data-testid={`bucket-status-legend-${status}`}
                    data-status={status}
                    data-count={count}
                    aria-pressed={active}
                    aria-label={
                      t('bucketDashboardStatusAria', { status: label, count }) || `${label} · ${count}개`
                    }
                    onClick={() => onToggleStatus(status)}
                  >
                    <span className="bk-legend-glyph" aria-hidden="true">
                      {TIMESHEET_STATUS_META[status].glyph}
                    </span>
                    <span className="bk-legend-count">{count}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* ③ 연도별 타임라인 미니 바 — 바 탭 → 연도 필터 토글 */}
          {years.length > 0 || hasUnset ? (
            <div className="bk-dash-row">
              <div className="bk-dash-label">{t('bucketDashboardYearTitle') || '연도별 타임라인'}</div>
              <div className="bk-years" role="group" aria-label={yearFilterAria} data-testid="bucket-year-bars">
                {years.map((y) => {
                  const active = yearFilter === y.year;
                  const yearText = String(y.year);
                  return (
                    <button
                      key={y.year}
                      type="button"
                      className={`bk-btn bk-year-bar${active ? ' is-active' : ''}`}
                      data-testid={`bucket-year-bar-${y.year}`}
                      data-year={y.year}
                      data-count={y.count}
                      aria-pressed={active}
                      aria-label={
                        t('bucketDashboardYearAria', { year: yearText, count: y.count }) ||
                        `${yearText} · ${y.count}개`
                      }
                      onClick={() => onToggleYear(y.year)}
                    >
                      <span
                        className="bk-year-bar-fill"
                        style={{ height: `${barHeight(y.count)}px` }}
                        aria-hidden="true"
                      />
                      <span className="bk-year-bar-label">{y.year}</span>
                    </button>
                  );
                })}
                {hasUnset ? (
                  <button
                    type="button"
                    className={`bk-btn bk-year-bar bk-year-bar-none${yearFilter === 'none' ? ' is-active' : ''}`}
                    data-testid="bucket-year-bar-none"
                    data-year="none"
                    data-count={yearSummary.unset}
                    aria-pressed={yearFilter === 'none'}
                    aria-label={
                      t('bucketDashboardYearAria', {
                        year: t('bucketYearUnset') || '미지정',
                        count: yearSummary.unset,
                      }) || `미지정 · ${yearSummary.unset}개`
                    }
                    onClick={() => onToggleYear('none')}
                  >
                    <span
                      className="bk-year-bar-fill"
                      style={{ height: `${barHeight(yearSummary.unset)}px` }}
                      aria-hidden="true"
                    />
                    <span className="bk-year-bar-label">{t('bucketYearUnset') || '미지정'}</span>
                  </button>
                ) : null}
              </div>
            </div>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
