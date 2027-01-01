/**
 * 범용 스티커 ↔ PBSC 저장소 경계 — PR #91 · PR #144
 *
 *  `listActiveStickers()` — 활성 컨테이너(`activePeriodKey` 우선, 없으면 `status === 'active'`)의
 *      목표 중 `sticker.enabled === true` 인 `StickerDefinition[]` 을 돌려주는 추상 인터페이스.
 *      타임시트(`EmojiPalette` 를 품은 `LexicalToolbar`)는 PBSC 내부 구조를 모른 채 이 함수만 쓴다.
 *
 *  `syncBscStickerRollups()` — `tld_timesheet_v1` 의 모든 슬롯을 읽어 `StickerEvent[]` 를 만들고
 *      `computeStickerRollups` 결과(`totalValue`)를 해당 PBSC 목표의 `currentValue` 로 안전하게 동기화한다.
 *      · 예외를 던지지 않는다 — 실패해도 로컬 타임시트 저장을 막지 않는다.
 *      · 스티커가 켜진(`enabled`) 목표만 갱신한다. 끈 스티커의 `currentValue` 는 건드리지 않는다.
 *      · **P1-A — 스티커 비활성 동결 정책(일관된 규칙)**:
 *          - `sticker.enabled === false` 인 목표는 자동 집계를 **멈춘다**(건너뜀 — `skippedDisabled` 로 보고).
 *            마지막으로 집계된 `currentValue` 는 **보존**한다(0 리셋·삭제 같은 파괴적 동작 없음 — 사용자가
 *            끄기 전까지 쌓은 기록이 사라지지 않는다). 다시 켜면 타임시트 기록 전체에서 즉시 재계산된다.
 *          - 수동 입력 값은 `currentValue` 가 아니라 `BscReview.metrics[objectiveId]`(분기 수동 입력)에 따로 저장된다 —
 *            이 동기화는 `currentValue`(스티커 파생 값)만 다루므로 수동 기록을 절대 0으로 덮지 않는다.
 *          - `sticker` 레코드 자체가 없는 목표는 이 함수의 대상이 아니다(무엇도 건드리지 않는다).
 *          - 그려서 “동결된 옛 숫자”를 현재 값으로 오해하지 않도록 `BscView` 가 비활성 스티커 배지에
 *            `⏸`(일시정지) 표시 + 진행 바 `is-sticker-off` · `data-sticker-off="1"` 스타일을 붙인다.
 *      · `currentValue` 가 이미 같으면 저장하지 않는다(불필요한 쓰기 0).
 *      · Firestore push 결과(`{synced, reason}`)는 로컬 저장을 막지 않도록 삼킨다(비로그인·오프라인 무해).
 *      · **PR #144 — 기준년도(기간) 필터**: 목표마다 자기 `ownerRef.periodKey` 컨테이너의 기간
 *        (`resolvePeriodDateRange` — `startDate~endDate` 우선, 없으면 `periodKey` 해석) 안의
 *        `event.dateKey` 만 집계한다. `2027` 목표에 `2026-12-31` 기록이 섞이지 않는다.
 *
 *  **PR #144 — 스티커 이모지 key 동기화(정본 key = `stickerId` 단일 원천)**:
 *      · `StickerRef.stickerId` 가 정본 key, `StickerRef.emoji` 는 붙일 당시 스냅샷(과거 데이터 호환용).
 *      · `applyStickerEmojiToSlot(slot, registry, stickerId, prevEmoji?, fallbackEmoji?)` (순수) —
 *        슬롯이 그 `stickerId` 를 참조할 때만 `plainText`·`lexicalJson` 텍스트 노드의 옛 이모지를
 *        `resolveStickerEmoji(registry, stickerId, fallbackEmoji)` 로 치환하고 `ref.emoji` 스냅샷도 갱신한다.
 *        다른 `stickerId` · 참조 없는 슬롯 · 무관한 일반 텍스트는 건드리지 않는다.
 *      · `syncStickerEmojiInTimesheet(stickerId, prevEmoji, nextEmoji)` — PBSC 에서 이모지를 바꿔 저장할 때 호출.
 *      * `syncStickerEmojiDrift()` · `reconcileStickerEmojisInDay(day)` — 이미 어긋난 과거 슬롯
 *        (`ref.emoji !== 정본 def.emoji`)을 정본 key 기준으로 한 번 맞추는 동기화 패스.
 *      · 모두 예외를 삼킨다 — PBSC 저장·타임시트 열기를 절대 막지 않는다.
 *
 *  **P0-2 — 파생 쓰기는 정본 `updatedAt` 불가침**:
 *      · `syncBscStickerRollups` 는 집계 결과(`currentValue` — 파생 값)를 `putObjective`+`pushObjectiveToFirestore`
 *        (전체 문서 · `updatedAt = now`) 로 쓰지 않는다.
 *      · `putObjectiveDerived`(로컬 — `updatedAt` 보존) + `pushObjectiveDerivedToFirestore`(`updateDoc` `{ currentValue }` 부분 패치)만 쓴다.
 *      · 결과: 오프라인 기기가 낡은 사본으로 rollup 을 동기화해도 다른 기기의 제목·목표값·연결 편집을
 *        LWW(`remote.updatedAt > local.updatedAt`)로 덮어쓰지 않는다 · `updatedAt` 은 사용자 편집 시각만 뜻한다.
 *
 *  **P1-C — RuleVersionedProjection (`ruleVersion` 기반 자동 재계산)**:
 *      · `putObjectiveDerived` 가 저장하는 파생 값에 현재 규칙 버전(`BSC_OBJECTIVE_ROLLUP_RULE_VERSION`)을 함께 찍는다.
 *      · `needsBscObjectiveRollupReindex(obj)` 가 참(버전 불일치 · 없는 레거시)이면 값이 같아도 한 번 다시 계산해 저장한다.
 *      · 같은 버전 + 같은 값이면 저장하지 않는다(멱등) · 재계산 저장은 여전히 `updatedAt`·제목·링크를 건드리지 않는다.
 *
 *  **P0-1 — 같은 글리프를 쓰는 스티커 2개의 교차 오염 차단**:
 *      · 슬롯에 치환 대상 옛 글리프를 함께 참조하는 다른 `stickerId` 가 있으면 본문 글리프 일괄 치환을
 *        건너뛰고(누구의 글리프인지 구분 불가) 이 `stickerId` 의 `ref.emoji` 스냅샷만 정본으로 갱신한다.
 *      · 건너뛴 충돌 수는 `skippedConflicts` 로 반환한다(기존 호출부 하위 호환).
 *
 *  **P0-3 — 목표 삭제 시 고아 참조 정리(`src/lib/referenceAudit.ts`)**:
 *      · `stickerIdsOfObjective(obj)` — 목표가 보유한 스티커 id 후보(정본 1순위 + 결정적 `buildStickerId` 별칭).
 *        목표를 지울 때 이 id 들로 타임시트 `slot.stickerRefs` 의 고아 참조를 분리한다(`detachStickerRefs`).
 *      · 삭제된 스티커의 잔여 참조는 `computeStickerRollups`(정의 없는 id 무시) · `buildStickerRegistry`(정의만 등록) ·
 *        `syncStickerEmojiDrift`(레지스트리에 없는 key 건너뜀)가 모두 안전하게 무시한다.
 */
