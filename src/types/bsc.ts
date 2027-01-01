/**
 * Personal BSC 도메인 타입 — PR #89
 *
 * 1단계(순수 기반 계층): 화면(뷰)은 아직 이 타입을 import 하지 않는다(UI 연결은 PR #90).
 *
 *  Template(관점·주기 원형) → Container(기간별 인스턴스) → Objective(관점별 목표) · Review(기간 회고)
 *  · 내장 프리셋 3종은 `src/lib/bscTemplates.ts` — `balanced-4` · `simple-3` · `blank`
 *    (모든 로그인 사용자가 각자의 관점·목표·주기로 만들 수 있는 중립 모델 — 특정 개인의 수치·사연 0건)
 *  · 로컬 저장소: IndexedDB `tld_bsc_v1` (`src/lib/bscStore.ts`) — `meta`·`templates`·`containers`·`objectives`·`reviews`
 *
 *  Firestore `pbsc/{uid}` 구조
 *    pbsc/{uid}                          ← BscUserRoot: { schemaVersion: 1, activePeriodKey?, updatedAt }
 *     ├── templates/{templateId}         ← BscTemplate (사용자 커스텀 템플릿)
 *     ├── containers/{periodKey}         ← BscContainer (예: "2027")
 *     │    └── objectives/{objectiveId}  ← BscObjective
 *     └── reviews/{reviewKey}            ← BscReview (예: "2027-Q1")
 *
 *  PR #91 — 범용 스티커 연결(선택 필드 · 기존 레코드 무변경):
 *    · `BscObjective.sticker?: StickerDefinition` — 목표에 발행한 스티커 정의(없으면 미발행)
 *    · `BscObjective.currentValue?: number` — 스티커 집계(`stickerEngine`)가 동기화하는 현재 값
 */
import type { StickerDefinition } from './sticker';
import { isCurrentRuleVersion } from './ruleVersion';

export const BSC_SCHEMA_VERSION = 1;
export const BSC_PERIOD_YEAR_MIN = 1900;
export const BSC_PERIOD_YEAR_MAX = 2200;
export const BSC_LINKED_BUCKET_IDS_MAX = 50;

/**
 * P1-C — 목표 파생 값(`currentValue` = 스티커 rollup) 계산 규칙 버전(RuleVersionedProjection).
 *  · 이 상수와 저장된 목표의 `ruleVersion` 이 다르거나 `ruleVersion` 이 없는 레거시 레코드는
 *    다음 `syncBscStickerRollups()` 때 값이 우연히 같아도 한 번 다시 계산해 저장하며 버전을 찍는다.
 *  · 스티커 rollup 계산 규칙(`stickerEngine` · 기간 필터 등)이 바뀌면 이 값을 올린다(bump).
 */
export const BSC_OBJECTIVE_ROLLUP_RULE_VERSION = 1;

/* ── 신호(signal) ─────────────────────────────────────── */

/** 회고 시 목표 하나에 남기는 신호 3종 — 순항 / 조정 필요 / 멈춤 */
export const BSC_SIGNALS = ['on_track', 'adjust', 'paused'] as const;
export type BscSignal = (typeof BSC_SIGNALS)[number];

export function isBscSignal(value: unknown): value is BscSignal {
  return value === 'on_track' || value === 'adjust' || value === 'paused';
}

/* ── 측정 유형(measureType) ───────────────────────────── */

/** 목표를 보는 방식 3종 — 정성 신호 / 정량 지표 / 마일스톤 */
export const BSC_MEASURE_TYPES = ['signal', 'metric', 'milestone'] as const;
export type BscMeasureType = (typeof BSC_MEASURE_TYPES)[number];

export function isBscMeasureType(value: unknown): value is BscMeasureType {
  return value === 'signal' || value === 'metric' || value === 'milestone';
}

/* ── 회고 분기(quarter) ────────────────────────────────── */

export const BSC_REVIEW_QUARTERS = ['Q1', 'Q2', 'Q3', 'Q4', 'FY'] as const;
export type BscReviewQuarter = (typeof BSC_REVIEW_QUARTERS)[number];

export function isBscReviewQuarter(value: unknown): value is BscReviewQuarter {
  return value === 'Q1' || value === 'Q2' || value === 'Q3' || value === 'Q4' || value === 'FY';
}

