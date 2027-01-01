/**
 * 월간 비교 · 연간 회고 집계 — 라이브 `js/diary-app.js` 의
 * `collectDayRecords` · `arLongestStreak` · `arBuildMonth` · `arBuildReport` · `arDeltaInfo` 이관 (Step 4).
 *
 *  월간 회고 카드 통계는 `diaryStorage.collectMonthStats()` (Step 2 이관 사본)를 그대로 쓴다.
 *  모든 값은 localStorage `j|YYYY-MM-DD|*` 키에서만 읽는다 — 라이브와 같은 저장소 호환.
 *  · P0-4 — 날짜별 상태는 원본 `getStatus` 가 아니라 `resolveEffectiveGoalStatus(dk)` SSOT 를 읽는다
 *    (`goalOverrideStatus` 로 덮어쓴 완료/진행/이월/취소가 연간 회고 집계에도 똑같이 잡힌다).
 */
import { addDaysKey, getMission, getRank, readItem, resolveEffectiveGoalStatus, storageKey } from './diaryStorage';
import type {
  AnnualMonthStats,
  AnnualReport,
  AnnualTotals,
  ComparisonDelta,
  DayRecord,
} from '../types/diary';

const DATE_KEY_RE = /^\d{4}-\d{2}-\d{2}$/;

/** 저장된 모든 날짜의 일기 줄 수 · 상태 · 등급 (`collectDayRecords` 이관) */
export function collectDayRecords(): Record<string, DayRecord> {
  const seen: Record<string, boolean> = {};
  try {
    for (let i = 0; i < window.localStorage.length; i++) {
      const k = window.localStorage.key(i);
      if (!k || k.indexOf('j|') !== 0) continue;
      const parts = k.split('|');
      if (parts.length !== 3) continue;
      if (!DATE_KEY_RE.test(parts[1])) continue;
      seen[parts[1]] = true;
    }
  } catch {
    /* ignore */
  }
  const records: Record<string, DayRecord> = {};
  Object.keys(seen).forEach((dk) => {
    let linesWritten = 0;
    for (let n = 1; n <= 3; n++) {
      const v = readItem(storageKey(dk, n as 1 | 2 | 3));
      if (v && v.trim()) linesWritten++;
    }
    const st = resolveEffectiveGoalStatus(dk);
    if (!linesWritten && !st) return;
    records[dk] = {
      date: dk,
      linesWritten,
      hasDiary: linesWritten > 0,
      status: st,
      rank: getRank(dk),
    };
  });
  return records;
}

function longestStreak(sortedKeys: string[]): number {
  let best = 0;
  let run = 0;
  let prev = '';
  for (let i = 0; i < sortedKeys.length; i++) {
    const dk = sortedKeys[i];
    run = prev && addDaysKey(prev, 1) === dk ? run + 1 : 1;
    if (run > best) best = run;
    prev = dk;
  }
  return best;
}

function buildMonth(records: Record<string, DayRecord>, year: number, month: number): AnnualMonthStats {
  const prefix = year + '-' + String(month + 1).padStart(2, '0') + '-';
  const daysIn = new Date(year, month + 1, 0).getDate();
  const out: AnnualMonthStats = {
    year,
    month,
    daysIn,
    daysWritten: 0,
    totalLines: 0,
    doneCount: 0,
    doingCount: 0,
    carryCount: 0,
    cancelCount: 0,
    statusDays: 0,
    completionRate: 0,
    longestStreak: 0,
    diaryKeys: [],
  };
  for (let d = 1; d <= daysIn; d++) {
    const dk = prefix + String(d).padStart(2, '0');
    const r = records[dk];
    if (!r) continue;
    if (r.hasDiary) {
      out.daysWritten++;
      out.totalLines += r.linesWritten;
      out.diaryKeys.push(dk);
    }
    if (r.status === 'done') out.doneCount++;
    else if (r.status === 'doing') out.doingCount++;
    else if (r.status === 'carry') out.carryCount++;
    else if (r.status === 'cancel') out.cancelCount++;
    if (r.status) out.statusDays++;
  }
  out.longestStreak = longestStreak(out.diaryKeys);
  out.completionRate = out.statusDays ? Math.round((out.doneCount / out.statusDays) * 100) : 0;
  return out;
}

/** 연간 회고 리포트 (`arBuildReport` 이관) — `month` 는 0-based 선택 달 */
export function buildAnnualReport(year: number, month: number): AnnualReport {
  const records = collectDayRecords();
  const months: AnnualMonthStats[] = [];
  for (let m = 0; m < 12; m++) months.push(buildMonth(records, year, m));
  const prevY = month === 0 ? year - 1 : year;
  const prevM = month === 0 ? 11 : month - 1;
  const prevMonth = buildMonth(records, prevY, prevM);
  const allKeys = Object.keys(records).sort();
  const yearDiaryKeys = allKeys.filter((dk) => dk.indexOf(year + '-') === 0 && records[dk].hasDiary);
  const allDiaryKeys = allKeys.filter((dk) => records[dk].hasDiary);
  let bestMonth: AnnualMonthStats | null = null;
  const leap = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
  const totals: AnnualTotals = {
    year,
    month,
    daysInYear: leap ? 366 : 365,
    daysWritten: 0,
    totalLines: 0,
    doneCount: 0,
    doingCount: 0,
    carryCount: 0,
    cancelCount: 0,
    statusDays: 0,
    completionRate: 0,
    longestStreak: 0,
    overallBestStreak: 0,
    bestMonth: null,
  };
  months.forEach((mo) => {
    totals.daysWritten += mo.daysWritten;
    totals.totalLines += mo.totalLines;
    totals.doneCount += mo.doneCount;
    totals.doingCount += mo.doingCount;
    totals.carryCount += mo.carryCount;
    totals.cancelCount += mo.cancelCount;
    totals.statusDays += mo.statusDays;
  });
  for (const mo of months) {
    if (bestMonth === null || mo.daysWritten > bestMonth.daysWritten) bestMonth = mo;
  }
  totals.completionRate = totals.statusDays ? Math.round((totals.doneCount / totals.statusDays) * 100) : 0;
  totals.longestStreak = longestStreak(yearDiaryKeys);
  totals.overallBestStreak = longestStreak(allDiaryKeys);
  const best = bestMonth as AnnualMonthStats | null;
  totals.bestMonth = best && best.daysWritten > 0 ? { month: best.month, daysWritten: best.daysWritten } : null;
  return {
    year,
    month,
    monthStats: months,
    targetMonth: months[month],
    prevMonth,
    totals,
    mission: getMission(),
  };
}

/** 이번 달 vs 지난 달 증감 표시 (`arDeltaInfo` 이관) */
export function deltaInfo(cur: number, prev: number): ComparisonDelta {
  const d = cur - prev;
  if (d > 0) return { cls: 'is-up', text: '▲ +' + d };
  if (d < 0) return { cls: 'is-down', text: '▼ -' + Math.abs(d) };
  return { cls: 'is-flat', text: '—' };
}