import {
  getUserRoot,
  listContainers,
  listObjectives,
  pushObjectiveDerivedToFirestore,
  putObjectiveDerived,
} from './bscStore';
import { listTimesheetDays, saveTimesheetSlot } from './timesheetStore';
import {
  buildStickerEventsFromSlots,
  buildStickerRegistry,
  computeStickerRollups,
  resolveStickerEmoji,
  type StickerRegistry,
  type StickerSlotSource,
} from './stickerEngine';
import { isLexicalSerializedJson, serializePlainToLexicalJson } from './lexicalPlain';
import {
  buildStickerId,
  normalizeStickerDefinition,
  type StickerDefinition,
  type StickerRef,
  type StickerRollup,
} from '../types/sticker';
import type { BscContainer, BscObjective } from '../types/bsc';
import { needsBscObjectiveRollupReindex } from '../types/bsc';
import type { TimesheetDay } from '../types/timesheet';

export interface StickerSyncResult {
  synced: boolean;
  /** `currentValue` 가 바뀌어 저장한 목표 수 */
  updated: number;
  rollups: Record<string, StickerRollup>;
  /** P1-A — 비활성(`enabled === false`) 스티커라 자동 집계를 건너뛴(마지막 값 보존) 목표 수 */
  skippedDisabled?: number;
  reason?: string;
}

/** 목표가 보유한 스티커의 정본 id — `sticker.id` 가 비었으면 결정적 `buildStickerId(periodKey, objectiveId)` */
function primaryStickerIdOf(obj: BscObjective): string {
  const raw = obj.sticker && typeof obj.sticker.id === 'string' ? obj.sticker.id.trim() : '';
  return raw || buildStickerId(obj.periodKey, obj.id);
}

