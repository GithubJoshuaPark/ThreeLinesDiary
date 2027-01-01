/**
 * 세 줄 일기 로컬 저장소 — 라이브 `js/diary-app.js` 의 localStorage 키·읽기/쓰기 규칙 이관 (Step 2)
 *
 *  - 일기 줄     : `j|YYYY-MM-DD|1` · `j|YYYY-MM-DD|2` · `j|YYYY-MM-DD|3`
 *  - 등급        : `j|YYYY-MM-DD|rank`  ('A' | 'B' | 'C', 기본 A)
 *  - 실행 기호   : `j|YYYY-MM-DD|status` ('' | done | doing | carry | cancel) · `j|YYYY-MM-DD|done` ('1' | '0') 자동 호환
 *  - 새 목표     : `j|YYYY-MM-DD|goalOverride` · `j|YYYY-MM-DD|goalOverrideStatus` (PR #55 — 그 날 전용 새 목표)
 *    → **P0-4**: 통계 · 달력 · 회고 · 배너는 원본 `getStatus` 를 직접 읽지 않고 유효 상태 SSOT
 *      `resolveEffectiveGoalStatus(dk)` / `resolveDayBannerGoal(dk)` 만 읽는다.
 *  - 한 줄 미션  : `tld_mission_v1`
 *  - 테마        : `tld_theme` ('light' | 'dark')
 *  - 얼굴        : `tld_face_v1`
 *  위 키를 바꾸거나 지우지 않는다(라이브 바닐라 앱과 같은 오리진 저장소 100% 호환).
 */
import type {
  CalendarStats,
  DailyLog,
  DayMark,
  DiaryEntry,
  DiaryHighlight,
  DiaryRank,
  DiaryStatus,
  Milestone,
  PastDiaryItem,
  UiLang,
} from '../types/diary';

export const THEME_STORAGE_KEY = 'tld_theme';
export const MISSION_KEY = 'tld_mission_v1';
export const FACE_KEY = 'tld_face_v1';
export const FONT_STORAGE_KEY = 'tld_font';
export const FONT_SIZE_STORAGE_KEY = 'tld_font_size_step';

export const RANKS: readonly DiaryRank[] = ['A', 'B', 'C'];
export const STATUS_ORDER: readonly DiaryStatus[] = ['', 'done', 'doing', 'carry', 'cancel'];
export const STATUS_GLYPH: Record<DiaryStatus, string> = { done: '✓', doing: '●', carry: '→', cancel: '×', '': '○' };
export const STATUS_LABEL: Record<DiaryStatus, string> = {
  done: '완료',
  doing: '진행 중',
  carry: '이월',
  cancel: '취소',
  '': '기본',
};

/* PR #81 — 요일·상태 라벨 다국어 공용 헬퍼 (ko · en · ja) */
const WEEKDAYS: Record<UiLang, readonly string[]> = {
  ko: ['일', '월', '화', '수', '목', '금', '토'],
  en: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'],
  ja: ['日', '月', '火', '水', '木', '金', '土'],
};
const STATUS_LABELS: Record<UiLang, Record<DiaryStatus, string>> = {
  ko: STATUS_LABEL,
  en: { done: 'Done', doing: 'In progress', carry: 'Carried over', cancel: 'Cancelled', '': 'Default' },
  ja: { done: '完了', doing: '進行中', carry: '持ち越し', cancel: 'キャンセル', '': '基本' },
};

export function statusLabel(status: DiaryStatus | string, lang: UiLang = 'ko'): string {
  const table = STATUS_LABELS[lang] || STATUS_LABELS.ko;
  const key = (status || '') as DiaryStatus;
  return table[key] ?? '';
}

export const MILESTONES: readonly Milestone[] = [
  { emoji: '🌱', days: 3 },
  { emoji: '🔥', days: 7 },
  { emoji: '💎', days: 14 },
  { emoji: '👑', days: 30 },
  { emoji: '🏆', days: 60 },
];
const DATE_KEY_RE = /^\d{4}-\d{2}-\d{2}$/;

export function pad2(n: number): string {
  return n < 10 ? '0' + n : '' + n;
}

export function keyOfDate(d: Date): string {
  return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
}

export function todayKey(): string {
  return keyOfDate(new Date());
}

export function labelOfDate(d: Date, lang: UiLang = 'ko'): string {
  const names = WEEKDAYS[lang] || WEEKDAYS.ko;
  return String(d.getFullYear()).slice(-2) + '.' + pad2(d.getMonth() + 1) + '.' + pad2(d.getDate()) + ' (' + names[d.getDay()] + ')';
}

export function storageKey(dateKey: string, n: 1 | 2 | 3): string {
  return 'j|' + dateKey + '|' + n;
}

export function isDateKey(value: unknown): value is string {
  return typeof value === 'string' && DATE_KEY_RE.test(value);
}

