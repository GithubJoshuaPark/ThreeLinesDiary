/**
 * 버킷리스트 저장소 — PR #76
 *
 * 버킷리스트 1단계(순수 기반 계층 · 아직 어떤 뷰도 import 하지 않는다).
 * `src/lib/timesheetStore.ts` 패턴을 그대로 따른다.
 *
 *  · 전용 IndexedDB **`tld_bucket_v1`** (버전 1) — 기존 `tld_timesheet_v1`·`tld_image_cache_v1` 등과 완전 분리.
 *  · Object stores
 *      - `items` (keyPath: `id`)              — `BucketItem`
 *      - `tokenIndex` (keyPath: `token`)      — `{ token, ids: string[] }` 역색인
 *  · 저장 시 `tokenizeNouns(title + plainText + smart 4개 텍스트 필드)` 로 명사 토큰을 자동 계산하고,
 *    이전 항목 토큰과 diff 해 `items` + `tokenIndex` 를 **한 IndexedDB 트랜잭션에서 원자적으로** 갱신한다.
 *  · IndexedDB 미지원·차단(사파리 프라이빗·임베드 등) 환경은 인메모리 + `localStorage`
 *    키 `tld_bucket_fallback_v1` 자동 미러로 안전 폴백한다.
 *  · 지연 초기화 — 모듈을 import 하는 것만으로 DB 를 열지 않는다(첫 API 호출에서 연다).
 */
import {
  BUCKET_SMART_FIELDS,
  BUCKET_SMART_TEXT_FIELDS,
  BUCKET_TOKEN_RULE_VERSION,
  TIMESHEET_STATUS_DEFAULT,
  createBucketId,
  emptyBucketSmart,
  isBucketTargetTime,
  isBucketTargetYear,
  needsBucketTokenReindex,
  normalizeTargetTime,
  parseBucketTargetYear,
  type BucketItem,
  type BucketItemInput,
  type BucketListFilter,
  type BucketSmart,
  type BucketSmartLexical,
  type BucketSortOrder,
  type BucketTokenCount,
  type BucketTokenIndexRecord,
  type BucketYearSummary,
  type TimesheetPriority,
  type TimesheetStatus,
} from '../types/bucket';
import { tokenizeNouns } from './nounTokenizer';
import { isLexicalSerializedJson } from './lexicalPlain';
import { normalizeRuleVersion } from '../types/ruleVersion';

export const BUCKET_DB_NAME = 'tld_bucket_v1';
export const BUCKET_DB_VERSION = 1;
export const BUCKET_ITEMS_STORE = 'items';
export const BUCKET_TOKEN_STORE = 'tokenIndex';
export const BUCKET_FALLBACK_KEY = 'tld_bucket_fallback_v1';

const IDB_OPEN_TIMEOUT_MS = 2000;

interface BucketBackend {
  readonly kind: 'indexeddb' | 'fallback';
  getItem(id: string): Promise<BucketItem | null>;
  getAllItems(): Promise<BucketItem[]>;
  /** item 저장 + 토큰 역색인 증분(removed/added) 반영 — IndexedDB 는 단일 트랜잭션 */
  putItem(item: BucketItem, removedTokenIds: readonly string[], addedTokens: readonly string[]): Promise<void>;
  /** item 삭제 + 그 항목이 가진 토큰 역색인 참조 제거 */
  deleteItem(id: string, tokens: readonly string[]): Promise<void>;
  /** P1-C — 재색인: 바뀐 item 들을 저장하고 `tokenIndex` 역색인을 통째로 다시 만든다(IndexedDB 단일 트랜잭션) */
  reindexItems(items: BucketItem[]): Promise<void>;
  getAllTokenRecords(): Promise<BucketTokenIndexRecord[]>;
}

/* ── 검증 ─────────────────────────────────────────────── */

function assertTargetYear(value: unknown): number | null {
  if (value === null) return null;
  if (isBucketTargetYear(value)) return value;
  throw new TypeError(`유효하지 않은 목표 연도(targetYear)입니다: ${String(value)}`);
}

function isTimesheetStatus(value: unknown): value is TimesheetStatus {
  return (
    value === 'planned' ||
    value === 'forwarded' ||
    value === 'in_progress' ||
    value === 'done' ||
    value === 'canceled'
  );
}

function assertStatus(value: unknown): TimesheetStatus {
  if (isTimesheetStatus(value)) return value;
  throw new TypeError(`유효하지 않은 상태입니다: ${String(value)}`);
}