/** 분기 정렬 순서 — Q1(1) → Q4(4) → FY(5) */
export function bscReviewQuarterOrder(quarter: BscReviewQuarter): number {
  const idx = BSC_REVIEW_QUARTERS.indexOf(quarter);
  return idx < 0 ? BSC_REVIEW_QUARTERS.length : idx;
}

/* ── 컨테이너 상태(status) ─────────────────────────────── */

export const BSC_CONTAINER_STATUSES = ['draft', 'active', 'archived'] as const;
export type BscContainerStatus = (typeof BSC_CONTAINER_STATUSES)[number];

export function isBscContainerStatus(value: unknown): value is BscContainerStatus {
  return value === 'draft' || value === 'active' || value === 'archived';
}

/* ── 주기 규칙(cycleRule) ──────────────────────────────── */

/** 주기 단위 — 한 해 · 반기 · 분기 · 월 · 사용자 정의 */
export const BSC_CYCLE_UNITS = ['year', 'half', 'quarter', 'month', 'custom'] as const;
export type BscCycleUnit = (typeof BSC_CYCLE_UNITS)[number];

export function isBscCycleUnit(value: unknown): value is BscCycleUnit {
  return (
    value === 'year' ||
    value === 'half' ||
    value === 'quarter' ||
    value === 'month' ||
    value === 'custom'
  );
}

/**
 * 컨테이너마다 사용자가 정하는 주기 규칙.
 *  · `unit`       — 컨테이너 하나가 다루는 기간 단위
 *  · `reviewUnit` — 회고(Review)를 남기는 주기 단위
 *  · `note`       — 사용자 정의 설명(빈 문자열이면 없음)
 */
export interface BscCycleRule {
  unit: BscCycleUnit;
  reviewUnit: BscCycleUnit;
  note: string;
}

export const BSC_DEFAULT_CYCLE_RULE: BscCycleRule = {
  unit: 'year',
  reviewUnit: 'quarter',
  note: '',
};

export function emptyBscCycleRule(): BscCycleRule {
  return { ...BSC_DEFAULT_CYCLE_RULE };
}

/** 잘못된 값은 기본값으로 떨어뜨리는 관대한 정규화(저장 레코드 호환용) */
export function normalizeBscCycleRule(raw: unknown): BscCycleRule {
  const rec = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const unit = isBscCycleUnit(rec.unit) ? rec.unit : BSC_DEFAULT_CYCLE_RULE.unit;
  const reviewUnit = isBscCycleUnit(rec.reviewUnit)
    ? rec.reviewUnit
    : BSC_DEFAULT_CYCLE_RULE.reviewUnit;
  const note = typeof rec.note === 'string' ? rec.note.slice(0, 200) : '';
  return { unit, reviewUnit, note };
}

/* ── 관점 정의(perspectiveDef) ─────────────────────────── */

/**
 * 관점 하나의 정의 — 컨테이너·템플릿에 함께 저장한다.
 *  · `key`      — 컨테이너 안에서 유일한 슬러그(영문 소문자·숫자·하이픈 권장)
 *  · `title`    — 표시 이름(한국어 기본값)
 *  · `titleKey` — i18n 키(내장 프리셋 · 사용자 정의면 빈 문자열)
 *  · `desc`     — 짧은 설명(한국어 기본값)
 *  · `descKey`  — i18n 키
 *  · `order`    — 표시 순서(0부터 연속)
 */
export interface BscPerspectiveDef {
  key: string;
  title: string;
  titleKey: string;
  desc: string;
  descKey: string;
  order: number;
}

/**
 * 관점 정의 목록 정규화 — 잘못된 항목 버리기 · `key` 중복 제거 · `order` 오름차순 정렬 후 0..n-1 재부여.
 * 항상 새 객체를 돌려준다(깊은 복사).
 */