export function dateFromKey(dk: string): Date {
  const p = dk.split('-');
  return new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2]));
}

export function addDaysKey(dk: string, delta: number): string {
  const d = dateFromKey(dk);
  d.setDate(d.getDate() + delta);
  return keyOfDate(d);
}

export function formatPastDate(dateKey: string, lang: UiLang = 'ko'): string {
  const p = dateKey.split('-');
  if (p.length !== 3) return dateKey;
  const d = new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2]));
  if (isNaN(d.getTime())) return dateKey;
  return labelOfDate(d, lang);
}

/* ── PR #49: localStorage 저장 실패 알림 이벤트 ──
 * `writeItem` 이 용량 초과(QuotaExceededError) 등으로 쓰기에 실패하면 `window` 로 이 CustomEvent 를 발사한다.
 * AppContext(공용 토스트가 연결된 최상위)가 수신해 `storageFullToast`(warning) 토스트를 띄운다. */
export const STORAGE_ERROR_EVENT = 'tld:storage-error';

export interface StorageErrorDetail {
  key: string;
  /** QuotaExceededError 계열이면 true, 그 밖의 쓰기 실패면 false */
  quota: boolean;
  message: string;
}

/** QuotaExceededError 계열 판별 — name · legacy code(22 · 1014) · message 로 구분 */
export function isQuotaExceededError(err: unknown): boolean {
  if (!err) return false;
  const e = err as { name?: string; code?: number; message?: string };
  const name = String(e.name || '');
  const code = Number(e.code);
  if (name === 'QuotaExceededError' || name === 'NS_ERROR_DOM_QUOTA_REACHED') return true;
  if (code === 22 || code === 1014) return true;
  return /quota/i.test(name + ' ' + String(e.message || ''));
}

/* ── 원시 read/write (실패해도 예외를 던지지 않는다 — 라이브와 동일) ── */
export function readItem(k: string): string | null {
  try {
    return window.localStorage.getItem(k);
  } catch {
    return null;
  }
}

export function writeItem(k: string, v: string): void {
  try {
    window.localStorage.setItem(k, v);
  } catch (err) {
    /* PR #49 — 조용히 삼키지 않고 저장 실패를 알린다(호출부 예외는 계속 던지지 않는다). */
    try {
      const detail: StorageErrorDetail = { key: k, quota: isQuotaExceededError(err), message: String(err) };
      window.dispatchEvent(new CustomEvent<StorageErrorDetail>(STORAGE_ERROR_EVENT, { detail }));
    } catch {
      /* ignore */
    }
  }
}

export function removeItem(k: string): void {
  try {
    window.localStorage.removeItem(k);
  } catch {
    /* ignore */
  }
}

/* Step 1 — A/B/C 미니 등급 (기본 A) */
export function getRank(dk: string): DiaryRank {
  const r = readItem('j|' + dk + '|rank');
  return r === 'A' || r === 'B' || r === 'C' ? r : 'A';
}

export function setRank(dk: string, r: DiaryRank): void {
  writeItem('j|' + dk + '|rank', r);
}

export function nextRank(cur: DiaryRank): DiaryRank {
  return RANKS[(RANKS.indexOf(cur) + 1) % RANKS.length];
}

/* Step 2 — 프랭클린 실행 기호 (status 우선, 기존 done==='1' 자동 호환)
 * P0-4 — 이 함수는 `j|dk|status` **원본**만 읽는다(그 날 3번째 줄 목표의 상태 · override 무시).
 *   통계·달력·회고·배너 같은 집계/표시 지점은 직접 부르지 말고 `resolveEffectiveGoalStatus(dk)` 를 쓴다. */
export function getStatus(dk: string): DiaryStatus {
  const s = readItem('j|' + dk + '|status');
  if (s === null || s === undefined) {
    return readItem('j|' + dk + '|done') === '1' ? 'done' : '';
  }
  if (s === '1') return 'done';
  return s === 'done' || s === 'doing' || s === 'carry' || s === 'cancel' ? s : '';
}

export function setStatus(dk: string, s: DiaryStatus | ''): void {
  writeItem('j|' + dk + '|status', s || '');
  writeItem('j|' + dk + '|done', s === 'done' ? '1' : '0');
}

export function nextStatus(cur: DiaryStatus): DiaryStatus {
  return STATUS_ORDER[(STATUS_ORDER.indexOf(cur) + 1) % STATUS_ORDER.length];
}

/* ── PR #55 — 오늘 전용 새 목표 오버라이드 ──
 * `× 취소` 뒤 새 오늘의 목표를 적으면 어제 일기 원본(`j|어제|3`)은 절대 건드리지 않고
 * 오늘 날짜 전용 키 `j|YYYY-MM-DD|goalOverride` 와 `j|YYYY-MM-DD|goalOverrideStatus` 에 저장한다.
 * 기존 `j|YYYY-MM-DD|*` 네이밍을 따르며 줄 1~3 · rank · status 스캔에는 잡히지 않는다. */
