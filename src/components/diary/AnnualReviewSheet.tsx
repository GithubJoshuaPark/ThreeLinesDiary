import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useApp } from '../../context/AppContext';
import { useDiaryContext } from '../../context/DiaryContext';
import { monthName } from '../../lib/cardI18n';
import { dateFromKey } from '../../lib/diaryStorage';
import { buildAnnualReport, deltaInfo } from '../../lib/reviewStats';
import {
  annualReviewFilename,
  downloadPngBlob,
  renderAnnualCard,
  shareReviewCard,
} from '../../lib/reviewCard';

export interface AnnualReviewSheetProps {
  open: boolean;
  onClose: () => void;
}

interface AnnualCardState {
  blob: Blob;
  url: string;
  filename: string;
}

interface SheetState {
  /** 실제로 계산·그리기가 시작된 상태인지 (open prop 이 바뀐 프레임의 경합을 막는다) */
  active: boolean;
  y: number;
  m: number;
}

/**
 * 📊 월간 비교 · 연간 회고 시트 — 라이브 `#annualReviewBackdrop` (js/diary-app.js
 * collectDayRecords ~ shareAnnualCard · openAnnualReview ~ openAnnualReview) 이관 (Step 4).
 *
 *  · 연도 이동(‹ › · 2000~현재) · 이번 달 vs 지난 달 비교 4지표(작성 일수·줄 수·프랭클린 완료·최장 연속)
 *  · 12개월 미니 막대 그래프(막대 탭 → 그 달 선택 · 선택 달 기준 비교/카드 갱신)
 *  · 연간 회고 카드 1080×1350 PNG 미리보기 · 공유(navigator.share → PNG 저장 폴백) · PNG 저장
 *  집계는 `src/lib/reviewStats.ts`, 카드 그림은 `src/lib/reviewCard.ts` (`renderAnnualCard`).
 *  AppLayout 의 MoreSheet `📊 월간 비교 · 연간 회고` 항목(diary 뷰)으로 열린다.
 *  PR #84 — 모든 문구·PNG 카드 내부 문구·파일명을 t()/lang 으로 다국어화 (ko/en/ja).
 */