/**
 * P0-3 — 목표가 보유한 스티커 id 후보(중복 제거 · 스티커가 없으면 `[]`).
 *  · 1순위 = 정본 id(`obj.sticker.id` 또는 결정적 `buildStickerId`).
 *  · 2순위 = 결정적 `buildStickerId(periodKey, objectiveId)` — 정본이 사용자 지정 id 로 저장돼 서로 다를 때,
 *    과거 ref 가 결정적 id 로 남아 있을 수 있어 목표 삭제 시 함께 분리한다.
 */
export function stickerIdsOfObjective(obj: BscObjective | null | undefined): string[] {
  if (!obj || !obj.sticker) return [];
  const primary = primaryStickerIdOf(obj);
  const built = buildStickerId(obj.periodKey, obj.id);
  const ids: string[] = [];
  if (primary) ids.push(primary);
  if (built && !ids.includes(built)) ids.push(built);
  return ids;
}

/** 목표에 저장된 스티커 정의를 그 목표의 실제 소유자 참조에 맞춰 정규화한다. */
function definitionOfObjective(obj: BscObjective): StickerDefinition | null {
  if (!obj || !obj.sticker) return null;
  return normalizeStickerDefinition({
    ...obj.sticker,
    id: primaryStickerIdOf(obj),
    ownerRef: { periodKey: obj.periodKey, objectiveId: obj.id },
  });
}

/* ── 기준년도(기간) 필터 — PR #144 ─────────────────────────────────────── */

export interface PeriodDateRange {
  /** 'YYYY-MM-DD' 포함 시작일 */
  startDate: string;
  /** 'YYYY-MM-DD' 포함 종료일 */
  endDate: string;
}

/** 기간 범위의 원천 — 문자열 `periodKey` 또는 `startDate`·`endDate` 를 가진 컨테이너/레코드 */
export interface PeriodRangeSource {
  periodKey?: string | null;
  startDate?: string | null;
  endDate?: string | null;
}

const DATE_KEY_RE = /^\d{4}-\d{2}-\d{2}$/;

function isValidDateKey(value: unknown): value is string {
  if (typeof value !== 'string' || !DATE_KEY_RE.test(value)) return false;
  const d = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}

/** `periodKey` → 기간 범위. `YYYY` · `YYYY-MM` · `YYYY-MM-DD` 지원, 그 밖은 null. */
export function periodKeyToDateRange(periodKey: unknown): PeriodDateRange | null {
  if (typeof periodKey !== 'string') return null;
  const key = periodKey.trim();
  const yearOnly = /^(\d{4})$/.exec(key);
  if (yearOnly) {
    const startDate = `${key}-01-01`;
    const endDate = `${key}-12-31`;
    if (!isValidDateKey(startDate) || !isValidDateKey(endDate)) return null;
    return { startDate, endDate };
  }
  const yearMonth = /^(\d{4})-(\d{2})$/.exec(key);
  if (yearMonth) {
    const year = Number(yearMonth[1]);
    const month = Number(yearMonth[2]);
    if (month < 1 || month > 12) return null;
    const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
    const startDate = `${yearMonth[1]}-${yearMonth[2]}-01`;
    const endDate = `${yearMonth[1]}-${yearMonth[2]}-${String(lastDay).padStart(2, '0')}`;
    if (!isValidDateKey(startDate) || !isValidDateKey(endDate)) return null;
    return { startDate, endDate };
  }
  if (isValidDateKey(key)) return { startDate: key, endDate: key };
  return null;
}

/**
 * 컨테이너(또는 `periodKey`) → 그 컨테이너가 다루는 기간 범위(포함 양끝).
 *  · `startDate`·`endDate` 가 유효한 날짜면 그것을 우선한다(한쪽만 있으면 나머지만 `periodKey` 로 보충).
 *  · 없으면 `periodKey` 를 해석한다 — `YYYY` → `YYYY-01-01 ~ YYYY-12-31`, `YYYY-MM` → 그 달 1일~말일.
 *  · 해석할 수 없거나 `startDate > endDate` 이면 null.
 */
export function resolvePeriodDateRange(source: unknown): PeriodDateRange | null {
  if (typeof source === 'string') return periodKeyToDateRange(source);
  if (!source || typeof source !== 'object') return null;
  const rec = source as PeriodRangeSource;
  const derived = periodKeyToDateRange(rec.periodKey);
  const startDate = isValidDateKey(rec.startDate) ? rec.startDate : derived?.startDate ?? '';
  const endDate = isValidDateKey(rec.endDate) ? rec.endDate : derived?.endDate ?? '';
  if (!isValidDateKey(startDate) || !isValidDateKey(endDate)) return null;
  if (startDate > endDate) return null;
  return { startDate, endDate };
}