export function goalOverrideKey(dk: string): string {
  return 'j|' + dk + '|goalOverride';
}

export function getGoalOverride(dk: string): string {
  return (readItem(goalOverrideKey(dk)) || '').trim();
}

export function setGoalOverride(dk: string, v: string): void {
  const clean = String(v || '').replace(/\s+/g, ' ').trim();
  if (clean) writeItem(goalOverrideKey(dk), clean);
  else {
    removeItem(goalOverrideKey(dk));
    removeItem('j|' + dk + '|goalOverrideStatus');
  }
}

export function getGoalOverrideStatus(dk: string): DiaryStatus {
  const s = readItem('j|' + dk + '|goalOverrideStatus');
  return s === 'done' || s === 'doing' || s === 'carry' || s === 'cancel' ? s : '';
}

export function setGoalOverrideStatus(dk: string, s: DiaryStatus | ''): void {
  writeItem('j|' + dk + '|goalOverrideStatus', s || '');
}

/* ── P0-4 — 목표 상태 SSOT (배너 · 통계 공용 '유효 상태') ────────────────────────
 * 버그(전수 조사 🔴 #4 · B1b): `goalOverrideStatus` 는 배너에만 반영되고 통계·달력·회고 집계는
 * 원본 `status` 만 읽어, 화면에 보이는 상태와 통계 숫자가 어긋났다.
 *
 * 규칙 — **그 날짜의 목표가 새 목표(override)면 그 상태가 유효 상태다**:
 *   · `goalOverride(dk)` 가 있으면 → `goalOverrideStatus(dk)` (아직 상태를 안 골랐으면 '' = ○ 기본)
 *   · 없으면                        → 원본 `status(dk)` 그대로 (기존 동작 100% 동일)
 * `collectDayMarks` · `collectMonthStats` · `reviewStats.collectDayRecords` · `readDailyLog` 와
 * 배너(`DiaryView` · `useDayBannerTheme`) 가 모두 이 함수 하나만 읽는다.
 *
 * 한계(스키마 무변경): 같은 날짜에 override 목표와 3번째 줄 목표가 **둘 다** 상태를 가질 때는
 * 하루에 한 상태만 담을 수 있어 배너에 보이는 override 상태가 우선한다(데이터 이관·마이그레이션 0).
 */
export function resolveEffectiveGoalStatus(dk: string): DiaryStatus {
  return getGoalOverride(dk) ? getGoalOverrideStatus(dk) : getStatus(dk);
}

/** `resolveDayBannerGoal(dk)` 반환 — 그 날짜 「오늘의 우선순위」 배너가 보여 주는 목표 한 벌 */
export interface DayBannerGoal {
  /** 배너에 보이는 우선순위 텍스트 (override 또는 전날 3번째 줄 · trim 완료 — 없으면 '') */
  text: string;
  /** 목표의 유효 상태 (override 면 override 상태 그대로 — '' 가능) */
  status: DiaryStatus;
  /** 배너 등급 (override 면 그 날의 rank · 아니면 전날 rank) */
  rank: DiaryRank;
  /** `override` = 그 날 전용 새 목표 · `yesterday` = 전날 3번째 줄에서 이어짐 */
  source: 'override' | 'yesterday';
}

/**
 * 그 날짜(`dk`) 배너가 보여 주는 목표의 정본 — `DiaryView` 와 `useDayBannerTheme` 이 각자 계산하던
 * 텍스트·상태·등급을 이 함수 하나로 모은다(반환값은 기존 계산과 100% 동일).
 *  1. `goalOverride(dk)` 가 있으면 → 그 텍스트 · `resolveEffectiveGoalStatus(dk)` · `getRank(dk)`
 *  2. 없으면 → 전날(`dk - 1`)의 3번째 줄 · `getStatus(yKey)` · `getRank(yKey)`
 *     · 전날에 그 날 나름의 override 가 있어도 이 배너가 보여 주는 목표는 전날 3번째 줄이므로
 *       그 목표 자신의 상태 키 `j|yKey|status`(원본)를 읽는다 — override 상태(yKey)를 섞지 않는다.
 */
export function resolveDayBannerGoal(dk: string): DayBannerGoal {
  const overrideText = getGoalOverride(dk);
  if (overrideText) {
    return { text: overrideText, status: resolveEffectiveGoalStatus(dk), rank: getRank(dk), source: 'override' };
  }
  const yKey = addDaysKey(dk, -1);
  return {
    text: (readItem(storageKey(yKey, 3)) || '').trim(),
    status: getStatus(yKey),
    rank: getRank(yKey),
    source: 'yesterday',
  };
}