export default function AnnualReviewSheet({ open, onClose }: AnnualReviewSheetProps) {
  const { t, lang } = useApp();
  const { flush, today } = useDiaryContext();
  const now = dateFromKey(today);
  const curY = now.getFullYear();
  const curM = now.getMonth();

  const [sheet, setSheet] = useState<SheetState>(() => ({ active: false, y: curY, m: curM }));
  const [card, setCard] = useState<AnnualCardState | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadingText, setLoadingText] = useState(() => t('reviewMaking'));
  const [status, setStatus] = useState('');
  const seqRef = useRef(0);
  const cardRef = useRef<AnnualCardState | null>(null);
  cardRef.current = card;
  const tRef = useRef(t);
  tRef.current = t;

  const revokeCard = useCallback((c: AnnualCardState | null) => {
    if (c && c.url) {
      try {
        URL.revokeObjectURL(c.url);
      } catch {
        /* ignore */
      }
    }
  }, []);

  // open prop → 실제 시트 상태(연도·달 = 오늘) 로 동기화 · 라이브 openAnnualReview 와 같이 열 때 flush()
  useEffect(() => {
    if (open) {
      try {
        flush();
      } catch {
        /* ignore */
      }
      const d = dateFromKey(today);
      setSheet({ active: true, y: d.getFullYear(), m: d.getMonth() });
    } else {
      setSheet((prev) => (prev.active ? { ...prev, active: false } : prev));
    }
  }, [open, flush, today]);

  const report = useMemo(
    () => (sheet.active ? buildAnnualReport(sheet.y, sheet.m) : null),
    [sheet.active, sheet.y, sheet.m],
  );

  // 카드 생성 — 연도·달·열림 상태·언어가 바뀔 때마다 다시 그린다 (라이브 refreshAnnualCard)
  useEffect(() => {
    if (!sheet.active) return undefined;
    setStatus('');
    const prevCard = cardRef.current;
    if (prevCard) revokeCard(prevCard);
    setCard(null);
    setLoading(true);
    setLoadingText(tRef.current('reviewMaking'));
    const seq = ++seqRef.current;
    const rep = buildAnnualReport(sheet.y, sheet.m);
    renderAnnualCard(rep, { lang, t: tRef.current })
      .then((blob) => {
        if (seq !== seqRef.current) return;
        if (!blob) throw new Error('empty-blob');
        const url = URL.createObjectURL(blob);
        setCard({ blob, url, filename: annualReviewFilename(sheet.y, tRef.current) });
        setLoading(false);
      })
      .catch((err) => {
        if (seq !== seqRef.current) return;
        try {
          console.warn('[AnnualReview] render failed', err);
        } catch {
          /* ignore */
        }
        setLoading(true);
        setLoadingText(tRef.current('annualRenderFail'));
      });
    return () => {
      seqRef.current += 1;
    };
  }, [sheet.active, sheet.y, sheet.m, revokeCard, lang]);

  useEffect(
    () => () => {
      revokeCard(cardRef.current);
      seqRef.current += 1;
    },
    [revokeCard],
  );

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const clampView = (y: number, m: number): { y: number; m: number } => {
    let ny = y;
    let nm = m;
    if (ny > curY) {
      ny = curY;
      nm = curM;
    }
    if (ny === curY && nm > curM) nm = curM;
    if (ny < 2000) ny = 2000;
    return { y: ny, m: nm };
  };

  const onPrevYear = () => {
    if (sheet.y <= 2000) return;
    setSheet((s) => ({ ...s, ...clampView(s.y - 1, s.m) }));
  };
  const onNextYear = () => {
    if (sheet.y >= curY) return;
    setSheet((s) => ({ ...s, ...clampView(s.y + 1, s.m) }));
  };
  const onPickMonth = (monthIdx: number) => {
    if (Number.isNaN(monthIdx)) return;
    setSheet((s) => ({ ...s, m: monthIdx }));
  };

  const onSave = () => {
    const cur = cardRef.current;
    if (!cur || !cur.blob) return;
    downloadPngBlob(cur.blob, cur.url, cur.filename);
    setStatus(t('reviewSavedPng'));
  };

  const arY = sheet.y;
  const arM = sheet.m;
  const yearLabel = t('annualYearLabel', { year: arY });
  const onShare = () => {
    const cur = cardRef.current;
    if (!cur || !cur.blob) return;
    void shareReviewCard({
      blob: cur.blob,
      url: cur.url,
      filename: cur.filename,
      title: t('annualShareTitle'),
      text: t('annualShareText', { year: yearLabel }),
      onStatus: setStatus,
      lang,
      t,
    });
  };

  const ready = !!card && !loading;
  const isCurrentMonth = arY === curY && arM === curM;
  const tLabel = monthName(arM + 1, lang, 'short');
  const pLabel = report ? monthName(report.prevMonth.month + 1, lang, 'short') : '';
  const compareTitle = isCurrentMonth
    ? t('annualCompareTitleNow')
    : t('annualCompareTitleMonths', { cur: tLabel, prev: pLabel });
  const prevYearLabel =
    report && report.prevMonth.year !== arY
      ? t('annualCompareSubPrev', { year: t('annualYearLabel', { year: report.prevMonth.year }), month: pLabel })
      : pLabel;
  const compareSub = report ? t('annualCompareSub', { year: yearLabel, cur: tLabel, prev: prevYearLabel }) : '';

  const compareRows = report
    ? [
        {
          key: 'days',
          label: t('annualMetricDays'),
          cur: report.targetMonth.daysWritten,
          prev: report.prevMonth.daysWritten,
          unit: t('annualUnitDay'),
        },
        {
          key: 'lines',
          label: t('annualMetricLines'),
          cur: report.targetMonth.totalLines,
          prev: report.prevMonth.totalLines,
          unit: t('annualUnitLine'),
        },
        {
          key: 'done',
          label: t('annualMetricDone'),
          cur: report.targetMonth.doneCount,
          prev: report.prevMonth.doneCount,
          unit: t('annualUnitDone'),
        },
        {
          key: 'streak',
          label: t('annualMetricStreak'),
          cur: report.targetMonth.longestStreak,
          prev: report.prevMonth.longestStreak,
          unit: t('annualUnitDay'),
        },
      ]
    : [];

  const maxDays = report ? Math.max(0, ...report.monthStats.map((mo) => mo.daysWritten)) : 0;
  const scaleMax = Math.max(31, maxDays);

  return (
    <div
      id="annualReviewBackdrop"
      className={`fs-backdrop${open ? ' open' : ''}`}
      role="dialog"
      aria-modal="true"
      aria-label={t('moreAnnual')}
      aria-hidden={!open}
      data-testid="annual-review-sheet"
      data-year={String(arY)}
      data-month={String(arM + 1)}
      data-card-ready={ready ? '1' : undefined}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="fs-sheet ar-sheet">
        <div className="fs-head">
          <h2 className="fs-title">{t('moreAnnual')}</h2>
          <button
            type="button"
            className="fs-close prj-btn"
            id="annualCloseBtn"
            aria-label={t('close')}
            onClick={onClose}
          >
            {t('close')}
          </button>
        </div>

        <div className="ar-year-nav">
          <button
            type="button"
            className="ar-nav-btn prj-btn"
            id="annualPrevYearBtn"
            aria-label={t('annualPrevYear')}
            disabled={arY <= 2000}
            onClick={onPrevYear}
          >
            ‹
          </button>
          <span className="ar-year-label" id="annualYearLabel" data-testid="annual-year-label">
            {yearLabel}
          </span>
          <button
            type="button"
            className="ar-nav-btn prj-btn"
            id="annualNextYearBtn"
            aria-label={t('annualNextYear')}
            disabled={arY >= curY}
            onClick={onNextYear}
          >
            ›
          </button>
        </div>

        <section className="ar-card" id="annualCompareCard" aria-label={t('annualCompareAria')}>
          <div className="ar-card-head">
            <h3 className="ar-card-title" id="annualCompareTitle" data-testid="annual-compare-title">
              {compareTitle}
            </h3>
            <span className="ar-card-sub" id="annualCompareSub">
              {compareSub}
            </span>
          </div>
          <div className="ar-cmp-list" id="annualCompareList">
            {compareRows.map((row) => {
              const d = deltaInfo(row.cur, row.prev);
              return (
                <div className="ar-cmp-row" key={row.key} data-metric={row.key}>
                  <span className="ar-cmp-label">{row.label}</span>
                  <span className="ar-cmp-vals">
                    <span className="ar-cmp-prev">
                      {row.prev}
                      {row.unit}
                    </span>
                    <span className="ar-cmp-arrow" aria-hidden="true">
                      →
                    </span>
                    <span className="ar-cmp-cur">
                      {row.cur}
                      {row.unit}
                    </span>
                  </span>
                  <span className={`ar-cmp-delta ${d.cls}`}>{d.text}</span>
                </div>
              );
            })}
          </div>
        </section>

        <section className="ar-card" aria-label={t('annualChartTitle')}>
          <div className="ar-card-head">
            <h3 className="ar-card-title">{t('annualChartTitle')}</h3>
            <span className="ar-card-sub" id="annualChartSub">
              {t('annualChartSub', { year: yearLabel })}
            </span>
          </div>
          <div className="ar-chart" id="annualChart" role="group" aria-label={t('annualChartAria')}>
            {(report ? report.monthStats : []).map((mo) => {
              const active = mo.month === arM;
              const moLabel = monthName(mo.month + 1, lang, 'short');
              return (
                <button
                  key={mo.month}
                  type="button"
                  className={`ar-bar prj-btn${active ? ' is-active' : ''}`}
                  data-month={String(mo.month)}
                  aria-pressed={active}
                  aria-label={t('annualBarAria', {
                    year: yearLabel,
                    month: moLabel,
                    days: mo.daysWritten,
                    selected: active ? t('annualBarSelected') : '',
                  })}
                  onClick={() => onPickMonth(mo.month)}
                >
                  <span className="ar-bar-val" data-fs-lock="1">
                    {mo.daysWritten}
                  </span>
                  <span className="ar-bar-track">
                    <span
                      className="ar-bar-fill"
                      style={{
                        height:
                          (mo.daysWritten > 0 ? Math.max(8, Math.round((mo.daysWritten / scaleMax) * 100)) : 0) +
                          '%',
                      }}
                    />
                  </span>
                  <span className="ar-bar-m" data-fs-lock="1">
                    {moLabel}
                  </span>
                </button>
              );
            })}
          </div>
        </section>

        <section className="ar-card" aria-label={t('annualCardAria')}>
          <div className="ar-card-head">
            <h3 className="ar-card-title" id="annualCardTitle">
              {t('annualCardTitle', { year: yearLabel })}
            </h3>
            <span className="ar-card-sub">1080×1350</span>
          </div>
          <div className="mr-preview-wrap ar-preview-wrap">
            {card ? (
              <img id="annualPreviewImg" className="mr-preview-img" src={card.url} alt={t('annualCardPreviewAlt')} />
            ) : null}
            {loading ? (
              <div id="annualLoading" className="mr-loading">
                {loadingText}
              </div>
            ) : null}
          </div>
          <div className="mr-actions">
            <button
              type="button"
              className="mr-action prj-btn prj-btn-primary"
              id="annualShareBtn"
              disabled={!ready}
              onClick={onShare}
            >
              {t('shareBtnShare')}
            </button>
            <button
              type="button"
              className="mr-action prj-btn"
              id="annualSaveBtn"
              disabled={!ready}
              onClick={onSave}
            >
              {t('reviewSavePng')}
            </button>
          </div>
          <p className="mr-status" id="annualStatus" role="status" aria-live="polite">
            {status}
          </p>
        </section>
      </div>
    </div>
  );
}
