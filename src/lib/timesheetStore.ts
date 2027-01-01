/**
 * 타임시트 저장소 — PR #70
 *
 * 프랭클린 다이어리 타임시트 1단계(순수 기반 계층 · 아직 어떤 뷰도 import 하지 않는다).
 *
 *  · 전용 IndexedDB **`tld_timesheet_v1`** (버전 1) — 기존 `tld_image_cache_v1`·`tld_draft_db` 등과 완전 분리.
 *  · Object stores
 *      - `days` (keyPath: `dateKey`)          — `TimesheetDay`
 *      - `tokenIndex` (keyPath: `token`)      — `{ token, refs: [{ dateKey, hour }] }` 역색인
 *  · 저장 시 `tokenizeNouns(plainText)` 로 명사 토큰을 자동 계산하고, 이전 슬롯 토큰과 diff 해
 *    `days` + `tokenIndex` 를 **한 IndexedDB 트랜잭션에서 원자적으로** 갱신한다.
 *  · IndexedDB 미지원·차단(사파리 프라이빗·임베드 등) 환경은 인메모리 + `localStorage`
 *    키 `tld_timesheet_fallback_v1` 자동 미러로 안전 폴백한다.
 *  · 지연 초기화 — 모듈을 import 하는 것만으로 DB 를 열지 않는다(첫 API 호출에서 연다).
 */
import {
  TIMESHEET_HOUR_MAX,
  TIMESHEET_HOUR_MIN,
  TIMESHEET_PRIORITY_RANK_MAX,
  TIMESHEET_PRIORITY_RANK_MIN,
  TIMESHEET_STATUS_DEFAULT,
  TIMESHEET_TOKEN_RULE_VERSION,
  needsTimesheetTokenReindex,
  type TimesheetDay,
  type TimesheetPriority,
  type TimesheetSearchHit,
  type TimesheetSearchQuery,
  type TimesheetSlot,
  type TimesheetSlotPatch,
  type TimesheetStatus,
  type TimesheetTokenCount,
  type TimesheetTokenIndexRecord,
  type TimesheetTokenRef,
} from '../types/timesheet';
import { normalizeRuleVersion } from '../types/ruleVersion';
import { tokenizeNouns } from './nounTokenizer';
import { normalizeStickerRefs, type StickerRef } from '../types/sticker';

export const TIMESHEET_DB_NAME = 'tld_timesheet_v1';
export const TIMESHEET_DB_VERSION = 1;
export const TIMESHEET_DAYS_STORE = 'days';
export const TIMESHEET_TOKEN_STORE = 'tokenIndex';
export const TIMESHEET_FALLBACK_KEY = 'tld_timesheet_fallback_v1';

const DATE_KEY_RE = /^\d{4}-\d{2}-\d{2}$/;
const IDB_OPEN_TIMEOUT_MS = 2000;

interface TokenDeltaItem {
  token: string;
  ref: TimesheetTokenRef;
}

/** 슬롯 저장 시 역색인에 반영할 증분 — 이전 토큰과 새 토큰의 차이 */
interface TokenDelta {
  removed: TokenDeltaItem[];
  added: TokenDeltaItem[];
}

interface TimesheetBackend {
  readonly kind: 'indexeddb' | 'fallback';
  getDay(dateKey: string): Promise<TimesheetDay | null>;
  getAllDays(): Promise<TimesheetDay[]>;
  /** day 저장 + 토큰 역색인 증분(delta) 반영 (IndexedDB 는 단일 트랜잭션) */
  putDay(day: TimesheetDay, delta: TokenDelta): Promise<void>;
  /** 슬롯이 모두 비어 day 자체를 지울 때 — 토큰 역색인에서도 delta.removed 참조를 지운다 */
  deleteDay(dateKey: string, delta: TokenDelta): Promise<void>;
  /** P1-C — 재색인: 바뀐 day 들을 저장하고 `tokenIndex` 역색인을 통째로 다시 만든다(IndexedDB 단일 트랜잭션) */
  reindexDays(days: TimesheetDay[]): Promise<void>;
  getAllTokenRecords(): Promise<TimesheetTokenIndexRecord[]>;
}

/* ── 검증 ─────────────────────────────────────────────── */

function assertDateKey(dateKey: string): void {
  if (typeof dateKey !== 'string' || !DATE_KEY_RE.test(dateKey)) {
    throw new RangeError(`유효하지 않은 dateKey 입니다(YYYY-MM-DD): ${String(dateKey)}`);
  }
  const d = new Date(`${dateKey}T00:00:00.000Z`);
  if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== dateKey) {
    throw new RangeError(`존재하지 않는 날짜입니다: ${dateKey}`);
  }
}

function assertHour(hour: number): void {
  if (!Number.isInteger(hour) || hour < TIMESHEET_HOUR_MIN || hour > TIMESHEET_HOUR_MAX) {
    throw new RangeError(`시간대(hour)는 0..23 정수여야 합니다: ${String(hour)}`);
  }
}