export function normalizeBscPerspectiveDefs(raw: unknown): BscPerspectiveDef[] {
  if (!Array.isArray(raw)) return [];
  const out: BscPerspectiveDef[] = [];
  const seen = new Set<string>();
  for (const entry of raw) {
    if (!entry || typeof entry !== 'object') continue;
    const rec = entry as Record<string, unknown>;
    const key = typeof rec.key === 'string' ? rec.key.trim() : '';
    if (!key || seen.has(key)) continue;
    seen.add(key);
    const title = typeof rec.title === 'string' && rec.title.trim() ? rec.title.trim() : key;
    const titleKey = typeof rec.titleKey === 'string' ? rec.titleKey.trim() : '';
    const desc = typeof rec.desc === 'string' ? rec.desc : '';
    const descKey = typeof rec.descKey === 'string' ? rec.descKey.trim() : '';
    const order =
      typeof rec.order === 'number' && Number.isFinite(rec.order) ? Math.floor(rec.order) : out.length;
    out.push({ key, title, titleKey, desc, descKey, order });
  }
  out.sort((a, b) => a.order - b.order || a.key.localeCompare(b.key));
  return out.map((def, index) => ({ ...def, order: index }));
}

/* ── 템플릿(template) ──────────────────────────────────── */

/**
 * Personal BSC 템플릿 — 내장 프리셋 3종(코드 상수)과 사용자 커스텀 템플릿이 같은 모양을 쓴다.
 *  · `titleKey`/`descKey` — i18n 키(내장 프리셋) · 사용자 정의는 빈 문자열
 *  · `defaultTitle`/`defaultDesc` — i18n 을 못 읽는 자리에서 쓰는 한국어 기본 문구
 *  · `builtIn` — 내장 프리셋이면 true(수정·삭제 불가)
 */
export interface BscTemplate {
  id: string;
  titleKey: string;
  descKey: string;
  defaultTitle: string;
  defaultDesc: string;
  cycleRule: BscCycleRule;
  perspectiveDefs: BscPerspectiveDef[];
  builtIn: boolean;
  order: number;
  createdAt: number;
  updatedAt: number;
}

/** `putTemplate` 입력 — 기존 템플릿은 준 필드만 바뀐다. */
export interface BscTemplateInput {
  /** 생략하면 새 `tpl_...` 생성 · 내장 프리셋 id 는 덮어쓸 수 없다 */
  id?: string;
  titleKey?: string;
  descKey?: string;
  defaultTitle?: string;
  defaultDesc?: string;
  cycleRule?: Partial<BscCycleRule>;
  perspectiveDefs?: BscPerspectiveDef[];
  order?: number;
  createdAt?: number;
}

/* ── 사용자 루트(user root) ────────────────────────────── */

/** Firestore `pbsc/{uid}` 문서 — 로컬 `meta` 스토어의 `root` 레코드와 같은 모양 */
export interface BscUserRoot {
  schemaVersion: number;
  activePeriodKey?: string;
  updatedAt: number;
}

/* ── 컨테이너(container) ───────────────────────────────── */

/**
 * 기간 하나(`periodKey`, 예: "2027")의 BSC 컨테이너.
 *  · 템플릿의 `perspectiveDefs` 는 만들 때 **깊은 복사 스냅샷**으로 떼어낸다 —
 *    나중에 템플릿을 바꿔도 기존 연도 컨테이너는 변하지 않는다.
 *  · `sourceTemplateId` — 어느 템플릿에서 만들었는지(직접 만들었으면 null)
 */
export interface BscContainer {
  id: string;
  periodKey: string;
  title: string;
  themeLine: string;
  cycleRule: BscCycleRule;
  perspectiveDefs: BscPerspectiveDef[];
  sourceTemplateId?: string | null;
  status: BscContainerStatus;
  createdAt: number;
  updatedAt: number;
}

/** `putContainer` 입력 — 기존 컨테이너는 준 필드만 바뀐다. */
export interface BscContainerInput {
  periodKey: string;
  title?: string;
  themeLine?: string;
  cycleRule?: Partial<BscCycleRule>;
  perspectiveDefs?: BscPerspectiveDef[];
  sourceTemplateId?: string | null;
  status?: BscContainerStatus;
  createdAt?: number;
}

/* ── 목표(objective) ───────────────────────────────────── */

export type BscTargetDirection = 'increase' | 'decrease' | 'maintain';

export function isBscTargetDirection(value: unknown): value is BscTargetDirection {
  return value === 'increase' || value === 'decrease' || value === 'maintain';
}

/**
 * 목표의 목표값(선택) — 측정 유형에 따라 쓰이는 필드가 다르다.
 *  · `metric`    → `value` · `unit` · `direction`
 *  · `milestone` → `dueDate` · `note`
 *  · 어느 유형이든 필요한 필드만 채우고 나머지는 빈 값으로 둔다.
 *  · PR #90: `metric` 목표의 선택 기준값 `baseline`(없으면 null)을 추가한다.
 */