export function getMission(): string {
  return (readItem(MISSION_KEY) || '').trim();
}

export function setMission(v: string): void {
  const t = String(v || '').trim();
  if (t) writeItem(MISSION_KEY, t);
  else removeItem(MISSION_KEY);
}

/* ── 줄 읽기 ── */
export function readLines(dateKey: string): [string, string, string] {
  return [
    readItem(storageKey(dateKey, 1)) ?? '',
    readItem(storageKey(dateKey, 2)) ?? '',
    readItem(storageKey(dateKey, 3)) ?? '',
  ];
}

/**
 * PR #30 후속 — 이월(→) 해제 시 오늘 3번째 줄에서 이월해 둔 전날 우선순위 텍스트만 안전하게 회수한다.
 *  · `curToday.trim() === yText` → `''` (오늘 3번째 줄이 이월 텍스트뿐)
 *  · 여러 줄 `yText`(개행 포함)도 지원 — 줄 경계에 정확히 일치하는 덩어리만 제거하고
 *    앞뒤에 남은 불필요한 빈 줄만 정리한다. 사용자가 덧붙여 쓴 다른 문장은 절대 지우지 않는다.
 *  · 줄 경계 일치가 없으면(사용자가 같은 줄에 이어 쓴 경우) 정확히 한 번 나타난 `yText` 덩어리만 제거한다.
 *  · 일치하는 덩어리가 없으면 원문을 그대로 돌려준다.
 */
export function removeCarriedText(curToday: string, yText: string): string {
  const raw = curToday ?? '';
  const target = (yText ?? '').trim();
  if (!raw || !target) return raw;
  if (raw.trim() === target) return '';

  // 1) 줄 경계에 정확히 일치하는 덩어리 제거 (다중 줄 yText 지원)
  const lines = raw.split(/\r?\n/);
  const tLines = target.split(/\r?\n/);
  for (let i = 0; i <= lines.length - tLines.length; i++) {
    let match = true;
    for (let j = 0; j < tLines.length; j++) {
      if (lines[i + j] !== tLines[j]) {
        match = false;
        break;
      }
    }
    if (!match) continue;
    const before = lines.slice(0, i);
    const after = lines.slice(i + tLines.length);
    // 제거 자리(seam)와 양끝에 남은 빈 줄만 정리한다 — 사용자 문장은 그대로 둔다
    while (before.length && before[before.length - 1].trim() === '') before.pop();
    while (after.length && after[0].trim() === '') after.shift();
    const merged = [...before, ...after];
    while (merged.length && merged[0].trim() === '') merged.shift();
    while (merged.length && merged[merged.length - 1].trim() === '') merged.pop();
    return merged.join('\n');
  }

  // 2) 사용자가 같은 줄에 이어 쓴 경우 — 정확히 일치하는 yText 덩어리 하나만 제거
  const idx = raw.indexOf(target);
  if (idx >= 0) {
    const before = raw.slice(0, idx).replace(/[ \t]+$/, '').replace(/\n+$/, '');
    const after = raw.slice(idx + target.length).replace(/^[ \t]+/, '').replace(/^\n+/, '');
    const joined = before && after ? before + '\n' + after : before || after;
    const parts = joined.split(/\r?\n/);
    while (parts.length && parts[0].trim() === '') parts.shift();
    while (parts.length && parts[parts.length - 1].trim() === '') parts.pop();
    return parts.join('\n');
  }

  return raw;
}

export function diaryTextOf(dateKey: string): string {
  const parts: string[] = [];
  for (let n = 1; n <= 3; n++) {
    const v = readItem(storageKey(dateKey, n as 1 | 2 | 3));
    if (v && String(v).trim()) parts.push(String(v).trim());
  }
  return parts.join('\n');
}

export function readDailyLog(dateKey: string): DailyLog {
  /* P0-4 — 원본 status 가 아니라 그 날 목표의 유효 상태(override 우선) SSOT */
  const status = resolveEffectiveGoalStatus(dateKey);
  return {
    date: dateKey,
    lines: {
      1: readItem(storageKey(dateKey, 1)) ?? '',
      2: readItem(storageKey(dateKey, 2)) ?? '',
      3: readItem(storageKey(dateKey, 3)) ?? '',
    },
    rank: getRank(dateKey),
    status,
    done: status === 'done',
  };
}

/* ── 스캔 (라이브 collectPast / collectIndexableDates / collectDayMarks 이관) ── */
function scanDiaryKeys(): Array<{ key: string; dateKey: string; n: number }> {
  const out: Array<{ key: string; dateKey: string; n: number }> = [];
  try {
    for (let i = 0; i < window.localStorage.length; i++) {
      const k = window.localStorage.key(i);
      if (!k || k.indexOf('j|') !== 0) continue;
      const parts = k.split('|');
      if (parts.length !== 3) continue;
      const dk = parts[1];
      const n = Number(parts[2]);
      if (!DATE_KEY_RE.test(dk) || !(n >= 1 && n <= 3)) continue;
      out.push({ key: k, dateKey: dk, n });
    }
  } catch {
    /* ignore */
  }
  return out;
}

