/**
 * 범용 스티커 집계 엔진 — PR #91 (순수 함수 · 부수효과 0)
 *
 *  `computeStickerRollups(defs, events)` — 스티커 정의와 이벤트 목록에서 스티커별 집계를 계산한다.
 *    · `trigger === 'slot_done'` → `completed === true` 인 이벤트만 인정(아니면 `ignoredIncomplete`)
 *    · 1회 인정 값은 언제나 현재 정본 `rule.stepValue` 우선(PR #148 · SSOT) — `ref.value` 는 붙일 당시
 *      스냅샷(하위 호환 폴백)일 뿐, 규칙을 바꾸면 `syncBscStickerRollups()` 재계산으로 과거 기록까지 즉시 반영된다.
 *    · `capWindow === 'day'`   → 같은 `dateKey` + 같은 스티커 기준 `maxPerWindow`(기본 1) 상한
 *    · `capWindow === 'week'`  → ISO 주(월~일, `getIsoWeekKey`) + 같은 스티커 기준 `maxPerWindow` 상한
 *    · `capWindow === 'none'`  → 상한 없이 전량 합산
 *    · 상한 초과 이벤트는 `cappedEvents` 로 기록하고 값은 더하지 않는다.
 *    · 이벤트는 `(dateKey, attachedAt, sourceId, 입력 순서)` 로 정렬해 처리하므로 입력 순서에 결과가 흔들리지 않는다.
 *    · 슬롯 상태 변경·삭제로 이벤트 목록이 달라지면 다시 호출하는 것만으로 자동 차감된다(중복·드리프트 0).
 *
 *  `getIsoWeekKey('YYYY-MM-DD')` — ISO 8601 주 키(`YYYY-Www`, 월요일 시작 · 목요일이 속한 해 기준).
 *  `buildStickerEventsFromSlots(...)` — 타임시트 슬롯에서 이벤트 목록을 만드는 순수 변환.
 *
 *  PR #144 — 정본 key 레지스트리(이모지 단일 원천 · Single Source of Truth):
 *    · `buildStickerRegistry(defs)` → `{ byId: Map<stickerId, StickerDefinition>, keys: Set<stickerId> }`
 *    · `resolveStickerEmoji(registry, stickerId, fallback)` — key 로 O(1) 조회해 현재 이모지를 돌려준다.
 *      타임시트 본문·슬롯 `stickerRefs` 는 언제나 이 정본 key(`stickerId`)를 기준으로 이모지를 맞춘다.
 */
import {
  normalizeStickerRefs,
  type StickerDefinition,
  type StickerEvent,
  type StickerRef,
  type StickerRollup,
} from '../types/sticker';

/** 집계에 쓰는 슬롯의 최소 모양 — `TimesheetSlot` 과 구조적으로 호환된다. */
export interface StickerSlotSource {
  dateKey: string;
  hour: number;
  status: string;
  stickerRefs?: StickerRef[] | null;
}

const DATE_KEY_RE = /^\d{4}-\d{2}-\d{2}$/;

function roundValue(n: number): number {
  return Math.round(n * 1e6) / 1e6;
}

/**
 * ISO 8601 주 키 — 월요일 시작, 목요일이 속한 연도가 주의 해.
 * 형식이 틀리거나 존재하지 않는 날짜면 빈 문자열 `''`.
 */