function assertPriority(value: TimesheetPriority): TimesheetPriority {
  if (value === null || value === 'A' || value === 'B' || value === 'C') return value;
  throw new TypeError(`유효하지 않은 우선순위입니다: ${String(value)}`);
}

function assertStatus(value: TimesheetStatus): TimesheetStatus {
  if (
    value === 'planned' ||
    value === 'forwarded' ||
    value === 'in_progress' ||
    value === 'done' ||
    value === 'canceled'
  ) {
    return value;
  }
  throw new TypeError(`유효하지 않은 상태입니다: ${String(value)}`);
}

function assertPriorityRank(value: number): number {
  if (
    typeof value !== 'number' ||
    !Number.isFinite(value) ||
    !Number.isInteger(value) ||
    value < TIMESHEET_PRIORITY_RANK_MIN ||
    value > TIMESHEET_PRIORITY_RANK_MAX
  ) {
    throw new RangeError(`priorityRank 는 1..99 정수여야 합니다: ${String(value)}`);
  }
  return value;
}

/* ── 슬롯·일자 정규화 · 복제 ───────────────────────────── */

const EMPTY_ISO = new Date(0).toISOString();

function createEmptySlot(hour: number): TimesheetSlot {
  return {
    hour,
    plainText: '',
    lexicalJson: '',
    priority: null,
    status: TIMESHEET_STATUS_DEFAULT,
    tokens: [],
    updatedAt: EMPTY_ISO,
  };
}

function cloneSlot(slot: TimesheetSlot): TimesheetSlot {
  const copy: TimesheetSlot = {
    hour: slot.hour,
    plainText: slot.plainText,
    lexicalJson: slot.lexicalJson,
    priority: slot.priority,
    status: slot.status,
    tokens: slot.tokens.slice(),
    updatedAt: slot.updatedAt,
  };
  if (slot.priorityRank !== undefined) copy.priorityRank = slot.priorityRank;
  if (slot.stickerRefs && slot.stickerRefs.length > 0) {
    copy.stickerRefs = slot.stickerRefs.map((ref) => ({
      ...ref,
      ownerRef: { ...ref.ownerRef },
    }));
  }
  return copy;
}

function cloneDay(day: TimesheetDay): TimesheetDay {
  const copy: TimesheetDay = {
    dateKey: day.dateKey,
    slots: day.slots.map(cloneSlot),
    dayTokens: day.dayTokens.slice(),
    updatedAt: day.updatedAt,
  };
  if (typeof day.ruleVersion === 'number' && Number.isFinite(day.ruleVersion)) {
    copy.ruleVersion = day.ruleVersion;
  }
  return copy;
}

