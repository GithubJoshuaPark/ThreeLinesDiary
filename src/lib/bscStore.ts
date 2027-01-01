/**
 * Personal BSC 저장소 — PR #89
 *
 * 순수 기반 계층(아직 어떤 뷰도 import 하지 않는다 · UI 연결은 PR #90).
 * `src/lib/bucketStore.ts` · `src/lib/timesheetStore.ts` 패턴을 그대로 따른다.
 *
 *  · 전용 IndexedDB **`tld_bsc_v1`** (버전 1) — 기존 `tld_bucket_v1`·`tld_timesheet_v1` 등과 완전 분리.
 *  · Object stores (전부 keyPath: `id`)
 *      - `meta`        — `{ id: 'root', ...BscUserRoot }` (schemaVersion · activePeriodKey · updatedAt)
 *      - `templates`   — `BscTemplate` (사용자 커스텀 템플릿 · id `tpl_...`)
 *      - `containers`  — `BscContainer` (id = periodKey · 예: "2027")
 *      - `objectives`  — `BscObjective` (id `obj_...` · 로컬 레코드는 상위 `periodKey` 를 함께 듦)
 *      - `reviews`     — `BscReview` (id = reviewKey · 예: "2027-Q1")
 *  · IndexedDB 미지원·차단(사파리 프라이빗·임베드 등) 환경은 인메모리 + `localStorage`
 *    키 `tld_bsc_fallback_v1` 자동 미러로 안전 폴백한다.
 *  · 지연 초기화 — 모듈을 import 하는 것만으로 DB 를 열지 않는다(첫 API 호출에서 연다).
 *    Firebase SDK 도 동기화 함수를 처음 부를 때만 gstatic CDN 에서 동적 import 한다.
 *
 *  Firestore `pbsc/{uid}` 동기화 어댑터 (HQ PR #58 구조와 동일)
 *    pbsc/{uid}                          ← BscUserRoot: { schemaVersion, activePeriodKey?, updatedAt }
 *     ├── templates/{templateId}         ← BscTemplate
 *     ├── containers/{periodKey}         ← BscContainer
 *     │    └── objectives/{objectiveId}  ← BscObjective (id·periodKey 는 문서에 넣지 않음 — 경로가 가리킨다)
 *     └── reviews/{reviewKey}            ← BscReview (id 는 문서에 넣지 않음 — 문서 ID 가 reviewKey)
 *    · 모든 동기화 함수는 예외를 던지지 않고 `{ synced, reason? }` 를 돌려준다 —
 *      비로그인(`not-signed-in`)·오프라인(`offline`)이면 조용히 로컬만 유지한다.
 *    · `pullPbscFromFirestore` 는 `updatedAt` 최신 우선(LWW)으로 로컬에 병합한다.
 *
 *  P0-2 — **파생 쓰기는 정본 `updatedAt` 불가침**:
 *    · `updatedAt` 은 "사용자가 목표를 마지막으로 편집한 시각"이며 기기 간 LWW 의 유일한 기준이다.
 *    · 스티커 rollup 이 동기화하는 `currentValue` 는 파생 값이므로 `putObjectiveDerived`(로컬 · `updatedAt` 보존)와
 *      `pushObjectiveDerivedToFirestore`(`updateDoc` 로 `{ currentValue }` 한 필드만 부분 패치)만 쓴다.
 *      파생 값이 `updatedAt` 을 올리면 오프라인 기기의 낡은 사본이 다른 기기의 편집(제목·목표값·연결)을 덮어쓴다.
 */
import {
  BSC_DEFAULT_CYCLE_RULE,
  BSC_OBJECTIVE_ROLLUP_RULE_VERSION,
  BSC_SCHEMA_VERSION,
  buildBscPerspectiveRegistry,
  buildReviewKey,
  createBscId,
  isBscContainerStatus,
  isBscMeasureType,
  isBscReviewQuarter,
  isBscSignal,
  isKnownBscPerspectiveKey,
  isValidPeriodKey,
  isValidReviewKey,
  normalizeBscCycleRule,
  normalizeBscObjectiveTarget,
  normalizeBscPerspectiveDefs,
  normalizeBscPerspectiveKey,
  normalizeLinkedBucketIds,
  parseReviewKey,
  resolveBscPerspectiveKey,
  type BscContainer,
  type BscContainerInput,
  type BscMeasureType,
  type BscObjective,
  type BscObjectiveInput,
  type BscObjectiveTarget,
  type BscReview,
  type BscReviewInput,
  type BscReviewQuarter,
  type BscSignal,
  type BscTemplate,
  type BscTemplateInput,
  type BscUserRoot,
} from '../types/bsc';
import {
  cloneBscPerspectiveDefs,
  cloneBscTemplate,
  getBuiltInTemplates,
  isBuiltInTemplateId,
} from './bscTemplates';
import { normalizeStickerDefinition, type StickerDefinition } from '../types/sticker';
import { normalizeRuleVersion } from '../types/ruleVersion';
import { FIREBASE_CDN, FIREBASE_CONFIG } from './firebaseConfig';
import TldFirebaseAuth from './firebaseAuth';

export const BSC_DB_NAME = 'tld_bsc_v1';
export const BSC_DB_VERSION = 1;
export const BSC_META_STORE = 'meta';
export const BSC_TEMPLATES_STORE = 'templates';
export const BSC_CONTAINERS_STORE = 'containers';
export const BSC_OBJECTIVES_STORE = 'objectives';
export const BSC_REVIEWS_STORE = 'reviews';
export const BSC_FALLBACK_KEY = 'tld_bsc_fallback_v1';
export const BSC_ROOT_RECORD_ID = 'root';

const IDB_OPEN_TIMEOUT_MS = 2000;

/* ── 백엔드 인터페이스 ─────────────────────────────────── */

interface BscBackend {
  readonly kind: 'indexeddb' | 'fallback';
  getRoot(): Promise<BscUserRoot | null>;
  putRoot(root: BscUserRoot): Promise<void>;

  getTemplate(id: string): Promise<BscTemplate | null>;
  getAllTemplates(): Promise<BscTemplate[]>;
  putTemplate(template: BscTemplate): Promise<void>;
  deleteTemplate(id: string): Promise<void>;

  getContainer(periodKey: string): Promise<BscContainer | null>;
  getAllContainers(): Promise<BscContainer[]>;
  putContainer(container: BscContainer): Promise<void>;
  /** 컨테이너 + 하위 objectives + 같은 기간 reviews 를 한 IndexedDB 트랜잭션에서 연쇄 삭제 */
  deleteContainerCascade(periodKey: string): Promise<void>;

  getObjective(id: string): Promise<BscObjective | null>;
  getAllObjectives(): Promise<BscObjective[]>;
  putObjective(objective: BscObjective): Promise<void>;
  deleteObjective(id: string): Promise<void>;

  getReview(id: string): Promise<BscReview | null>;
  getAllReviews(): Promise<BscReview[]>;
  putReview(review: BscReview): Promise<void>;
  deleteReview(id: string): Promise<void>;
}

/* ── 레코드 정규화 · 복제 ─────────────────────────────── */

function toFiniteNumber(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  return null;
}

function normalizeRootRecord(raw: unknown): BscUserRoot | null {
  if (!raw || typeof raw !== 'object') return null;
  const rec = raw as Record<string, unknown>;
  const out: BscUserRoot = {
    schemaVersion: BSC_SCHEMA_VERSION,
    updatedAt: toFiniteNumber(rec.updatedAt) ?? 0,
  };
  if (isValidPeriodKey(rec.activePeriodKey)) out.activePeriodKey = rec.activePeriodKey;
  return out;
}

function cloneRoot(root: BscUserRoot): BscUserRoot {
  const out: BscUserRoot = { schemaVersion: BSC_SCHEMA_VERSION, updatedAt: root.updatedAt };
  if (isValidPeriodKey(root.activePeriodKey)) out.activePeriodKey = root.activePeriodKey;
  return out;
}

function normalizeTemplateRecord(raw: unknown): BscTemplate | null {
  if (!raw || typeof raw !== 'object') return null;
  const rec = raw as Record<string, unknown>;
  const id = typeof rec.id === 'string' ? rec.id.trim() : '';
  if (!id) return null;
  const createdAt = toFiniteNumber(rec.createdAt) ?? 0;
  const updatedAt = toFiniteNumber(rec.updatedAt) ?? createdAt;
  return {
    id,
    titleKey: typeof rec.titleKey === 'string' ? rec.titleKey.trim() : '',
    descKey: typeof rec.descKey === 'string' ? rec.descKey.trim() : '',
    defaultTitle: typeof rec.defaultTitle === 'string' ? rec.defaultTitle : '',
    defaultDesc: typeof rec.defaultDesc === 'string' ? rec.defaultDesc : '',
    cycleRule: normalizeBscCycleRule(rec.cycleRule),
    perspectiveDefs: normalizeBscPerspectiveDefs(rec.perspectiveDefs),
    builtIn: rec.builtIn === true,
    order: toFiniteNumber(rec.order) ?? 0,
    createdAt,
    updatedAt,
  };
}

