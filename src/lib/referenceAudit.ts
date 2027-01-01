/**
 * 참조 감사 — P0-3 (목표 삭제 시 고아 스티커 참조 정리)
 *
 *  · 고아 참조(orphan reference): 타임시트 슬롯 `stickerRefs[].stickerId` 가 가리키는 목표(스티커 정의)가
 *    이미 지워져 어디에도 속하지 않게 된 스티커 참조.
 *  · **사용자 기록(본문 텍스트 `plainText`·`lexicalJson`, 과거 회고)은 절대 건드리지 않는다.**
 *    이 모듈이 떼어내는 것은 오직 `slot.stickerRefs` 안의 해당 `stickerId` 엔트리뿐이다.
 *  · 순수 함수(`collectStickerRefLocations` · `stripStickerRefsFromSlot` · `collectOrphanStickerRefs`)와
 *    저장소를 읽고 쓰는 얇은 비동기 래퍼(`findObjectiveStickerRefs` · `countObjectiveStickerRefs` ·
 *    `auditOrphanStickerRefs` · `detachStickerRefs`)로 나뉜다. 예외를 던지지 않는다.
 *  · `detachStickerRefs` 는 바뀐 슬롯만 `saveTimesheetSlot` 으로 저장한다 — 같은 `stickerId` 로 다시 불러도
 *    바뀌는 슬롯이 0이므로 저장 호출 0(멱등). `stickerRefs` 가 비면 키 자체가 사라지고,
 *    남은 내용이 없고 기본값뿐인 슬롯은 `saveTimesheetSlot` 규약대로 정리된다.
 *  · 타임시트는 기기 로컬(IndexedDB `tld_timesheet_v1`) 전용 저장소라 Firestore 동기화 경로가 없다 —
 *    목표 자체의 Firestore 삭제는 기존 `deleteObjectiveFromFirestore`, 파생 값 재계산은 기존
 *    `syncBscStickerRollups`(P0-2 경로)가 맡는다.
 *
 *  ── P1-A — 버킷 연결 고아 참조 (`linkedBucketIds` ↔ 버킷리스트 `BucketItem.id`) ────────
 *  · 방향이 반대다: 목표 삭제 → 스티커 참조(위) · **버킷 삭제 → BSC 목표의 `linkedBucketIds`**.
 *  · `stripBucketLinkFromObjective` (순수) — 목표의 `linkedBucketIds` 에서 그 `bucketId` **하나만** 뗀다.
 *    다른 버킷 id · 순서 · 나머지 필드(제목·목표값·스티커·currentValue 등)는 100% 보존한다.
 *  · `detachBucketLinks(bucketId, { uid? })` — 그 버킷을 참조하는 목표만 `putObjective`(부분 갱신 —
 *    나머지 필드 유지)로 저장하고 Firestore `pushObjectiveToFirestore` 로 동기화한다.
 *    변경된 목표가 없으면 저장 · push 호출 자체가 0건(멱등). 예외를 던지지 않는다.
 *  · `pruneOrphanBucketLinks(validBucketIds, { uid? })` — 레거시 데이터에 남은 고아 링크 중
 *    버킷 목록에 없는 id 를 모두 정리한다. **버킷 목록 조회에 성공했을 때만** 호출해야 한다
 *    (조회 실패를 빈 목록으로 오인해 멀쩡한 링크를 지우지 않도록 — 호출부 BscView 가 보장).
 *  · `auditOrphanBucketLinks(validBucketIds)` — 고아 링크 감사(읽기 전용).
 */
import { listObjectives, pushObjectiveToFirestore, putObjective } from './bscStore';
import { listTimesheetDays, saveTimesheetSlot } from './timesheetStore';
import type { BscObjective } from '../types/bsc';
import type { StickerRef } from '../types/sticker';
import type { TimesheetDay } from '../types/timesheet';

/** 슬롯 하나에서 특정 `stickerId` 가 붙어 있는 위치 */
export interface StickerRefLocation {
  /** 'YYYY-MM-DD' */
  dateKey: string;
  /** 0..23 */
  hour: number;
  /** 그 슬롯에서 이 `stickerId` 를 가리키는 ref 수 */
  count: number;
}

