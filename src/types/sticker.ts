/**
 * 범용 스티커 도메인 타입 — PR #91
 *
 * 완전 추상화된 스티커 모델 — 특정 사용자의 목표명·단위·수치·사연을 코드·기본값에 두지 않는다.
 * 어떤 사용자든 자기 관점·주기·단위(`회`·`분`·`km`·`페이지`·`원` 또는 비수치 `signal`·`milestone`)의
 * 목표(PBSC objective)에 스티커를 발행하고, 다른 표면(타임시트 슬롯 등)에 붙여 집계할 수 있다.
 *
 *   StickerDefinition  — 발행된 스티커의 정의 (목표 소유자 `ownerRef` · 이모지 · 라벨 · 규칙 `rule`)
 *   StickerRef         — 어느 표면(타임시트 슬롯)에 붙인 실제 스티커 1개 (값 `value` = 붙일 당시의 stepValue)
 *   StickerEvent       — 집계 입력 1건 = `{ ref, completed }` (슬롯 상태가 `done` 인지 여부)
 *   StickerRollup      — 집계 결과 1건 = `{ stickerId, totalValue, countedEvents, cappedEvents, ignoredIncomplete }`
 *
 *  · 집계 계산은 순수 함수 `src/lib/stickerEngine.ts` · 저장소 경계는 `src/lib/bscStickerSync.ts`
 *  · `StickerCapWindow`: `day`(같은 날짜 상한) · `week`(ISO 주 월~일 상한) · `none`(상한 없음)
 *  · `StickerOwnerType` · `StickerSurfaceType` · `StickerTrigger` 는 확장 가능한 문자열 유니온이다.
 */

/* ── 유니온 ─────────────────────────────────────────────── */

/** 집계 상한 창 — 하루 · ISO 주(월~일) · 상한 없음 */
export const STICKER_CAP_WINDOWS = ['day', 'week', 'none'] as const;
export type StickerCapWindow = (typeof STICKER_CAP_WINDOWS)[number];

export function isStickerCapWindow(value: unknown): value is StickerCapWindow {
  return value === 'day' || value === 'week' || value === 'none';
}

/** 스티커가 인정되는 계기 — 지금은 `slot_done`(타임시트 슬롯 `✓ 완료`)만, 추후 확장 */
export const STICKER_TRIGGERS = ['slot_done'] as const;
export type StickerTrigger = (typeof STICKER_TRIGGERS)[number];

export function isStickerTrigger(value: unknown): value is StickerTrigger {
  return value === 'slot_done';
}

/** 스티커 소유자의 종류 — 지금은 PBSC 목표만, 추후 확장 */
export const STICKER_OWNER_TYPES = ['pbsc_objective'] as const;
export type StickerOwnerType = (typeof STICKER_OWNER_TYPES)[number];

export function isStickerOwnerType(value: unknown): value is StickerOwnerType {
  return value === 'pbsc_objective';
}

/** 스티커를 붙일 수 있는 표면 — 지금은 타임시트 슬롯만, 추후 확장 */
export const STICKER_SURFACE_TYPES = ['timesheet_slot'] as const;
export type StickerSurfaceType = (typeof STICKER_SURFACE_TYPES)[number];

export function isStickerSurfaceType(value: unknown): value is StickerSurfaceType {
  return value === 'timesheet_slot';
}

/* ── 기본값 · 한도 ─────────────────────────────────────── */

export const STICKER_TRIGGER_DEFAULT: StickerTrigger = 'slot_done';
export const STICKER_CAP_WINDOW_DEFAULT: StickerCapWindow = 'day';
export const STICKER_MAX_PER_WINDOW_DEFAULT = 1;
export const STICKER_STEP_VALUE_DEFAULT = 1;

export const STICKER_EMOJI_MAX = 16;
export const STICKER_LABEL_MAX = 40;
export const STICKER_ID_MAX = 120;
export const STICKER_DATE_KEY_RE = /^\d{4}-\d{2}-\d{2}$/;

/** 중립 프리셋 이모지 10개 — 발행 UI 의 빠른 선택 칩(직접 입력도 가능) */
export const STICKER_EMOJI_PRESETS: readonly string[] = [
  '⭐',
  '✨',
  '🎯',
  '✅',
  '🔥',
  '💪',
  '📖',
  '🙏',
  '🧘',
  '💡',
];