export function collectPast(today: string = todayKey()): PastDiaryItem[] {
  const dates: Record<string, Partial<Record<1 | 2 | 3, string>>> = {};
  try {
    for (let i = 0; i < window.localStorage.length; i++) {
      const k = window.localStorage.key(i);
      if (!k || k.indexOf('j|') !== 0) continue;
      const parts = k.split('|');
      if (parts.length !== 3) continue;
      const dk = parts[1];
      const n = Number(parts[2]);
      if (!DATE_KEY_RE.test(dk) || !(n >= 1 && n <= 3)) continue;
      if (dk >= today) continue;
      const v = window.localStorage.getItem(k);
      if (!v || !v.trim()) continue;
      if (!dates[dk]) dates[dk] = {};
      dates[dk][n as 1 | 2 | 3] = v;
    }
  } catch {
    /* ignore */
  }
  return Object.keys(dates)
    .sort()
    .reverse()
    .map((dk) => ({ date: dk, lines: dates[dk] }));
}

export function collectIndexableDates(): string[] {
  const seen: Record<string, boolean> = {};
  try {
    for (let i = 0; i < window.localStorage.length; i++) {
      const k = window.localStorage.key(i);
      if (!k || k.indexOf('j|') !== 0) continue;
      const parts = k.split('|');
      if (parts.length !== 3) continue;
      const dk = parts[1];
      const n = Number(parts[2]);
      if (!DATE_KEY_RE.test(dk) || !(n >= 1 && n <= 3)) continue;
      if (seen[dk]) continue;
      const v = window.localStorage.getItem(k);
      if (v && v.trim()) seen[dk] = true;
    }
  } catch {
    /* ignore */
  }
  return Object.keys(seen).sort();
}

/* 전체 내보내기·백업용 목록 — 기존 collectAllEntries 모양 */
/* P1-A — 백업 누락 수정: 줄 본문만이 아니라 그 날짜의 우선순위 메타(rank · status ·
 * goalOverride · goalOverrideStatus)까지 함께 내보낸다.
 *  · `rank`  = `j|dk|rank` (getRank — 저장값이 없으면 기본 'A')
 *  · `status`= 그 날의 **유효 상태** SSOT `resolveEffectiveGoalStatus(dk)`
 *    (override 가 있으면 override 상태 · 없으면 원본 `j|dk|status` — P0-4 규칙 그대로 ·
 *     원본 getStatus 직접 호출 0건 유지로 통계·배너와 같은 상태를 백업한다)
 *  · `goalOverride` / `goalOverrideStatus` = 값이 있을 때만 포함(없으면 키 생략 — 구형 백업과 같은 모양 유지)
 *  · 기존 반환 모양 `{ date, label, lines }` 는 그대로 — 필드만 더해진다(하위 호환 100%). */
export function collectAllEntries(lang: UiLang = 'ko'): DiaryEntry[] {
  const dates: Record<string, Partial<Record<1 | 2 | 3, string>>> = {};
  try {
    for (let i = 0; i < window.localStorage.length; i++) {
      const k = window.localStorage.key(i);
      if (!k || k.indexOf('j|') !== 0) continue;
      const parts = k.split('|');
      if (parts.length !== 3) continue;
      const dk = parts[1];
      const n = Number(parts[2]);
      if (!DATE_KEY_RE.test(dk) || !(n >= 1 && n <= 3)) continue;
      const v = window.localStorage.getItem(k);
      if (!v || !v.trim()) continue;
      if (!dates[dk]) dates[dk] = {};
      dates[dk][n as 1 | 2 | 3] = v.trim();
    }
  } catch {
    /* ignore */
  }
  return Object.keys(dates)
    .sort()
    .reverse()
    .map((dk) => {
      const entry: DiaryEntry = {
        date: dk,
        label: formatPastDate(dk, lang),
        lines: [dates[dk][1] || '', dates[dk][2] || '', dates[dk][3] || ''] as [string, string, string],
        rank: getRank(dk),
        status: resolveEffectiveGoalStatus(dk),
      };
      const override = getGoalOverride(dk);
      if (override) entry.goalOverride = override;
      const overrideStatus = getGoalOverrideStatus(dk);
      if (overrideStatus) entry.goalOverrideStatus = overrideStatus;
      return entry;
    });
}