function assertPriority(value: unknown): TimesheetPriority {
  if (value === null || value === 'A' || value === 'B' || value === 'C') return value;
  throw new TypeError(`유효하지 않은 우선순위입니다: ${String(value)}`);
}

function toFiniteNumber(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  return null;
}

/* ── S.M.A.R.T. · 토큰 · 복제 ──────────────────────────── */

function normalizeSmart(raw: unknown): BucketSmart {
  const base = emptyBucketSmart();
  if (!raw || typeof raw !== 'object') return base;
  const rec = raw as Partial<Record<keyof BucketSmart, unknown>>;
  for (const field of BUCKET_SMART_FIELDS) {
    const value = rec[field];
    if (typeof value === 'string') base[field] = value;
  }
  return base;
}

/** 항목의 명사 토큰 — `title` + `plainText` + `smart` 4개 텍스트 필드(`targetTime` 제외) */
function computeBucketTokens(title: string, plainText: string, smart: BucketSmart): string[] {
  const parts: string[] = [];
  if (title) parts.push(title);
  if (plainText) parts.push(plainText);
  for (const field of BUCKET_SMART_TEXT_FIELDS) {
    const value = smart[field];
    if (value) parts.push(value);
  }
  if (parts.length === 0) return [];
  return tokenizeNouns(parts.join('\n'));
}

function cloneSmart(smart: BucketSmart): BucketSmart {
  return {
    specific: smart.specific,
    measurable: smart.measurable,
    actionable: smart.actionable,
    reasonable: smart.reasonable,
    targetTime: smart.targetTime,
  };
}

/**
 * PR #79 — `smartLexical` 정규화: S.M.A.R.T. 텍스트 4필드만 · 비어 있지 않은 Lexical 직렬화 JSON 문자열만 남긴다.
 * 구버전 레코드(필드 없음)·잘못된 값은 에러 없이 빈 객체로 떨어진다.
 */
function normalizeSmartLexical(raw: unknown): BucketSmartLexical {
  const out: BucketSmartLexical = {};
  if (!raw || typeof raw !== 'object') return out;
  const rec = raw as Record<string, unknown>;
  for (const field of BUCKET_SMART_TEXT_FIELDS) {
    const value = rec[field];
    if (typeof value === 'string' && value.trim() !== '' && isLexicalSerializedJson(value)) {
      out[field] = value;
    }
  }
  return out;
}

function cloneSmartLexical(smartLexical: BucketSmartLexical | undefined): BucketSmartLexical {
  return normalizeSmartLexical(smartLexical);
}

function cloneBucketItem(item: BucketItem): BucketItem {
  const copy: BucketItem = {
    id: item.id,
    title: item.title,
    plainText: item.plainText,
    lexicalJson: item.lexicalJson,
    targetYear: item.targetYear,
    status: item.status,
    priority: item.priority,
    smart: cloneSmart(item.smart),
    smartLexical: cloneSmartLexical(item.smartLexical),
    tokens: item.tokens.slice(),
    createdAt: item.createdAt,
    updatedAt: item.updatedAt,
    completedAt: item.completedAt ?? null,
  };
  if (typeof item.ruleVersion === 'number' && Number.isFinite(item.ruleVersion)) {
    copy.ruleVersion = item.ruleVersion;
  }
  return copy;
}

function normalizeBucketItemRecord(raw: unknown): BucketItem | null {
  if (!raw || typeof raw !== 'object') return null;
  const rec = raw as Partial<BucketItem> & Record<string, unknown>;
  const id = typeof rec.id === 'string' && rec.id.trim() !== '' ? rec.id : null;
  if (!id) return null;

  const title = typeof rec.title === 'string' ? rec.title : '';
  const plainText = typeof rec.plainText === 'string' ? rec.plainText : '';
  const lexicalJson = typeof rec.lexicalJson === 'string' ? rec.lexicalJson : '';
  const status = isTimesheetStatus(rec.status) ? rec.status : TIMESHEET_STATUS_DEFAULT;
  const priority: TimesheetPriority =
    rec.priority === 'A' || rec.priority === 'B' || rec.priority === 'C' ? rec.priority : null;
  const smart = normalizeSmart(rec.smart);
  const smartLexical = normalizeSmartLexical(rec.smartLexical);
  const targetYear = isBucketTargetYear(rec.targetYear)
    ? rec.targetYear
    : parseBucketTargetYear(smart.targetTime);
  const rawTokens = Array.isArray(rec.tokens)
    ? rec.tokens.filter((t): t is string => typeof t === 'string' && t.length > 0)
    : null;
  const tokens = rawTokens
    ? Array.from(new Set(rawTokens))
    : computeBucketTokens(title, plainText, smart);
  const createdAt = toFiniteNumber(rec.createdAt) ?? 0;
  const updatedAt = toFiniteNumber(rec.updatedAt) ?? createdAt;
  const completedAt = status === 'done' ? toFiniteNumber(rec.completedAt) : null;

  const item: BucketItem = {
    id,
    title,
    plainText,
    lexicalJson,
    targetYear,
    status,
    priority,
    smart,
    smartLexical,
    tokens,
    createdAt,
    updatedAt,
    completedAt,
  };
  /* P1-C — 파생 값 규칙 버전(RuleVersionedProjection): 없으면 레거시(재색인 대상) */
  const ruleVersion = normalizeRuleVersion(rec.ruleVersion);
  if (ruleVersion !== null) item.ruleVersion = ruleVersion;
  return item;
}