/** 고아 참조 1곳 — 어느 슬롯에 어떤 정체 모를 `stickerId` 가 몇 개 남아 있는지 */
export interface OrphanStickerRefLocation extends StickerRefLocation {
  stickerId: string;
}

export interface ReferenceAuditResult {
  synced: boolean;
  /** 검사 범위를 좁힌 `periodKey` (null = 전체 기간) */
  periodKey: string | null;
  scannedDays: number;
  scannedSlots: number;
  /** 검사한 ref 총수 */
  totalRefs: number;
  /** 유효한 스티커 id 집합에 없는(고아) ref 수 */
  orphanRefs: number;
  /** 고아 ref 를 1개 이상 가진 슬롯 수 */
  orphanSlots: number;
  orphans: OrphanStickerRefLocation[];
  reason?: string;
}

export interface ReferenceAuditOptions {
  /** 주입하면 저장소를 읽지 않고 이 날짜 목록만 검사한다(순수 · 테스트 · 재사용) */
  days?: readonly TimesheetDay[];
}

export interface DetachStickerRefsResult {
  synced: boolean;
  scannedSlots: number;
  /** 제거한 ref 수 */
  detached: number;
  /** 다시 저장한 슬롯 수 */
  updatedSlots: number;
  /** 변경된 날짜 수 */
  touchedDays: number;
  touchedDateKeys: string[];
  /** 정리 후에도 남아 있는 이 `stickerId` 참조 수(0 이면 고아 0) */
  remainingRefs: number;
  reason?: string;
}

/** 슬롯 하나에서 `stickerId` 를 떼어낸 결과(순수) */
export interface SlotRefStripResult {
  stickerRefs: StickerRef[];
  removed: number;
  changed: boolean;
}