/* ── P1-A — JSON 백업 복원(import) · 구형 백업 하위 호환 100% ────────────────
 *  · 입력은 ExportSheet 가 저장하는 백업 JSON 그대로 — `{ exportedAt, count, entries }` 객체 ·
 *    entries 배열만 있는 객체 · entries 배열 · JSON 문자열 모두 받아들인다.
 *  · 구형 백업(`{ date, label, lines }` — rank/status/goalOverride 없음)도 에러 없이 100% 복원:
 *    없는 필드는 **건드리지 않는다**(기존 상태 키를 빈 값으로 덮어쓰지 않음).
 *  · 잘못된 항목(날짜 형식 오류 · 잘못된 rank/status 값)은 조용히 건너뛴다 — 예외를 던지지 않는다.
 *  · 쓰기는 기존 세터·키 그대로(`j|dk|1..3` · `setRank` · `setStatus` · `setGoalOverride` ·
 *    `setGoalOverrideStatus`) — 라이브 바닐라 앱과 100% 같은 저장소 모양.
 *  · 멱등: 같은 백업을 두 번 복원해도 저장소 최종 상태는 같다. */
export interface DiaryBackupEntry {
  /** `YYYY-MM-DD` */
  date: string;
  label?: string;
  lines?: unknown;
  rank?: unknown;
  status?: unknown;
  goalOverride?: unknown;
  goalOverrideStatus?: unknown;
}

export interface DiaryBackupParseResult {
  entries: DiaryBackupEntry[];
  total: number;
  invalid: number;
}

export interface DiaryBackupImportResult {
  /** 한 개 이상의 필드를 실제로 복원한 날짜 수 */
  imported: number;
  /** 복원한 줄 수 */
  lines: number;
  rank: number;
  status: number;
  goalOverride: number;
  goalOverrideStatus: number;
  /** 형식이 맞지 않아 건너뛴 항목 수 */
  skipped: number;
  restoredDateKeys: string[];
}

function isDiaryStatusValue(value: unknown): value is DiaryStatus {
  return value === '' || value === 'done' || value === 'doing' || value === 'carry' || value === 'cancel';
}

/** 백업 payload(문자열·객체·배열) → 유효 항목만 추린 목록(순수 · 예외 없음) */
export function parseDiaryBackup(payload: unknown): DiaryBackupParseResult {
  let parsed: unknown = payload;
  if (typeof payload === 'string') {
    try {
      parsed = JSON.parse(payload);
    } catch {
      return { entries: [], total: 0, invalid: 1 };
    }
  }
  let list: unknown[] = [];
  if (Array.isArray(parsed)) list = parsed;
  else if (parsed && typeof parsed === 'object' && Array.isArray((parsed as { entries?: unknown }).entries)) {
    list = (parsed as { entries: unknown[] }).entries;
  }
  const entries: DiaryBackupEntry[] = [];
  let invalid = 0;
  for (const raw of list) {
    if (!raw || typeof raw !== 'object') {
      invalid += 1;
      continue;
    }
    const rec = raw as Record<string, unknown>;
    const date = typeof rec.date === 'string' ? rec.date.trim() : '';
    if (!isRealDateKey(date)) {
      invalid += 1;
      continue;
    }
    entries.push({ ...(rec as Partial<DiaryBackupEntry>), date });
  }
  return { entries, total: list.length, invalid };
}

/**
 * JSON 백업 복원 — `{ entries }` · 배열 · JSON 문자열 모두 허용. 예외를 던지지 않는다.
 *  · 줄 1~3 : 비어 있지 않은 줄만 `j|dk|n` 으로 복원
 *  · rank   : 'A'|'B'|'C' 일 때만 `setRank` — 구형 백업(없음)은 건너뜀
 *  · status : ''|done|doing|carry|cancel 일 때만 `setStatus` — 구형 백업(없음)은 건너뜀
 *  · goalOverride(비어 있지 않은 문자열) · goalOverrideStatus(유효 상태) — 있을 때만 `setGoalOverride*`
 */
export function importDiaryBackup(payload: unknown): DiaryBackupImportResult {
  const out: DiaryBackupImportResult = {
    imported: 0,
    lines: 0,
    rank: 0,
    status: 0,
    goalOverride: 0,
    goalOverrideStatus: 0,
    skipped: 0,
    restoredDateKeys: [],
  };
  try {
    const { entries, invalid } = parseDiaryBackup(payload);
    out.skipped = invalid;
    const restored: string[] = [];
    for (const entry of entries) {
      const dk = entry.date;
      let touched = false;
      const lines = Array.isArray(entry.lines) ? entry.lines : [];
      for (let n = 1; n <= 3; n++) {
        const rawLine = lines[n - 1];
        const value = typeof rawLine === 'string' ? rawLine.trim() : '';
        if (!value) continue;
        writeItem(storageKey(dk, n as 1 | 2 | 3), value);
        out.lines += 1;
        touched = true;
      }
      if (entry.rank === 'A' || entry.rank === 'B' || entry.rank === 'C') {
        setRank(dk, entry.rank);
        out.rank += 1;
        touched = true;
      }
      if (isDiaryStatusValue(entry.status)) {
        setStatus(dk, entry.status);
        out.status += 1;
        touched = true;
      }
      const overrideText = typeof entry.goalOverride === 'string' ? entry.goalOverride.trim() : '';
      if (overrideText) {
        setGoalOverride(dk, overrideText);
        out.goalOverride += 1;
        touched = true;
        if (isDiaryStatusValue(entry.goalOverrideStatus)) {
          setGoalOverrideStatus(dk, entry.goalOverrideStatus);
          out.goalOverrideStatus += 1;
        }
      }
      if (!touched) {
        out.skipped += 1;
        continue;
      }
      out.imported += 1;
      restored.push(dk);
    }
    out.restoredDateKeys = restored;
    return out;
  } catch {
    return out;
  }
}