export interface BscObjectiveTarget {
  value: number | null;
  /** PR #90 — metric 목표의 기준값(선택, 없으면 null) */
  baseline?: number | null;
  unit: string;
  direction: BscTargetDirection | null;
  /** `YYYY` · `YYYY-MM` · `YYYY-MM-DD` · 빈 문자열(미지정) */
  dueDate: string;
  note: string;
}

/** `YYYY` · `YYYY-MM` · `YYYY-MM-DD` 만 허용(존재하지 않는 날짜·월은 빈 문자열) */
export function normalizeBscDueDate(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const v = raw.trim();
  if (v === '') return '';
  if (/^\d{4}$/.test(v)) return isValidPeriodKey(v) ? v : '';
  const m = /^(\d{4})-(\d{2})(?:-(\d{2}))?$/.exec(v);
  if (!m) return '';
  if (!isValidPeriodKey(m[1])) return '';
  const month = Number(m[2]);
  if (month < 1 || month > 12) return '';
  if (m[3] !== undefined) {
    const day = Number(m[3]);
    const daysInMonth = new Date(Date.UTC(Number(m[1]), month, 0)).getUTCDate();
    if (day < 1 || day > daysInMonth) return '';
  }
  return v;
}

/** 빈 목표값은 `null` — 값이 하나도 없으면 목표값 없음으로 본다. */
export function normalizeBscObjectiveTarget(raw: unknown): BscObjectiveTarget | null {
  if (raw === null || raw === undefined) return null;
  if (typeof raw !== 'object') return null;
  const rec = raw as Record<string, unknown>;
  const value = typeof rec.value === 'number' && Number.isFinite(rec.value) ? rec.value : null;
  const baseline =
    typeof rec.baseline === 'number' && Number.isFinite(rec.baseline) ? rec.baseline : null;
  const unit = typeof rec.unit === 'string' ? rec.unit.trim().slice(0, 40) : '';
  const direction = isBscTargetDirection(rec.direction) ? rec.direction : null;
  const dueDate = normalizeBscDueDate(rec.dueDate);
  const note = typeof rec.note === 'string' ? rec.note.slice(0, 300) : '';
  if (
    value === null &&
    baseline === null &&
    unit === '' &&
    direction === null &&
    dueDate === '' &&
    note === ''
  ) {
    return null;
  }
  return { value, baseline, unit, direction, dueDate, note };
}

/**
 * 컨테이너의 관점 하나에 속한 목표 1건.
 *  · 로컬 레코드는 상위 컨테이너를 가리키는 `periodKey` 를 함께 들고 있다.
 *  · Firestore 문서(`pbsc/{uid}/containers/{periodKey}/objectives/{objectiveId}`)에는
 *    `periodKey`·`id` 를 넣지 않는다(경로가 이미 가리킨다 — `bscStore.ts` 가 걸러 쓴다).
 */
export interface BscObjective {
  id: string;
  periodKey: string;
  perspectiveKey: string;
  title: string;
  measureType: BscMeasureType;
  target?: BscObjectiveTarget | null;
  linkedBucketIds: string[];
  order: number;
  createdAt: number;
  updatedAt: number;
  /** PR #91 — 발행한 범용 스티커 정의(선택 · 없으면 미발행) */
  sticker?: StickerDefinition;
  /**
   * PR #91 — 스티커 집계 엔진이 동기화하는 현재 값(선택 · 수치 목표의 미니 진행 바)
   * P0-2 — **파생 값**: `putObjectiveDerived` / `pushObjectiveDerivedToFirestore`(`updateDoc` 부분 패치)만 쓴다.
   *        파생 쓰기는 정본 `updatedAt`(사용자 편집 시각 · LWW 기준) 불가침.
   * P1-A — 스티커 비활성(`sticker.enabled === false`)이면 자동 집계를 멈추고 마지막 파생 값을 **보존**한다
   *        (0 리셋 없음 · 다시 켜면 전체 재계산). 분기 수동 입력 값은 이 필드가 아니라 `BscReview.metrics[objectiveId]` 에 따로 저장된다.
   */
  currentValue?: number;
  /**
   * P1-C — 파생 값(`currentValue`)을 계산한 규칙 버전(RuleVersionedProjection).
   *  `BSC_OBJECTIVE_ROLLUP_RULE_VERSION` 과 다르거나 없는 레거시 레코드는 자동 재계산 대상이다.
   *  `putObjectiveDerived` 만 이 값을 현재 버전으로 찍는다(정본 `updatedAt` · 제목 · 링크 불가침).
   */
  ruleVersion?: number;
}