/** hour 오름차순으로 훑어 일자 전체 고유 명사 토큰(등장 순)을 모은다 */
function collectDayTokens(slots: readonly TimesheetSlot[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  const ordered = slots.slice().sort((a, b) => a.hour - b.hour);
  for (const slot of ordered) {
    for (const token of slot.tokens) {
      if (seen.has(token)) continue;
      seen.add(token);
      out.push(token);
    }
  }
  return out;
}

function normalizeSlotRecord(raw: unknown): TimesheetSlot | null {
  if (!raw || typeof raw !== 'object') return null;
  const rec = raw as Partial<TimesheetSlot>;
  const hour = rec.hour;
  if (typeof hour !== 'number' || !Number.isInteger(hour) || hour < TIMESHEET_HOUR_MIN || hour > TIMESHEET_HOUR_MAX) {
    return null;
  }
  const plainText = typeof rec.plainText === 'string' ? rec.plainText : '';
  const rawTokens = Array.isArray(rec.tokens) ? rec.tokens.filter((t): t is string => typeof t === 'string' && t.length > 0) : null;
  const tokens = rawTokens ? Array.from(new Set(rawTokens)) : tokenizeNouns(plainText);
  const priority = rec.priority === 'A' || rec.priority === 'B' || rec.priority === 'C' ? rec.priority : null;
  const status = assertStatusSafe(rec.status);
  const slot: TimesheetSlot = {
    hour,
    plainText,
    lexicalJson: typeof rec.lexicalJson === 'string' ? rec.lexicalJson : '',
    priority,
    status,
    tokens,
    updatedAt: typeof rec.updatedAt === 'string' ? rec.updatedAt : EMPTY_ISO,
  };
  if (
    typeof rec.priorityRank === 'number' &&
    Number.isInteger(rec.priorityRank) &&
    rec.priorityRank >= TIMESHEET_PRIORITY_RANK_MIN &&
    rec.priorityRank <= TIMESHEET_PRIORITY_RANK_MAX
  ) {
    slot.priorityRank = rec.priorityRank;
  }
  /* PR #91 — 선택 필드: 붙인 스티커 참조(없으면 키 자체를 넣지 않는다) */
  const stickerRefs = normalizeStickerRefs(rec.stickerRefs);
  if (stickerRefs.length > 0) slot.stickerRefs = stickerRefs;
  return slot;
}

function assertStatusSafe(value: unknown): TimesheetStatus {
  if (
    value === 'planned' ||
    value === 'forwarded' ||
    value === 'in_progress' ||
    value === 'done' ||
    value === 'canceled'
  ) {
    return value;
  }
  return TIMESHEET_STATUS_DEFAULT;
}

function normalizeDayRecord(raw: unknown): TimesheetDay | null {
  if (!raw || typeof raw !== 'object') return null;
  const rec = raw as Partial<TimesheetDay>;
  if (typeof rec.dateKey !== 'string' || !DATE_KEY_RE.test(rec.dateKey)) return null;
  const rawSlots = Array.isArray(rec.slots) ? rec.slots : [];
  const slots: TimesheetSlot[] = [];
  const seenHours = new Set<number>();
  for (const rawSlot of rawSlots) {
    const slot = normalizeSlotRecord(rawSlot);
    if (!slot || seenHours.has(slot.hour)) continue;
    seenHours.add(slot.hour);
    slots.push(slot);
  }
  slots.sort((a, b) => a.hour - b.hour);
  const day: TimesheetDay = {
    dateKey: rec.dateKey,
    slots,
    dayTokens: collectDayTokens(slots),
    updatedAt: typeof rec.updatedAt === 'string' ? rec.updatedAt : EMPTY_ISO,
  };
  const ruleVersion = normalizeRuleVersion(rec.ruleVersion);
  if (ruleVersion !== null) day.ruleVersion = ruleVersion;
  return day;
}

function buildTokenRecords(days: Iterable<TimesheetDay>): TimesheetTokenIndexRecord[] {
  const map = new Map<string, TimesheetTokenIndexRecord>();
  for (const day of days) {
    for (const slot of day.slots) {
      for (const token of slot.tokens) {
        let rec = map.get(token);
        if (!rec) {
          rec = { token, refs: [] };
          map.set(token, rec);
        }
        rec.refs.push({ dateKey: day.dateKey, hour: slot.hour });
      }
    }
  }
  return Array.from(map.values());
}

/* ── IndexedDB 백엔드 ─────────────────────────────────── */

function requestToPromise<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('IndexedDB 요청 실패'));
  });
}

function transactionDone(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('IndexedDB 트랜잭션 실패'));
    tx.onabort = () => reject(tx.error ?? new Error('IndexedDB 트랜잭션 중단'));
  });
}

/** 지연 초기화 — 첫 API 호출 때만 연다. 차단·실패·타임아웃이면 reject → 폴백 */
function openTimesheetDb(timeoutMs = IDB_OPEN_TIMEOUT_MS): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined' || !indexedDB) {
      reject(new Error('IndexedDB 미지원 환경'));
      return;
    }
    let settled = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const finish = (err: Error | null, db?: IDBDatabase) => {
      if (settled) return;
      settled = true;
      if (timer !== null) clearTimeout(timer);
      if (err) reject(err);
      else resolve(db as IDBDatabase);
    };
    timer = setTimeout(() => finish(new Error('IndexedDB 열기 타임아웃')), timeoutMs);
    let req: IDBOpenDBRequest;
    try {
      req = indexedDB.open(TIMESHEET_DB_NAME, TIMESHEET_DB_VERSION);
    } catch (e) {
      finish(e instanceof Error ? e : new Error(String(e)));
      return;
    }
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(TIMESHEET_DAYS_STORE)) {
        db.createObjectStore(TIMESHEET_DAYS_STORE, { keyPath: 'dateKey' });
      }
      if (!db.objectStoreNames.contains(TIMESHEET_TOKEN_STORE)) {
        db.createObjectStore(TIMESHEET_TOKEN_STORE, { keyPath: 'token' });
      }
    };
    req.onsuccess = () => {
      const db = req.result;
      db.onversionchange = () => db.close();
      finish(null, db);
    };
    req.onerror = () => finish(req.error ?? new Error('IndexedDB 열기 실패'));
    // onblocked: 다른 탭의 연결이 닫히길 기다리되, 타임아웃되면 폴백으로 내려간다.
  });
}

async function addTokenRef(store: IDBObjectStore, token: string, ref: TimesheetTokenRef): Promise<void> {
  const existing = (await requestToPromise(store.get(token))) as TimesheetTokenIndexRecord | undefined;
  const rec: TimesheetTokenIndexRecord =
    existing && Array.isArray(existing.refs) ? existing : { token, refs: [] };
  const has = rec.refs.some((r) => r.dateKey === ref.dateKey && r.hour === ref.hour);
  if (has) return;
  rec.refs.push({ dateKey: ref.dateKey, hour: ref.hour });
  store.put(rec);
}