/* Step 2 — 미니 월간 달력 마크 */
export function collectDayMarks(): Record<string, DayMark> {
  const dates: Record<string, boolean> = {};
  try {
    for (let i = 0; i < window.localStorage.length; i++) {
      const k = window.localStorage.key(i);
      if (!k || k.indexOf('j|') !== 0) continue;
      const parts = k.split('|');
      if (parts.length !== 3) continue;
      if (!DATE_KEY_RE.test(parts[1])) continue;
      dates[parts[1]] = true;
    }
  } catch {
    /* ignore */
  }
  const marks: Record<string, DayMark> = {};
  Object.keys(dates).forEach((dk) => {
    let diary = false;
    for (let n = 1; n <= 3; n++) {
      const v = readItem(storageKey(dk, n as 1 | 2 | 3));
      if (v && v.trim()) {
        diary = true;
        break;
      }
    }
    /* P0-4 — override 로 표시한 완료/진행/이월이 달력 마크에 보이도록 유효 상태 SSOT 를 읽는다 */
    const status = resolveEffectiveGoalStatus(dk);
    if (diary || status) marks[dk] = { diary, status, done: status === 'done' };
  });
  return marks;
}

export function calcStreak(marks: Record<string, DayMark>, today: string = todayKey()): number {
  let cur = today;
  if (!marks[cur] || !marks[cur].diary) cur = addDaysKey(today, -1);
  let count = 0;
  let guard = 0;
  while (marks[cur] && marks[cur].diary && guard < 3700) {
    count++;
    cur = addDaysKey(cur, -1);
    guard++;
  }
  return count;
}

export function calcBestStreak(marks: Record<string, DayMark>): number {
  const keys = Object.keys(marks)
    .filter((k) => marks[k] && marks[k].diary)
    .sort();
  let best = 0;
  let run = 0;
  let prev = '';
  for (const dk of keys) {
    run = prev && addDaysKey(prev, 1) === dk ? run + 1 : 1;
    if (run > best) best = run;
    prev = dk;
  }
  return best;
}

export function collectMonthStats(year: number, month: number, lang: UiLang = 'ko'): CalendarStats {
  const marks = collectDayMarks();
  const monthPrefix = year + '-' + pad2(month + 1) + '-';
  const daysIn = new Date(year, month + 1, 0).getDate();
  let writtenDays = 0;
  let done = 0;
  let doing = 0;
  let carry = 0;
  let aRank = 0;
  let preferred: DiaryHighlight | null = null;
  let fallback: DiaryHighlight | null = null;
  for (let d = 1; d <= daysIn; d++) {
    const dk = monthPrefix + pad2(d);
    const m = marks[dk];
    if (!m) continue;
    if (m.diary) writtenDays++;
    if (m.status === 'done') done++;
    else if (m.status === 'doing') doing++;
    else if (m.status === 'carry') carry++;
    if ((m.diary || m.status) && getRank(dk) === 'A') aRank++;
    if (m.diary) {
      const entryLines: string[] = [];
      for (let n = 1; n <= 3; n++) {
        const v = (readItem(storageKey(dk, n as 1 | 2 | 3)) || '').trim();
        if (v) entryLines.push(v);
      }
      const entry: DiaryHighlight = {
        date: dk,
        label: labelOfDate(dateFromKey(dk), lang),
        rank: getRank(dk),
        lines: entryLines,
      };
      fallback = entry;
      if (entry.rank === 'A') preferred = entry;
    }
  }
  const best = calcBestStreak(marks);
  const earned = MILESTONES.filter((ms) => best >= ms.days);
  return {
    year,
    month,
    daysIn,
    writtenDays,
    bestStreak: best,
    currentStreak: calcStreak(marks),
    done,
    doing,
    carry,
    aRank,
    mission: getMission(),
    earned: [...earned],
    highlight: preferred || fallback,
  };
}

export function countDiaryEntries(today: string = todayKey()): number {
  return collectPast(today).length;
}