/** `putObjective` 입력 */
export interface BscObjectiveInput {
  /** 생략하면 새 `obj_...` 생성 */
  id?: string;
  periodKey: string;
  perspectiveKey?: string;
  title?: string;
  measureType?: BscMeasureType;
  target?: Partial<BscObjectiveTarget> | null;
  linkedBucketIds?: string[];
  order?: number;
  createdAt?: number;
  /** PR #91 — undefined = 유지 · null = 제거 (스티커 발행 해제) */
  sticker?: StickerDefinition | null;
  /** PR #91 — undefined = 유지 · null = 제거 */
  currentValue?: number | null;
}

/* ── 관점 키 가드 (P1-B · LiveRefResolver) ────────────────
 *  R(정본) = 컨테이너 `perspectiveDefs` — 템플릿에서 떼어낸 그 해의 관점 목록
 *  W(사용) = `BscObjective.perspectiveKey` — 목표가 어느 관점에 속하는지 가리키는 키
 *  잘못된 · 옛 · 공백 키가 저장돼 있어도 **저장된 레코드는 지우거나 고쳐 쓰지 않고**,
 *  읽기 시점에 정본 목록으로 해석해 폴백한다 → 화면 · 집계에서 사라지는 고아 관점 0.
 */

export type BscPerspectiveRegistry = ReadonlyMap<string, BscPerspectiveDef>;

/** 관점 키 문자열 정규화 — 문자열만 · 앞뒤 공백 제거(레코드 원본은 바꾸지 않는다) */
export function normalizeBscPerspectiveKey(raw: unknown): string {
  return typeof raw === 'string' ? raw.trim() : '';
}

/** 정본 관점 정의 목록 → `key` 로 O(1) 조회하는 레지스트리(중복 · 빈 키는 첫 항목만) */
export function buildBscPerspectiveRegistry(raw: unknown): Map<string, BscPerspectiveDef> {
  const registry = new Map<string, BscPerspectiveDef>();
  if (!Array.isArray(raw)) return registry;
  for (const entry of raw) {
    if (!entry || typeof entry !== 'object') continue;
    const def = entry as BscPerspectiveDef;
    const key = normalizeBscPerspectiveKey(def.key);
    if (!key || registry.has(key)) continue;
    registry.set(key, def);
  }
  return registry;
}

/** 정본 관점 목록에 있는(또는 정규화 후 비어 있지 않은) 키인지 */
export function isKnownBscPerspectiveKey(raw: unknown, registry: BscPerspectiveRegistry): boolean {
  const key = normalizeBscPerspectiveKey(raw);
  return key !== '' && registry.has(key);
}

export interface BscPerspectiveResolution {
  /** 정본 목록에서 해석된 관점 키. 정본이 비어 있고 원본 키가 있으면 원본 키, 둘 다 없으면 null */
  key: string | null;
  /** 저장돼 있던 원본 키(정규화 후) */
  rawKey: string;
  /** 원본 키가 정본 목록에 없어 폴백했는지(고아 관점) */
  fallback: boolean;
}

/**
 * 관점 키 읽기 시점 해석(LiveRefResolver) — 정본 목록에 있으면 그 키를, 미등록 · 옛 키 · 공백이면
 * 정본의 첫 관점으로 폴백한다. 정본 목록이 비어 있으면 판단 기준이 없으므로 원본 키를 그대로 해석한다(보존).
 */
export function resolveBscPerspectiveKey(
  raw: unknown,
  registry: BscPerspectiveRegistry,
): BscPerspectiveResolution {
  const rawKey = normalizeBscPerspectiveKey(raw);
  if (rawKey !== '' && registry.has(rawKey)) return { key: rawKey, rawKey, fallback: false };
  const first = registry.keys().next();
  if (!first.done) return { key: first.value, rawKey, fallback: true };
  return { key: rawKey || null, rawKey, fallback: false };
}

export interface BscPerspectiveGroup<T> {
  def: BscPerspectiveDef;
  objectives: T[];
  /** 정본 목록에 없던 키로 이 관점에 폴백된 목표 id — 경고 · 감사용 */
  fallbackIds: string[];
}