async function removeTokenRef(store: IDBObjectStore, token: string, ref: TimesheetTokenRef): Promise<void> {
  const existing = (await requestToPromise(store.get(token))) as TimesheetTokenIndexRecord | undefined;
  if (!existing || !Array.isArray(existing.refs)) return;
  const nextRefs = existing.refs.filter((r) => !(r.dateKey === ref.dateKey && r.hour === ref.hour));
  if (nextRefs.length === existing.refs.length) return;
  if (nextRefs.length === 0) store.delete(token);
  else store.put({ token, refs: nextRefs });
}

function createIdbBackend(db: IDBDatabase): TimesheetBackend {
  const getDay = async (dateKey: string): Promise<TimesheetDay | null> => {
    const tx = db.transaction(TIMESHEET_DAYS_STORE, 'readonly');
    const rec = await requestToPromise(tx.objectStore(TIMESHEET_DAYS_STORE).get(dateKey));
    return normalizeDayRecord(rec);
  };

  const getAllDays = async (): Promise<TimesheetDay[]> => {
    const tx = db.transaction(TIMESHEET_DAYS_STORE, 'readonly');
    const recs = await requestToPromise(tx.objectStore(TIMESHEET_DAYS_STORE).getAll());
    const out: TimesheetDay[] = [];
    for (const rec of Array.isArray(recs) ? recs : []) {
      const day = normalizeDayRecord(rec);
      if (day) out.push(day);
    }
    return out;
  };

  const getAllTokenRecords = async (): Promise<TimesheetTokenIndexRecord[]> => {
    const tx = db.transaction(TIMESHEET_TOKEN_STORE, 'readonly');
    const recs = await requestToPromise(tx.objectStore(TIMESHEET_TOKEN_STORE).getAll());
    const out: TimesheetTokenIndexRecord[] = [];
    for (const rec of Array.isArray(recs) ? recs : []) {
      if (!rec || typeof rec !== 'object') continue;
      const r = rec as Partial<TimesheetTokenIndexRecord>;
      if (typeof r.token !== 'string' || !Array.isArray(r.refs)) continue;
      out.push({ token: r.token, refs: r.refs.map((x) => ({ dateKey: x.dateKey, hour: x.hour })) });
    }
    return out;
  };

  const putDay = async (day: TimesheetDay, delta: TokenDelta): Promise<void> => {
    const tx = db.transaction([TIMESHEET_DAYS_STORE, TIMESHEET_TOKEN_STORE], 'readwrite');
    const done = transactionDone(tx);
    tx.objectStore(TIMESHEET_DAYS_STORE).put(day);
    const tokenStore = tx.objectStore(TIMESHEET_TOKEN_STORE);
    for (const item of delta.removed) await removeTokenRef(tokenStore, item.token, item.ref);
    for (const item of delta.added) await addTokenRef(tokenStore, item.token, item.ref);
    await done;
  };

  const deleteDay = async (dateKey: string, delta: TokenDelta): Promise<void> => {
    const tx = db.transaction([TIMESHEET_DAYS_STORE, TIMESHEET_TOKEN_STORE], 'readwrite');
    const done = transactionDone(tx);
    tx.objectStore(TIMESHEET_DAYS_STORE).delete(dateKey);
    const tokenStore = tx.objectStore(TIMESHEET_TOKEN_STORE);
    for (const item of delta.removed) await removeTokenRef(tokenStore, item.token, item.ref);
    await done;
  };

  const reindexDays = async (nextDays: TimesheetDay[]): Promise<void> => {
    const tx = db.transaction([TIMESHEET_DAYS_STORE, TIMESHEET_TOKEN_STORE], 'readwrite');
    const done = transactionDone(tx);
    const dayStore = tx.objectStore(TIMESHEET_DAYS_STORE);
    const tokenStore = tx.objectStore(TIMESHEET_TOKEN_STORE);
    for (const day of nextDays) dayStore.put(day);
    tokenStore.clear();
    for (const rec of buildTokenRecords(nextDays)) tokenStore.put(rec);
    await done;
  };

  return { kind: 'indexeddb', getDay, getAllDays, putDay, deleteDay, reindexDays, getAllTokenRecords };
}

/* ── 폴백 백엔드 (인메모리 + localStorage 자동 미러) ─────── */

function readFallbackStorage(): TimesheetDay[] {
  const out: TimesheetDay[] = [];
  try {
    if (typeof localStorage === 'undefined' || !localStorage) return out;
    const raw = localStorage.getItem(TIMESHEET_FALLBACK_KEY);
    if (!raw) return out;
    const parsed = JSON.parse(raw) as unknown;
    let list: unknown[] = [];
    if (Array.isArray(parsed)) list = parsed;
    else if (parsed && typeof parsed === 'object' && Array.isArray((parsed as { days?: unknown }).days)) {
      list = (parsed as { days: unknown[] }).days;
    }
    for (const entry of list) {
      const day = normalizeDayRecord(entry);
      if (day && day.slots.length > 0) out.push(day);
    }
  } catch {
    // 손상된 폴백 데이터는 무시한다.
  }
  return out;
}

