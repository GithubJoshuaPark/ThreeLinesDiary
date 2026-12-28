/**
 * 범용 스티커 ↔ PBSC 저장소 경계 — PR #91
 *
 *  `listActiveStickers()` — 활성 컨테이너(`activePeriodKey` 우선, 없으면 `status === 'active'`)의
 *      목표 중 `sticker.enabled === true` 인 `StickerDefinition[]` 을 돌려주는 추상 인터페이스.
 *      타임시트(`EmojiPalette` 를 품은 `LexicalToolbar`)는 PBSC 내부 구조를 모른 채 이 함수만 쓴다.
 *
 *  `syncBscStickerRollups()` — `tld_timesheet_v1` 의 모든 슬롯을 읽어 `StickerEvent[]` 를 만들고
 *      `computeStickerRollups` 결과(`totalValue`)를 해당 PBSC 목표의 `currentValue` 로 안전하게 동기화한다.
 *      · 예외를 던지지 않는다 — 실패해도 로컬 타임시트 저장을 막지 않는다.
 *      · 스티커가 켜진(`enabled`) 목표만 갱신한다. 끈 스티커의 `currentValue` 는 건드리지 않는다.
 *      · `currentValue` 가 이미 같으면 저장하지 않는다(불필요한 쓰기 0).
 *      · Firestore push 결과(`{synced, reason}`)는 로컬 저장을 막지 않도록 삼킨다(비로그인·오프라인 무해).
 */
import {
  getUserRoot,
  listContainers,
  listObjectives,
  pushObjectiveToFirestore,
  putObjective,
} from './bscStore';
import { listTimesheetDays } from './timesheetStore';
import { buildStickerEventsFromSlots, computeStickerRollups, type StickerSlotSource } from './stickerEngine';
import {
  buildStickerId,
  normalizeStickerDefinition,
  type StickerDefinition,
  type StickerRollup,
} from '../types/sticker';
import type { BscObjective } from '../types/bsc';

export interface StickerSyncResult {
  synced: boolean;
  /** `currentValue` 가 바뀌어 저장한 목표 수 */
  updated: number;
  rollups: Record<string, StickerRollup>;
  reason?: string;
}

/** 목표에 저장된 스티커 정의를 그 목표의 실제 소유자 참조에 맞춰 정규화한다. */
function definitionOfObjective(obj: BscObjective): StickerDefinition | null {
  if (!obj || !obj.sticker) return null;
  const id = obj.sticker.id && obj.sticker.id.trim() ? obj.sticker.id.trim() : buildStickerId(obj.periodKey, obj.id);
  return normalizeStickerDefinition({
    ...obj.sticker,
    id,
    ownerRef: { periodKey: obj.periodKey, objectiveId: obj.id },
  });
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
 */
export async function syncBscStickerRollups(): Promise<StickerSyncResult> {
  try {
    const [objectives, days] = await Promise.all([listObjectives(), listTimesheetDays()]);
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
    const events = buildStickerEventsFromSlots(slotSources);

    const defs: StickerDefinition[] = [];
    const objectiveBySticker = new Map<string, BscObjective>();
    for (const obj of objectives) {
      const def = definitionOfObjective(obj);
      if (!def) continue;
      if (objectiveBySticker.has(def.id)) continue;
      defs.push(def);
      objectiveBySticker.set(def.id, obj);
    }

    const rollups = computeStickerRollups(defs, events);
    let updated = 0;
    for (const def of defs) {
      if (!def.enabled) continue;
      const obj = objectiveBySticker.get(def.id);
      if (!obj) continue;
      const total = rollups[def.id]?.totalValue ?? 0;
      if (obj.currentValue === total) continue;
      try {
        const saved = await putObjective({ id: obj.id, periodKey: obj.periodKey, currentValue: total });
        updated += 1;
        await pushObjectiveToFirestore(saved).catch(() => undefined);
      } catch {
        /* 개별 목표 저장 실패는 다음 동기화에서 다시 시도된다 */
      }
    }
    return { synced: true, updated, rollups };
  } catch (err) {
    return {
      synced: false,
      updated: 0,
      rollups: {},
      reason: err instanceof Error ? err.message : 'error',
    };
  }
}