/** 라벨 기본 폴백 — 목표 제목의 앞부분(공백 정리 · 최대 `STICKER_LABEL_MAX`자) */
export function stickerLabelFallback(title: string): string {
  const clean = (typeof title === 'string' ? title : '').trim().replace(/\s+/g, ' ');
  return clean.slice(0, Math.min(12, STICKER_LABEL_MAX));
}

/* ── 타입 ───────────────────────────────────────────────── */

export interface StickerOwnerRef {
  /** 소유 컨테이너 기간 키(예: `YYYY`) */
  periodKey: string;
  /** 소유 목표 id */
  objectiveId: string;
}

export interface StickerRule {
  trigger: StickerTrigger;
  capWindow: StickerCapWindow;
  /** 창당 최대 인정 횟수(기본 1 · 1 이상 정수) */
  maxPerWindow: number;
  /** 1회 인정 값(기본 1 · 0보다 큰 수) */
  stepValue: number;
}

export interface StickerDefinition {
  id: string;
  enabled: boolean;
  ownerType: StickerOwnerType;
  ownerRef: StickerOwnerRef;
  emoji: string;
  label: string;
  rule: StickerRule;
  updatedAt: number;
}

export interface StickerRef {
  stickerId: string;
  ownerType: StickerOwnerType;
  ownerRef: StickerOwnerRef;
  emoji: string;
  label: string;
  /** 붙일 당시의 1회 인정 값(양수) */
  value: number;
  surfaceType: StickerSurfaceType;
  /** 표면 안에서의 위치 식별자 — 타임시트는 `${dateKey}#${hour}` */
  sourceId: string;
  /** 'YYYY-MM-DD' */
  dateKey: string;
  attachedAt: number;
}

export interface StickerEvent {
  ref: StickerRef;
  /** 슬롯이 `done`(✓ 완료) 상태인지 */
  completed: boolean;
}

export interface StickerRollup {
  stickerId: string;
  totalValue: number;
  countedEvents: number;
  cappedEvents: number;
  ignoredIncomplete: number;
}

/* ── 정규화 ─────────────────────────────────────────────── */