function writeFallbackStorage(days: TimesheetDay[]): void {
  try {
    if (typeof localStorage === 'undefined' || !localStorage) return;
    localStorage.setItem(TIMESHEET_FALLBACK_KEY, JSON.stringify({ version: 1, days }));
  } catch {
    // 저장 공간 부족·프라이빗 차단 — 인메모리 상태는 그대로 유지한다.
  }
}

function createFallbackBackend(): TimesheetBackend {
  let loaded = false;
  const days = new Map<string, TimesheetDay>();

  const ensureLoaded = () => {
    if (loaded) return;
    loaded = true;
    for (const day of readFallbackStorage()) days.set(day.dateKey, cloneDay(day));
  };
  const persist = () => {
    writeFallbackStorage(Array.from(days.values()).map(cloneDay));
  };

  return {
    kind: 'fallback',
    async getDay(dateKey) {
      ensureLoaded();
      const day = days.get(dateKey);
      return day ? cloneDay(day) : null;
    },
    async getAllDays() {
      ensureLoaded();
      return Array.from(days.values()).map(cloneDay);
    },
    async putDay(day) {
      ensureLoaded();
      days.set(day.dateKey, cloneDay(day));
      persist();
    },
    async deleteDay(dateKey) {
      ensureLoaded();
      days.delete(dateKey);
      persist();
    },
    async reindexDays(nextDays) {
      ensureLoaded();
      days.clear();
      for (const day of nextDays) days.set(day.dateKey, cloneDay(day));
      persist();
    },
    async getAllTokenRecords() {
      ensureLoaded();
      return buildTokenRecords(days.values());
    },
  };
}

/* ── 백엔드 지연 초기화 ────────────────────────────────── */

let backendPromise: Promise<TimesheetBackend> | null = null;

async function initBackend(): Promise<TimesheetBackend> {
  try {
    if (typeof indexedDB === 'undefined' || !indexedDB) return createFallbackBackend();
    const db = await openTimesheetDb();
    return createIdbBackend(db);
  } catch {
    return createFallbackBackend();
  }
}

function getBackend(): Promise<TimesheetBackend> {
  if (!backendPromise) backendPromise = initBackend();
  return backendPromise;
}

/* ── P1-C — RuleVersionedProjection: 명사 토큰 색인 자동 재색인 ── */

/**
 * 슬롯 `tokens` · `dayTokens` 를 현재 토큰화 규칙으로 다시 계산한 day 사본.
 *  · `plainText` 에서 `tokenizeNouns` 로 다시 뽑기만 한다 — `plainText` · `lexicalJson` · 상태 · 메타 ·
 *    `updatedAt`(day · slot 모두) 같은 정본 필드는 하나도 건드리지 않는다.
 */
function refreshDayTokens(day: TimesheetDay): TimesheetDay {
  const slots: TimesheetSlot[] = day.slots.map((slot) => {
    const copy = cloneSlot(slot);
    copy.tokens = tokenizeNouns(slot.plainText);
    return copy;
  });
  return {
    dateKey: day.dateKey,
    slots,
    dayTokens: collectDayTokens(slots),
    updatedAt: day.updatedAt,
    ruleVersion: TIMESHEET_TOKEN_RULE_VERSION,
  };
}

let tokenIndexFreshPromise: Promise<void> | null = null;

/**
 * 저장된 모든 day 의 `ruleVersion` 을 현재 `TIMESHEET_TOKEN_RULE_VERSION` 과 비교해,
 * 다르거나 없는 레거시 day 가 있으면 tokens · dayTokens 를 다시 계산하고 `tokenIndex` 를 통째로 재구성한다.
 *  · 성공한 세션에서는 다시 검사하지 않는다(신선하면 저장 호출 0). 실패는 삼키고 다음 접근에서 다시 시도한다.
 */
async function ensureTokenIndexFresh(): Promise<void> {
  if (!tokenIndexFreshPromise) {
    tokenIndexFreshPromise = (async () => {
      const backend = await getBackend();
      const days = await backend.getAllDays();
      if (!days.some((day) => needsTimesheetTokenReindex(day))) return;
      const fresh = days.map((day) =>
        needsTimesheetTokenReindex(day) ? refreshDayTokens(day) : cloneDay(day),
      );
      await backend.reindexDays(fresh);
    })().catch(() => {
      tokenIndexFreshPromise = null;
    });
  }
  return tokenIndexFreshPromise;
}

export interface TimesheetReindexResult {
  /** 검사한 day 수 */
  scannedDays: number;
  /** 규칙 버전이 달라 재계산한 day 수 */
  reindexedDays: number;
  /** 다시 만든 tokenIndex 레코드 수 */
  tokenRecords: number;
}

