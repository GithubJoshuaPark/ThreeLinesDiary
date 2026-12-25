import { useEffect, useMemo, useState } from 'react';
import { useApp } from '../../context/AppContext';
import {
  addDaysKey,
  calcBestStreak,
  calcStreak,
  dateFromKey,
  labelOfDate,
  pad2,
  MILESTONES,
  statusLabel,
} from '../../lib/diaryStorage';
import type { DayMark } from '../../types/diary';

/**
 * 📅 달력 시트 (Step 3 · index.html #calBackdrop 이관)
 *
 *  · 이번 달 작성 일수 · 연속 기록 · 이번 주(일~토) 프랭클린 실행 통계 · 최고 연속 배지(🌱3 🔥7 💎14 👑30 🏆60)
 *  · 월 이동(‹ ›) · 날짜 탭 → 그 날짜 일기 열기 · 오늘 표시 · 상태별 점(완료 금 · 진행 에메랄드 · 이월 라벤더 · 취소)
 *  · 가치관(사명) 한 문장(MissionModal 열기 — PR #33 프리미엄 수정 모달)
 */
export interface CalendarSheetProps {
  open: boolean;
  onClose: () => void;
  today: string;
  activeDateKey: string;
  dayMarks: Record<string, DayMark>;
  revision: number;
  mission: string;
  onPickDate: (dateKey: string) => void;
  onOpenMission: () => void;
  /** ✨ 이 달 회고 카드 — 그 달(0-based)을 넘겨 MonthlyReviewSheet 를 연다 */
  onOpenMonthlyReview?: (year: number, month: number) => void;
  /** 위에 월간 회고 시트가 열려 있으면 ESC 는 그쪽이 먼저 닫는다 */
  escapeSuspended?: boolean;
}