/**
 * 목표를 정본 관점 순서대로 묶는다 — 정본 목록이 있는 한 모든 목표가 정확히 한 그룹에 나타난다(고아 0).
 * 미등록 · 옛 · 공백 키는 정본 첫 관점으로 폴백하고 `fallbackIds` 로 보고한다.
 */
export function groupBscObjectivesByPerspective<
  T extends { id: string; perspectiveKey: string },
>(
  objectives: readonly T[],
  defs: readonly BscPerspectiveDef[] | null | undefined,
): BscPerspectiveGroup<T>[] {
  const registry = buildBscPerspectiveRegistry(defs);
  const groups: BscPerspectiveGroup<T>[] = [];
  const byKey = new Map<string, BscPerspectiveGroup<T>>();
  for (const def of registry.values()) {
    const group: BscPerspectiveGroup<T> = { def, objectives: [], fallbackIds: [] };
    groups.push(group);
    byKey.set(def.key, group);
  }
  if (groups.length === 0) return groups;
  for (const objective of Array.isArray(objectives) ? objectives : []) {
    const resolved = resolveBscPerspectiveKey(objective.perspectiveKey, registry);
    const group = resolved.key ? byKey.get(resolved.key) : undefined;
    if (!group) continue;
    group.objectives.push(objective);
    if (resolved.fallback) group.fallbackIds.push(objective.id);
  }
  return groups;
}

export interface BscPerspectiveOrphan {
  objectiveId: string;
  periodKey: string;
  rawKey: string;
  resolvedKey: string | null;
}

/**
 * 고아 관점 감사(읽기 전용) — 정본 목록에 없거나 빈 `perspectiveKey` 를 가진 목표를 보고한다.
 * 저장된 레코드는 바꾸지 않는다 — 보고를 바탕으로 화면은 폴백 표시, 필요 시 사용자가 수정한다.
 */
export function auditBscPerspectiveOrphans(
  objectives: readonly Pick<BscObjective, 'id' | 'periodKey' | 'perspectiveKey'>[],
  defs: readonly BscPerspectiveDef[] | null | undefined,
): BscPerspectiveOrphan[] {
  const registry = buildBscPerspectiveRegistry(defs);
  if (registry.size === 0) return [];
  const out: BscPerspectiveOrphan[] = [];
  for (const objective of Array.isArray(objectives) ? objectives : []) {
    if (isKnownBscPerspectiveKey(objective.perspectiveKey, registry)) continue;
    const resolved = resolveBscPerspectiveKey(objective.perspectiveKey, registry);
    out.push({
      objectiveId: objective.id,
      periodKey: objective.periodKey,
      rawKey: normalizeBscPerspectiveKey(objective.perspectiveKey),
      resolvedKey: resolved.key,
    });
  }
  return out;
}

/* ── 목표 파생 값 규칙 버전 판정 (P1-C · RuleVersionedProjection) ── */

/** 저장된 목표 `ruleVersion` 이 현재 스티커 rollup 규칙 버전인가? */
export function isBscObjectiveRollupRuleVersionCurrent(ruleVersion: unknown): boolean {
  return isCurrentRuleVersion(ruleVersion, BSC_OBJECTIVE_ROLLUP_RULE_VERSION);
}

/** 이 목표의 `currentValue` 가 규칙 버전 불일치로 재계산 대상인가? (레거시 누락 → true) */
export function needsBscObjectiveRollupReindex(
  objective: Pick<BscObjective, 'ruleVersion'> | null | undefined,
): boolean {
  return !isBscObjectiveRollupRuleVersionCurrent(objective?.ruleVersion);
}

/* ── 회고(review) ──────────────────────────────────────── */

/**
 * 분기 회고 1건 — Firestore `pbsc/{uid}/reviews/{reviewKey}` (예: "2027-Q1").
 *  · `signals` — objectiveId → 신호(`on_track` | `adjust` | `paused`)
 *  · `metrics` — objectiveId → 수치(정량 지표 목표의 그 시점 값 · 선택)
 *  · 로컬 레코드는 문서 ID 와 같은 `id`(= reviewKey)를 keyPath 로 쓴다(저장 문서에는 넣지 않음).
 */