/**
 * 수동 재색인(진단 · 테스트용) — 버전과 무관하게 모든 day 를 현재 규칙으로 다시 계산하고 역색인을 재구성한다.
 * `updatedAt` 등 정본 필드는 보존한다.
 */
export async function reindexTimesheetTokens(): Promise<TimesheetReindexResult> {
  const backend = await getBackend();
  const days = await backend.getAllDays();
  const reindexedDays = days.filter((day) => needsTimesheetTokenReindex(day)).length;
  const fresh = days.map((day) => refreshDayTokens(day));
  await backend.reindexDays(fresh);
  tokenIndexFreshPromise = Promise.resolve();
  return {
    scannedDays: days.length,
    reindexedDays,
    tokenRecords: buildTokenRecords(fresh).length,
  };
}

/* ── 공개 API ─────────────────────────────────────────── */

/** 하루치 타임시트 읽기 — 없으면 null */
export async function getTimesheetDay(dateKey: string): Promise<TimesheetDay | null> {
  assertDateKey(dateKey);
  await ensureTokenIndexFresh();
  const backend = await getBackend();
  const day = await backend.getDay(dateKey);
  return day ? cloneDay(day) : null;
}

/**
 * 시간대 슬롯 저장 — `tokenizeNouns(plainText)` 로 명사 토큰을 자동 계산 →
 * `days` + `tokenIndex` 증분 갱신 → 결과 `TimesheetDay` 반환.
 *
 * 빈 내용(`plainText`·`lexicalJson` 모두 공백) + 기본값(priority null · status planned · rank 없음)이면
 * 슬롯을 깔끔히 정리한다. 슬롯이 하나도 남지 않으면 day 레코드도 지운다.
 */
export async function saveTimesheetSlot(
  dateKey: string,
  hour: number,
  patch: TimesheetSlotPatch = {},
): Promise<TimesheetDay> {
  assertDateKey(dateKey);
  assertHour(hour);
  await ensureTokenIndexFresh();
  const backend = await getBackend();
  const prevDay = await backend.getDay(dateKey);
  const prevSlots = prevDay ? prevDay.slots : [];
  const prevSlot = prevSlots.find((s) => s.hour === hour) ?? null;
  const base = prevSlot ?? createEmptySlot(hour);

  const plainText = patch.plainText !== undefined ? String(patch.plainText ?? '') : base.plainText;
  const lexicalJson = patch.lexicalJson !== undefined ? String(patch.lexicalJson ?? '') : base.lexicalJson;
  const priority = patch.priority !== undefined ? assertPriority(patch.priority) : base.priority;

  let priorityRank: number | undefined;
  if (priority === null) {
    priorityRank = undefined;
  } else if (patch.priorityRank !== undefined) {
    priorityRank = patch.priorityRank === null ? undefined : assertPriorityRank(patch.priorityRank);
  } else {
    priorityRank = base.priorityRank;
  }

  const status = patch.status !== undefined ? assertStatus(patch.status) : base.status;
  /* PR #91 — undefined = 유지 · null = 모두 떼기 · 배열 = 교체 */
  const stickerRefs: StickerRef[] =
    patch.stickerRefs === null
      ? []
      : patch.stickerRefs !== undefined
        ? normalizeStickerRefs(patch.stickerRefs)
        : base.stickerRefs
          ? normalizeStickerRefs(base.stickerRefs)
          : [];
  const now = new Date().toISOString();
  const tokens = tokenizeNouns(plainText);
  const prevTokens = prevSlot ? prevSlot.tokens : [];

  const isEmptyContent = plainText.trim() === '' && lexicalJson.trim() === '';
  const isDefaultMeta =
    priority === null &&
    priorityRank === undefined &&
    status === TIMESHEET_STATUS_DEFAULT &&
    stickerRefs.length === 0;

  if (isEmptyContent && isDefaultMeta) {
    const removed: TokenDeltaItem[] = prevTokens.map((token) => ({ token, ref: { dateKey, hour } }));
    const nextSlots = prevSlots.filter((s) => s.hour !== hour);
    if (nextSlots.length === 0) {
      if (prevDay) await backend.deleteDay(dateKey, { removed, added: [] });
      return { dateKey, slots: [], dayTokens: [], updatedAt: now };
    }
    const nextDay: TimesheetDay = {
      dateKey,
      slots: nextSlots.map(cloneSlot),
      dayTokens: collectDayTokens(nextSlots),
      updatedAt: now,
      ruleVersion: TIMESHEET_TOKEN_RULE_VERSION,
    };
    await backend.putDay(nextDay, { removed, added: [] });
    return cloneDay(nextDay);
  }

  const nextSlot: TimesheetSlot = {
    hour,
    plainText,
    lexicalJson,
    priority,
    status,
    tokens,
    updatedAt: now,
  };
  if (priorityRank !== undefined) nextSlot.priorityRank = priorityRank;
  if (stickerRefs.length > 0) nextSlot.stickerRefs = stickerRefs;

  const removedTokens = prevTokens.filter((t) => !tokens.includes(t));
  const addedTokens = tokens.filter((t) => !prevTokens.includes(t));

  const nextSlots = prevSlots
    .filter((s) => s.hour !== hour)
    .concat(nextSlot)
    .sort((a, b) => a.hour - b.hour);
  const nextDay: TimesheetDay = {
    dateKey,
    slots: nextSlots,
    dayTokens: collectDayTokens(nextSlots),
    updatedAt: now,
    ruleVersion: TIMESHEET_TOKEN_RULE_VERSION,
  };
  await backend.putDay(nextDay, {
    removed: removedTokens.map((token) => ({ token, ref: { dateKey, hour } })),
    added: addedTokens.map((token) => ({ token, ref: { dateKey, hour } })),
  });
  return cloneDay(nextDay);
}