function normalizeContainerRecord(raw: unknown): BscContainer | null {
  if (!raw || typeof raw !== 'object') return null;
  const rec = raw as Record<string, unknown>;
  const periodKeyRaw =
    typeof rec.periodKey === 'string' ? rec.periodKey : typeof rec.id === 'string' ? rec.id : '';
  if (!isValidPeriodKey(periodKeyRaw)) return null;
  const createdAt = toFiniteNumber(rec.createdAt) ?? 0;
  const updatedAt = toFiniteNumber(rec.updatedAt) ?? createdAt;
  return {
    id: periodKeyRaw,
    periodKey: periodKeyRaw,
    title: typeof rec.title === 'string' ? rec.title : periodKeyRaw,
    themeLine: typeof rec.themeLine === 'string' ? rec.themeLine : '',
    cycleRule: normalizeBscCycleRule(rec.cycleRule),
    perspectiveDefs: normalizeBscPerspectiveDefs(rec.perspectiveDefs),
    sourceTemplateId: typeof rec.sourceTemplateId === 'string' ? rec.sourceTemplateId : null,
    status: isBscContainerStatus(rec.status) ? rec.status : 'active',
    createdAt,
    updatedAt,
  };
}

function cloneContainer(container: BscContainer): BscContainer {
  return {
    id: container.id,
    periodKey: container.periodKey,
    title: container.title,
    themeLine: container.themeLine,
    cycleRule: normalizeBscCycleRule(container.cycleRule),
    perspectiveDefs: cloneBscPerspectiveDefs(container.perspectiveDefs),
    sourceTemplateId: container.sourceTemplateId ?? null,
    status: container.status,
    createdAt: container.createdAt,
    updatedAt: container.updatedAt,
  };
}

function normalizeObjectiveRecord(raw: unknown, periodKeyHint?: string): BscObjective | null {
  if (!raw || typeof raw !== 'object') return null;
  const rec = raw as Record<string, unknown>;
  const id = typeof rec.id === 'string' ? rec.id.trim() : '';
  if (!id) return null;
  const periodKey = isValidPeriodKey(rec.periodKey)
    ? rec.periodKey
    : isValidPeriodKey(periodKeyHint)
      ? periodKeyHint
      : '';
  if (!periodKey) return null;
  const createdAt = toFiniteNumber(rec.createdAt) ?? 0;
  const updatedAt = toFiniteNumber(rec.updatedAt) ?? createdAt;
  const out: BscObjective = {
    id,
    periodKey,
    perspectiveKey: typeof rec.perspectiveKey === 'string' ? rec.perspectiveKey.trim() : '',
    title: typeof rec.title === 'string' ? rec.title : '',
    measureType: isBscMeasureType(rec.measureType) ? rec.measureType : 'signal',
    target: normalizeBscObjectiveTarget(rec.target),
    linkedBucketIds: normalizeLinkedBucketIds(rec.linkedBucketIds),
    order: toFiniteNumber(rec.order) ?? 0,
    createdAt,
    updatedAt,
  };
  /* PR #91 — 선택 필드(기존 레코드에는 없음): 스티커 정의 · 스티커 집계 현재 값 */
  const sticker = normalizeStickerDefinition(rec.sticker);
  if (sticker) out.sticker = sticker;
  const currentValue = toFiniteNumber(rec.currentValue);
  if (currentValue !== null) out.currentValue = currentValue;
  /* P1-C — 파생 값 규칙 버전(RuleVersionedProjection): 없으면 레거시(재계산 대상) */
  const ruleVersion = normalizeRuleVersion(rec.ruleVersion);
  if (ruleVersion !== null) out.ruleVersion = ruleVersion;
  return out;
}

function cloneStickerDefinition(sticker: StickerDefinition): StickerDefinition {
  return {
    ...sticker,
    ownerRef: { ...sticker.ownerRef },
    rule: { ...sticker.rule },
  };
}

function cloneObjective(objective: BscObjective): BscObjective {
  const out: BscObjective = {
    id: objective.id,
    periodKey: objective.periodKey,
    perspectiveKey: objective.perspectiveKey,
    title: objective.title,
    measureType: objective.measureType,
    target: objective.target ? { ...objective.target } : null,
    linkedBucketIds: objective.linkedBucketIds.slice(),
    order: objective.order,
    createdAt: objective.createdAt,
    updatedAt: objective.updatedAt,
  };
  if (objective.sticker) out.sticker = cloneStickerDefinition(objective.sticker);
  if (typeof objective.currentValue === 'number' && Number.isFinite(objective.currentValue)) {
    out.currentValue = objective.currentValue;
  }
  if (typeof objective.ruleVersion === 'number' && Number.isFinite(objective.ruleVersion)) {
    out.ruleVersion = objective.ruleVersion;
  }
  return out;
}

function normalizeSignals(raw: unknown): Record<string, BscSignal> {
  const out: Record<string, BscSignal> = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  for (const [objectiveId, value] of Object.entries(raw as Record<string, unknown>)) {
    if (!objectiveId || !isBscSignal(value)) continue;
    out[objectiveId] = value;
  }
  return out;
}

function normalizeMetrics(raw: unknown): Record<string, number> {
  const out: Record<string, number> = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  for (const [objectiveId, value] of Object.entries(raw as Record<string, unknown>)) {
    if (!objectiveId || typeof value !== 'number' || !Number.isFinite(value)) continue;
    out[objectiveId] = value;
  }
  return out;
}

function normalizeReviewRecord(raw: unknown, reviewKeyHint?: string): BscReview | null {
  if (!raw || typeof raw !== 'object') return null;
  const rec = raw as Record<string, unknown>;
  let key = '';
  let parsed: { periodKey: string; quarter: BscReviewQuarter } | null = null;
  for (const candidate of [rec.id, rec.reviewKey, reviewKeyHint]) {
    const p = parseReviewKey(candidate);
    if (p) {
      parsed = p;
      key = candidate as string;
      break;
    }
  }
  if (!parsed && isValidPeriodKey(rec.periodKey) && isBscReviewQuarter(rec.quarter)) {
    parsed = { periodKey: rec.periodKey, quarter: rec.quarter };
    key = buildReviewKey(parsed.periodKey, parsed.quarter);
  }
  if (!parsed) return null;
  const review: BscReview = {
    id: key,
    periodKey: parsed.periodKey,
    quarter: parsed.quarter,
    signals: normalizeSignals(rec.signals),
    reflection: typeof rec.reflection === 'string' ? rec.reflection : '',
    updatedAt: toFiniteNumber(rec.updatedAt) ?? 0,
  };
  const metrics = normalizeMetrics(rec.metrics);
  if (Object.keys(metrics).length > 0) review.metrics = metrics;
  return review;
}