export interface BscReview {
  id: string;
  periodKey: string;
  quarter: BscReviewQuarter;
  signals: Record<string, BscSignal>;
  metrics?: Record<string, number>;
  reflection: string;
  updatedAt: number;
}

/** `putReview` 입력 — `signals`·`metrics` 는 항목 단위 병합(값이 null 이면 그 항목 제거) */
export interface BscReviewInput {
  reviewKey?: string;
  periodKey?: string;
  quarter?: BscReviewQuarter;
  signals?: Record<string, BscSignal | null>;
  metrics?: Record<string, number | null>;
  reflection?: string;
}

/* ── 수치 목표 표시 값 단일 해석 (P1-C) ───────────────────
 *  하나의 수치 목표에 값이 두 곳에 있을 수 있다.
 *    · `BscObjective.currentValue` — 스티커 집계 파생 값(P) · `putObjectiveDerived` 만 쓴다
 *    · `BscReview.metrics[objectiveId]` — 분기 점검에서 사용자가 직접 입력한 수동 값(W)
 *  표시 · 해석은 이 하나의 순수 함수만 쓴다(두 값 모두 읽기만 하고 지우거나 덮어쓰지 않는다).
 *  정본 우선순위:
 *    ① 스티커가 연결된 목표(`sticker` 존재) + 유효한 `currentValue` → 스티커 파생 값(자동 집계 정본 · 비활성 동결 포함)
 *    ② 수동 입력 `BscReview.metrics[objectiveId]` → 수동 값
 *    ③ 스티커 정의 없이 남은 `currentValue`(레거시 파생) → 그 값
 *    ④ 둘 다 없음 → null
 *  값 `0` 은 유효한 값이다(존재 여부는 유한한 수 여부로 판정 — truthy 검사 금지).
 */
export type BscObjectiveDisplayValueSource = 'sticker' | 'manual' | 'legacy' | 'none';

export interface BscObjectiveDisplayValue {
  /** 표시할 값 (없으면 null) */
  value: number | null;
  /** 어느 값이 정본으로 채택됐는지 */
  source: BscObjectiveDisplayValueSource;
  hasStickerValue: boolean;
  hasManualValue: boolean;
  /** `currentValue` 가 규칙 버전 불일치로 재계산 대상인지 */
  needsReindex: boolean;
  /** 스티커가 연결돼 있으나 비활성(`enabled === false`)이라 동결된 값인지 */
  stickerPaused: boolean;
}

function finiteObjectiveValue(raw: unknown): number | null {
  return typeof raw === 'number' && Number.isFinite(raw) ? raw : null;
}

/**
 * 수치 목표의 표시 현재 값 단일 해석 — `currentValue` vs `BscReview.metrics[objectiveId]`.
 *  · 스티커가 연결된 목표는 스티커 파생 값(`currentValue`)이 정본 — 수동 값이 함께 있어도 스티커 값이 이긴다.
 *  · 스티커가 없으면 수동 값(`metrics`)이 정본 — 스티커 없이 남은 `currentValue` 는 수동 값이 없을 때만 마지막 폴백.
 *  · 비활성 스티커의 동결 값은 그대로 `sticker` 정본이며 `stickerPaused` 로 표시한다.
 *  · 입력 객체를 변형하지 않는다(읽기 전용 순수 함수).
 */
export function resolveObjectiveDisplayValue(
  objective: Pick<BscObjective, 'id' | 'sticker' | 'currentValue' | 'ruleVersion'> | null | undefined,
  review?: Pick<BscReview, 'metrics'> | null,
): BscObjectiveDisplayValue {
  const stickerValue = finiteObjectiveValue(objective?.currentValue);
  const manualRaw =
    objective && review && review.metrics && typeof review.metrics === 'object'
      ? review.metrics[objective.id]
      : undefined;
  const manualValue = finiteObjectiveValue(manualRaw);
  const hasStickerValue = stickerValue !== null;
  const hasManualValue = manualValue !== null;
  const hasSticker = !!objective?.sticker;
  const stickerPaused = hasSticker && objective?.sticker?.enabled !== true;
  const needsReindex = objective ? needsBscObjectiveRollupReindex(objective) : false;

  if (hasSticker && hasStickerValue) {
    return { value: stickerValue, source: 'sticker', hasStickerValue, hasManualValue, needsReindex, stickerPaused };
  }
  if (hasManualValue) {
    return { value: manualValue, source: 'manual', hasStickerValue, hasManualValue, needsReindex, stickerPaused };
  }
  if (hasStickerValue) {
    return { value: stickerValue, source: 'legacy', hasStickerValue, hasManualValue, needsReindex, stickerPaused };
  }
  return { value: null, source: 'none', hasStickerValue, hasManualValue, needsReindex, stickerPaused };
}