/** 시간대 슬롯 삭제 — 남은 day, day 가 비어 지워졌으면 null */
export async function deleteTimesheetSlot(dateKey: string, hour: number): Promise<TimesheetDay | null> {
  assertDateKey(dateKey);
  assertHour(hour);
  await ensureTokenIndexFresh();
  const backend = await getBackend();
  const prevDay = await backend.getDay(dateKey);
  if (!prevDay) return null;
  const prevSlot = prevDay.slots.find((s) => s.hour === hour);
  if (!prevSlot) return cloneDay(prevDay);

  const removed: TokenDeltaItem[] = prevSlot.tokens.map((token) => ({ token, ref: { dateKey, hour } }));
  const nextSlots = prevDay.slots.filter((s) => s.hour !== hour);
  if (nextSlots.length === 0) {
    await backend.deleteDay(dateKey, { removed, added: [] });
    return null;
  }
  const nextDay: TimesheetDay = {
    dateKey,
    slots: nextSlots.map(cloneSlot),
    dayTokens: collectDayTokens(nextSlots),
    updatedAt: new Date().toISOString(),
    ruleVersion: TIMESHEET_TOKEN_RULE_VERSION,
  };
  await backend.putDay(nextDay, { removed, added: [] });
  return cloneDay(nextDay);
}

/** 기록이 있는 날짜 목록 — 최신순(`dateKey` 내림차순) */
export async function listTimesheetDates(): Promise<string[]> {
  await ensureTokenIndexFresh();
  const backend = await getBackend();
  const days = await backend.getAllDays();
  return days
    .filter((d) => d.slots.length > 0)
    .map((d) => d.dateKey)
    .sort((a, b) => (a < b ? 1 : a > b ? -1 : 0));
}

/**
 * 모든 날짜의 타임시트 레코드 — 최신 일자 우선(`dateKey` 내림차순).
 * PR #91 — 스티커 집계(`syncBscStickerRollups`)가 전체 슬롯의 `stickerRefs`·`status` 를 읽을 때 쓴다.
 */
export async function listTimesheetDays(): Promise<TimesheetDay[]> {
  await ensureTokenIndexFresh();
  const backend = await getBackend();
  const days = await backend.getAllDays();
  return days
    .filter((d) => d.slots.length > 0)
    .sort((a, b) => (a.dateKey < b.dateKey ? 1 : a.dateKey > b.dateKey ? -1 : 0))
    .map(cloneDay);
}

function refKey(ref: TimesheetTokenRef): string {
  return `${ref.dateKey}#${ref.hour}`;
}

function unionRefs(refs: readonly TimesheetTokenRef[]): TimesheetTokenRef[] {
  const seen = new Set<string>();
  const out: TimesheetTokenRef[] = [];
  for (const ref of refs) {
    const key = refKey(ref);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ dateKey: ref.dateKey, hour: ref.hour });
  }
  return out;
}

function lookupTokenRefs(records: readonly TimesheetTokenIndexRecord[], token: string): TimesheetTokenRef[] {
  const wanted = token.toLowerCase();
  const refs: TimesheetTokenRef[] = [];
  for (const rec of records) {
    if (rec.token.toLowerCase() !== wanted) continue;
    refs.push(...rec.refs);
  }
  return unionRefs(refs);
}

/**
 * 타임시트 검색 — `token` / `keyword`(명사 토큰화 매칭 + 평문 부분 매칭) + `priority` + `status` + 기간 필터(AND).
 * 결과는 최신 일자 → 같은 날 시간 오름차순.
 */