function cloneReview(review: BscReview): BscReview {
  const out: BscReview = {
    id: review.id,
    periodKey: review.periodKey,
    quarter: review.quarter,
    signals: { ...review.signals },
    reflection: review.reflection,
    updatedAt: review.updatedAt,
  };
  if (review.metrics && Object.keys(review.metrics).length > 0) {
    out.metrics = { ...review.metrics };
  }
  return out;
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
function openBscDb(timeoutMs = IDB_OPEN_TIMEOUT_MS): Promise<IDBDatabase> {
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
      req = indexedDB.open(BSC_DB_NAME, BSC_DB_VERSION);
    } catch (e) {
      finish(e instanceof Error ? e : new Error(String(e)));
      return;
    }
    req.onupgradeneeded = () => {
      const db = req.result;
      for (const name of [
        BSC_META_STORE,
        BSC_TEMPLATES_STORE,
        BSC_CONTAINERS_STORE,
        BSC_OBJECTIVES_STORE,
        BSC_REVIEWS_STORE,
      ]) {
        if (!db.objectStoreNames.contains(name)) {
          db.createObjectStore(name, { keyPath: 'id' });
        }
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

function createIdbBackend(db: IDBDatabase): BscBackend {
  const getRoot = async (): Promise<BscUserRoot | null> => {
    const tx = db.transaction(BSC_META_STORE, 'readonly');
    const rec = await requestToPromise(tx.objectStore(BSC_META_STORE).get(BSC_ROOT_RECORD_ID));
    return rec ? normalizeRootRecord(rec) : null;
  };

  const putRoot = async (root: BscUserRoot): Promise<void> => {
    const tx = db.transaction(BSC_META_STORE, 'readwrite');
    const done = transactionDone(tx);
    tx.objectStore(BSC_META_STORE).put({ id: BSC_ROOT_RECORD_ID, ...cloneRoot(root) });
    await done;
  };

  const getTemplate = async (id: string): Promise<BscTemplate | null> => {
    const tx = db.transaction(BSC_TEMPLATES_STORE, 'readonly');
    const rec = await requestToPromise(tx.objectStore(BSC_TEMPLATES_STORE).get(id));
    return normalizeTemplateRecord(rec);
  };

  const getAllTemplates = async (): Promise<BscTemplate[]> => {
    const tx = db.transaction(BSC_TEMPLATES_STORE, 'readonly');
    const recs = await requestToPromise(tx.objectStore(BSC_TEMPLATES_STORE).getAll());
    const out: BscTemplate[] = [];
    for (const rec of Array.isArray(recs) ? recs : []) {
      const t = normalizeTemplateRecord(rec);
      if (t) out.push(t);
    }
    return out;
  };

  const putTemplate = async (template: BscTemplate): Promise<void> => {
    const tx = db.transaction(BSC_TEMPLATES_STORE, 'readwrite');
    const done = transactionDone(tx);
    tx.objectStore(BSC_TEMPLATES_STORE).put(cloneBscTemplate(template));
    await done;
  };

  const deleteTemplate = async (id: string): Promise<void> => {
    const tx = db.transaction(BSC_TEMPLATES_STORE, 'readwrite');
    const done = transactionDone(tx);
    tx.objectStore(BSC_TEMPLATES_STORE).delete(id);
    await done;
  };

  const getContainer = async (periodKey: string): Promise<BscContainer | null> => {
    const tx = db.transaction(BSC_CONTAINERS_STORE, 'readonly');
    const rec = await requestToPromise(tx.objectStore(BSC_CONTAINERS_STORE).get(periodKey));
    return normalizeContainerRecord(rec);
  };

  const getAllContainers = async (): Promise<BscContainer[]> => {
    const tx = db.transaction(BSC_CONTAINERS_STORE, 'readonly');
    const recs = await requestToPromise(tx.objectStore(BSC_CONTAINERS_STORE).getAll());
    const out: BscContainer[] = [];
    for (const rec of Array.isArray(recs) ? recs : []) {
      const c = normalizeContainerRecord(rec);
      if (c) out.push(c);
    }
    return out;
  };

  const putContainer = async (container: BscContainer): Promise<void> => {
    const tx = db.transaction(BSC_CONTAINERS_STORE, 'readwrite');
    const done = transactionDone(tx);
    tx.objectStore(BSC_CONTAINERS_STORE).put(cloneContainer(container));
    await done;
  };

  const deleteContainerCascade = async (periodKey: string): Promise<void> => {
    const tx = db.transaction(
      [BSC_CONTAINERS_STORE, BSC_OBJECTIVES_STORE, BSC_REVIEWS_STORE],
      'readwrite',
    );
    const done = transactionDone(tx);
    const containersStore = tx.objectStore(BSC_CONTAINERS_STORE);
    const objectivesStore = tx.objectStore(BSC_OBJECTIVES_STORE);
    const reviewsStore = tx.objectStore(BSC_REVIEWS_STORE);
    containersStore.delete(periodKey);
    const objectiveRecs = await requestToPromise(objectivesStore.getAll());
    for (const rec of Array.isArray(objectiveRecs) ? objectiveRecs : []) {
      const objective = normalizeObjectiveRecord(rec);
      if (objective && objective.periodKey === periodKey) objectivesStore.delete(objective.id);
    }
    const reviewRecs = await requestToPromise(reviewsStore.getAll());
    for (const rec of Array.isArray(reviewRecs) ? reviewRecs : []) {
      const review = normalizeReviewRecord(rec);
      if (review && review.periodKey === periodKey) reviewsStore.delete(review.id);
    }
    await done;
  };

  const getObjective = async (id: string): Promise<BscObjective | null> => {
    const tx = db.transaction(BSC_OBJECTIVES_STORE, 'readonly');
    const rec = await requestToPromise(tx.objectStore(BSC_OBJECTIVES_STORE).get(id));
    return normalizeObjectiveRecord(rec);
  };

  const getAllObjectives = async (): Promise<BscObjective[]> => {
    const tx = db.transaction(BSC_OBJECTIVES_STORE, 'readonly');
    const recs = await requestToPromise(tx.objectStore(BSC_OBJECTIVES_STORE).getAll());
    const out: BscObjective[] = [];
    for (const rec of Array.isArray(recs) ? recs : []) {
      const o = normalizeObjectiveRecord(rec);
      if (o) out.push(o);
    }
    return out;
  };

  const putObjective = async (objective: BscObjective): Promise<void> => {
    const tx = db.transaction(BSC_OBJECTIVES_STORE, 'readwrite');
    const done = transactionDone(tx);
    tx.objectStore(BSC_OBJECTIVES_STORE).put(cloneObjective(objective));
    await done;
  };

  const deleteObjective = async (id: string): Promise<void> => {
    const tx = db.transaction(BSC_OBJECTIVES_STORE, 'readwrite');
    const done = transactionDone(tx);
    tx.objectStore(BSC_OBJECTIVES_STORE).delete(id);
    await done;
  };

  const getReview = async (id: string): Promise<BscReview | null> => {
    const tx = db.transaction(BSC_REVIEWS_STORE, 'readonly');
    const rec = await requestToPromise(tx.objectStore(BSC_REVIEWS_STORE).get(id));
    return normalizeReviewRecord(rec);
  };

  const getAllReviews = async (): Promise<BscReview[]> => {
    const tx = db.transaction(BSC_REVIEWS_STORE, 'readonly');
    const recs = await requestToPromise(tx.objectStore(BSC_REVIEWS_STORE).getAll());
    const out: BscReview[] = [];
    for (const rec of Array.isArray(recs) ? recs : []) {
      const r = normalizeReviewRecord(rec);
      if (r) out.push(r);
    }
    return out;
  };

  const putReview = async (review: BscReview): Promise<void> => {
    const tx = db.transaction(BSC_REVIEWS_STORE, 'readwrite');
    const done = transactionDone(tx);
    tx.objectStore(BSC_REVIEWS_STORE).put(cloneReview(review));
    await done;
  };

  const deleteReview = async (id: string): Promise<void> => {
    const tx = db.transaction(BSC_REVIEWS_STORE, 'readwrite');
    const done = transactionDone(tx);
    tx.objectStore(BSC_REVIEWS_STORE).delete(id);
    await done;
  };

  return {
    kind: 'indexeddb',
    getRoot,
    putRoot,
    getTemplate,
    getAllTemplates,
    putTemplate,
    deleteTemplate,
    getContainer,
    getAllContainers,
    putContainer,
    deleteContainerCascade,
    getObjective,
    getAllObjectives,
    putObjective,
    deleteObjective,
    getReview,
    getAllReviews,
    putReview,
    deleteReview,
  };
}

/* ── 폴백 백엔드 (인메모리 + localStorage 자동 미러) ─────── */

interface FallbackSnapshot {
  root: BscUserRoot | null;
  templates: BscTemplate[];
  containers: BscContainer[];
  objectives: BscObjective[];
  reviews: BscReview[];
}

function readFallbackSnapshot(): FallbackSnapshot {
  const empty: FallbackSnapshot = {
    root: null,
    templates: [],
    containers: [],
    objectives: [],
    reviews: [],
  };
  try {
    if (typeof localStorage === 'undefined' || !localStorage) return empty;
    const raw = localStorage.getItem(BSC_FALLBACK_KEY);
    if (!raw) return empty;
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (!parsed || typeof parsed !== 'object') return empty;
    const out: FallbackSnapshot = empty;
    out.root = normalizeRootRecord(parsed.root);
    if (Array.isArray(parsed.templates)) {
      for (const entry of parsed.templates) {
        const t = normalizeTemplateRecord(entry);
        if (t && !isBuiltInTemplateId(t.id)) out.templates.push(t);
      }
    }
    if (Array.isArray(parsed.containers)) {
      for (const entry of parsed.containers) {
        const c = normalizeContainerRecord(entry);
        if (c) out.containers.push(c);
      }
    }
    if (Array.isArray(parsed.objectives)) {
      for (const entry of parsed.objectives) {
        const o = normalizeObjectiveRecord(entry);
        if (o) out.objectives.push(o);
      }
    }
    if (Array.isArray(parsed.reviews)) {
      for (const entry of parsed.reviews) {
        const r = normalizeReviewRecord(entry);
        if (r) out.reviews.push(r);
      }
    }
    return out;
  } catch {
    // 손상된 폴백 데이터는 무시한다.
    return empty;
  }
}

function writeFallbackSnapshot(snapshot: FallbackSnapshot): void {
  try {
    if (typeof localStorage === 'undefined' || !localStorage) return;
    localStorage.setItem(
      BSC_FALLBACK_KEY,
      JSON.stringify({
        version: 1,
        root: snapshot.root,
        templates: snapshot.templates,
        containers: snapshot.containers,
        objectives: snapshot.objectives,
        reviews: snapshot.reviews,
      }),
    );
  } catch {
    // 저장 공간 부족·프라이빗 차단 — 인메모리 상태는 그대로 유지한다.
  }
}

function createFallbackBackend(): BscBackend {
  let loaded = false;
  let root: BscUserRoot | null = null;
  const templates = new Map<string, BscTemplate>();
  const containers = new Map<string, BscContainer>();
  const objectives = new Map<string, BscObjective>();
  const reviews = new Map<string, BscReview>();

  const ensureLoaded = () => {
    if (loaded) return;
    loaded = true;
    const snap = readFallbackSnapshot();
    root = snap.root;
    for (const t of snap.templates) templates.set(t.id, cloneBscTemplate(t));
    for (const c of snap.containers) containers.set(c.periodKey, cloneContainer(c));
    for (const o of snap.objectives) objectives.set(o.id, cloneObjective(o));
    for (const r of snap.reviews) reviews.set(r.id, cloneReview(r));
  };

  const persist = () => {
    writeFallbackSnapshot({
      root: root ? cloneRoot(root) : null,
      templates: Array.from(templates.values()).map(cloneBscTemplate),
      containers: Array.from(containers.values()).map(cloneContainer),
      objectives: Array.from(objectives.values()).map(cloneObjective),
      reviews: Array.from(reviews.values()).map(cloneReview),
    });
  };

  return {
    kind: 'fallback',
    async getRoot() {
      ensureLoaded();
      return root ? cloneRoot(root) : null;
    },
    async putRoot(next) {
      ensureLoaded();
      root = cloneRoot(next);
      persist();
    },
    async getTemplate(id) {
      ensureLoaded();
      const t = templates.get(id);
      return t ? cloneBscTemplate(t) : null;
    },
    async getAllTemplates() {
      ensureLoaded();
      return Array.from(templates.values()).map(cloneBscTemplate);
    },
    async putTemplate(template) {
      ensureLoaded();
      templates.set(template.id, cloneBscTemplate(template));
      persist();
    },
    async deleteTemplate(id) {
      ensureLoaded();
      templates.delete(id);
      persist();
    },
    async getContainer(periodKey) {
      ensureLoaded();
      const c = containers.get(periodKey);
      return c ? cloneContainer(c) : null;
    },
    async getAllContainers() {
      ensureLoaded();
      return Array.from(containers.values()).map(cloneContainer);
    },
    async putContainer(container) {
      ensureLoaded();
      containers.set(container.periodKey, cloneContainer(container));
      persist();
    },
    async deleteContainerCascade(periodKey) {
      ensureLoaded();
      containers.delete(periodKey);
      for (const o of Array.from(objectives.values())) {
        if (o.periodKey === periodKey) objectives.delete(o.id);
      }
      for (const r of Array.from(reviews.values())) {
        if (r.periodKey === periodKey) reviews.delete(r.id);
      }
      persist();
    },
    async getObjective(id) {
      ensureLoaded();
      const o = objectives.get(id);
      return o ? cloneObjective(o) : null;
    },
    async getAllObjectives() {
      ensureLoaded();
      return Array.from(objectives.values()).map(cloneObjective);
    },
    async putObjective(objective) {
      ensureLoaded();
      objectives.set(objective.id, cloneObjective(objective));
      persist();
    },
    async deleteObjective(id) {
      ensureLoaded();
      objectives.delete(id);
      persist();
    },
    async getReview(id) {
      ensureLoaded();
      const r = reviews.get(id);
      return r ? cloneReview(r) : null;
    },
    async getAllReviews() {
      ensureLoaded();
      return Array.from(reviews.values()).map(cloneReview);
    },
    async putReview(review) {
      ensureLoaded();
      reviews.set(review.id, cloneReview(review));
      persist();
    },
    async deleteReview(id) {
      ensureLoaded();
      reviews.delete(id);
      persist();
    },
  };
}

/* ── 백엔드 지연 초기화 ────────────────────────────────── */

let backendPromise: Promise<BscBackend> | null = null;

async function initBackend(): Promise<BscBackend> {
  try {
    if (typeof indexedDB === 'undefined' || !indexedDB) return createFallbackBackend();
    const db = await openBscDb();
    return createIdbBackend(db);
  } catch {
    return createFallbackBackend();
  }
}

function getBackend(): Promise<BscBackend> {
  if (!backendPromise) backendPromise = initBackend();
  return backendPromise;
}

/* ── 로컬 CRUD: 사용자 루트 ───────────────────────────── */

/** 사용자 루트 — 아직 없으면 `{ schemaVersion: 1, updatedAt: 0 }` */
export async function getUserRoot(): Promise<BscUserRoot> {
  const backend = await getBackend();
  const root = normalizeRootRecord(await backend.getRoot());
  return root ?? { schemaVersion: BSC_SCHEMA_VERSION, updatedAt: 0 };
}

/**
 * 활성 기간(`activePeriodKey`) 설정 — `null`/빈 문자열이면 해제.
 * 형식이 잘못된 periodKey 는 `RangeError`.
 */
export async function setActivePeriodKey(periodKey: string | null | undefined): Promise<BscUserRoot> {
  const backend = await getBackend();
  const now = Date.now();
  let next: BscUserRoot;
  if (periodKey === null || periodKey === undefined || periodKey === '') {
    next = { schemaVersion: BSC_SCHEMA_VERSION, updatedAt: now };
  } else {
    if (!isValidPeriodKey(periodKey)) {
      throw new RangeError(`유효하지 않은 periodKey 입니다(YYYY): ${String(periodKey)}`);
    }
    next = { schemaVersion: BSC_SCHEMA_VERSION, activePeriodKey: periodKey, updatedAt: now };
  }
  await backend.putRoot(next);
  return cloneRoot(next);
}

/* ── 로컬 CRUD: 템플릿 ────────────────────────────────── */

/**
 * 템플릿 목록 — 기본은 내장 프리셋 3종(`balanced-4`·`simple-3`·`blank`) 뒤에 사용자 템플릿(최신 수정순).
 * `{ includeBuiltIn: false }` 면 사용자 템플릿만.
 */
export async function listTemplates(options: { includeBuiltIn?: boolean } = {}): Promise<BscTemplate[]> {
  const includeBuiltIn = options?.includeBuiltIn !== false;
  const backend = await getBackend();
  const stored = (await backend.getAllTemplates()).filter((t) => !isBuiltInTemplateId(t.id));
  stored.sort((a, b) => b.updatedAt - a.updatedAt || a.id.localeCompare(b.id));
  const custom = stored.map(cloneBscTemplate);
  return includeBuiltIn ? [...getBuiltInTemplates(), ...custom] : custom;
}

/**
 * 사용자 템플릿 저장(생성 · 갱신). 내장 프리셋 id 는 덮어쓸 수 없다(`RangeError`).
 * 기존 템플릿은 준 필드만 바뀌고, `perspectiveDefs` 는 깊은 복사로 정규화해 저장한다.
 */
export async function putTemplate(input: BscTemplateInput): Promise<BscTemplate> {
  if (!input || typeof input !== 'object') throw new TypeError('템플릿 입력이 필요합니다');
  const backend = await getBackend();
  const rawId = typeof input.id === 'string' ? input.id.trim() : '';
  const id = rawId || createBscId('tpl');
  if (isBuiltInTemplateId(id)) {
    throw new RangeError(`내장 프리셋은 수정할 수 없습니다: ${id}`);
  }
  const prev = await backend.getTemplate(id);
  const now = Date.now();
  const next: BscTemplate = {
    id,
    titleKey:
      input.titleKey !== undefined ? String(input.titleKey ?? '').trim() : prev ? prev.titleKey : '',
    descKey:
      input.descKey !== undefined ? String(input.descKey ?? '').trim() : prev ? prev.descKey : '',
    defaultTitle:
      input.defaultTitle !== undefined
        ? String(input.defaultTitle ?? '')
        : prev
          ? prev.defaultTitle
          : '',
    defaultDesc:
      input.defaultDesc !== undefined
        ? String(input.defaultDesc ?? '')
        : prev
          ? prev.defaultDesc
          : '',
    cycleRule: normalizeBscCycleRule({
      ...(prev ? prev.cycleRule : BSC_DEFAULT_CYCLE_RULE),
      ...(input.cycleRule ?? {}),
    }),
    perspectiveDefs:
      input.perspectiveDefs !== undefined
        ? normalizeBscPerspectiveDefs(input.perspectiveDefs)
        : prev
          ? cloneBscPerspectiveDefs(prev.perspectiveDefs)
          : [],
    builtIn: false,
    order:
      typeof input.order === 'number' && Number.isFinite(input.order)
        ? Math.floor(input.order)
        : prev
          ? prev.order
          : 0,
    createdAt: prev ? prev.createdAt : (toFiniteNumber(input.createdAt) ?? now),
    updatedAt: now,
  };
  await backend.putTemplate(next);
  return cloneBscTemplate(next);
}

/** 사용자 템플릿 삭제 — 지웠으면 true. 내장 프리셋·없는 id 는 false */
export async function deleteTemplate(id: string): Promise<boolean> {
  if (typeof id !== 'string' || id.trim() === '') return false;
  const clean = id.trim();
  if (isBuiltInTemplateId(clean)) return false;
  const backend = await getBackend();
  const prev = await backend.getTemplate(clean);
  if (!prev) return false;
  await backend.deleteTemplate(clean);
  return true;
}

/* ── 로컬 CRUD: 컨테이너 ──────────────────────────────── */

/** 컨테이너 목록 — 최신 연도(periodKey 내림) → 수정 시각 내림 */
export async function listContainers(): Promise<BscContainer[]> {
  const backend = await getBackend();
  const list = await backend.getAllContainers();
  list.sort((a, b) => {
    if (a.periodKey !== b.periodKey) return a.periodKey < b.periodKey ? 1 : -1;
    if (a.updatedAt !== b.updatedAt) return b.updatedAt - a.updatedAt;
    return 0;
  });
  return list.map(cloneContainer);
}

/** 컨테이너 1건 — 없거나 periodKey 형식이 틀리면 null */
export async function getContainer(periodKey: string): Promise<BscContainer | null> {
  if (!isValidPeriodKey(periodKey)) return null;
  const backend = await getBackend();
  const container = await backend.getContainer(periodKey);
  return container ? cloneContainer(container) : null;
}

/**
 * 컨테이너 저장(생성 · 갱신). id 는 항상 `periodKey` 와 같다.
 * 기존 컨테이너는 준 필드만 바뀌고, `perspectiveDefs` 는 깊은 복사로 정규화해 저장한다.
 */
export async function putContainer(input: BscContainerInput): Promise<BscContainer> {
  if (!input || typeof input !== 'object') throw new TypeError('컨테이너 입력이 필요합니다');
  if (!isValidPeriodKey(input.periodKey)) {
    throw new RangeError(`유효하지 않은 periodKey 입니다(YYYY): ${String(input.periodKey)}`);
  }
  if (input.status !== undefined && !isBscContainerStatus(input.status)) {
    throw new TypeError(`유효하지 않은 상태입니다: ${String(input.status)}`);
  }
  const backend = await getBackend();
  const periodKey = input.periodKey;
  const prev = await backend.getContainer(periodKey);
  const now = Date.now();
  const next: BscContainer = {
    id: periodKey,
    periodKey,
    title:
      input.title !== undefined ? String(input.title ?? '') : prev ? prev.title : periodKey,
    themeLine:
      input.themeLine !== undefined ? String(input.themeLine ?? '') : prev ? prev.themeLine : '',
    cycleRule: normalizeBscCycleRule({
      ...(prev ? prev.cycleRule : BSC_DEFAULT_CYCLE_RULE),
      ...(input.cycleRule ?? {}),
    }),
    perspectiveDefs:
      input.perspectiveDefs !== undefined
        ? normalizeBscPerspectiveDefs(input.perspectiveDefs)
        : prev
          ? cloneBscPerspectiveDefs(prev.perspectiveDefs)
          : [],
    sourceTemplateId:
      input.sourceTemplateId !== undefined
        ? typeof input.sourceTemplateId === 'string' && input.sourceTemplateId.trim() !== ''
          ? input.sourceTemplateId.trim()
          : null
        : prev
          ? (prev.sourceTemplateId ?? null)
          : null,
    status: input.status !== undefined ? input.status : prev ? prev.status : 'active',
    createdAt: prev ? prev.createdAt : (toFiniteNumber(input.createdAt) ?? now),
    updatedAt: now,
  };
  await backend.putContainer(next);
  return cloneContainer(next);
}

/** 컨테이너 삭제 — 하위 목표(objectives)와 같은 기간 회고(reviews)까지 연쇄 삭제. 지웠으면 true */
export async function deleteContainer(periodKey: string): Promise<boolean> {
  if (!isValidPeriodKey(periodKey)) return false;
  const backend = await getBackend();
  const prev = await backend.getContainer(periodKey);
  if (!prev) return false;
  await backend.deleteContainerCascade(periodKey);
  return true;
}

/* ── 로컬 CRUD: 목표(objective) ───────────────────────── */

/**
 * 목표 목록 — `periodKey` 를 주면 그 컨테이너의 목표만.
 * 정렬: periodKey 오름 → order 오름 → createdAt 오름 → id.
 */
export async function listObjectives(periodKey?: string): Promise<BscObjective[]> {
  const backend = await getBackend();
  let list = await backend.getAllObjectives();
  if (periodKey !== undefined) {
    if (!isValidPeriodKey(periodKey)) return [];
    list = list.filter((o) => o.periodKey === periodKey);
  }
  list.sort((a, b) => {
    if (a.periodKey !== b.periodKey) return a.periodKey < b.periodKey ? -1 : 1;
    if (a.order !== b.order) return a.order - b.order;
    if (a.createdAt !== b.createdAt) return a.createdAt - b.createdAt;
    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
  });
  return list.map(cloneObjective);
}

/**
 * 목표 저장(생성 · 갱신).
 *  · 부모 컨테이너(`periodKey`)가 없으면 `RangeError` · 관점 키(`perspectiveKey`)가 비면 `TypeError`
 *  · P1-B — 관점 키 검증 가드(LiveRefResolver): 컨테이너 정본 목록(`perspectiveDefs`)에 없는
 *    미등록 · 옛 키로 **새로** 저장할 때는 정본의 첫 관점으로 폴백한다(고아 관점 생성 0).
 *    단, 기존 레코드가 이미 같은 미등록 키를 들고 있으면 그대로 보존한다(기존 데이터 무손실 · 수정 가능).
 *    정본 목록이 비어 있는 컨테이너는 판단 기준이 없으므로 비어 있지 않은 키를 그대로 둔다.
 *  · 새 목표의 `order` 를 생략하면 같은 컨테이너의 마지막 order + 1
 *  · `linkedBucketIds` 는 `normalizeLinkedBucketIds`(공백 제거 · 중복 제거 · 최대 50개)로 정규화
 */
export async function putObjective(input: BscObjectiveInput): Promise<BscObjective> {
  if (!input || typeof input !== 'object') throw new TypeError('목표 입력이 필요합니다');
  if (!isValidPeriodKey(input.periodKey)) {
    throw new RangeError(`유효하지 않은 periodKey 입니다(YYYY): ${String(input.periodKey)}`);
  }
  if (input.measureType !== undefined && !isBscMeasureType(input.measureType)) {
    throw new TypeError(`유효하지 않은 측정 유형(measureType)입니다: ${String(input.measureType)}`);
  }
  const backend = await getBackend();
  const periodKey = input.periodKey;
  const container = await backend.getContainer(periodKey);
  if (!container) throw new RangeError(`컨테이너가 없습니다: ${periodKey}`);
  const rawId = typeof input.id === 'string' ? input.id.trim() : '';
  const id = rawId || createBscId('obj');
  const prev = await backend.getObjective(id);
  const requestedPerspectiveKey = normalizeBscPerspectiveKey(
    input.perspectiveKey !== undefined
      ? String(input.perspectiveKey ?? '')
      : prev
        ? prev.perspectiveKey
        : '',
  );
  if (requestedPerspectiveKey === '') throw new TypeError('관점 키(perspectiveKey)가 필요합니다');
  /* P1-B — 정본(컨테이너 perspectiveDefs)에 없는 미등록 · 옛 키는 첫 관점으로 폴백한다.
   * 기존 레코드가 같은 미등록 키를 그대로 들고 있으면 보존(수정 시 덮어쓰기 금지). */
  const perspectiveRegistry = buildBscPerspectiveRegistry(container.perspectiveDefs);
  let perspectiveKey = requestedPerspectiveKey;
  if (
    perspectiveRegistry.size > 0 &&
    !isKnownBscPerspectiveKey(requestedPerspectiveKey, perspectiveRegistry) &&
    !(prev && prev.perspectiveKey === requestedPerspectiveKey)
  ) {
    perspectiveKey =
      resolveBscPerspectiveKey(requestedPerspectiveKey, perspectiveRegistry).key ?? requestedPerspectiveKey;
  }

  const measureType: BscMeasureType =
    input.measureType !== undefined ? input.measureType : prev ? prev.measureType : 'signal';
  const target: BscObjectiveTarget | null =
    input.target !== undefined
      ? normalizeBscObjectiveTarget(input.target)
      : prev
        ? prev.target
          ? { ...prev.target }
          : null
        : null;
  const linkedBucketIds =
    input.linkedBucketIds !== undefined
      ? normalizeLinkedBucketIds(input.linkedBucketIds)
      : prev
        ? prev.linkedBucketIds.slice()
        : [];

  let order: number;
  if (input.order !== undefined) {
    if (typeof input.order !== 'number' || !Number.isFinite(input.order)) {
      throw new TypeError(`유효하지 않은 순서(order)입니다: ${String(input.order)}`);
    }
    order = Math.floor(input.order);
  } else if (prev) {
    order = prev.order;
  } else {
    const siblings = (await backend.getAllObjectives()).filter((o) => o.periodKey === periodKey);
    order = siblings.reduce((max, o) => Math.max(max, o.order), -1) + 1;
  }

  const now = Date.now();
  const next: BscObjective = {
    id,
    periodKey,
    perspectiveKey,
    title: input.title !== undefined ? String(input.title ?? '') : prev ? prev.title : '',
    measureType,
    target,
    linkedBucketIds,
    order,
    createdAt: prev ? prev.createdAt : (toFiniteNumber(input.createdAt) ?? now),
    updatedAt: now,
  };
  /* PR #91 — undefined = 유지 · null = 제거 */
  let sticker: StickerDefinition | undefined;
  if (input.sticker === null) {
    sticker = undefined;
  } else if (input.sticker !== undefined) {
    const normalized = normalizeStickerDefinition(input.sticker);
    sticker = normalized ?? prev?.sticker;
  } else if (prev?.sticker) {
    sticker = cloneStickerDefinition(prev.sticker);
  }
  if (sticker) next.sticker = sticker;
  let currentValue: number | undefined;
  if (input.currentValue === null) {
    currentValue = undefined;
  } else if (input.currentValue !== undefined) {
    currentValue = toFiniteNumber(input.currentValue) ?? prev?.currentValue;
  } else {
    currentValue = prev?.currentValue;
  }
  if (typeof currentValue === 'number') next.currentValue = currentValue;
  /* P1-C — 파생 값 규칙 버전은 사용자 편집으로 지워지지 않게 보존한다(레거시면 없는 그대로). */
  if (prev && typeof prev.ruleVersion === 'number' && Number.isFinite(prev.ruleVersion)) {
    next.ruleVersion = prev.ruleVersion;
  }
  await backend.putObjective(next);
  return cloneObjective(next);
}

/**
 * 파생 값(`currentValue`) 전용 로컬 갱신 — P0-2 · **정본 `updatedAt` 불가침**
 *
 *  · 기존 레코드의 정본 필드(`updatedAt`·`title`·`target`·`linkedBucketIds`·`sticker`·`order`·`createdAt`)를
 *    **하나도 바꾸지 않고** `currentValue` 만 갱신한다. `updatedAt` 은 사용자 편집 시각 그대로 보존된다.
 *  · 레코드가 없거나 · `periodKey` 가 그 레코드와 다르거나 · `currentValue` 가 유한한 수가 아니면
 *    아무것도 하지 않고 `null` 을 돌려준다(예외 없음 · 로컬 저장 실패도 `null`).
 *  · 반환값은 갱신된 목표의 복제본(저장에 성공했을 때만).
 */
export async function putObjectiveDerived(
  id: string,
  periodKey: string,
  patch: { currentValue: number },
): Promise<BscObjective | null> {
  if (typeof id !== 'string' || id.trim() === '') return null;
  if (!isValidPeriodKey(periodKey)) return null;
  const value = toFiniteNumber(patch?.currentValue);
  if (value === null) return null;
  try {
    const backend = await getBackend();
    const prev = await backend.getObjective(id.trim());
    if (!prev || prev.periodKey !== periodKey) return null;
    const next = cloneObjective(prev);
    next.currentValue = value;
    /* P1-C — 이 파생 값이 어느 규칙 버전으로 계산됐는지 함께 찍는다(정본 필드는 그대로). */
    next.ruleVersion = BSC_OBJECTIVE_ROLLUP_RULE_VERSION;
    await backend.putObjective(next);
    return cloneObjective(next);
  } catch {
    return null;
  }
}

/** 목표 삭제 — 지웠으면 true */
export async function deleteObjective(id: string): Promise<boolean> {
  if (typeof id !== 'string' || id.trim() === '') return false;
  const clean = id.trim();
  const backend = await getBackend();
  const prev = await backend.getObjective(clean);
  if (!prev) return false;
  await backend.deleteObjective(clean);
  return true;
}

/* ── 로컬 CRUD: 회고(review) ──────────────────────────── */

/** 회고 목록 — `periodKey` 를 주면 그 기간 회고만. 정렬: periodKey 내림 → 분기 Q1..Q4,FY → 수정 시각 내림 */
export async function listReviews(periodKey?: string): Promise<BscReview[]> {
  const backend = await getBackend();
  let list = await backend.getAllReviews();
  if (periodKey !== undefined) {
    if (!isValidPeriodKey(periodKey)) return [];
    list = list.filter((r) => r.periodKey === periodKey);
  }
  const quarterRank = (q: BscReviewQuarter) => ['Q1', 'Q2', 'Q3', 'Q4', 'FY'].indexOf(q);
  list.sort((a, b) => {
    if (a.periodKey !== b.periodKey) return a.periodKey < b.periodKey ? 1 : -1;
    const q = quarterRank(a.quarter) - quarterRank(b.quarter);
    if (q !== 0) return q;
    return b.updatedAt - a.updatedAt;
  });
  return list.map(cloneReview);
}

/** 회고 1건 — 없거나 reviewKey 형식이 틀리면 null */
export async function getReview(reviewKey: string): Promise<BscReview | null> {
  if (!isValidReviewKey(reviewKey)) return null;
  const backend = await getBackend();
  const review = await backend.getReview(reviewKey);
  return review ? cloneReview(review) : null;
}

/**
 * 회고 저장(생성 · 갱신).
 *  · 키: `reviewKey`(예 `"2027-Q1"`) 또는 `periodKey` + `quarter` — 둘 다 주면 서로 맞아야 한다.
 *  · `signals`·`metrics` 는 항목(objectiveId) 단위 병합 — 값이 `null` 이면 그 항목을 지운다.
 *  · 잘못된 신호 값·유한하지 않은 수치는 조용히 무시한다.
 */
export async function putReview(input: BscReviewInput): Promise<BscReview> {
  if (!input || typeof input !== 'object') throw new TypeError('회고 입력이 필요합니다');
  let key: string;
  if (input.reviewKey !== undefined) {
    if (!isValidReviewKey(input.reviewKey)) {
      throw new RangeError(`유효하지 않은 reviewKey 입니다(YYYY-Q1..Q4|FY): ${String(input.reviewKey)}`);
    }
    key = input.reviewKey;
    const current = parseReviewKey(key);
    if (input.periodKey !== undefined && input.periodKey !== current?.periodKey) {
      throw new RangeError(`reviewKey 와 periodKey 가 맞지 않습니다: ${key} · ${String(input.periodKey)}`);
    }
    if (input.quarter !== undefined && input.quarter !== current?.quarter) {
      throw new RangeError(`reviewKey 와 quarter 가 맞지 않습니다: ${key} · ${String(input.quarter)}`);
    }
  } else {
    key = buildReviewKey(
      typeof input.periodKey === 'string' ? input.periodKey : '',
      input.quarter as BscReviewQuarter,
    );
  }
  const parsed = parseReviewKey(key);
  if (!parsed) throw new RangeError(`유효하지 않은 reviewKey 입니다: ${key}`);

  const backend = await getBackend();
  const prev = await backend.getReview(key);

  const signals: Record<string, BscSignal> = prev ? { ...prev.signals } : {};
  if (input.signals && typeof input.signals === 'object' && !Array.isArray(input.signals)) {
    for (const [objectiveId, value] of Object.entries(input.signals)) {
      if (!objectiveId) continue;
      if (value === null || value === undefined) delete signals[objectiveId];
      else if (isBscSignal(value)) signals[objectiveId] = value;
    }
  }

  const metrics: Record<string, number> = prev?.metrics ? { ...prev.metrics } : {};
  if (input.metrics && typeof input.metrics === 'object' && !Array.isArray(input.metrics)) {
    for (const [objectiveId, value] of Object.entries(input.metrics)) {
      if (!objectiveId) continue;
      if (value === null || value === undefined) delete metrics[objectiveId];
      else if (typeof value === 'number' && Number.isFinite(value)) metrics[objectiveId] = value;
    }
  }

  const now = Date.now();
  const next: BscReview = {
    id: key,
    periodKey: parsed.periodKey,
    quarter: parsed.quarter,
    signals,
    reflection: input.reflection !== undefined ? String(input.reflection ?? '') : prev ? prev.reflection : '',
    updatedAt: now,
  };
  if (Object.keys(metrics).length > 0) next.metrics = metrics;
  await backend.putReview(next);
  return cloneReview(next);
}

/** 회고 삭제 — 지웠으면 true */
export async function deleteReview(reviewKey: string): Promise<boolean> {
  if (!isValidReviewKey(reviewKey)) return false;
  const backend = await getBackend();
  const prev = await backend.getReview(reviewKey);
  if (!prev) return false;
  await backend.deleteReview(reviewKey);
  return true;
}

/* ── Firestore `pbsc/{uid}` 동기화 어댑터 ─────────────── */

export interface BscSyncResult {
  synced: boolean;
  reason?: string;
}

const PBSC_COLLECTION = 'pbsc';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type FirebaseModule = any;

interface BscFirebaseCtx {
  fs: FirebaseModule;
  db: unknown;
}

let bscFbPromise: Promise<BscFirebaseCtx> | null = null;

/** 지연 로드 — 동기화 함수를 처음 부를 때만 gstatic CDN 에서 firebase-app · firebase-firestore 를 동적 import */
function loadBscFirebase(): Promise<BscFirebaseCtx> {
  if (bscFbPromise) return bscFbPromise;
  bscFbPromise = Promise.all([
    import(/* @vite-ignore */ FIREBASE_CDN + 'firebase-app.js'),
    import(/* @vite-ignore */ FIREBASE_CDN + 'firebase-firestore.js'),
  ])
    .then((mods) => {
      const A: FirebaseModule = mods[0];
      const F: FirebaseModule = mods[1];
      const app = A.getApps && A.getApps().length ? A.getApp() : A.initializeApp(FIREBASE_CONFIG);
      return { fs: F, db: F.getFirestore(app) };
    })
    .catch((err) => {
      bscFbPromise = null;
      throw err;
    });
  return bscFbPromise;
}

function resolveSyncUid(uid?: string): string | null {
  if (typeof uid === 'string' && uid.trim() !== '') return uid.trim();
  try {
    const user = TldFirebaseAuth.getCurrentUser();
    if (user && typeof user.uid === 'string' && user.uid.trim() !== '') return user.uid.trim();
  } catch {
    // 로그인 상태를 읽지 못하면 비로그인으로 본다.
  }
  return null;
}

function isBrowserOffline(): boolean {
  try {
    return typeof navigator !== 'undefined' && !!navigator && navigator.onLine === false;
  } catch {
    return false;
  }
}

function classifySyncError(err: unknown): string {
  const e = (err ?? {}) as { code?: string; name?: string };
  const code = String(e.code ?? '');
  if (code.indexOf('permission-denied') >= 0) return 'permission-denied';
  if (code.indexOf('unauthenticated') >= 0) return 'not-signed-in';
  if (code.indexOf('unavailable') >= 0) return 'unavailable';
  if (code.indexOf('invalid-argument') >= 0) return 'invalid-argument';
  if (isBrowserOffline()) return 'offline';
  if (code) return code;
  return 'error';
}

function pbscDocRef(ctx: BscFirebaseCtx, uid: string, ...segments: string[]): unknown {
  return ctx.fs.doc(ctx.db, PBSC_COLLECTION, uid, ...segments);
}

function pbscColRef(ctx: BscFirebaseCtx, uid: string, ...segments: string[]): unknown {
  return ctx.fs.collection(ctx.db, PBSC_COLLECTION, uid, ...segments);
}

function snapshotExists(snapshot: unknown): boolean {
  const snap = snapshot as { exists?: (() => boolean) | boolean; data?: () => unknown };
  if (!snap) return false;
  if (typeof snap.exists === 'function') return snap.exists() === true;
  return snap.exists === true;
}

function snapshotData(snapshot: unknown): Record<string, unknown> {
  const snap = snapshot as { data?: () => unknown };
  const data = snap && typeof snap.data === 'function' ? snap.data() : null;
  return data && typeof data === 'object' ? (data as Record<string, unknown>) : {};
}

async function runPush(
  uid: string | undefined,
  action: (ctx: BscFirebaseCtx, targetUid: string) => Promise<void>,
): Promise<BscSyncResult> {
  const targetUid = resolveSyncUid(uid);
  if (!targetUid) return { synced: false, reason: 'not-signed-in' };
  if (isBrowserOffline()) return { synced: false, reason: 'offline' };
  try {
    const ctx = await loadBscFirebase();
    await action(ctx, targetUid);
    return { synced: true };
  } catch (err) {
    return { synced: false, reason: classifySyncError(err) };
  }
}

function buildRootPayload(root: BscUserRoot): Record<string, unknown> {
  const payload: Record<string, unknown> = {
    schemaVersion: BSC_SCHEMA_VERSION,
    updatedAt: root.updatedAt,
  };
  if (isValidPeriodKey(root.activePeriodKey)) payload.activePeriodKey = root.activePeriodKey;
  return payload;
}

/** Firestore 목표 문서 필드 — `perspectiveKey · title · measureType · target? · linkedBucketIds · order · createdAt · updatedAt` */
function buildObjectivePayload(objective: BscObjective): Record<string, unknown> {
  const payload: Record<string, unknown> = {
    perspectiveKey: objective.perspectiveKey,
    title: objective.title,
    measureType: objective.measureType,
    linkedBucketIds: objective.linkedBucketIds.slice(),
    order: objective.order,
    createdAt: objective.createdAt,
    updatedAt: objective.updatedAt,
  };
  if (objective.target) payload.target = { ...objective.target };
  /* PR #91 — 선택 필드: 스티커 정의 · 스티커 집계 현재 값 (기존 규칙의 choices 필드 허용 범위 안) */
  if (typeof objective.currentValue === 'number' && Number.isFinite(objective.currentValue)) {
    payload.currentValue = objective.currentValue;
  }
  /* P1-C — 파생 값 규칙 버전(전체 문서 저장 시에만 함께 전달 · 부분 패치는 { currentValue } 그대로) */
  if (typeof objective.ruleVersion === 'number' && Number.isFinite(objective.ruleVersion)) {
    payload.ruleVersion = objective.ruleVersion;
  }
  if (objective.sticker) {
    payload.sticker = {
      ...objective.sticker,
      ownerRef: { ...objective.sticker.ownerRef },
      rule: { ...objective.sticker.rule },
    };
  }
  return payload;
}

/** Firestore 회고 문서 필드 — `periodKey · quarter · signals · metrics? · reflection · updatedAt` */
function buildReviewPayload(review: BscReview): Record<string, unknown> {
  const payload: Record<string, unknown> = {
    periodKey: review.periodKey,
    quarter: review.quarter,
    signals: { ...review.signals },
    reflection: review.reflection,
    updatedAt: review.updatedAt,
  };
  if (review.metrics && Object.keys(review.metrics).length > 0) {
    payload.metrics = { ...review.metrics };
  }
  return payload;
}

/**
 * 루트 문서(`pbsc/{uid}`) 쓰기 — `root` 를 생략하면 로컬 `getUserRoot()` 를 올린다.
 * `merge: true` 라 `activePeriodKey` 가 없는 로컬 루트는 기존 필드를 지우지 않는다.
 */
export async function pushPbscDocument(uid?: string, root?: BscUserRoot): Promise<BscSyncResult> {
  const targetUid = resolveSyncUid(uid);
  if (!targetUid) return { synced: false, reason: 'not-signed-in' };
  if (isBrowserOffline()) return { synced: false, reason: 'offline' };
  try {
    const localRoot = root ? normalizeRootRecord(root) : await getUserRoot();
    const ctx = await loadBscFirebase();
    await ctx.fs.setDoc(
      pbscDocRef(ctx, targetUid),
      buildRootPayload(localRoot ?? { schemaVersion: BSC_SCHEMA_VERSION, updatedAt: 0 }),
      { merge: true },
    );
    return { synced: true };
  } catch (err) {
    return { synced: false, reason: classifySyncError(err) };
  }
}

/** 템플릿 문서(`pbsc/{uid}/templates/{templateId}`) 쓰기 */
export async function pushTemplateToFirestore(
  template: BscTemplate,
  uid?: string,
): Promise<BscSyncResult> {
  const rec = normalizeTemplateRecord(template);
  if (!rec) return { synced: false, reason: 'invalid-record' };
  if (isBuiltInTemplateId(rec.id)) return { synced: false, reason: 'built-in' };
  return runPush(uid, async (ctx, targetUid) => {
    const payload = cloneBscTemplate(rec);
    await ctx.fs.setDoc(pbscDocRef(ctx, targetUid, 'templates', rec.id), payload, { merge: true });
  });
}

/** 컨테이너 문서(`pbsc/{uid}/containers/{periodKey}`) 쓰기 */
export async function pushContainerToFirestore(
  container: BscContainer,
  uid?: string,
): Promise<BscSyncResult> {
  const rec = normalizeContainerRecord(container);
  if (!rec) return { synced: false, reason: 'invalid-record' };
  return runPush(uid, async (ctx, targetUid) => {
    const payload = cloneContainer(rec);
    await ctx.fs.setDoc(pbscDocRef(ctx, targetUid, 'containers', rec.periodKey), payload, {
      merge: true,
    });
  });
}

/** 목표 문서(`pbsc/{uid}/containers/{periodKey}/objectives/{objectiveId}`) 쓰기 */
export async function pushObjectiveToFirestore(
  objective: BscObjective,
  uid?: string,
): Promise<BscSyncResult> {
  const rec = normalizeObjectiveRecord(objective);
  if (!rec) return { synced: false, reason: 'invalid-record' };
  return runPush(uid, async (ctx, targetUid) => {
    await ctx.fs.setDoc(
      pbscDocRef(ctx, targetUid, 'containers', rec.periodKey, 'objectives', rec.id),
      buildObjectivePayload(rec),
      { merge: true },
    );
  });
}

/**
 * 목표 문서 **파생 필드 부분 패치** — P0-2 · `pbsc/{uid}/containers/{periodKey}/objectives/{objectiveId}`
 *
 *  · 전체 문서를 덮어쓰는 `setDoc` 대신 `updateDoc(ref, { currentValue })` 로 **`currentValue` 한 필드만** 보낸다.
 *    → Firestore 문서의 `updatedAt`·`title`·`target`·`linkedBucketIds`·`sticker` 등 정본 필드는 손대지 않는다
 *    (사용자 편집 버전 불가침 · 다른 기기의 최신 편집을 낡은 사본으로 덮어쓰지 않는다).
 *  · Firestore 규칙 `isValidObjective(request.resource.data)` 는 부분 업데이트 후의 병합 문서를 검사하며
 *    기존 필드를 그대로 통과한다(규칙 변경 불필요 · `currentValue` 는 규칙이 막지 않는 수치 필드).
 *  · 문서가 없으면 Firestore 가 `not-found` 를 돌려준다 → `{ synced: false, reason: 'not-found' }` 로 조용히 삼킨다
 *    (예외 없음 · 다음 정식 `pushObjectiveToFirestore` 에서 문서가 만들어진다).
 */
export async function pushObjectiveDerivedToFirestore(
  id: string,
  periodKey: string,
  currentValue: number,
  uid?: string,
): Promise<BscSyncResult> {
  if (!isValidPeriodKey(periodKey)) return { synced: false, reason: 'invalid-id' };
  if (typeof id !== 'string' || id.trim() === '') return { synced: false, reason: 'invalid-id' };
  if (typeof currentValue !== 'number' || !Number.isFinite(currentValue)) {
    return { synced: false, reason: 'invalid-value' };
  }
  const cleanId = id.trim();
  return runPush(uid, async (ctx, targetUid) => {
    await ctx.fs.updateDoc(
      pbscDocRef(ctx, targetUid, 'containers', periodKey, 'objectives', cleanId),
      { currentValue },
    );
  });
}

/** 회고 문서(`pbsc/{uid}/reviews/{reviewKey}`) 쓰기 */
export async function pushReviewToFirestore(
  review: BscReview,
  uid?: string,
): Promise<BscSyncResult> {
  const rec = normalizeReviewRecord(review);
  if (!rec) return { synced: false, reason: 'invalid-record' };
  return runPush(uid, async (ctx, targetUid) => {
    await ctx.fs.setDoc(
      pbscDocRef(ctx, targetUid, 'reviews', rec.id),
      buildReviewPayload(rec),
      { merge: true },
    );
  });
}

/** 템플릿 문서 삭제 — 내장 프리셋 id 는 `{ synced: false, reason: 'built-in' }` */
export async function deleteTemplateFromFirestore(
  templateId: string,
  uid?: string,
): Promise<BscSyncResult> {
  if (typeof templateId !== 'string' || templateId.trim() === '') {
    return { synced: false, reason: 'invalid-id' };
  }
  const clean = templateId.trim();
  if (isBuiltInTemplateId(clean)) return { synced: false, reason: 'built-in' };
  return runPush(uid, async (ctx, targetUid) => {
    await ctx.fs.deleteDoc(pbscDocRef(ctx, targetUid, 'templates', clean));
  });
}

/**
 * 컨테이너 문서 삭제 — 하위 `objectives` 문서와 같은 기간의 `reviews` 문서도 함께 지운다
 * (Firestore 는 부모 문서를 지워도 서브컬렉션을 자동 삭제하지 않는다).
 */
export async function deleteContainerFromFirestore(
  periodKey: string,
  uid?: string,
): Promise<BscSyncResult> {
  if (!isValidPeriodKey(periodKey)) return { synced: false, reason: 'invalid-id' };
  return runPush(uid, async (ctx, targetUid) => {
    const F = ctx.fs;
    const objSnap = await F.getDocs(pbscColRef(ctx, targetUid, 'containers', periodKey, 'objectives'));
    const objectiveDocs: Array<{ id: string }> = Array.isArray(objSnap?.docs) ? objSnap.docs : [];
    for (const doc of objectiveDocs) {
      await F.deleteDoc(
        pbscDocRef(ctx, targetUid, 'containers', periodKey, 'objectives', doc.id),
      );
    }
    const revSnap = await F.getDocs(pbscColRef(ctx, targetUid, 'reviews'));
    const reviewDocs: Array<{ id: string; data?: () => unknown }> = Array.isArray(revSnap?.docs)
      ? revSnap.docs
      : [];
    for (const doc of reviewDocs) {
      const data = snapshotData(doc);
      const parsed =
        parseReviewKey(doc.id) ??
        (isValidPeriodKey(data.periodKey) && isBscReviewQuarter(data.quarter)
          ? { periodKey: data.periodKey, quarter: data.quarter }
          : null);
      if (parsed && parsed.periodKey === periodKey) {
        await F.deleteDoc(pbscDocRef(ctx, targetUid, 'reviews', doc.id));
      }
    }
    await F.deleteDoc(pbscDocRef(ctx, targetUid, 'containers', periodKey));
  });
}

/** 목표 문서 삭제 */
export async function deleteObjectiveFromFirestore(
  periodKey: string,
  objectiveId: string,
  uid?: string,
): Promise<BscSyncResult> {
  if (!isValidPeriodKey(periodKey)) return { synced: false, reason: 'invalid-id' };
  if (typeof objectiveId !== 'string' || objectiveId.trim() === '') {
    return { synced: false, reason: 'invalid-id' };
  }
  const cleanId = objectiveId.trim();
  return runPush(uid, async (ctx, targetUid) => {
    await ctx.fs.deleteDoc(
      pbscDocRef(ctx, targetUid, 'containers', periodKey, 'objectives', cleanId),
    );
  });
}

/** 회고 문서 삭제 */
export async function deleteReviewFromFirestore(
  reviewKey: string,
  uid?: string,
): Promise<BscSyncResult> {
  if (!isValidReviewKey(reviewKey)) return { synced: false, reason: 'invalid-id' };
  return runPush(uid, async (ctx, targetUid) => {
    await ctx.fs.deleteDoc(pbscDocRef(ctx, targetUid, 'reviews', reviewKey));
  });
}

/**
 * Firestore `pbsc/{uid}` 및 하위 4경로를 읽어 로컬 `tld_bsc_v1` 에 병합한다.
 *
 *  · 읽는 경로: 루트 문서 · `templates` · `containers` · 각 컨테이너의 `objectives` · `reviews`
 *  · 병합 규칙: `updatedAt` 최신 우선(LWW) — 원격이 로컬보다 새로울 때만 로컬을 바꾼다.
 *    같은 시각이면 로컬을 유지하고, 원격에 없는 로컬 레코드는 그대로 둔다(삭제 병합 없음).
 *  · 비로그인(`not-signed-in`)·오프라인(`offline`)이면 아무것도 바꾸지 않고 `{ synced: false, reason }`.
 */
export async function pullPbscFromFirestore(uid?: string): Promise<BscSyncResult> {
  const targetUid = resolveSyncUid(uid);
  if (!targetUid) return { synced: false, reason: 'not-signed-in' };
  if (isBrowserOffline()) return { synced: false, reason: 'offline' };
  try {
    const ctx = await loadBscFirebase();
    const F = ctx.fs;
    const backend = await getBackend();

    // 1) root
    const rootSnap = await F.getDoc(pbscDocRef(ctx, targetUid));
    if (snapshotExists(rootSnap)) {
      const remoteRoot = normalizeRootRecord(snapshotData(rootSnap));
      if (remoteRoot) {
        const localRoot = normalizeRootRecord(await backend.getRoot());
        if (!localRoot || remoteRoot.updatedAt > localRoot.updatedAt) {
          await backend.putRoot(remoteRoot);
        }
      }
    }

    // 2) templates
    const templateSnap = await F.getDocs(pbscColRef(ctx, targetUid, 'templates'));
    const templateDocs: Array<{ id: string; data?: () => unknown }> = Array.isArray(
      templateSnap?.docs,
    )
      ? templateSnap.docs
      : [];
    for (const doc of templateDocs) {
      const remote = normalizeTemplateRecord({ ...snapshotData(doc), id: doc.id });
      if (!remote || isBuiltInTemplateId(remote.id)) continue;
      const local = await backend.getTemplate(remote.id);
      if (!local || remote.updatedAt > local.updatedAt) await backend.putTemplate(remote);
    }

    // 3) containers
    const containerSnap = await F.getDocs(pbscColRef(ctx, targetUid, 'containers'));
    const containerDocs: Array<{ id: string; data?: () => unknown }> = Array.isArray(
      containerSnap?.docs,
    )
      ? containerSnap.docs
      : [];
    const remoteContainers: BscContainer[] = [];
    for (const doc of containerDocs) {
      const remote = normalizeContainerRecord({
        ...snapshotData(doc),
        id: doc.id,
        periodKey: doc.id,
      });
      if (!remote) continue;
      remoteContainers.push(remote);
      const local = await backend.getContainer(remote.periodKey);
      if (!local || remote.updatedAt > local.updatedAt) await backend.putContainer(remote);
    }

    // 4) objectives (each remote container's subcollection)
    for (const container of remoteContainers) {
      const objectiveSnap = await F.getDocs(
        pbscColRef(ctx, targetUid, 'containers', container.periodKey, 'objectives'),
      );
      const objectiveDocs: Array<{ id: string; data?: () => unknown }> = Array.isArray(
        objectiveSnap?.docs,
      )
        ? objectiveSnap.docs
        : [];
      for (const doc of objectiveDocs) {
        const remote = normalizeObjectiveRecord(
          { ...snapshotData(doc), id: doc.id },
          container.periodKey,
        );
        if (!remote) continue;
        const local = await backend.getObjective(remote.id);
        if (!local || remote.updatedAt > local.updatedAt) await backend.putObjective(remote);
      }
    }

    // 5) reviews
    const reviewSnap = await F.getDocs(pbscColRef(ctx, targetUid, 'reviews'));
    const reviewDocs: Array<{ id: string; data?: () => unknown }> = Array.isArray(reviewSnap?.docs)
      ? reviewSnap.docs
      : [];
    for (const doc of reviewDocs) {
      const remote = normalizeReviewRecord({ ...snapshotData(doc), id: doc.id }, doc.id);
      if (!remote) continue;
      const local = await backend.getReview(remote.id);
      if (!local || remote.updatedAt > local.updatedAt) await backend.putReview(remote);
    }

    return { synced: true };
  } catch (err) {
    return { synced: false, reason: classifySyncError(err) };
  }
}