function finiteNumber(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function cleanString(value: unknown, max: number): string {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

/** 기본 규칙 — `slot_done` · 하루 1회 · 1회 인정 값 1 */
export function defaultStickerRule(): StickerRule {
  return {
    trigger: STICKER_TRIGGER_DEFAULT,
    capWindow: STICKER_CAP_WINDOW_DEFAULT,
    maxPerWindow: STICKER_MAX_PER_WINDOW_DEFAULT,
    stepValue: STICKER_STEP_VALUE_DEFAULT,
  };
}

/** 잘못된 값은 기본값으로 떨어뜨리는 관대한 규칙 정규화 */
export function normalizeStickerRule(raw: unknown): StickerRule {
  const rec = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const trigger = isStickerTrigger(rec.trigger) ? rec.trigger : STICKER_TRIGGER_DEFAULT;
  const capWindow = isStickerCapWindow(rec.capWindow) ? rec.capWindow : STICKER_CAP_WINDOW_DEFAULT;
  const maxRaw = finiteNumber(rec.maxPerWindow);
  const maxPerWindow = maxRaw !== null && maxRaw >= 1 ? Math.floor(maxRaw) : STICKER_MAX_PER_WINDOW_DEFAULT;
  const stepRaw = finiteNumber(rec.stepValue);
  const stepValue = stepRaw !== null && stepRaw > 0 ? stepRaw : STICKER_STEP_VALUE_DEFAULT;
  return { trigger, capWindow, maxPerWindow, stepValue };
}

/** 소유자 참조 정규화 — periodKey(`YYYY`)·objectiveId 가 비면 null */
export function normalizeStickerOwnerRef(raw: unknown): StickerOwnerRef | null {
  if (!raw || typeof raw !== 'object') return null;
  const rec = raw as Record<string, unknown>;
  const periodKey = cleanString(rec.periodKey, 40);
  const objectiveId = cleanString(rec.objectiveId, 80);
  if (!/^\d{4}$/.test(periodKey) || !objectiveId) return null;
  return { periodKey, objectiveId };
}

/** 결정적 스티커 id — 목표 하나에 스티커 하나 */
export function buildStickerId(periodKey: string, objectiveId: string): string {
  return `st_${String(periodKey ?? '').trim()}_${String(objectiveId ?? '').trim()}`.slice(0, STICKER_ID_MAX);
}

/** 스티커 정의 정규화 — 형식이 어긋나면 null(레코드에서 버린다) */
export function normalizeStickerDefinition(raw: unknown): StickerDefinition | null {
  if (!raw || typeof raw !== 'object') return null;
  const rec = raw as Record<string, unknown>;
  const ownerRef = normalizeStickerOwnerRef(rec.ownerRef);
  if (!ownerRef) return null;
  const id = cleanString(rec.id, STICKER_ID_MAX) || buildStickerId(ownerRef.periodKey, ownerRef.objectiveId);
  const emoji = cleanString(rec.emoji, STICKER_EMOJI_MAX) || '⭐';
  const label = cleanString(rec.label, STICKER_LABEL_MAX);
  const updatedAt = finiteNumber(rec.updatedAt) ?? 0;
  return {
    id,
    enabled: rec.enabled === true,
    ownerType: isStickerOwnerType(rec.ownerType) ? rec.ownerType : 'pbsc_objective',
    ownerRef,
    emoji,
    label,
    rule: normalizeStickerRule(rec.rule),
    updatedAt,
  };
}

function isRealDateKey(dateKey: string): boolean {
  if (!STICKER_DATE_KEY_RE.test(dateKey)) return false;
  const d = new Date(`${dateKey}T00:00:00.000Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === dateKey;
}

/** 붙인 스티커 참조 정규화 — stickerId·ownerRef·dateKey 가 어긋나면 null */
export function normalizeStickerRef(raw: unknown): StickerRef | null {
  if (!raw || typeof raw !== 'object') return null;
  const rec = raw as Record<string, unknown>;
  const stickerId = cleanString(rec.stickerId, STICKER_ID_MAX);
  const ownerRef = normalizeStickerOwnerRef(rec.ownerRef);
  const dateKey = cleanString(rec.dateKey, 10);
  if (!stickerId || !ownerRef || !isRealDateKey(dateKey)) return null;
  const valueRaw = finiteNumber(rec.value);
  const value = valueRaw !== null && valueRaw > 0 ? valueRaw : STICKER_STEP_VALUE_DEFAULT;
  const attachedRaw = finiteNumber(rec.attachedAt);
  return {
    stickerId,
    ownerType: isStickerOwnerType(rec.ownerType) ? rec.ownerType : 'pbsc_objective',
    ownerRef,
    emoji: cleanString(rec.emoji, STICKER_EMOJI_MAX) || '⭐',
    label: cleanString(rec.label, STICKER_LABEL_MAX),
    value,
    surfaceType: isStickerSurfaceType(rec.surfaceType) ? rec.surfaceType : 'timesheet_slot',
    sourceId: cleanString(rec.sourceId, 80) || dateKey,
    dateKey,
    attachedAt: attachedRaw !== null && attachedRaw >= 0 ? attachedRaw : 0,
  };
}

/** 붙인 스티커 배열 정규화 — 잘못된 항목 버리기 · 같은 `(stickerId, sourceId)` 는 마지막 하나만 */
export function normalizeStickerRefs(raw: unknown): StickerRef[] {
  if (!Array.isArray(raw)) return [];
  const out: StickerRef[] = [];
  for (const entry of raw) {
    const ref = normalizeStickerRef(entry);
    if (!ref) continue;
    const idx = out.findIndex((x) => x.stickerId === ref.stickerId && x.sourceId === ref.sourceId);
    if (idx >= 0) out[idx] = ref;
    else out.push(ref);
  }
  return out;
}

/** 본문 안에서 `needle` 이 겹치지 않게 나타나는 횟수 */
function countGlyphOccurrences(haystack: string, needle: string): number {
  if (!haystack || !needle) return 0;
  let count = 0;
  let from = 0;
  while (from <= haystack.length) {
    const idx = haystack.indexOf(needle, from);
    if (idx < 0) break;
    count += 1;
    from = idx + needle.length;
  }
  return count;
}

/**
 * 슬롯 본문에서 스티커 이모지가 사라진 참조를 떼어낸다 — 텍스트를 지우면 스티커도 함께 풀린다.
 * 이모지가 비어 있는 참조는 손대지 않는다.
 *
 * P0-1 — 같은 글리프를 쓰는 스티커가 여럿일 때 글리프 문자열만으로는 서로를 구분할 수 없다.
 *  · 글리프별로 본문 출현 횟수(count)를 세고, 그 글리프를 참조하는 refs 중 **출현 횟수만큼만**
 *    보존한다(우선순위 = `attachedAt` 오름차순, 같으면 배열 순서). 초과분만 제거한다.
 *  · 글리프 출현 0회 → 그 글리프를 참조하는 refs 모두 제거(기존 동작 유지).
 *  · 다른 글리프가 남아 있으면 그 글리프의 refs 는 글리프별 독립 카운트로 보존된다(무관한 ref 삭제 0건).
 */
export function pruneStickerRefsByText(refs: readonly StickerRef[] | undefined, plainText: string): StickerRef[] {
  if (!Array.isArray(refs) || refs.length === 0) return [];
  const text = typeof plainText === 'string' ? plainText : '';
  /** emoji → 남은 보존 가능 횟수(지연 계산) */
  const remainingByGlyph = new Map<string, number>();
  const remainingFor = (emoji: string): number => {
    const cached = remainingByGlyph.get(emoji);
    if (cached !== undefined) return cached;
    const counted = countGlyphOccurrences(text, emoji);
    remainingByGlyph.set(emoji, counted);
    return counted;
  };
  const stampOf = (ref: StickerRef): number =>
    ref && typeof ref.attachedAt === 'number' && Number.isFinite(ref.attachedAt) ? ref.attachedAt : 0;
  const order = refs
    .map((_, i) => i)
    .sort((a, b) => stampOf(refs[a]) - stampOf(refs[b]) || a - b);
  const keep = new Array<boolean>(refs.length).fill(false);
  for (const i of order) {
    const ref = refs[i];
    if (!ref) continue;
    if (!ref.emoji) {
      keep[i] = true;
      continue;
    }
    const remaining = remainingFor(ref.emoji);
    if (remaining > 0) {
      keep[i] = true;
      remainingByGlyph.set(ref.emoji, remaining - 1);
    }
  }
  return refs.filter((_, i) => keep[i]);
}

/* ── 타입 가드 ──────────────────────────────────────────── */

export function isStickerRule(value: unknown): value is StickerRule {
  if (!value || typeof value !== 'object') return false;
  const rec = value as Record<string, unknown>;
  return (
    isStickerTrigger(rec.trigger) &&
    isStickerCapWindow(rec.capWindow) &&
    typeof rec.maxPerWindow === 'number' &&
    Number.isFinite(rec.maxPerWindow) &&
    rec.maxPerWindow >= 1 &&
    typeof rec.stepValue === 'number' &&
    Number.isFinite(rec.stepValue) &&
    rec.stepValue > 0
  );
}

export function isStickerDefinition(value: unknown): value is StickerDefinition {
  if (!value || typeof value !== 'object') return false;
  const rec = value as Record<string, unknown>;
  return (
    typeof rec.id === 'string' &&
    rec.id.trim() !== '' &&
    typeof rec.enabled === 'boolean' &&
    isStickerOwnerType(rec.ownerType) &&
    normalizeStickerOwnerRef(rec.ownerRef) !== null &&
    typeof rec.emoji === 'string' &&
    rec.emoji.trim() !== '' &&
    typeof rec.label === 'string' &&
    isStickerRule(rec.rule) &&
    typeof rec.updatedAt === 'number' &&
    Number.isFinite(rec.updatedAt)
  );
}

export function isStickerRef(value: unknown): value is StickerRef {
  if (!value || typeof value !== 'object') return false;
  const rec = value as Record<string, unknown>;
  return (
    typeof rec.stickerId === 'string' &&
    rec.stickerId.trim() !== '' &&
    isStickerOwnerType(rec.ownerType) &&
    normalizeStickerOwnerRef(rec.ownerRef) !== null &&
    typeof rec.emoji === 'string' &&
    typeof rec.label === 'string' &&
    typeof rec.value === 'number' &&
    Number.isFinite(rec.value) &&
    rec.value > 0 &&
    isStickerSurfaceType(rec.surfaceType) &&
    typeof rec.sourceId === 'string' &&
    rec.sourceId.trim() !== '' &&
    typeof rec.dateKey === 'string' &&
    isRealDateKey(rec.dateKey) &&
    typeof rec.attachedAt === 'number' &&
    Number.isFinite(rec.attachedAt)
  );
}