export function getIsoWeekKey(dateKey: string): string {
  if (typeof dateKey !== 'string' || !DATE_KEY_RE.test(dateKey)) return '';
  const d = new Date(`${dateKey}T00:00:00.000Z`);
  if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== dateKey) return '';
  const dayNum = d.getUTCDay() || 7; // 월=1 … 일=7
  d.setUTCDate(d.getUTCDate() + 4 - dayNum); // 그 주의 목요일
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const week = Math.ceil(((d.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  return `${d.getUTCFullYear()}-W${String(week).padStart(2, '0')}`;
}

interface IndexedEvent {
  event: StickerEvent;
  index: number;
}

function compareEvents(a: IndexedEvent, b: IndexedEvent): number {
  const ra = a.event.ref;
  const rb = b.event.ref;
  if (ra.dateKey !== rb.dateKey) return ra.dateKey < rb.dateKey ? -1 : 1;
  if (ra.attachedAt !== rb.attachedAt) return ra.attachedAt - rb.attachedAt;
  if (ra.sourceId !== rb.sourceId) return ra.sourceId < rb.sourceId ? -1 : 1;
  return a.index - b.index;
}

/** 타임시트 슬롯 목록 → `StickerEvent[]` (슬롯 상태가 `done` 이면 `completed: true`) */
export function buildStickerEventsFromSlots(slots: readonly StickerSlotSource[]): StickerEvent[] {
  const events: StickerEvent[] = [];
  for (const slot of slots ?? []) {
    if (!slot) continue;
    const refs = normalizeStickerRefs(slot.stickerRefs);
    if (refs.length === 0) continue;
    const completed = slot.status === 'done';
    for (const ref of refs) events.push({ ref, completed });
  }
  return events;
}

/**
 * 스티커 집계 — 정의 목록(`defs`)에 있는 스티커 id 를 키로 `Record<stickerId, StickerRollup>`.
 * 정의가 없는 스티커 id 의 이벤트는 무시한다(격리). 반환 객체는 항상 새 객체다.
 */
export function computeStickerRollups(
  defs: readonly StickerDefinition[],
  events: readonly StickerEvent[],
): Record<string, StickerRollup> {
  const out: Record<string, StickerRollup> = {};
  const defById = new Map<string, StickerDefinition>();
  for (const def of defs ?? []) {
    if (!def || typeof def.id !== 'string' || def.id === '') continue;
    if (defById.has(def.id)) continue;
    defById.set(def.id, def);
    out[def.id] = {
      stickerId: def.id,
      totalValue: 0,
      countedEvents: 0,
      cappedEvents: 0,
      ignoredIncomplete: 0,
    };
  }

  const indexed: IndexedEvent[] = [];
  (events ?? []).forEach((event, index) => {
    if (event && event.ref) indexed.push({ event, index });
  });
  indexed.sort(compareEvents);

  const windowCounts = new Map<string, number>();

  for (const { event } of indexed) {
    const ref = event.ref;
    const def = defById.get(ref.stickerId);
    const rollup = out[ref.stickerId];
    if (!def || !rollup) continue;
    const rule = def.rule;

    if (rule.trigger === 'slot_done' && event.completed !== true) {
      rollup.ignoredIncomplete += 1;
      continue;
    }

    if (rule.capWindow !== 'none') {
      const windowKey = rule.capWindow === 'week' ? getIsoWeekKey(ref.dateKey) : ref.dateKey;
      const bucketKey = `${ref.stickerId}::${windowKey}`;
      const max = Number.isFinite(rule.maxPerWindow) && rule.maxPerWindow >= 1 ? Math.floor(rule.maxPerWindow) : 1;
      const count = windowCounts.get(bucketKey) ?? 0;
      if (count >= max) {
        rollup.cappedEvents += 1;
        continue;
      }
      windowCounts.set(bucketKey, count + 1);
    }

    /* PR #148 — 1회 인정 값 SSOT: 현재 정본 `rule.stepValue` 가 항상 1순위다.
     * `ref.value` 는 붙일 당시 스냅샷(과거 데이터 호환 폴백)일 뿐 — 규칙을 1→10 으로 바꿔 저장하면
     * `syncBscStickerRollups()` 재계산이 과거 완료 기록까지 즉시 10 으로 다시 합산한다. */
    const value =
      Number.isFinite(rule.stepValue) && rule.stepValue > 0
        ? rule.stepValue
        : typeof ref.value === 'number' && Number.isFinite(ref.value) && ref.value > 0
          ? ref.value
          : 1;
    rollup.totalValue = roundValue(rollup.totalValue + value);
    rollup.countedEvents += 1;
  }

  return out;
}

/* ── 정본 key 레지스트리 — 스티커 이모지의 단일 원천(SSOT) ─────────────── */

/**
 * 스티커 정의 레지스트리 — `stickerId`(정본 key) 로 O(1) 조회하는 Map + key 집합 Set.
 *  · `keys` 는 항상 `byId` 의 키 집합과 같다(불변식).
 *  · 같은 `stickerId` 가 여러 번 들어오면 먼저 들어온 정의가 이긴다(`computeStickerRollups` 와 같은 규칙).
 */
export interface StickerRegistry {
  readonly byId: Map<string, StickerDefinition>;
  readonly keys: Set<string>;
}

/** 스티커 정의 목록 → 정본 key 레지스트리(순수 · 원본 배열을 변형하지 않는다) */
export function buildStickerRegistry(
  defs: readonly StickerDefinition[] | null | undefined,
): StickerRegistry {
  const byId = new Map<string, StickerDefinition>();
  for (const def of defs ?? []) {
    if (!def || typeof def.id !== 'string') continue;
    const id = def.id.trim();
    if (id === '' || byId.has(id)) continue;
    byId.set(id, def);
  }
  return { byId, keys: new Set(byId.keys()) };
}

/**
 * 정본 key(`stickerId`) → 현재 이모지 O(1) 조회.
 *  · 레지스트리에 key 가 있고 이모지가 비어 있지 않으면 그 이모지가 항상 이긴다(단일 원천).
 *  · key 가 없으면 `fallback`(호출자 문맥값 · 예: 저장 중인 새 이모지) → 그것도 없으면 기본 `⭐`.
 */
export function resolveStickerEmoji(
  registry: StickerRegistry | null | undefined,
  stickerId: string,
  fallback: string = '⭐',
): string {
  const fb = typeof fallback === 'string' && fallback.trim() ? fallback.trim() : '⭐';
  if (!registry || typeof stickerId !== 'string') return fb;
  const def = registry.byId.get(stickerId.trim());
  const emoji = def && typeof def.emoji === 'string' ? def.emoji.trim() : '';
  return emoji || fb;
}

/** 특정 스티커 하나의 집계(없으면 0 집계) — 편의 헬퍼 */
export function rollupFor(stickerId: string, rollups: Record<string, StickerRollup>): StickerRollup {
  return (
    rollups[stickerId] ?? {
      stickerId,
      totalValue: 0,
      countedEvents: 0,
      cappedEvents: 0,
      ignoredIncomplete: 0,
    }
  );
}