export async function searchTimesheet(query: TimesheetSearchQuery = {}): Promise<TimesheetSearchHit[]> {
  const q = query ?? {};
  const keywordRaw = typeof q.keyword === 'string' ? q.keyword.trim() : '';
  const keywordLower = keywordRaw.toLowerCase();
  const keywordTokens = keywordRaw ? tokenizeNouns(keywordRaw) : [];
  const explicitToken = typeof q.token === 'string' ? q.token.trim() : '';
  const priorityFilter = q.priority;
  const statusFilter = q.status;
  const dateFrom = q.dateFrom;
  const dateTo = q.dateTo;

  if (dateFrom !== undefined) assertDateKey(dateFrom);
  if (dateTo !== undefined) assertDateKey(dateTo);
  if (priorityFilter !== undefined) assertPriority(priorityFilter);
  if (statusFilter !== undefined) assertStatus(statusFilter);

  await ensureTokenIndexFresh();
  const backend = await getBackend();
  let tokenRecords: TimesheetTokenIndexRecord[] | null = null;
  const records = async () => {
    if (!tokenRecords) tokenRecords = await backend.getAllTokenRecords();
    return tokenRecords;
  };

  let candidates: TimesheetTokenRef[] | null = null;

  if (explicitToken) {
    const refs = lookupTokenRefs(await records(), explicitToken);
    if (refs.length === 0) return [];
    candidates = refs;
  }

  if (keywordTokens.length > 0) {
    const perToken: TimesheetTokenRef[][] = [];
    let allIndexed = true;
    for (const token of keywordTokens) {
      const refs = lookupTokenRefs(await records(), token);
      if (refs.length === 0) {
        allIndexed = false;
        break;
      }
      perToken.push(refs);
    }
    if (!allIndexed) {
      // 색인에 없는 키워드 토큰은 평문 부분 매칭으로만 찾을 수 있다 → 전체 스캔
      candidates = null;
    } else {
      const allowed = new Set(unionRefs(perToken.flat()).map(refKey));
      if (candidates) candidates = candidates.filter((r) => allowed.has(refKey(r)));
      else candidates = unionRefs(perToken.flat());
    }
  }

  const dayCache = new Map<string, TimesheetDay | null>();
  const loadDay = async (dateKey: string): Promise<TimesheetDay | null> => {
    if (dayCache.has(dateKey)) return dayCache.get(dateKey) ?? null;
    const day = await backend.getDay(dateKey);
    dayCache.set(dateKey, day);
    return day;
  };

  const checkSlot = (day: TimesheetDay, slot: TimesheetSlot): boolean => {
    if (dateFrom && day.dateKey < dateFrom) return false;
    if (dateTo && day.dateKey > dateTo) return false;
    if (priorityFilter !== undefined && slot.priority !== priorityFilter) return false;
    if (statusFilter !== undefined && slot.status !== statusFilter) return false;
    if (explicitToken) {
      const want = explicitToken.toLowerCase();
      if (!slot.tokens.some((t) => t.toLowerCase() === want)) return false;
    }
    if (keywordRaw) {
      const plainLower = slot.plainText.toLowerCase();
      if (keywordTokens.length > 0) {
        for (const tok of keywordTokens) {
          const tl = tok.toLowerCase();
          const tokenHit = slot.tokens.some((t) => t.toLowerCase() === tl);
          if (!tokenHit && !plainLower.includes(tl)) return false;
        }
      } else if (!plainLower.includes(keywordLower)) {
        return false;
      }
    }
    return true;
  };

  const matched: Array<{ day: TimesheetDay; slot: TimesheetSlot }> = [];

  if (candidates === null) {
    const days = await backend.getAllDays();
    for (const day of days) {
      for (const slot of day.slots) {
        if (checkSlot(day, slot)) matched.push({ day, slot });
      }
    }
  } else {
    for (const ref of candidates) {
      const day = await loadDay(ref.dateKey);
      if (!day) continue;
      const slot = day.slots.find((s) => s.hour === ref.hour);
      if (!slot) continue;
      if (checkSlot(day, slot)) matched.push({ day, slot });
    }
  }

  matched.sort((a, b) => {
    if (a.day.dateKey !== b.day.dateKey) return a.day.dateKey < b.day.dateKey ? 1 : -1;
    return a.slot.hour - b.slot.hour;
  });

  return matched.map(({ day, slot }) => ({
    dateKey: day.dateKey,
    hour: slot.hour,
    plainText: slot.plainText,
    priority: slot.priority,
    status: slot.status,
    tokens: slot.tokens.slice(),
    updatedAt: slot.updatedAt,
  }));
}

/** 역색인 기반 자주 쓰인 명사 토큰 Top N — count 내림차순, 같으면 토큰 알파벳순 */
export async function getTopTimesheetTokens(limit = 20): Promise<TimesheetTokenCount[]> {
  await ensureTokenIndexFresh();
  const backend = await getBackend();
  const records = await backend.getAllTokenRecords();
  const max = Number.isFinite(limit) ? Math.max(0, Math.floor(limit)) : 20;
  if (max === 0) return [];
  return records
    .filter((r) => Array.isArray(r.refs) && r.refs.length > 0)
    .map((r) => ({ token: r.token, count: r.refs.length }))
    .sort((a, b) => b.count - a.count || a.token.localeCompare(b.token))
    .slice(0, max);
}