export default function CalendarSheet({
  open,
  onClose,
  today,
  activeDateKey,
  dayMarks,
  revision,
  mission,
  onPickDate,
  onOpenMission,
  onOpenMonthlyReview,
  escapeSuspended = false,
}: CalendarSheetProps) {
  const { t, lang } = useApp();
  const [view, setView] = useState<{ y: number; m: number }>(() => {
    const d = dateFromKey(activeDateKey || today);
    return { y: d.getFullYear(), m: d.getMonth() };
  });

  // 열릴 때(또는 보는 날짜가 바뀔 때) 그 달로 맞춘다
  useEffect(() => {
    if (!open) return;
    const d = dateFromKey(activeDateKey || today);
    setView({ y: d.getFullYear(), m: d.getMonth() });
  }, [open, activeDateKey, today]);

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !escapeSuspended) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose, escapeSuspended]);

  const { y: calY, m: calM } = view;
  const marks = dayMarks;
  void revision;

  const stats = useMemo(() => {
    const monthPrefix = calY + '-' + pad2(calM + 1) + '-';
    let written = 0;
    Object.keys(marks).forEach((dk) => {
      if (dk.indexOf(monthPrefix) === 0 && marks[dk].diary) written++;
    });
    const bestStreak = calcBestStreak(marks);
    const currentStreak = calcStreak(marks, today);
    // 이번 주(일~토) 프랭클린 실행 통계
    const base = dateFromKey(today);
    const sunKey = addDaysKey(today, -base.getDay());
    let recorded = 0;
    let cDone = 0;
    let cCarry = 0;
    let cDoing = 0;
    for (let w = 0; w < 7; w++) {
      const m = marks[addDaysKey(sunKey, w)];
      if (!m) continue;
      if (m.diary || m.status) recorded++;
      if (m.status === 'done') cDone++;
      else if (m.status === 'carry') cCarry++;
      else if (m.status === 'doing') cDoing++;
    }
    return { written, bestStreak, currentStreak, recorded, cDone, cCarry, cDoing };
  }, [marks, calY, calM, today]);

  const firstDow = new Date(calY, calM, 1).getDay();
  const daysIn = new Date(calY, calM + 1, 0).getDate();
  const total = Math.ceil((firstDow + daysIn) / 7) * 7;
  const cells: Array<{ blank: true } | { blank: false; dk: string; dayNum: number }> = [];
  for (let idx = 0; idx < total; idx++) {
    const dayNum = idx - firstDow + 1;
    if (dayNum < 1 || dayNum > daysIn) cells.push({ blank: true });
    else cells.push({ blank: false, dk: calY + '-' + pad2(calM + 1) + '-' + pad2(dayNum), dayNum });
  }

  const prevMonth = () => setView((v) => (v.m === 0 ? { y: v.y - 1, m: 11 } : { y: v.y, m: v.m - 1 }));
  const nextMonth = () => setView((v) => (v.m === 11 ? { y: v.y + 1, m: 0 } : { y: v.y, m: v.m + 1 }));

  return (
    <div
      className={`fs-backdrop cal-backdrop${open ? ' open' : ''}`}
      id="calBackdrop"
      role="dialog"
      aria-modal="true"
      aria-label={t('calendarTitle') || '월간 달력'}
      aria-hidden={!open}
      data-testid="cal-sheet"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="fs-sheet cal-sheet">
        <div className="fs-head">
          <h2 className="fs-title">{t('calendarHeadTitle') || '📅 달력'}</h2>
          <button type="button" className="fs-close prj-btn" id="calCloseBtn" aria-label={t('close') || '닫기'} onClick={onClose}>
            {t('close') || '닫기'}
          </button>
        </div>

        <button type="button" className={`mission-bar${mission ? ' is-set' : ''}`} id="missionBtn" aria-label={
            mission
              ? t('calendarMissionAria', { mission }) || `내 가치관(사명): ${mission}`
              : t('calendarMissionEmptyAria') || '내 가치관(사명) 한 문장 적기'
          }
          onClick={onOpenMission}
        >
          <span className="ms-ico" aria-hidden="true">
            🧭
          </span>
          <span className="ms-txt" id="missionBtnText">
            {mission || t('calendarMissionEmpty') || '가치관(사명) 한 문장 적기'}
          </span>
        </button>

        <p className="cal-summary" id="calSummary" data-testid="cal-summary">
          {t('calendarSummary', { month: calM + 1, days: stats.written, streak: stats.currentStreak }) ||
            `${calM + 1}월 ${stats.written}일 작성 · 연속 ${stats.currentStreak}일`}
        </p>
        <p className="cal-week-summary" id="calWeekSummary">
          {t('calendarWeekSummary', {
            recorded: stats.recorded,
            done: stats.cDone,
            carry: stats.cCarry,
            doing: stats.cDoing,
          }) || `📊 이번 주 ${stats.recorded}/7 · ✓ ${stats.cDone} · → ${stats.cCarry} · ● ${stats.cDoing}`}
        </p>

        <div className="streak-badges" id="streakBadges" aria-label={t('calendarStreakAria') || '연속 기록 배지'}>
          {MILESTONES.map((ms) => {
            const on = stats.bestStreak >= ms.days;
            return (
              <span
                key={ms.days}
                className={`streak-pill${on ? ' is-on' : ''}`}
                data-days={ms.days}
                data-unlocked={on ? 'true' : 'false'}
                aria-label={
                  on
                    ? t('calendarBadgeAriaOn', { emoji: ms.emoji, days: ms.days }) || `${ms.emoji} ${ms.days}일 연속 달성`
                    : t('calendarBadgeAriaOff', { emoji: ms.emoji, days: ms.days }) || `${ms.emoji} ${ms.days}일 연속 잠김`
                }
              >
                <span className="sp-emo" aria-hidden="true">
                  {ms.emoji}
                </span>
                <span>{t('calendarDaysCount', { days: ms.days }) || `${ms.days}일`}</span>
              </span>
            );
          })}
          <span className="streak-best">{t('calendarBestStreak', { days: stats.bestStreak }) || `최고 ${stats.bestStreak}일`}</span>
        </div>

        <div className="cal-nav">
          <button type="button" className="cal-nav-btn prj-btn" id="calPrevBtn" aria-label={t('calendarPrevMonth') || '이전 달'} data-testid="cal-prev" onClick={prevMonth}>
            ‹
          </button>
          <span className="cal-month" id="calMonthLabel" data-testid="cal-month">
            {calY}.{pad2(calM + 1)}
          </span>
          <button type="button" className="cal-nav-btn prj-btn" id="calNextBtn" aria-label={t('calendarNextMonth') || '다음 달'} data-testid="cal-next" onClick={nextMonth}>
            ›
          </button>
        </div>

        <div className="cal-week-head" aria-hidden="true">
          <span className="sun">{t('weekdaySun') || '일'}</span>
          <span>{t('weekdayMon') || '월'}</span>
          <span>{t('weekdayTue') || '화'}</span>
          <span>{t('weekdayWed') || '수'}</span>
          <span>{t('weekdayThu') || '목'}</span>
          <span>{t('weekdayFri') || '금'}</span>
          <span className="sat">{t('weekdaySat') || '토'}</span>
        </div>

        <div className="cal-grid" id="calGrid" data-testid="cal-grid">
          {cells.map((cell, idx) => {
            if (cell.blank) return <span key={`b${idx}`} className="cal-cell is-blank" aria-hidden="true" />;
            const { dk, dayNum } = cell;
            const m = marks[dk] || ({} as Partial<DayMark>);
            const cls = ['cal-cell'];
            if (dk === today) cls.push('is-today');
            if (dk === activeDateKey) cls.push('is-active');
            if (dk > today) cls.push('is-future');
            if (m.diary) cls.push('has-diary');
            if (m.status === 'done') cls.push('is-done');
            let dotKind = '';
            if (m.status === 'done') dotKind = 'gold';
            else if (m.status === 'doing') dotKind = 'emerald';
            else if (m.status === 'carry') dotKind = 'lavender';
            else if (m.status === 'cancel') dotKind = 'cancel';
            else if (m.diary) dotKind = 'mint';
            const cellStatus = m.status ? statusLabel(m.status, lang) : '';
            const aria =
              labelOfDate(dateFromKey(dk), lang) +
              (m.diary ? ' · ' + (t('calendarCellDiary') || '일기 있음') : '') +
              (m.status
                ? ' · ' +
                  (t('calendarCellPriority', { status: cellStatus }) || '우선순위 ' + cellStatus)
                : '');
            return (
              <button
                key={dk}
                type="button"
                className={cls.join(' ')}
                data-date={dk}
                aria-label={aria}
                aria-current={dk === activeDateKey ? 'date' : undefined}
                onClick={() => onPickDate(dk)}
              >
                <span className="cal-num">{dayNum}</span>
                <span className="cal-marks">
                  {dotKind ? <span className={`cal-dot ${dotKind}`} data-mark={dotKind} /> : null}
                </span>
              </button>
            );
          })}
        </div>

        <div className="cal-legend">
          <span className="cal-legend-item">
            <span className="cal-dot mint" /> {t('calendarLegendDiary') || '일기'}
          </span>
          <span className="cal-legend-item">
            <span className="cal-dot gold" /> {t('calendarLegendDone') || '완료'}
          </span>
          <span className="cal-legend-item">
            <span className="cal-dot emerald" /> {t('calendarLegendDoing') || '진행'}
          </span>
          <span className="cal-legend-item">
            <span className="cal-dot lavender" /> {t('calendarLegendCarry') || '이월'}
          </span>
        </div>

        {onOpenMonthlyReview ? (
          <button
            type="button"
            className="prj-btn"
            id="monthlyReviewBtn"
            data-testid="monthly-review-open"
            onClick={() => onOpenMonthlyReview(calY, calM)}
          >
            {t('calendarMonthlyReview') || '✨ 이 달 회고 카드'}
          </button>
        ) : null}
      </div>
    </div>
  );
}