/** `dateKey` 가 기간 범위 안(양끝 포함)인지. 범위를 해석 못 했으면(null) 거르지 않는다(하위 호환). */
export function isDateKeyInPeriodRange(dateKey: string, range: PeriodDateRange | null | undefined): boolean {
  if (!range) return true;
  if (typeof dateKey !== 'string') return false;
  return dateKey >= range.startDate && dateKey <= range.endDate;
}

/** 현재 활성 컨테이너의 켜진 스티커 정의 목록 — 없으면 `[]` (예외 없음) */
export async function listActiveStickers(): Promise<StickerDefinition[]> {
  try {
    const [root, containers, objectives] = await Promise.all([
      getUserRoot(),
      listContainers(),
      listObjectives(),
    ]);
    if (containers.length === 0) return [];
    let active = root.activePeriodKey
      ? containers.find((c) => c.periodKey === root.activePeriodKey)
      : undefined;
    if (!active) active = containers.find((c) => c.status === 'active') ?? containers[0];
    if (!active) return [];
    const out: StickerDefinition[] = [];
    for (const obj of objectives) {
      if (obj.periodKey !== active.periodKey) continue;
      const def = definitionOfObjective(obj);
      if (def && def.enabled) out.push(def);
    }
    return out;
  } catch {
    return [];
  }
}

/**
 * 타임시트 슬롯의 스티커 집계를 PBSC 목표 `currentValue` 로 동기화한다.
 * 슬롯 상태(`done`)·`stickerRefs` 가 바뀌거나 슬롯이 지워질 때마다 다시 부르면 자동으로 반영·차감된다.
 * PR #144 — 목표별 `periodKey` 기간 범위 밖의 날짜 기록은 집계에서 제외한다(연도 혼합 차단).
 */
export async function syncBscStickerRollups(): Promise<StickerSyncResult> {
  try {
    const [objectives, containers, days] = await Promise.all([
      listObjectives(),
      listContainers().catch(() => [] as BscContainer[]),
      listTimesheetDays(),
    ]);
    const slotSources: StickerSlotSource[] = [];
    for (const day of days) {
      for (const slot of day.slots) {
        slotSources.push({
          dateKey: day.dateKey,
          hour: slot.hour,
          status: slot.status,
          stickerRefs: slot.stickerRefs,
        });
      }
    }

    const containerByKey = new Map<string, BscContainer>();
    for (const c of containers ?? []) {
      if (c && typeof c.periodKey === 'string' && c.periodKey) containerByKey.set(c.periodKey, c);
    }

    const defs: StickerDefinition[] = [];
    const objectiveBySticker = new Map<string, BscObjective>();
    /** stickerId → 그 목표가 속한 컨테이너의 기간 범위(null = 해석 불가 → 거르지 않음) */
    const rangeBySticker = new Map<string, PeriodDateRange | null>();
    for (const obj of objectives) {
      const def = definitionOfObjective(obj);
      if (!def) continue;
      if (objectiveBySticker.has(def.id)) continue;
      defs.push(def);
      objectiveBySticker.set(def.id, obj);
      const periodKey = def.ownerRef.periodKey;
      rangeBySticker.set(
        def.id,
        resolvePeriodDateRange(containerByKey.get(periodKey) ?? periodKey),
      );
    }

    const events = buildStickerEventsFromSlots(slotSources).filter((ev) =>
      isDateKeyInPeriodRange(ev.ref.dateKey, rangeBySticker.get(ev.ref.stickerId) ?? null),
    );

    const rollups = computeStickerRollups(defs, events);
    let updated = 0;
    let skippedDisabled = 0;
    for (const def of defs) {
      const obj = objectiveBySticker.get(def.id);
      if (!obj) continue;
      /* P1-A — 비활성 스티커: 자동 집계 중지 · 마지막 currentValue 보존(0 리셋 없음). 재활성 시 전체 재계산. */
      if (!def.enabled) {
        skippedDisabled += 1;
        continue;
      }
      const total = rollups[def.id]?.totalValue ?? 0;
      /* P1-C — RuleVersionedProjection: 저장된 파생 값의 규칙 버전이 현재와 다르면(또는 없는 레거시)
       * 값이 우연히 같아도 한 번 다시 계산해 저장하며 버전을 찍는다. 동버전 + 같은 값이면 스킵(멱등). */
      const needsReindex = needsBscObjectiveRollupReindex(obj);
      const valueChanged = obj.currentValue !== total;
      if (!needsReindex && !valueChanged) continue;
      try {
        /* P0-2 — 파생 값(currentValue)만 갱신: 정본 `updatedAt`·제목·목표값·연결은 건드리지 않는다.
         * Firestore 도 `updateDoc({ currentValue })` 부분 패치만 보내 다른 기기의 편집을 덮어쓰지 않는다. */
        const saved = await putObjectiveDerived(obj.id, obj.periodKey, { currentValue: total });
        if (!saved) continue;
        /* `updated` 는 기존 의미 그대로 "currentValue 가 바뀌어 저장한 목표 수" —
         * 버전 스탬프만 다시 찍은 경우(값 동일)는 세지 않고 원격 패치도 보내지 않는다. */
        if (valueChanged) {
          updated += 1;
          await pushObjectiveDerivedToFirestore(saved.id, saved.periodKey, total).catch(() => undefined);
        }
      } catch {
        /* 개별 목표 저장 실패는 다음 동기화에서 다시 시도된다 */
      }
    }
    return { synced: true, updated, rollups, skippedDisabled };
  } catch (err) {
    return {
      synced: false,
      updated: 0,
      rollups: {},
      reason: err instanceof Error ? err.message : 'error',
    };
  }
}

