/**
 * 버킷리스트 도메인 타입 — PR #76
 *
 * 1단계(순수 기반 계층): 화면(뷰)은 아직 이 타입을 import 하지 않는다.
 * 버킷리스트 1단계 데이터 스키마 — 5년·5년·마지막 5년 구간(`BucketHorizon`) ·
 * 각 항목의 S.M.A.R.T. 지표(`BucketSmart`) · 타임시트 기표 5종(○ → • ✓ → ×)·
 * A/B/C 순위를 그대로 재사용한다.
 *
 * 저장소: IndexedDB `tld_bucket_v1` (`src/lib/bucketStore.ts`) — `items` · `tokenIndex`.
 * 명사 토큰: `src/lib/nounTokenizer.ts` — `tokenizeNouns` · `countNounTokens`.
 */

import type { TimesheetPriority, TimesheetStatus } from './timesheet';

/** 타임시트 타입 재사용 — 기표 5종 상태 · A/B/C 순위 · 1탭 순환 헬퍼 · 기표 메타 */
export type { TimesheetPriority, TimesheetStatus } from './timesheet';
export type { TimesheetStatusMeta } from './timesheet';
export {
  TIMESHEET_PRIORITY_CYCLE,
  TIMESHEET_STATUS_CYCLE,
  TIMESHEET_STATUS_DEFAULT,
  TIMESHEET_STATUS_META,
  nextTimesheetPriority,
  nextTimesheetStatus,
} from './timesheet';

/* ── 구간 (5년 · 5년 · 마지막 5년) ─────────────────────── */

/**
 * 버킷리스트 구간 — 인생의 남은 시간을 5년 단위 세 구간으로 나눈다.
 *  · `h1`: 1차 5년
 *  · `h2`: 2차 5년
 *  · `h3`: 마지막 5년
 */
export const BUCKET_HORIZONS = ['h1', 'h2', 'h3'] as const;

export type BucketHorizon = (typeof BUCKET_HORIZONS)[number];

/** 새 항목의 기본 구간 — 1차 5년 */
export const BUCKET_HORIZON_DEFAULT: BucketHorizon = 'h1';

/** 알 수 없는 값이면 false — 저장 레코드·필터 검증에 쓴다. */
export function isBucketHorizon(value: unknown): value is BucketHorizon {
  return value === 'h1' || value === 'h2' || value === 'h3';
}

/* ── S.M.A.R.T. 지표 ───────────────────────────────────── */

/**
 * 버킷리스트 항목마다 함께 적는 S.M.A.R.T. 지표.
 *  · `specific`   — Specific   : 무엇을 구체적으로?
 *  · `measurable` — Measurable : 어떤 기준/숫자로 확인?
 *  · `actionable` — Actionable : 당장 할 수 있는 행동은?
 *  · `reasonable` — Reasonable : 동기 — 왜 나에게 중요한가?
 *  · `targetTime` — Time       : 성취 체크 목표 시점 (`YYYY-MM` 또는 `YYYY-MM-DD`, 미지정 `''`)
 */
export interface BucketSmart {
  specific: string;
  measurable: string;
  actionable: string;
  reasonable: string;
  targetTime: string;
}

/** S.M.A.R.T. 필드 5종 (표시 순서) */
export const BUCKET_SMART_FIELDS = [
  'specific',
  'measurable',
  'actionable',
  'reasonable',
  'targetTime',
] as const;

export type BucketSmartField = (typeof BUCKET_SMART_FIELDS)[number];

/** 명사 토큰(`tokens`)에 합산되는 S.M.A.R.T. 텍스트 4필드 — `targetTime` 은 제외 */
export const BUCKET_SMART_TEXT_FIELDS = [
  'specific',
  'measurable',
  'actionable',
  'reasonable',
] as const;

export type BucketSmartTextField = (typeof BUCKET_SMART_TEXT_FIELDS)[number];

/** 모두 빈 문자열인 S.M.A.R.T. 기본값 */
export function emptyBucketSmart(): BucketSmart {
  return {
    specific: '',
    measurable: '',
    actionable: '',
    reasonable: '',
    targetTime: '',
  };
}

/** 채워진 S.M.A.R.T. 필드 수 — 0..5 (앞뒤 공백만 있는 값은 비어 있는 것으로 센다) */
export function countSmartFilled(smart: BucketSmart | null | undefined): number {
  if (!smart || typeof smart !== 'object') return 0;
  let filled = 0;
  for (const field of BUCKET_SMART_FIELDS) {
    const value = smart[field];
    if (typeof value === 'string' && value.trim() !== '') filled += 1;
  }
  return filled;
}

const TARGET_TIME_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TARGET_TIME_MONTH_RE = /^\d{4}-\d{2}$/;

/**
 * `smart.targetTime` 형식 검사 — `''` · `YYYY-MM` · `YYYY-MM-DD` 만 허용하고
 * 존재하지 않는 날짜(2026-02-30)·월(2026-13)은 false.
 */