export function scanDiaryStorageKeys(): Array<{ key: string; dateKey: string; n: number }> {
  return scanDiaryKeys();
}

function isRealDateKey(dk: string): boolean {
  if (!DATE_KEY_RE.test(dk)) return false;
  const [y, m, d] = dk.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  return dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === d;
}

/**
 * PR #27: 과거 스와이프 하한(lower bound) 계산용 — localStorage `j|YYYY-MM-DD|*` 중
 * 실제로 기록이 있는(줄 내용이 비어 있지 않거나 status/rank가 저장된) 가장 이른 날짜 키.
 *  · 줄 1~3: trim().length > 0
 *  · status: done | doing | carry | cancel | '1' (빈 문자열 '' 은 기록 없음)
 *  · done: '1'
 *  · rank: 'A' | 'B' | 'C' (저장된 값만 — getRank 기본값 A 는 키가 있을 때만)
 */
export function earliestLocalRecordDateKey(): string | null {
  let earliest: string | null = null;
  try {
    const ls = window.localStorage;
    for (let i = 0; i < ls.length; i++) {
      const k = ls.key(i);
      if (!k || k.indexOf('j|') !== 0) continue;
      const parts = k.split('|');
      if (parts.length !== 3) continue;
      const dk = parts[1];
      if (!isRealDateKey(dk)) continue;
      if (earliest !== null && dk >= earliest) continue;
      const field = parts[2];
      const v = ls.getItem(k);
      if (v === null) continue;
      let hasContent = false;
      if (field === '1' || field === '2' || field === '3') {
        hasContent = v.trim().length > 0;
      } else if (field === 'status') {
        hasContent = v === '1' || v === 'done' || v === 'doing' || v === 'carry' || v === 'cancel';
      } else if (field === 'done') {
        hasContent = v === '1';
      } else if (field === 'rank') {
        hasContent = v === 'A' || v === 'B' || v === 'C';
      }
      if (hasContent) earliest = dk;
    }
  } catch {
    /* ignore */
  }
  return earliest;
}

/**
 * PR #27: 가입일(타임스탬프)을 KST(Asia/Seoul, UTC+09:00) 기준 `YYYY-MM-DD` 날짜 키로 바꾼다.
 *  · Firebase Auth `user.metadata.creationTime`(RFC 1123 UTC 문자열) · Date · epoch ms ·
 *    Firestore Timestamp(`{ toDate() }` · `{ seconds }`) 를 안전하게 받아들인다.
 *  · 해석할 수 없으면 null
 */
export function kstDateKeyFromTimestamp(value: unknown): string | null {
  let ms: number | null = null;
  if (value instanceof Date) {
    ms = value.getTime();
  } else if (typeof value === 'number') {
    ms = isFinite(value) ? value : null;
  } else if (typeof value === 'string') {
    const s = value.trim();
    if (s) {
      const parsed = Date.parse(s);
      if (!isNaN(parsed)) ms = parsed;
    }
  } else if (value && typeof value === 'object') {
    const o = value as { toDate?: () => Date; seconds?: number; _seconds?: number; milliseconds?: number; _milliseconds?: number };
    if (typeof o.toDate === 'function') {
      try {
        const d = o.toDate();
        if (d instanceof Date && !isNaN(d.getTime())) ms = d.getTime();
      } catch {
        ms = null;
      }
    } else if (typeof o.seconds === 'number') {
      ms = o.seconds * 1000 + (typeof o.milliseconds === 'number' ? o.milliseconds : 0);
    } else if (typeof o._seconds === 'number') {
      ms = o._seconds * 1000 + (typeof o._milliseconds === 'number' ? o._milliseconds : 0);
    }
  }
  if (ms === null || !isFinite(ms)) return null;
  const kst = new Date(ms + 9 * 60 * 60 * 1000);
  const y = kst.getUTCFullYear();
  if (y < 1900 || y > 3000) return null;
  return y + '-' + pad2(kst.getUTCMonth() + 1) + '-' + pad2(kst.getUTCDate());
}

/**
 * PR #27: 과거 스와이프 하한 날짜 키.
 * 후보 ① 로컬 일기 기록 중 가장 이른 날짜 ② 가입일(KST 날짜) 중 가장 이른 유효 날짜,
 * 둘 다 없으면 폴백으로 어제(today - 1일). 계산 결과가 today 보다 뒤면 today 로 클램핑.
 */
export function resolveMinSwipeDateKey(today: string, signupTimestamp?: unknown): string {
  const localEarliest = earliestLocalRecordDateKey();
  const signupDate = kstDateKeyFromTimestamp(signupTimestamp);
  let min: string | null = null;
  for (const c of [localEarliest, signupDate]) {
    if (c && isRealDateKey(c) && (min === null || c < min)) min = c;
  }
  if (min === null) min = addDaysKey(today, -1);
  if (min > today) min = today;
  return min;
}