function cleanId(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function refsOfSlot(slot: { stickerRefs?: readonly StickerRef[] | null } | null | undefined): readonly StickerRef[] {
  return slot && Array.isArray(slot.stickerRefs) ? slot.stickerRefs : [];
}

function refStickerId(ref: StickerRef | null | undefined): string {
  return ref && typeof ref === 'object' ? cleanId(ref.stickerId) : '';
}

/* ── 순수 함수 ─────────────────────────────────────────── */

/**
 * 슬롯 하나에서 `stickerId` 를 가리키는 `stickerRefs` 엔트리만 떼어낸다(순수).
 *  · 다른 `stickerId` 의 ref 는 순서·내용 그대로 보존한다.
 *  · 본문 텍스트는 이 함수의 입력이 아니다 — 무엇도 바꾸지 않는다.
 *  · 떼어낼 것이 없으면 `changed: false` · 원본 배열을 그대로(복사 없이) 돌려준다.
 */
export function stripStickerRefsFromSlot(
  slot: { stickerRefs?: readonly StickerRef[] | null } | null | undefined,
  stickerId: string,
): SlotRefStripResult {
  const key = cleanId(stickerId);
  const refs = refsOfSlot(slot);
  if (!key || refs.length === 0) return { stickerRefs: refs as StickerRef[], removed: 0, changed: false };
  const kept = refs.filter((ref) => refStickerId(ref) !== key);
  const removed = refs.length - kept.length;
  if (removed === 0) return { stickerRefs: refs as StickerRef[], removed: 0, changed: false };
  return { stickerRefs: kept, removed, changed: true };
}

/** 전체 날짜에서 특정 `stickerId` 가 붙어 있는 슬롯 목록(순수) — `dateKey` 오름 → `hour` 오름 */
export function collectStickerRefLocations(
  days: readonly TimesheetDay[] | null | undefined,
  stickerId: string,
): StickerRefLocation[] {
  const key = cleanId(stickerId);
  if (!key) return [];
  const out: StickerRefLocation[] = [];
  for (const day of days ?? []) {
    if (!day || !Array.isArray(day.slots)) continue;
    for (const slot of day.slots) {
      let count = 0;
      for (const ref of refsOfSlot(slot)) if (refStickerId(ref) === key) count += 1;
      if (count > 0) out.push({ dateKey: day.dateKey, hour: slot.hour, count });
    }
  }
  out.sort((a, b) => (a.dateKey !== b.dateKey ? (a.dateKey < b.dateKey ? -1 : 1) : a.hour - b.hour));
  return out;
}

/**
 * 고아 참조 감사(순수) — `validStickerIds`(현존하는 모든 스티커 정의 id)에 없는 `stickerId` 를 가진 ref 를 모은다.
 *  · `periodKey` 를 주면 `ref.ownerRef.periodKey` 가 그 기간인 ref 만 검사한다(null·undefined = 전체 기간).
 *  · 잘못된 ref(`stickerId` 가 빈 문자열)는 고아로 세지 않는다.
 */
export function collectOrphanStickerRefs(
  days: readonly TimesheetDay[] | null | undefined,
  validStickerIds: Iterable<string>,
  periodKey?: string | null,
): { scannedDays: number; scannedSlots: number; totalRefs: number; orphanRefs: number; orphanSlots: number; orphans: OrphanStickerRefLocation[] } {
  const valid = new Set<string>();
  for (const id of validStickerIds) {
    const clean = cleanId(id);
    if (clean) valid.add(clean);
  }
  const period = typeof periodKey === 'string' && periodKey.trim() ? periodKey.trim() : null;
  let scannedDays = 0;
  let scannedSlots = 0;
  let totalRefs = 0;
  let orphanRefs = 0;
  let orphanSlots = 0;
  const orphans: OrphanStickerRefLocation[] = [];
  for (const day of days ?? []) {
    if (!day || !Array.isArray(day.slots)) continue;
    scannedDays += 1;
    for (const slot of day.slots) {
      scannedSlots += 1;
      const counts = new Map<string, number>();
      for (const ref of refsOfSlot(slot)) {
        const id = refStickerId(ref);
        if (!id) continue;
        if (period) {
          const ownerPeriod = ref.ownerRef && typeof ref.ownerRef.periodKey === 'string' ? ref.ownerRef.periodKey.trim() : '';
          if (ownerPeriod !== period) continue;
        }
        totalRefs += 1;
        if (valid.has(id)) continue;
        orphanRefs += 1;
        counts.set(id, (counts.get(id) ?? 0) + 1);
      }
      if (counts.size === 0) continue;
      orphanSlots += 1;
      for (const [stickerId, count] of counts) {
        orphans.push({ dateKey: day.dateKey, hour: slot.hour, stickerId, count });
      }
    }
  }
  orphans.sort((a, b) => {
    if (a.dateKey !== b.dateKey) return a.dateKey < b.dateKey ? -1 : 1;
    if (a.hour !== b.hour) return a.hour - b.hour;
    return a.stickerId < b.stickerId ? -1 : a.stickerId > b.stickerId ? 1 : 0;
  });
  return { scannedDays, scannedSlots, totalRefs, orphanRefs, orphanSlots, orphans };
}

/* ── 저장소 연동 (예외 없음) ───────────────────────────── */

async function loadDays(options?: ReferenceAuditOptions): Promise<readonly TimesheetDay[]> {
  if (options && Array.isArray(options.days)) return options.days;
  return listTimesheetDays();
}

/** 전체 타임시트에서 특정 `stickerId`(목표 스티커)가 붙어 있는 슬롯 목록 */
export async function findObjectiveStickerRefs(
  stickerId: string,
  days?: readonly TimesheetDay[],
): Promise<StickerRefLocation[]> {
  try {
    const key = cleanId(stickerId);
    if (!key) return [];
    const all = Array.isArray(days) ? days : await listTimesheetDays();
    return collectStickerRefLocations(all, key);
  } catch {
    return [];
  }
}

/** 전체 타임시트에서 특정 `stickerId` 참조 총수(삭제 확인창의 참조 건수 안내용) */
export async function countObjectiveStickerRefs(stickerId: string, days?: readonly TimesheetDay[]): Promise<number> {
  const locations = await findObjectiveStickerRefs(stickerId, days);
  return locations.reduce((sum, loc) => sum + loc.count, 0);
}

/**
 * 고아 참조 감사 — `periodKey`(null = 전체 기간) · `validStickerIds`(현존 스티커 정의 id 들) 기준.
 *  · `validStickerIds` 가 null·undefined 면 검사하지 않고 `{ synced: false, reason: 'invalid_valid_sticker_ids' }`.
 */
export async function auditOrphanStickerRefs(
  periodKey: string | null | undefined,
  validStickerIds: Iterable<string> | null | undefined,
  options: ReferenceAuditOptions = {},
): Promise<ReferenceAuditResult> {
  const period = typeof periodKey === 'string' && periodKey.trim() ? periodKey.trim() : null;
  const empty = { synced: false, periodKey: period, scannedDays: 0, scannedSlots: 0, totalRefs: 0, orphanRefs: 0, orphanSlots: 0, orphans: [] as OrphanStickerRefLocation[] };
  if (!validStickerIds) return { ...empty, reason: 'invalid_valid_sticker_ids' };
  try {
    const days = await loadDays(options);
    const audited = collectOrphanStickerRefs(days, validStickerIds, period);
    return { synced: true, periodKey: period, ...audited };
  } catch (err) {
    return { ...empty, reason: err instanceof Error ? err.message : 'error' };
  }
}

/**
 * 목표 스티커 참조 분리 — `stickerId` 를 가리키는 `slot.stickerRefs` 엔트리만 안전하게 떼어낸다.
 *  · 본문 텍스트(`plainText`·`lexicalJson`)·다른 스티커 참조·다른 슬롯은 그대로 둔다.
 *  · 바뀐 슬롯만 `saveTimesheetSlot` 으로 저장하고, 슬롯이 비면 그 슬롯만 정리된다.
 *  · 멱등: 이미 정리됐으면 바뀌는 슬롯이 없어 저장 호출 자체가 0건(`detached: 0 · updatedSlots: 0 · touchedDays: 0`).
 */
export async function detachStickerRefs(
  stickerId: string,
  options: { days?: readonly TimesheetDay[] } = {},
): Promise<DetachStickerRefsResult> {
  const key = cleanId(stickerId);
  const empty = { synced: false, scannedSlots: 0, detached: 0, updatedSlots: 0, touchedDays: 0, touchedDateKeys: [] as string[], remainingRefs: 0 };
  if (!key) return { ...empty, reason: 'invalid_sticker_id' };
  try {
    const injected = Array.isArray(options.days);
    const days = injected ? (options.days as readonly TimesheetDay[]) : await listTimesheetDays();
    let scannedSlots = 0;
    let detached = 0;
    let updatedSlots = 0;
    let inputRefs = 0;
    const touchedDateKeys = new Set<string>();
    for (const day of days) {
      if (!day || !Array.isArray(day.slots)) continue;
      for (const slot of day.slots) {
        scannedSlots += 1;
        const strip = stripStickerRefsFromSlot(slot, key);
        if (!strip.changed) continue;
        inputRefs += strip.removed;
        try {
          await saveTimesheetSlot(day.dateKey, slot.hour, { stickerRefs: strip.stickerRefs });
          detached += strip.removed;
          updatedSlots += 1;
          touchedDateKeys.add(day.dateKey);
        } catch {
          /* 개별 슬롯 저장 실패는 다음 실행에서 다시 시도된다 */
        }
      }
    }
    let remainingRefs: number;
    if (injected) {
      remainingRefs = Math.max(0, inputRefs - detached);
    } else {
      const after = await listTimesheetDays();
      remainingRefs = collectStickerRefLocations(after, key).reduce((sum, loc) => sum + loc.count, 0);
    }
    return {
      synced: true,
      scannedSlots,
      detached,
      updatedSlots,
      touchedDays: touchedDateKeys.size,
      touchedDateKeys: Array.from(touchedDateKeys).sort(),
      remainingRefs,
    };
  } catch (err) {
    return { ...empty, reason: err instanceof Error ? err.message : 'error' };
  }
}

/* ══ P1-A — 버킷 연결 고아 참조 (`BscObjective.linkedBucketIds` ↔ 버킷 `BucketItem.id`) ══ */

/** 목표 하나에서 `bucketId` 링크를 떼어낸 결과(순수) */
export interface ObjectiveLinkStripResult {
  linkedBucketIds: string[];
  removed: number;
  changed: boolean;
}

/** 목표 하나가 특정 `bucketId` 를 가리키는 위치 */
export interface BucketLinkLocation {
  periodKey: string;
  objectiveId: string;
  count: number;
}

/** 고아 버킷 링크 1곳 — 어느 목표가 없는 버킷 id 를 몇 개(보통 1) 들고 있는지 */
export interface OrphanBucketLinkLocation extends BucketLinkLocation {
  bucketId: string;
}

export interface BucketLinkAuditResult {
  synced: boolean;
  scannedObjectives: number;
  /** 검사한 링크(`linkedBucketIds` 문자열) 총수 */
  totalLinks: number;
  orphanLinks: number;
  orphanObjectives: number;
  orphans: OrphanBucketLinkLocation[];
  reason?: string;
}

export interface BucketLinkCleanupOptions {
  /** 주입하면 저장소를 읽지 않고 이 목표 목록만 다룬다(순수 · 테스트 · 재사용) */
  objectives?: readonly BscObjective[];
  /** Firestore 동기화 uid (없으면 로그인 사용자 자동) */
  uid?: string;
  /** false 면 로컬 저장만 (기본 true = 로컬 저장 후 Firestore push) */
  push?: boolean;
}

export interface DetachBucketLinksResult {
  synced: boolean;
  scannedObjectives: number;
  /** 제거한 링크 수 */
  detached: number;
  /** 다시 저장한 목표 수 */
  updatedObjectives: number;
  updatedObjectiveIds: string[];
  /** Firestore push 성공 수 */
  pushed: number;
  /** Firestore push 가 동기화되지 않은 수(비로그인 · 오프라인 등) */
  pushUnsynced: number;
  /** 정리 후에도 남아 있는 이 링크 수(0 이면 고아 0) */
  remainingRefs: number;
  reason?: string;
}

function linkedIdsOfObjective(
  obj: { linkedBucketIds?: readonly string[] | null } | null | undefined,
): readonly string[] {
  return obj && Array.isArray(obj.linkedBucketIds) ? obj.linkedBucketIds : [];
}

function cleanLinkId(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

/**
 * 목표의 `linkedBucketIds` 에서 `bucketId` 하나만 뗀다(순수).
 *  · 다른 버킷 id · 순서 · 내용은 100% 보존한다(비교는 trim 기준).
 *  · 떼어낼 것이 없으면 `changed: false` · 원본 배열을 그대로(복사 없이) 돌려준다.
 *  · 목표의 다른 필드는 이 함수의 입력이 아니다 — 무엇도 바꾸지 않는다.
 */
export function stripBucketLinkFromObjective(
  objective: { linkedBucketIds?: readonly string[] | null } | null | undefined,
  bucketId: string,
): ObjectiveLinkStripResult {
  const key = cleanLinkId(bucketId);
  const ids = linkedIdsOfObjective(objective);
  if (!key || ids.length === 0) return { linkedBucketIds: ids as string[], removed: 0, changed: false };
  const kept = ids.filter((id) => cleanLinkId(id) !== key);
  const removed = ids.length - kept.length;
  if (removed === 0) return { linkedBucketIds: ids as string[], removed: 0, changed: false };
  return { linkedBucketIds: kept, removed, changed: true };
}

/** 전체 목표에서 특정 `bucketId` 를 가리키는 목표 목록(순수) — periodKey 오름 → objectiveId 오름 */
export function collectBucketLinkLocations(
  objectives: readonly BscObjective[] | null | undefined,
  bucketId: string,
): BucketLinkLocation[] {
  const key = cleanLinkId(bucketId);
  if (!key) return [];
  const out: BucketLinkLocation[] = [];
  for (const obj of objectives ?? []) {
    if (!obj || typeof obj.id !== 'string') continue;
    let count = 0;
    for (const id of linkedIdsOfObjective(obj)) if (cleanLinkId(id) === key) count += 1;
    if (count > 0) out.push({ periodKey: obj.periodKey, objectiveId: obj.id, count });
  }
  out.sort((a, b) =>
    a.periodKey !== b.periodKey ? (a.periodKey < b.periodKey ? -1 : 1) : a.objectiveId < b.objectiveId ? -1 : a.objectiveId > b.objectiveId ? 1 : 0,
  );
  return out;
}

/**
 * 고아 버킷 링크 감사(순수) — `validBucketIds`(현존하는 버킷 항목 id 들)에 없는 링크를 모은다.
 *  · 빈 문자열·문자열이 아닌 항목은 링크로 세지 않는다.
 *  · 정렬: periodKey 오름 → objectiveId 오름 → bucketId 오름.
 */
export function collectOrphanBucketLinks(
  objectives: readonly BscObjective[] | null | undefined,
  validBucketIds: Iterable<string>,
): Omit<BucketLinkAuditResult, 'synced' | 'reason'> {
  const valid = new Set<string>();
  for (const id of validBucketIds) {
    const clean = cleanLinkId(id);
    if (clean) valid.add(clean);
  }
  let scannedObjectives = 0;
  let totalLinks = 0;
  let orphanLinks = 0;
  let orphanObjectives = 0;
  const orphans: OrphanBucketLinkLocation[] = [];
  for (const obj of objectives ?? []) {
    if (!obj || typeof obj.id !== 'string') continue;
    scannedObjectives += 1;
    const counts = new Map<string, number>();
    for (const raw of linkedIdsOfObjective(obj)) {
      const id = cleanLinkId(raw);
      if (!id) continue;
      totalLinks += 1;
      if (valid.has(id)) continue;
      orphanLinks += 1;
      counts.set(id, (counts.get(id) ?? 0) + 1);
    }
    if (counts.size === 0) continue;
    orphanObjectives += 1;
    for (const [bucketId, count] of counts) {
      orphans.push({ periodKey: obj.periodKey, objectiveId: obj.id, bucketId, count });
    }
  }
  orphans.sort((a, b) => {
    if (a.periodKey !== b.periodKey) return a.periodKey < b.periodKey ? -1 : 1;
    if (a.objectiveId !== b.objectiveId) return a.objectiveId < b.objectiveId ? -1 : 1;
    return a.bucketId < b.bucketId ? -1 : a.bucketId > b.bucketId ? 1 : 0;
  });
  return { scannedObjectives, totalLinks, orphanLinks, orphanObjectives, orphans };
}

/* ── 저장소 연동 (예외 없음) ───────────────────────────── */

/**
 * 목표들의 `linkedBucketIds` 를 목표별로 골라 정리하는 공용 내부 함수.
 *  · 바뀐 목표만 `putObjective`(부분 갱신 — id·periodKey·linkedBucketIds 만 넘기고 나머지 필드는 기존 값 유지)
 *    로 저장하고, 이어서 `pushObjectiveToFirestore` 로 Firestore 동기화한다.
 *  · 변경이 없는 목표는 저장도 push 도 하지 않는다(멱등).
 *  · 개별 목표 실패(컨테이너 없음 등)는 삼키고 다음 목표로 진행한다.
 */
async function cleanObjectiveBucketLinks(
  pick: (obj: BscObjective) => ObjectiveLinkStripResult,
  options: BucketLinkCleanupOptions = {},
): Promise<DetachBucketLinksResult> {
  const injected = Array.isArray(options.objectives);
  const push = options.push !== false;
  try {
    const objectives = injected ? (options.objectives as readonly BscObjective[]) : await listObjectives();
    let scannedObjectives = 0;
    let detached = 0;
    let updatedObjectives = 0;
    let pushed = 0;
    let pushUnsynced = 0;
    let inputLinks = 0;
    const updatedObjectiveIds: string[] = [];
    for (const obj of objectives) {
      if (!obj || typeof obj.id !== 'string') continue;
      scannedObjectives += 1;
      const strip = pick(obj);
      if (!strip.changed) continue;
      inputLinks += strip.removed;
      try {
        const saved = await putObjective({
          id: obj.id,
          periodKey: obj.periodKey,
          linkedBucketIds: strip.linkedBucketIds,
        });
        detached += strip.removed;
        updatedObjectives += 1;
        updatedObjectiveIds.push(obj.id);
        if (push) {
          const res = await pushObjectiveToFirestore(saved, options.uid).catch(() => ({ synced: false }));
          if (res && res.synced) pushed += 1;
          else pushUnsynced += 1;
        }
      } catch {
        /* 개별 목표 저장 실패는 다음 실행에서 다시 시도된다 */
      }
    }
    let remainingRefs: number;
    if (injected) {
      remainingRefs = Math.max(0, inputLinks - detached);
    } else {
      const after = await listObjectives();
      remainingRefs = updatedObjectiveIds.reduce((sum, id) => {
        const found = after.find((o) => o.id === id);
        return sum + (found ? pick(found).removed : 0);
      }, 0);
    }
    return {
      synced: true,
      scannedObjectives,
      detached,
      updatedObjectives,
      updatedObjectiveIds: updatedObjectiveIds.slice().sort(),
      pushed,
      pushUnsynced,
      remainingRefs,
    };
  } catch (err) {
    return {
      synced: false,
      scannedObjectives: 0,
      detached: 0,
      updatedObjectives: 0,
      updatedObjectiveIds: [],
      pushed: 0,
      pushUnsynced: 0,
      remainingRefs: 0,
      reason: err instanceof Error ? err.message : 'error',
    };
  }
}

/** 전체 BSC 목표에서 특정 `bucketId` 를 연결한 목표 목록 */
export async function findObjectivesLinkingBucket(
  bucketId: string,
  objectives?: readonly BscObjective[],
): Promise<BucketLinkLocation[]> {
  try {
    const key = cleanLinkId(bucketId);
    if (!key) return [];
    const all = Array.isArray(objectives) ? objectives : await listObjectives();
    return collectBucketLinkLocations(all, key);
  } catch {
    return [];
  }
}

/**
 * 고아 버킷 링크 감사(읽기 전용) — `validBucketIds` 가 null·undefined 면 검사하지 않고 실패를 돌려준다.
 */
export async function auditOrphanBucketLinks(
  validBucketIds: Iterable<string> | null | undefined,
  options: { objectives?: readonly BscObjective[] } = {},
): Promise<BucketLinkAuditResult> {
  const empty = {
    synced: false,
    scannedObjectives: 0,
    totalLinks: 0,
    orphanLinks: 0,
    orphanObjectives: 0,
    orphans: [] as OrphanBucketLinkLocation[],
  };
  if (!validBucketIds) return { ...empty, reason: 'invalid_valid_bucket_ids' };
  try {
    const objectives = Array.isArray(options.objectives) ? options.objectives : await listObjectives();
    const audited = collectOrphanBucketLinks(objectives, validBucketIds);
    return { synced: true, ...audited };
  } catch (err) {
    return { ...empty, reason: err instanceof Error ? err.message : 'error' };
  }
}

/**
 * 버킷 삭제 시 고아 연결 정리 — `bucketId` 를 가리키는 `linkedBucketIds` 항목 하나만 뗀다.
 *  · 다른 버킷 id · 목표 본문/제목/목표값/스티커/currentValue 는 그대로 둔다(부분 갱신).
 *  · 바뀐 목표만 저장 + Firestore 동기화. 멱등: 이미 정리됐으면 저장 0 · push 0.
 */
export async function detachBucketLinks(
  bucketId: string,
  options: BucketLinkCleanupOptions = {},
): Promise<DetachBucketLinksResult> {
  const key = cleanLinkId(bucketId);
  if (!key) {
    return {
      synced: false,
      scannedObjectives: 0,
      detached: 0,
      updatedObjectives: 0,
      updatedObjectiveIds: [],
      pushed: 0,
      pushUnsynced: 0,
      remainingRefs: 0,
      reason: 'invalid_bucket_id',
    };
  }
  return cleanObjectiveBucketLinks((obj) => stripBucketLinkFromObjective(obj, key), options);
}

/**
 * 레거시 고아 링크 일괄 정리 — `validBucketIds` 에 없는 `linkedBucketIds` 를 모두 뺀다.
 *  · **버킷 목록 조회에 성공했을 때만** 호출할 것(조회 실패를 빈 목록으로 오인하지 않도록).
 *  · 멱등: 고아가 없으면 저장 0 · push 0.
 */
export async function pruneOrphanBucketLinks(
  validBucketIds: Iterable<string>,
  options: BucketLinkCleanupOptions = {},
): Promise<DetachBucketLinksResult> {
  const valid = new Set<string>();
  for (const id of validBucketIds) {
    const clean = cleanLinkId(id);
    if (clean) valid.add(clean);
  }
  return cleanObjectiveBucketLinks(
    (obj) => {
      const ids = linkedIdsOfObjective(obj);
      const kept = ids.filter((id) => {
        const clean = cleanLinkId(id);
        return !clean || valid.has(clean);
      });
      const removed = ids.length - kept.length;
      if (removed === 0) return { linkedBucketIds: ids as string[], removed: 0, changed: false };
      return { linkedBucketIds: kept, removed, changed: true };
    },
    options,
  );
}