export function isBucketTargetTime(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  if (value === '') return true;
  if (TARGET_TIME_DATE_RE.test(value)) {
    const d = new Date(`${value}T00:00:00.000Z`);
    return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
  }
  if (TARGET_TIME_MONTH_RE.test(value)) {
    const month = Number(value.slice(5, 7));
    return month >= 1 && month <= 12;
  }
  return false;
}

/* ── 항목 ──────────────────────────────────────────────── */

/**
 * 버킷리스트 항목 1건 — `items` 스토어 레코드 (keyPath: `id`).
 */
export interface BucketItem {
  /** `bkt_...` — `createBucketId()` 로 만든다 */
  id: string;
  /** 짧은 한 줄 제목 */
  title: string;
  /** Lexical 본문 평문 사본 (검색·미리보기·토큰용) */
  plainText: string;
  /** `LexicalForThreeLines` compact JSON (없으면 '') */
  lexicalJson: string;
  /** 5년·5년·마지막 5년 구간 */
  horizon: BucketHorizon;
  /** 타임시트 기표 5종 — 기본 `'planned'` (○) */
  status: TimesheetStatus;
  /** A/B/C 순위 — 기본 `null` */
  priority: TimesheetPriority;
  /** S.M.A.R.T. 지표 5종 */
  smart: BucketSmart;
  /** `title` + `plainText` + `smart` 4개 텍스트 필드의 `tokenizeNouns` 결과 (중복 제거) */
  tokens: string[];
  /** ms epoch */
  createdAt: number;
  /** ms epoch */
  updatedAt: number;
  /** `status === 'done'` 으로 전환된 시각(ms epoch), 아니면 null */
  completedAt?: number | null;
}

/** `saveBucketItem` 이 받는 입력 — 새 항목은 `horizon` 필수, 기존 항목은 준 필드만 바뀐다. */
export interface BucketItemInput {
  /** 생략하면 새 `bkt_...` 생성 · 있으면 그 id 를 갱신(레코드가 없으면 새로 만든다) */
  id?: string;
  title?: string;
  plainText?: string;
  lexicalJson?: string;
  horizon?: BucketHorizon;
  status?: TimesheetStatus;
  priority?: TimesheetPriority;
  smart?: Partial<BucketSmart>;
  /** 새 항목의 생성 시각(ms epoch) 덮어쓰기 — 기본 현재 시각 */
  createdAt?: number;
  /** `done` 전환 시 완료 시각 덮어쓰기 — 기본 현재 시각 */
  completedAt?: number | null;
}

/** 정렬 기준 — `'updated'`: 최근 수정순(기본) · `'target'`: 목표 시점 오름차순(미지정은 맨 뒤) */
export type BucketSortOrder = 'updated' | 'target';

/**
 * `listBucketItems` 필터 — 모든 항목은 선택(AND 결합).
 *  · `horizon`  : null/undefined = 전체
 *  · `status`   : null/undefined = 전체
 *  · `priority` : null/undefined/'any' = 전체 · 'A'/'B'/'C' = 해당 순위 · 'none' = 순위 미지정(null)만
 *  · `query`    : 명사 토큰(AND) — 제목·본문·S.M.A.R.T. 텍스트 4필드에서 뽑은 `tokens` 를 역색인으로 조회
 */
export interface BucketListFilter {
  horizon?: BucketHorizon | null;
  status?: TimesheetStatus | null;
  priority?: TimesheetPriority | 'any' | 'none' | null;
  query?: string;
  sort?: BucketSortOrder;
}

/** 역색인 참조 — 어느 버킷 항목 id 에 그 토큰이 있는지 */
export interface BucketTokenIndexRecord {
  token: string;
  ids: string[];
}

/** 자주 쓰인 명사 토큰 집계 1건 */
export interface BucketTokenCount {
  token: string;
  count: number;
}

/** 구간별 항목 수 — `all` 은 전체 */
export type BucketHorizonCounts = Record<BucketHorizon | 'all', number>;

/* ── id ────────────────────────────────────────────────── */

/**
 * 버킷 항목 id — `bkt_<시간(36진)>_<무작위>`.
 * `crypto.randomUUID` 가 있으면 앞 16자리를, 없으면 `Math.random` 두 번을 쓴다.
 */
export function createBucketId(): string {
  let rand = '';
  const c = typeof globalThis !== 'undefined' ? (globalThis as { crypto?: Crypto }).crypto : undefined;
  if (c && typeof c.randomUUID === 'function') {
    rand = c.randomUUID().replace(/-/g, '').slice(0, 16);
  } else {
    rand =
      Math.random().toString(36).slice(2, 10) +
      Math.random().toString(36).slice(2, 10);
  }
  return `bkt_${Date.now().toString(36)}_${rand}`;
}