/* ── 스티커 이모지 key 동기화 — PR #144 ───────────────────────────────── */

/** 슬롯에서 이모지 동기화에 쓰는 최소 필드 */
export interface StickerSlotEmojiSource {
  plainText?: string | null;
  lexicalJson?: string | null;
  stickerRefs?: readonly StickerRef[] | null;
}

export interface StickerEmojiSlotPatch {
  plainText: string;
  lexicalJson: string;
  stickerRefs: StickerRef[];
  /** 본문 텍스트(`plainText` 또는 `lexicalJson`)가 바뀌었는지 */
  textChanged: boolean;
  /** `stickerRefs[].emoji` 스냅샷이 바뀌었는지 */
  snapshotChanged: boolean;
  /**
   * P0-1 — 같은 옛 글리프를 참조하는 **다른 `stickerId`** 가 이 슬롯에 공존해
   * 본문 글리프 일괄 치환을 건너뛴 횟수(공존하는 다른 스티커 수). 0 이면 정상 치환.
   */
  skippedConflicts: number;
}

export interface StickerEmojiSyncResult {
  synced: boolean;
  /** 검사한 슬롯 수 */
  scannedSlots: number;
  /** 다시 저장한 슬롯 수 */
  updatedSlots: number;
  /** P0-1 — 글리프 충돌로 본문 치환을 건너뛴 슬롯 수(없으면 0 · 하위 호환 optional) */
  skippedConflicts?: number;
  reason?: string;
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** 텍스트 안의 옛 이모지 토큰들을 한 번에(캐스케이드 없이) 새 이모지로 치환한다. */
function replaceEmojiTokens(text: string, tokens: readonly string[], nextEmoji: string): string {
  if (!text || tokens.length === 0) return text;
  const sorted = tokens.slice().sort((a, b) => b.length - a.length);
  const pattern = sorted.map(escapeRegExp).join('|');
  if (!pattern) return text;
  return text.replace(new RegExp(pattern, 'g'), () => nextEmoji);
}

function replaceEmojiInLexicalNode(node: unknown, tokens: readonly string[], nextEmoji: string): boolean {
  let changed = false;
  if (Array.isArray(node)) {
    for (const child of node) {
      if (replaceEmojiInLexicalNode(child, tokens, nextEmoji)) changed = true;
    }
    return changed;
  }
  if (!node || typeof node !== 'object') return false;
  const rec = node as Record<string, unknown>;
  if (rec.type === 'text' && typeof rec.text === 'string') {
    const replaced = replaceEmojiTokens(rec.text, tokens, nextEmoji);
    if (replaced !== rec.text) {
      rec.text = replaced;
      changed = true;
    }
  }
  if (Array.isArray(rec.children)) {
    if (replaceEmojiInLexicalNode(rec.children, tokens, nextEmoji)) changed = true;
  }
  /* `{ root: {...} }` 래퍼도 같은 규칙으로 내려간다 */
  if (rec.root && typeof rec.root === 'object') {
    if (replaceEmojiInLexicalNode(rec.root, tokens, nextEmoji)) changed = true;
  }
  return changed;
}

/** Lexical 직렬화 JSON 의 텍스트 노드에서만 옛 이모지를 치환한다. Lexical JSON 이 아니면 null. */
function replaceEmojiInLexicalJson(json: string, tokens: readonly string[], nextEmoji: string): string | null {
  if (typeof json !== 'string' || !isLexicalSerializedJson(json)) return null;
  try {
    const parsed: unknown = JSON.parse(json);
    const changed = replaceEmojiInLexicalNode(parsed, tokens, nextEmoji);
    return changed ? JSON.stringify(parsed) : json;
  } catch {
    return null;
  }
}

/**
 * 슬롯 하나에서 정본 key(`stickerId`)를 참조하는 스티커의 이모지를 현재 정본 이모지로 맞춘다(순수).
 *  · `nextEmoji` = `resolveStickerEmoji(registry, stickerId, fallbackEmoji)` — 레지스트리(key)가 단일 원천,
 *    레지스트리에 없을 때만 `fallbackEmoji`(저장 중인 새 이모지)를 쓴다.
 *  · 치환 대상 옛 토큰 = `prevEmoji`(호출자가 알려준 이전 이모지) + 매칭 ref 의 `emoji` 스냅샷.
 *  · `slot.stickerRefs` 에 그 `stickerId` 가 없으면 아무것도 하지 않는다(null) — 무관한 이모지는 건드리지 않는다.
 *  · P0-1 글리프 충돌 가드 — 이 슬롯의 **다른 `stickerId`** ref 가 치환 대상 옛 글리프를 함께 참조하면
 *    본문 글리프는 누구의 것인지 구분할 수 없으므로 일괄 치환을 건너뛰고(교차 오염 차단)
 *    이 `stickerId` 의 `ref.emoji` 스냅샷만 정본으로 갱신한다. 건너뛴 다른 스티커 수를 `skippedConflicts` 로 보고.
 *  · 바뀐 것이 없으면 null. 바뀌면 `{ plainText, lexicalJson, stickerRefs, textChanged, snapshotChanged, skippedConflicts }`.
 */
export function applyStickerEmojiToSlot(
  slot: StickerSlotEmojiSource | null | undefined,
  registry: StickerRegistry | null | undefined,
  stickerId: string,
  prevEmoji?: string | null,
  fallbackEmoji?: string | null,
): StickerEmojiSlotPatch | null {
  if (!slot || typeof stickerId !== 'string' || !stickerId.trim()) return null;
  const key = stickerId.trim();
  const rawRefs: readonly StickerRef[] = Array.isArray(slot.stickerRefs) ? slot.stickerRefs : [];
  const matchesKey = (ref: StickerRef | null | undefined): boolean =>
    !!ref && typeof ref === 'object' && typeof ref.stickerId === 'string' && ref.stickerId.trim() === key;
  const matchingRefs = rawRefs.filter(matchesKey);
  if (matchingRefs.length === 0) return null;

  const nextEmoji = resolveStickerEmoji(
    registry,
    key,
    (typeof fallbackEmoji === 'string' && fallbackEmoji.trim()) || '⭐',
  );

  const tokens = new Set<string>();
  const pushToken = (emoji: unknown) => {
    if (typeof emoji !== 'string') return;
    const t = emoji.trim();
    if (!t || t === nextEmoji) return;
    tokens.add(t);
  };
  pushToken(prevEmoji);
  for (const ref of matchingRefs) pushToken(ref.emoji);
  const tokenList = Array.from(tokens);

  /* P0-1 — 치환 대상 옛 글리프를 함께 참조하는 다른 스티커가 있는지 검사한다.
   * 있으면 본문 글리프는 어느 스티커의 것인지 알 수 없으므로 본문 치환을 건너뛴다(교차 오염 0). */
  const conflictStickerIds = new Set<string>();
  if (tokenList.length > 0) {
    const tokenSet = new Set(tokenList);
    for (const ref of rawRefs) {
      if (!ref || typeof ref !== 'object' || matchesKey(ref)) continue;
      const refId = typeof ref.stickerId === 'string' ? ref.stickerId.trim() : '';
      if (!refId || refId === key) continue;
      const refEmoji = typeof ref.emoji === 'string' ? ref.emoji.trim() : '';
      if (refEmoji && tokenSet.has(refEmoji)) conflictStickerIds.add(refId);
    }
  }
  const skippedConflicts = conflictStickerIds.size;

  const plainText = typeof slot.plainText === 'string' ? slot.plainText : '';
  const lexicalJson = typeof slot.lexicalJson === 'string' ? slot.lexicalJson : '';

  let nextPlain = plainText;
  let nextJson = lexicalJson;
  if (tokenList.length > 0 && skippedConflicts === 0) {
    nextPlain = replaceEmojiTokens(plainText, tokenList, nextEmoji);
    if (lexicalJson.trim() !== '') {
      const replacedJson = replaceEmojiInLexicalJson(lexicalJson, tokenList, nextEmoji);
      if (replacedJson !== null) nextJson = replacedJson;
      else if (nextPlain !== plainText) nextJson = serializePlainToLexicalJson(nextPlain);
    }
  }

  let snapshotChanged = false;
  const nextRefs: StickerRef[] = rawRefs.map((ref) => {
    if (!matchesKey(ref)) return ref;
    if (ref.emoji === nextEmoji) return ref;
    snapshotChanged = true;
    return { ...ref, emoji: nextEmoji, ownerRef: { ...ref.ownerRef } };
  });

  const textChanged = nextPlain !== plainText || nextJson !== lexicalJson;
  if (!textChanged && !snapshotChanged) return null;
  return { plainText: nextPlain, lexicalJson: nextJson, stickerRefs: nextRefs, textChanged, snapshotChanged, skippedConflicts };
}

/** 슬롯 하나에서 참조된 모든 정본 key 스티커를 레지스트리 기준으로 한꺼번에 맞춘다(순수). */
function collectSlotEmojiFix(
  slot: StickerSlotEmojiSource,
  registry: StickerRegistry,
): StickerEmojiSlotPatch | null {
  const refs: readonly StickerRef[] = Array.isArray(slot.stickerRefs) ? slot.stickerRefs : [];
  const keys = new Set<string>();
  for (const ref of refs) {
    if (ref && typeof ref.stickerId === 'string') {
      const key = ref.stickerId.trim();
      if (key && registry.keys.has(key)) keys.add(key);
    }
  }
  if (keys.size === 0) return null;
  let working: StickerSlotEmojiSource = {
    plainText: typeof slot.plainText === 'string' ? slot.plainText : '',
    lexicalJson: typeof slot.lexicalJson === 'string' ? slot.lexicalJson : '',
    stickerRefs: refs.slice(),
  };
  let changed = false;
  let textChanged = false;
  let snapshotChanged = false;
  let skippedConflicts = 0;
  for (const key of keys) {
    const patch = applyStickerEmojiToSlot(working, registry, key, null, null);
    if (!patch) continue;
    working = {
      plainText: patch.plainText,
      lexicalJson: patch.lexicalJson,
      stickerRefs: patch.stickerRefs,
    };
    changed = true;
    if (patch.textChanged) textChanged = true;
    if (patch.snapshotChanged) snapshotChanged = true;
    skippedConflicts += patch.skippedConflicts ?? 0;
  }
  if (!changed) return null;
  return {
    plainText: working.plainText ?? '',
    lexicalJson: working.lexicalJson ?? '',
    stickerRefs: (working.stickerRefs ?? []) as StickerRef[],
    textChanged,
    snapshotChanged,
    skippedConflicts,
  };
}

async function buildObjectiveRegistry(): Promise<StickerRegistry> {
  const objectives = await listObjectives();
  const defs: StickerDefinition[] = [];
  for (const obj of objectives) {
    const def = definitionOfObjective(obj);
    if (def) defs.push(def);
  }
  return buildStickerRegistry(defs);
}

async function saveSlotEmojiPatch(
  dateKey: string,
  hour: number,
  patch: StickerEmojiSlotPatch,
): Promise<void> {
  await saveTimesheetSlot(dateKey, hour, {
    plainText: patch.plainText,
    lexicalJson: patch.lexicalJson,
    stickerRefs: patch.stickerRefs,
  });
}

/**
 * PBSC 에서 스티커 이모지를 바꿔 저장할 때 호출 — `stickerId` 를 참조하는 모든 타임시트 슬롯의
 * 본문(`plainText`·`lexicalJson` 텍스트 노드)과 `stickerRefs[].emoji` 스냅샷을 정본 이모지로 바꾼다.
 *  · `prevEmoji` — 바꾸기 전 이모지(모르면 `''`). `stickerRefs[].emoji` 스냅샷도 옛 토큰으로 함께 본다.
 *  · `nextEmoji` — 바꾼 뒤 이모지(레지스트리에 그 key 가 있으면 레지스트리의 현재 이모지가 우선).
 *  · 바뀐 슬롯만 `saveTimesheetSlot` 으로 저장한다. 예외를 던지지 않는다(PBSC 저장을 막지 않음).
 */
export async function syncStickerEmojiInTimesheet(
  stickerId: string,
  prevEmoji: string,
  nextEmoji: string,
): Promise<StickerEmojiSyncResult> {
  try {
    if (typeof stickerId !== 'string' || !stickerId.trim()) {
      return { synced: false, scannedSlots: 0, updatedSlots: 0, skippedConflicts: 0, reason: 'invalid_sticker_id' };
    }
    const key = stickerId.trim();
    const [registry, days] = await Promise.all([buildObjectiveRegistry(), listTimesheetDays()]);
    let scannedSlots = 0;
    let updatedSlots = 0;
    let skippedConflicts = 0;
    for (const day of days) {
      for (const slot of day.slots) {
        scannedSlots += 1;
        const patch = applyStickerEmojiToSlot(slot, registry, key, prevEmoji, nextEmoji);
        if (!patch) continue;
        skippedConflicts += patch.skippedConflicts ?? 0;
        try {
          await saveSlotEmojiPatch(day.dateKey, slot.hour, patch);
          updatedSlots += 1;
        } catch {
          /* 개별 슬롯 저장 실패는 다음 동기화에서 다시 시도된다 */
        }
      }
    }
    return { synced: true, scannedSlots, updatedSlots, skippedConflicts };
  } catch (err) {
    return {
      synced: false,
      scannedSlots: 0,
      updatedSlots: 0,
      skippedConflicts: 0,
      reason: err instanceof Error ? err.message : 'error',
    };
  }
}

/**
 * 이미 어긋난 과거 슬롯 정리 — `stickerRefs` 의 `ref.stickerId`(정본 key) → 그 목표의 현재 `def.emoji` 를
 * 레지스트리로 O(1) 조회해 `ref.emoji` 스냅샷·본문 텍스트를 맞춘다. 모든 날짜·모든 스티커 대상.
 *  · `BscView` 진입/포커스에서 호출(타임시트 편집 중이 아닐 때 안전).
 *  · 예외를 던지지 않는다.
 */
export async function syncStickerEmojiDrift(): Promise<StickerEmojiSyncResult> {
  try {
    const registry = await buildObjectiveRegistry();
    if (registry.keys.size === 0) return { synced: true, scannedSlots: 0, updatedSlots: 0, skippedConflicts: 0 };
    const days = await listTimesheetDays();
    let scannedSlots = 0;
    let updatedSlots = 0;
    let skippedConflicts = 0;
    for (const day of days) {
      for (const slot of day.slots) {
        scannedSlots += 1;
        const patch = collectSlotEmojiFix(slot, registry);
        if (!patch) continue;
        skippedConflicts += patch.skippedConflicts ?? 0;
        try {
          await saveSlotEmojiPatch(day.dateKey, slot.hour, patch);
          updatedSlots += 1;
        } catch {
          /* 개별 슬롯 저장 실패는 다음 동기화에서 다시 시도된다 */
        }
      }
    }
    return { synced: true, scannedSlots, updatedSlots, skippedConflicts };
  } catch (err) {
    return {
      synced: false,
      scannedSlots: 0,
      updatedSlots: 0,
      skippedConflicts: 0,
      reason: err instanceof Error ? err.message : 'error',
    };
  }
}

/**
 * 타임시트 하루치를 불러온 직후 그 날짜 슬롯만 정본 key 기준으로 맞춘다 — `TimesheetView` 날짜 로드용.
 *  · 화면 메모리 상태에 넣기 **전에** 저장소까지 고쳐, 편집기가 옛 이모지를 다시 덮어쓰는 경쟁을 막는다.
 *  · 바뀐 슬롯이 없거나 실패하면 원본 `day` 를 그대로 돌려준다(예외 없음).
 */
export async function reconcileStickerEmojisInDay(day: TimesheetDay | null): Promise<TimesheetDay | null> {
  if (!day || !Array.isArray(day.slots) || day.slots.length === 0) return day;
  try {
    const registry = await buildObjectiveRegistry();
    if (registry.keys.size === 0) return day;
    let latest: TimesheetDay = day;
    let changedAny = false;
    for (const slot of day.slots) {
      const patch = collectSlotEmojiFix(slot, registry);
      if (!patch) continue;
      try {
        latest = await saveTimesheetSlot(day.dateKey, slot.hour, {
          plainText: patch.plainText,
          lexicalJson: patch.lexicalJson,
          stickerRefs: patch.stickerRefs,
        });
        changedAny = true;
      } catch {
        /* 개별 슬롯 저장 실패는 다음 열기에서 다시 시도된다 */
      }
    }
    return changedAny ? latest : day;
  } catch {
    return day;
  }
}