/* ── 검증 · 정규화 유틸 ────────────────────────────────── */

const PERIOD_KEY_RE = /^\d{4}$/;
const REVIEW_KEY_RE = /^(\d{4})-(Q1|Q2|Q3|Q4|FY)$/;

/**
 * 기간 키 — 4자리 연도 `YYYY` (1900..2200). 컨테이너 문서 ID 로도 쓴다.
 * 예: "2027" 통과 · "27" · "2027-Q1" · "2027년" · 2027(숫자) 불통과
 */
export function isValidPeriodKey(value: unknown): value is string {
  if (typeof value !== 'string' || !PERIOD_KEY_RE.test(value)) return false;
  const year = Number(value);
  return year >= BSC_PERIOD_YEAR_MIN && year <= BSC_PERIOD_YEAR_MAX;
}

/**
 * 회고 키 — `{YYYY}-{Q1|Q2|Q3|Q4|FY}`. 회고 문서 ID 로도 쓴다.
 * 예: "2027-Q1" · "2027-FY" 통과 · "2027" · "2027-Q5" · "2027-Q01" 불통과
 */
export function isValidReviewKey(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  const m = REVIEW_KEY_RE.exec(value);
  if (!m) return false;
  return isValidPeriodKey(m[1]) && isBscReviewQuarter(m[2]);
}

/** `{periodKey}-{quarter}` 회고 키 만들기(검증 실패 시 예외) */
export function buildReviewKey(periodKey: string, quarter: BscReviewQuarter): string {
  if (!isValidPeriodKey(periodKey)) {
    throw new RangeError(`유효하지 않은 periodKey 입니다(YYYY): ${String(periodKey)}`);
  }
  if (!isBscReviewQuarter(quarter)) {
    throw new TypeError(`유효하지 않은 quarter 입니다: ${String(quarter)}`);
  }
  return `${periodKey}-${quarter}`;
}

/** 회고 키 → `{ periodKey, quarter }` (형식이 틀리면 null) */
export function parseReviewKey(
  reviewKey: unknown,
): { periodKey: string; quarter: BscReviewQuarter } | null {
  if (!isValidReviewKey(reviewKey)) return null;
  return {
    periodKey: reviewKey.slice(0, 4),
    quarter: reviewKey.slice(5) as BscReviewQuarter,
  };
}

/**
 * 버킷리스트 연결 id 정규화 — 문자열만 · 앞뒤 공백 제거 · 빈 값 버리기 · 중복 제거(등장 순) ·
 * 최대 `BSC_LINKED_BUCKET_IDS_MAX`(50)개.
 */
export function normalizeLinkedBucketIds(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const out: string[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    if (typeof item !== 'string') continue;
    const id = item.trim();
    if (!id || seen.has(id)) continue;
    seen.add(id);
    out.push(id);
    if (out.length >= BSC_LINKED_BUCKET_IDS_MAX) break;
  }
  return out;
}

/* ── id ────────────────────────────────────────────────── */

/**
 * BSC 레코드 id — `<prefix>_<시간(36진)>_<무작위>`.
 *  · 템플릿 `tpl` · 목표 `obj` · 기본 `bsc`
 *  · `crypto.randomUUID` 가 있으면 앞 16자리를, 없으면 `Math.random` 두 번을 쓴다.
 */
export function createBscId(prefix: string = 'bsc'): string {
  const clean = typeof prefix === 'string' && prefix.trim() !== '' ? prefix.trim() : 'bsc';
  let rand = '';
  const c = typeof globalThis !== 'undefined' ? (globalThis as { crypto?: Crypto }).crypto : undefined;
  if (c && typeof c.randomUUID === 'function') {
    rand = c.randomUUID().replace(/-/g, '').slice(0, 16);
  } else {
    rand =
      Math.random().toString(36).slice(2, 10) +
      Math.random().toString(36).slice(2, 10);
  }
  return `${clean}_${Date.now().toString(36)}_${rand}`;
}