/** 항목 전체에서 토큰 역색인 레코드 목록을 다시 만든다(폴백 백엔드 · 검증용) */
function buildTokenRecords(items: Iterable<BucketItem>): BucketTokenIndexRecord[] {
  const map = new Map<string, BucketTokenIndexRecord>();
  for (const item of items) {
    for (const token of item.tokens) {
      let rec = map.get(token);
      if (!rec) {
        rec = { token, ids: [] };
        map.set(token, rec);
      }
      if (!rec.ids.includes(item.id)) rec.ids.push(item.id);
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
function openBucketDb(timeoutMs = IDB_OPEN_TIMEOUT_MS): Promise<IDBDatabase> {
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
      req = indexedDB.open(BUCKET_DB_NAME, BUCKET_DB_VERSION);
    } catch (e) {
      finish(e instanceof Error ? e : new Error(String(e)));
      return;
    }
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(BUCKET_ITEMS_STORE)) {
        db.createObjectStore(BUCKET_ITEMS_STORE, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(BUCKET_TOKEN_STORE)) {
        db.createObjectStore(BUCKET_TOKEN_STORE, { keyPath: 'token' });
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

async function addTokenId(store: IDBObjectStore, token: string, id: string): Promise<void> {
  const existing = (await requestToPromise(store.get(token))) as BucketTokenIndexRecord | undefined;
  const ids =
    existing && Array.isArray(existing.ids)
      ? existing.ids.filter((x): x is string => typeof x === 'string')
      : [];
  if (ids.includes(id)) return;
  ids.push(id);
  store.put({ token, ids } satisfies BucketTokenIndexRecord);
}

async function removeTokenId(store: IDBObjectStore, token: string, id: string): Promise<void> {
  const existing = (await requestToPromise(store.get(token))) as BucketTokenIndexRecord | undefined;
  if (!existing || !Array.isArray(existing.ids)) return;
  const nextIds = existing.ids.filter((x) => x !== id);
  if (nextIds.length === existing.ids.length) return;
  if (nextIds.length === 0) store.delete(token);
  else store.put({ token, ids: nextIds } satisfies BucketTokenIndexRecord);
}

function createIdbBackend(db: IDBDatabase): BucketBackend {
  const getItem = async (id: string): Promise<BucketItem | null> => {
    const tx = db.transaction(BUCKET_ITEMS_STORE, 'readonly');
    const rec = await requestToPromise(tx.objectStore(BUCKET_ITEMS_STORE).get(id));
    return normalizeBucketItemRecord(rec);
  };

  const getAllItems = async (): Promise<BucketItem[]> => {
    const tx = db.transaction(BUCKET_ITEMS_STORE, 'readonly');
    const recs = await requestToPromise(tx.objectStore(BUCKET_ITEMS_STORE).getAll());
    const out: BucketItem[] = [];
    for (const rec of Array.isArray(recs) ? recs : []) {
      const item = normalizeBucketItemRecord(rec);
      if (item) out.push(item);
    }
    return out;
  };

  const getAllTokenRecords = async (): Promise<BucketTokenIndexRecord[]> => {
    const tx = db.transaction(BUCKET_TOKEN_STORE, 'readonly');
    const recs = await requestToPromise(tx.objectStore(BUCKET_TOKEN_STORE).getAll());
    const out: BucketTokenIndexRecord[] = [];
    for (const rec of Array.isArray(recs) ? recs : []) {
      if (!rec || typeof rec !== 'object') continue;
      const r = rec as Partial<BucketTokenIndexRecord>;
      if (typeof r.token !== 'string' || !Array.isArray(r.ids)) continue;
      const ids = r.ids.filter((x): x is string => typeof x === 'string');
      if (ids.length === 0) continue;
      out.push({ token: r.token, ids });
    }
    return out;
  };

  const putItem = async (
    item: BucketItem,
    removedTokenIds: readonly string[],
    addedTokens: readonly string[],
  ): Promise<void> => {
    const tx = db.transaction([BUCKET_ITEMS_STORE, BUCKET_TOKEN_STORE], 'readwrite');
    const done = transactionDone(tx);
    tx.objectStore(BUCKET_ITEMS_STORE).put(item);
    const tokenStore = tx.objectStore(BUCKET_TOKEN_STORE);
    for (const token of removedTokenIds) await removeTokenId(tokenStore, token, item.id);
    for (const token of addedTokens) await addTokenId(tokenStore, token, item.id);
    await done;
  };

  const deleteItem = async (id: string, tokens: readonly string[]): Promise<void> => {
    const tx = db.transaction([BUCKET_ITEMS_STORE, BUCKET_TOKEN_STORE], 'readwrite');
    const done = transactionDone(tx);
    tx.objectStore(BUCKET_ITEMS_STORE).delete(id);
    const tokenStore = tx.objectStore(BUCKET_TOKEN_STORE);
    for (const token of tokens) await removeTokenId(tokenStore, token, id);
    await done;
  };

  const reindexItems = async (nextItems: BucketItem[]): Promise<void> => {
    const tx = db.transaction([BUCKET_ITEMS_STORE, BUCKET_TOKEN_STORE], 'readwrite');
    const done = transactionDone(tx);
    const itemStore = tx.objectStore(BUCKET_ITEMS_STORE);
    const tokenStore = tx.objectStore(BUCKET_TOKEN_STORE);
    for (const item of nextItems) itemStore.put(item);
    tokenStore.clear();
    for (const rec of buildTokenRecords(nextItems)) tokenStore.put(rec);
    await done;
  };

  return { kind: 'indexeddb', getItem, getAllItems, putItem, deleteItem, reindexItems, getAllTokenRecords };
}

/* ── 폴백 백엔드 (인메모리 + localStorage 자동 미러) ─────── */

function readFallbackStorage(): BucketItem[] {
  const out: BucketItem[] = [];
  try {
    if (typeof localStorage === 'undefined' || !localStorage) return out;
    const raw = localStorage.getItem(BUCKET_FALLBACK_KEY);
    if (!raw) return out;
    const parsed = JSON.parse(raw) as unknown;
    let list: unknown[] = [];
    if (Array.isArray(parsed)) list = parsed;
    else if (parsed && typeof parsed === 'object' && Array.isArray((parsed as { items?: unknown }).items)) {
      list = (parsed as { items: unknown[] }).items;
    }
    for (const entry of list) {
      const item = normalizeBucketItemRecord(entry);
      if (item) out.push(item);
    }
  } catch {
    // 손상된 폴백 데이터는 무시한다.
  }
  return out;
}

function writeFallbackStorage(items: BucketItem[]): void {
  try {
    if (typeof localStorage === 'undefined' || !localStorage) return;
    localStorage.setItem(BUCKET_FALLBACK_KEY, JSON.stringify({ version: 1, items }));
  } catch {
    // 저장 공간 부족·프라이빗 차단 — 인메모리 상태는 그대로 유지한다.
  }
}

function createFallbackBackend(): BucketBackend {
  let loaded = false;
  const items = new Map<string, BucketItem>();

  const ensureLoaded = () => {
    if (loaded) return;
    loaded = true;
    for (const item of readFallbackStorage()) items.set(item.id, cloneBucketItem(item));
  };
  const persist = () => {
    writeFallbackStorage(Array.from(items.values()).map(cloneBucketItem));
  };

  return {
    kind: 'fallback',
    async getItem(id) {
      ensureLoaded();
      const item = items.get(id);
      return item ? cloneBucketItem(item) : null;
    },
    async getAllItems() {
      ensureLoaded();
      return Array.from(items.values()).map(cloneBucketItem);
    },
    async putItem(item) {
      ensureLoaded();
      items.set(item.id, cloneBucketItem(item));
      persist();
    },
    async deleteItem(id) {
      ensureLoaded();
      items.delete(id);
      persist();
    },
    async reindexItems(nextItems) {
      ensureLoaded();
      items.clear();
      for (const item of nextItems) items.set(item.id, cloneBucketItem(item));
      persist();
    },
    async getAllTokenRecords() {
      ensureLoaded();
      return buildTokenRecords(items.values());
    },
  };
}

/* ── 백엔드 지연 초기화 ────────────────────────────────── */

let backendPromise: Promise<BucketBackend> | null = null;

async function initBackend(): Promise<BucketBackend> {
  try {
    if (typeof indexedDB === 'undefined' || !indexedDB) return createFallbackBackend();
    const db = await openBucketDb();
    return createIdbBackend(db);
  } catch {
    return createFallbackBackend();
  }
}

function getBackend(): Promise<BucketBackend> {
  if (!backendPromise) backendPromise = initBackend();
  return backendPromise;
}

/* ── P1-C — RuleVersionedProjection: 명사 토큰 색인 자동 재색인 ── */

/** 항목 `tokens` 를 현재 토큰화 규칙으로 다시 계산한 사본 — 정본 필드(`updatedAt` 등)는 그대로 보존한다. */
function refreshItemTokens(item: BucketItem): BucketItem {
  const copy = cloneBucketItem(item);
  copy.tokens = computeBucketTokens(copy.title, copy.plainText, copy.smart);
  copy.ruleVersion = BUCKET_TOKEN_RULE_VERSION;
  return copy;
}

let bucketIndexFreshPromise: Promise<void> | null = null;

/**
 * 저장된 모든 항목의 `ruleVersion` 을 현재 `BUCKET_TOKEN_RULE_VERSION` 과 비교해,
 * 다르거나 없는 레거시 항목이 있으면 `tokens` 를 다시 계산하고 `tokenIndex` 를 통째로 재구성한다.
 *  · 성공한 세션에서는 다시 검사하지 않는다(신선하면 저장 호출 0). 실패는 삼키고 다음 접근에서 다시 시도한다.
 */
async function ensureBucketTokenIndexFresh(): Promise<void> {
  if (!bucketIndexFreshPromise) {
    bucketIndexFreshPromise = (async () => {
      const backend = await getBackend();
      const items = await backend.getAllItems();
      if (!items.some((item) => needsBucketTokenReindex(item))) return;
      const fresh = items.map((item) =>
        needsBucketTokenReindex(item) ? refreshItemTokens(item) : cloneBucketItem(item),
      );
      await backend.reindexItems(fresh);
    })().catch(() => {
      bucketIndexFreshPromise = null;
    });
  }
  return bucketIndexFreshPromise;
}

export interface BucketReindexResult {
  /** 검사한 항목 수 */
  scannedItems: number;
  /** 규칙 버전이 달라 재계산한 항목 수 */
  reindexedItems: number;
  /** 다시 만든 tokenIndex 레코드 수 */
  tokenRecords: number;
}

/**
 * 수동 재색인(진단 · 테스트용) — 버전과 무관하게 모든 항목을 현재 규칙으로 다시 계산하고 역색인을 재구성한다.
 * `updatedAt` 등 정본 필드는 보존한다.
 */
export async function reindexBucketTokens(): Promise<BucketReindexResult> {
  const backend = await getBackend();
  const items = await backend.getAllItems();
  const reindexedItems = items.filter((item) => needsBucketTokenReindex(item)).length;
  const fresh = items.map((item) => refreshItemTokens(item));
  await backend.reindexItems(fresh);
  bucketIndexFreshPromise = Promise.resolve();
  return {
    scannedItems: items.length,
    reindexedItems,
    tokenRecords: buildTokenRecords(fresh).length,
  };
}

/* ── 공개 API ─────────────────────────────────────────── */

/** 버킷 항목 1건 읽기 — 없으면 null */
export async function getBucketItem(id: string): Promise<BucketItem | null> {
  if (typeof id !== 'string' || id.trim() === '') return null;
  await ensureBucketTokenIndexFresh();
  const backend = await getBackend();
  const item = await backend.getItem(id);
  return item ? cloneBucketItem(item) : null;
}

/**
 * 버킷 항목 저장(생성 · 갱신).
 *
 *  · `id` 가 없으면 새 `bkt_...` id 를 만든다. 목표 연도(`targetYear`)는 5년 구간처럼 강제하지 않고
 *    정수 1900..2200 또는 `null`(미지정)이다 — 생략하면 `smart.targetTime` 앞 4자리에서 자동 추출한다.
 *  · `id` 가 있고 기존 레코드가 있으면 준 필드만 바꾼다(`smart` 는 필드 단위 병합).
 *  · `tokens` 는 제목 · 평문 · S.M.A.R.T. 4개 텍스트 필드에서 자동 계산되고,
 *    `items` + `tokenIndex` 가 한 IndexedDB 트랜잭션에서 원자적으로 갱신된다.
 *  · `status` 가 `'done'` 으로 전환되면 `completedAt` 을 자동 설정하고, `'done'` 을 벗어나면 null 로 지운다.
 */
export async function saveBucketItem(input: BucketItemInput): Promise<BucketItem> {
  if (!input || typeof input !== 'object') {
    throw new TypeError('버킷 항목 입력이 필요합니다');
  }
  await ensureBucketTokenIndexFresh();
  const backend = await getBackend();
  const rawId = typeof input.id === 'string' ? input.id.trim() : '';
  const id = rawId || createBucketId();
  const prev = rawId ? await backend.getItem(id) : null;

  const status =
    input.status !== undefined
      ? assertStatus(input.status)
      : prev
        ? prev.status
        : TIMESHEET_STATUS_DEFAULT;
  const priority =
    input.priority !== undefined
      ? assertPriority(input.priority)
      : prev
        ? prev.priority
        : null;

  const title = input.title !== undefined ? String(input.title ?? '') : prev ? prev.title : '';
  const plainText =
    input.plainText !== undefined ? String(input.plainText ?? '') : prev ? prev.plainText : '';
  const lexicalJson =
    input.lexicalJson !== undefined ? String(input.lexicalJson ?? '') : prev ? prev.lexicalJson : '';

  const smart: BucketSmart = prev ? cloneSmart(prev.smart) : emptyBucketSmart();
  if (input.smart && typeof input.smart === 'object') {
    const patch = input.smart as Partial<Record<keyof BucketSmart, unknown>>;
    for (const field of BUCKET_SMART_FIELDS) {
      const value = patch[field];
      if (value === undefined) continue;
      smart[field] = value === null ? '' : String(value);
    }
  }
  let smartLexical: BucketSmartLexical = prev ? cloneSmartLexical(prev.smartLexical) : {};
  if (input.smartLexical && typeof input.smartLexical === 'object') {
    const patch = input.smartLexical as Partial<Record<keyof BucketSmartLexical, unknown>>;
    for (const field of BUCKET_SMART_TEXT_FIELDS) {
      const value = patch[field];
      if (value === undefined) continue;
      if (typeof value === 'string' && value.trim() !== '' && isLexicalSerializedJson(value)) {
        smartLexical[field] = value;
      } else {
        delete smartLexical[field];
      }
    }
  }
  /* 평문이 비어 있으면 서식 사본도 함께 걷어낸다 — 둘이 어긋나지 않게(평문 1급 유지). */
  for (const field of BUCKET_SMART_TEXT_FIELDS) {
    if (smart[field].trim() === '') delete smartLexical[field];
  }
  /* 정규화된 새 객체로 — patch 가 비운 필드는 prev 값으로 되살아나지 않는다. */
  smartLexical = normalizeSmartLexical(smartLexical);
  /* PR #80 — `203012` → `2030-12`, `20301225` → `2030-12-25` 자동 정규화 후 검증 · 아래 targetYear 자동 연동 */
  smart.targetTime = normalizeTargetTime(smart.targetTime);
  if (!isBucketTargetTime(smart.targetTime)) {
    throw new RangeError(
      `목표 시점(targetTime)은 YYYY · YYYY-MM · YYYY-MM-DD · 빈 문자열이어야 합니다: ${String(smart.targetTime)}`,
    );
  }

  let targetYear: number | null;
  if (input.targetYear !== undefined) {
    targetYear = assertTargetYear(input.targetYear);
  } else if (prev) {
    const targetTimeTouched =
      input.smart !== undefined &&
      input.smart !== null &&
      typeof input.smart === 'object' &&
      (input.smart as Partial<Record<keyof BucketSmart, unknown>>).targetTime !== undefined &&
      smart.targetTime !== prev.smart.targetTime;
    targetYear = targetTimeTouched
      ? parseBucketTargetYear(smart.targetTime)
      : (prev.targetYear ?? parseBucketTargetYear(smart.targetTime));
  } else {
    targetYear = parseBucketTargetYear(smart.targetTime);
  }

  const now = Date.now();
  const createdAt = prev ? prev.createdAt : (toFiniteNumber(input.createdAt) ?? now);
  const updatedAt = now;

  let completedAt: number | null;
  if (status === 'done') {
    const explicit = toFiniteNumber(input.completedAt);
    if (prev && prev.status === 'done' && toFiniteNumber(prev.completedAt) !== null) {
      completedAt = explicit ?? toFiniteNumber(prev.completedAt);
    } else {
      completedAt = explicit ?? now;
    }
  } else {
    completedAt = null;
  }

  const tokens = computeBucketTokens(title, plainText, smart);
  const prevTokens = prev ? prev.tokens : [];
  const removedTokens = prevTokens.filter((t) => !tokens.includes(t));
  const addedTokens = tokens.filter((t) => !prevTokens.includes(t));

  const next: BucketItem = {
    id,
    title,
    plainText,
    lexicalJson,
    targetYear,
    status,
    priority,
    smart,
    smartLexical,
    tokens,
    createdAt,
    updatedAt,
    completedAt,
    ruleVersion: BUCKET_TOKEN_RULE_VERSION,
  };
  await backend.putItem(next, removedTokens, addedTokens);
  return cloneBucketItem(next);
}

/** 버킷 항목 삭제 — 지웠으면 true, 없던 id 면 false (`items` + `tokenIndex` 원자 제거) */
export async function deleteBucketItem(id: string): Promise<boolean> {
  if (typeof id !== 'string' || id.trim() === '') return false;
  await ensureBucketTokenIndexFresh();
  const backend = await getBackend();
  const prev = await backend.getItem(id);
  if (!prev) return false;
  await backend.deleteItem(id, prev.tokens);
  return true;
}

function priorityOrder(priority: TimesheetPriority): number {
  if (priority === 'A') return 0;
  if (priority === 'B') return 1;
  if (priority === 'C') return 2;
  return 3;
}

/** 검색어 부분 매칭용 평문(제목 · 본문 · S.M.A.R.T. 4개 텍스트 필드) */
function bucketHaystack(item: BucketItem): string {
  const parts = [item.title, item.plainText];
  for (const field of BUCKET_SMART_TEXT_FIELDS) parts.push(item.smart[field] ?? '');
  return parts.join('\n').toLowerCase();
}

/**
 * 버킷 항목 목록 — `targetYear` · `status` · `priority` · `query`(명사 토큰 AND) 필터.
 *
 *  · `targetYear`: null/undefined = 전체 · `'none'` = 연도 미지정(null)만 · 정수 = 해당 연도만.
 *  · `query` 는 `tokenizeNouns` 로 명사 토큰을 뽑아 `tokenIndex` 역색인으로 후보를 좁힌 뒤
 *    모든 토큰이 항목 `tokens` 에 있는 항목만 남긴다(제목 · 본문 · S.M.A.R.T. 동기 단어 검색).
 *    질의에서 토큰이 하나도 안 나오면 제목 · 본문 · S.M.A.R.T. 평문 부분 매칭으로 대신한다.
 *  · 정렬: 우선순위 A → B → C → null, 그다음 `sort: 'target'` 이면 목표 연도(`targetYear`,
 *    없으면 `targetTime` 앞 4자리) · `targetTime` 오름차순(미지정은 맨 뒤),
 *    기본 `'updated'` 이면 최신 수정순(`updatedAt` 내림).
 */
export async function listBucketItems(filter: BucketListFilter = {}): Promise<BucketItem[]> {
  const f = filter ?? {};
  const rawTargetYear = f.targetYear ?? null;
  let targetYearMode: 'any' | 'none' | number = 'any';
  if (rawTargetYear === 'none') targetYearMode = 'none';
  else if (rawTargetYear !== null) {
    const validYear = assertTargetYear(rawTargetYear);
    if (validYear === null) throw new TypeError(`유효하지 않은 목표 연도(targetYear)입니다: ${String(rawTargetYear)}`);
    targetYearMode = validYear;
  }
  const statusFilter = f.status ?? null;
  if (statusFilter !== null) assertStatus(statusFilter);

  let priorityMode: 'any' | 'none' | 'A' | 'B' | 'C' = 'any';
  const rawPriority = f.priority;
  if (rawPriority === null || rawPriority === undefined || rawPriority === 'any') priorityMode = 'any';
  else if (rawPriority === 'none') priorityMode = 'none';
  else priorityMode = assertPriority(rawPriority) as 'A' | 'B' | 'C';

  const sort: BucketSortOrder = f.sort === 'target' ? 'target' : 'updated';
  const query = typeof f.query === 'string' ? f.query.trim() : '';
  const queryTokens = query ? tokenizeNouns(query) : [];

  await ensureBucketTokenIndexFresh();
  const backend = await getBackend();
  let items: BucketItem[];

  if (queryTokens.length > 0) {
    const records = await backend.getAllTokenRecords();
    const byLower = new Map<string, string[]>();
    for (const rec of records) {
      const key = rec.token.toLowerCase();
      const prevIds = byLower.get(key);
      if (prevIds) prevIds.push(...rec.ids);
      else byLower.set(key, rec.ids.slice());
    }
    let allowed: Set<string> | null = null;
    for (const token of queryTokens) {
      const ids = byLower.get(token.toLowerCase());
      if (!ids || ids.length === 0) return [];
      const set = new Set(ids);
      if (allowed === null) allowed = set;
      else {
        const prevAllowed: Set<string> = allowed;
        allowed = new Set(Array.from(prevAllowed).filter((id: string) => set.has(id)));
      }
      if (allowed.size === 0) return [];
    }
    const allowedFinal = allowed ?? new Set<string>();
    const wantedLower = queryTokens.map((t) => t.toLowerCase());
    const all = await backend.getAllItems();
    items = all.filter((item) => {
      if (!allowedFinal.has(item.id)) return false;
      // 역색인이 오래됐더라도 항목 tokens 로 한 번 더 확인한다.
      const own = item.tokens.map((t) => t.toLowerCase());
      return wantedLower.every((t) => own.includes(t));
    });
  } else if (query) {
    const needle = query.toLowerCase();
    const all = await backend.getAllItems();
    items = all.filter((item) => bucketHaystack(item).includes(needle));
  } else {
    items = await backend.getAllItems();
  }

  items = items.filter((item) => {
    if (targetYearMode === 'none') {
      if (item.targetYear !== null) return false;
    } else if (targetYearMode !== 'any' && item.targetYear !== targetYearMode) {
      return false;
    }
    if (statusFilter !== null && item.status !== statusFilter) return false;
    if (priorityMode === 'none') {
      if (item.priority !== null) return false;
    } else if (priorityMode !== 'any' && item.priority !== priorityMode) {
      return false;
    }
    return true;
  });

  items.sort((a, b) => {
    const p = priorityOrder(a.priority) - priorityOrder(b.priority);
    if (p !== 0) return p;
    if (sort === 'target') {
      const ya = a.targetYear ?? parseBucketTargetYear(a.smart.targetTime);
      const yb = b.targetYear ?? parseBucketTargetYear(b.smart.targetTime);
      if (ya !== yb) {
        if (ya === null) return 1;
        if (yb === null) return -1;
        return ya - yb;
      }
      const ta = a.smart.targetTime || '\uffff';
      const tb = b.smart.targetTime || '\uffff';
      if (ta !== tb) return ta < tb ? -1 : 1;
    }
    if (a.updatedAt !== b.updatedAt) return b.updatedAt - a.updatedAt;
    if (a.createdAt !== b.createdAt) return b.createdAt - a.createdAt;
    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
  });

  return items.map(cloneBucketItem);
}

/** 역색인 기반 자주 쓰인 명사 토큰 Top N — count 내림차순, 같으면 토큰 알파벳순 */
export async function getTopBucketTokens(limit = 20): Promise<BucketTokenCount[]> {
  await ensureBucketTokenIndexFresh();
  const backend = await getBackend();
  const records = await backend.getAllTokenRecords();
  const max = Number.isFinite(limit) ? Math.max(0, Math.floor(limit)) : 20;
  if (max === 0) return [];
  return records
    .filter((r) => Array.isArray(r.ids) && r.ids.length > 0)
    .map((r) => ({ token: r.token, count: r.ids.length }))
    .sort((a, b) => b.count - a.count || a.token.localeCompare(b.token))
    .slice(0, max);
}

/**
 * 연도별 항목 수 — 실제 데이터에 있는 연도만 오름차순으로 동적 집계한다(5년 구간 없음).
 *  · `years`: `[{ year, count }]` 연도 오름차순
 *  · `unset`: 목표 연도 미지정(`targetYear === null`) 건수
 *  · `total`: 항목 전체 건수 (상태 무관)
 */
export async function countBucketByYear(): Promise<BucketYearSummary> {
  await ensureBucketTokenIndexFresh();
  const backend = await getBackend();
  const items = await backend.getAllItems();
  const counts = new Map<number, number>();
  let unset = 0;
  for (const item of items) {
    if (item.targetYear === null) unset += 1;
    else counts.set(item.targetYear, (counts.get(item.targetYear) ?? 0) + 1);
  }
  const years = Array.from(counts.entries())
    .map(([year, count]) => ({ year, count }))
    .sort((a, b) => a.year - b.year);
  return { total: items.length, unset, years };
}
