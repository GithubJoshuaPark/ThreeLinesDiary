/**
 * 버킷리스트 도메인 타입 — PR #76
 *
 * 1단계(순수 기반 계층): 화면(뷰)은 아직 이 타입을 import 하지 않는다.
 * 버킷리스트 1단계 데이터 스키마 — 유연한 연 단위 목표 연도(`targetYear: number | null`, 5년 구간 강제 없음) ·
 * 각 항목의 S.M.A.R.T. 지표(`BucketSmart`) · 타임시트 기표 5종(○ → • ✓ → ×)·
 * A/B/C 순위를 그대로 재사용한다.
 *
 * 저장소: IndexedDB `tld_bucket_v1` (`src/lib/bucketStore.ts`) — `items` · `tokenIndex`.
 * 명사 토큰: `src/lib/nounTokenizer.ts` — `tokenizeNouns` · `countNounTokens`.
 */

import type { TimesheetPriority, TimesheetStatus } from './timesheet';
import { NOUN_TOKENIZER_RULE_VERSION } from '../lib/nounTokenizer';
import { isCurrentRuleVersion } from './ruleVersion';

/**
 * P1-C — 버킷 항목 `tokens` · `tokenIndex` 파생 색인의 규칙 버전(RuleVersionedProjection).
 *  `title` + `plainText` + S.M.A.R.T. 4개 텍스트 필드의 `tokenizeNouns` 결과는 규칙이 바뀌면 옛 결과가 남는다.
 *  저장된 항목의 `ruleVersion` 이 다르거나 없는 레거시 데이터는 첫 접근에서 자동 재색인된다.
 */
export const BUCKET_TOKEN_RULE_VERSION = NOUN_TOKENIZER_RULE_VERSION;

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

/* ── 목표 연도 (연 단위 · 유연) ─────────────────────────── */

/** 목표 연도로 허용하는 정수 범위 — 1900..2200 */
export const BUCKET_TARGET_YEAR_MIN = 1900;
export const BUCKET_TARGET_YEAR_MAX = 2200;

/**
 * 유연한 연 단위 목표 연도 — 5년 구간 같은 고정 묶음은 강제하지 않는다.
 * 사용자가 원하는 해를 그대로 정한다(정수 1900..2200). 미지정은 `null`.
 */
export function isBucketTargetYear(value: unknown): value is number {
  return (
    typeof value === 'number' &&
    Number.isInteger(value) &&
    value >= BUCKET_TARGET_YEAR_MIN &&
    value <= BUCKET_TARGET_YEAR_MAX
  );
}

/* ── S.M.A.R.T. 지표 ───────────────────────────────────── */

/**
 * 버킷리스트 항목마다 함께 적는 S.M.A.R.T. 지표.
 *  · `specific`   — Specific   : 무엇을 구체적으로?
 *  · `measurable` — Measurable : 어떤 기준/숫자로 확인?
 *  · `actionable` — Actionable : 당장 할 수 있는 행동은?
 *  · `reasonable` — Reasonable : 동기 — 왜 나에게 중요한가?
 *  · `targetTime` — Time       : 성취 체크 목표 시점 (`YYYY` · `YYYY-MM` · `YYYY-MM-DD`, 미지정 `''`)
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

/**
 * PR #79 — S.M.A.R.T. 텍스트 4필드의 `LexicalForThreeLines (mode="compact")` 직렬화 JSON.
 *  · 키는 `specific` · `measurable` · `actionable` · `reasonable` (Time 은 구조화 `<input>` 유지 → 제외).
 *  · 기존 평문 `smart.{field}` 는 **1급 필드로 그대로 유지**한다 — 명사 토큰 · 검색 · `countSmartFilled` ·
 *    기존 평문-only 레코드와 100% 호환. 이 값은 서식(굵게·기울임·이모지 꾸미기)을 보존하는 선택 필드다.
 *  · 구버전 레코드에는 없을 수 있다(없으면 평문 `smart[field]` 로 초기 표시).
 */
export type BucketSmartLexical = Partial<Record<BucketSmartTextField, string>>;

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

const TARGET_TIME_YEAR_RE = /^\d{4}$/;
const TARGET_TIME_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TARGET_TIME_MONTH_RE = /^\d{4}-\d{2}$/;

/**
 * `smart.targetTime` 형식 검사 — `''` · `YYYY` · `YYYY-MM` · `YYYY-MM-DD` 만 허용하고
 * 존재하지 않는 날짜(2026-02-30)·월(2026-13)·범위 밖 연도(1900..2200 밖)는 false.
 */
export function isBucketTargetTime(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  if (value === '') return true;
  if (TARGET_TIME_YEAR_RE.test(value)) {
    return isBucketTargetYear(Number(value));
  }
  if (TARGET_TIME_DATE_RE.test(value)) {
    if (!isBucketTargetYear(Number(value.slice(0, 4)))) return false;
    const d = new Date(`${value}T00:00:00.000Z`);
    return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
  }
  if (TARGET_TIME_MONTH_RE.test(value)) {
    if (!isBucketTargetYear(Number(value.slice(0, 4)))) return false;
    const month = Number(value.slice(5, 7));
    return month >= 1 && month <= 12;
  }
  return false;
}

/* ── PR #80: T · Time 숫자 패드 자동 하이픈 ─────────────────── */

/** 숫자(`0-9`)만 최대 8자리 추출 — `YYYYMMDD` */
export function extractTargetTimeDigits(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw.replace(/[^0-9]/g, '').slice(0, 8);
}

/**
 * PR #80 — `smart.targetTime` 실시간 입력 포매터(숫자 패드 유지 · 자동 하이픈).
 *  · 숫자만 최대 8자리 추출해 `YYYY` → `YYYY-MM` → `YYYY-MM-DD` 로 하이픈을 넣는다.
 *  · `20301` → `2030-1` · `203012` → `2030-12` · `20301225` → `2030-12-25`
 *  · 이미 하이픈·점·슬래시가 섞인 입력(`2030-12`, 붙여넣기)도 숫자만 재추출해 같은 규칙으로 정규화한다.
 *  · 백스페이스로 지울 때도 숫자만 다시 포맷하므로 `2030-1` 에서 `1` 을 지우면 `2030` 으로 깔끔히 줄어든다.
 *  · 형식 검증은 하지 않는다(유효성은 `isBucketTargetTime` · 저장 시 `normalizeTargetTime` 뒤 검사).
 */
export function formatTargetTimeInput(raw: unknown): string {
  const digits = extractTargetTimeDigits(raw);
  if (digits.length <= 4) return digits;
  if (digits.length <= 6) return `${digits.slice(0, 4)}-${digits.slice(4)}`;
  return `${digits.slice(0, 4)}-${digits.slice(4, 6)}-${digits.slice(6, 8)}`;
}

/**
 * PR #80 — 저장·검증 전 `smart.targetTime` 정규화.
 *  · 빈 문자열 · 공백만 → `''` (미지정)
 *  · 숫자 1~8자리(하이픈·점·슬래시 등 구분자 허용) → `formatTargetTimeInput` 과 같은 `YYYY[-MM[-DD]]`
 *  · 그 밖(9자리 이상 · 숫자 0개) → 다듬은 원문 그대로 반환 → `isBucketTargetTime` 이 거부한다.
 *  · 잘못된 월(`203013` → `2030-13`) · 5자리(`20301` → `2030-1`) · 7자리(`2030122` → `2030-12-2`) ·
 *    없는 날짜(`20300230` → `2030-02-30`)는 `isBucketTargetTime(normalizeTargetTime(raw)) === false` 로 기존처럼 warning.
 */
export function normalizeTargetTime(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (trimmed === '') return '';
  const digits = trimmed.replace(/[^0-9]/g, '');
  if (digits.length === 0 || digits.length > 8) return trimmed;
  return formatTargetTimeInput(digits);
}

/**
 * `smart.targetTime` 의 앞 4자리에서 목표 연도를 뽑는다.
 * 형식이 잘못됐거나 빈 문자열이면 `null`.
 */
export function parseBucketTargetYear(targetTime: unknown): number | null {
  if (typeof targetTime !== 'string' || targetTime.length < 4) return null;
  if (!isBucketTargetTime(targetTime)) return null;
  const year = Number(targetTime.slice(0, 4));
  return isBucketTargetYear(year) ? year : null;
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
  /** 유연한 연 단위 목표 연도 (정수 1900..2200, 미지정 null) — `smart.targetTime` 앞 4자리에서 자동 추출 */
  targetYear: number | null;
  /** 타임시트 기표 5종 — 기본 `'planned'` (○) */
  status: TimesheetStatus;
  /** A/B/C 순위 — 기본 `null` */
  priority: TimesheetPriority;
  /** S.M.A.R.T. 지표 5종 */
  smart: BucketSmart;
  /** PR #79 — S.M.A.R.T. 4칸의 Lexical compact JSON (평문 `smart` 와 함께 저장 · 구버전 레코드에는 없을 수 있다) */
  smartLexical?: BucketSmartLexical;
  /** `title` + `plainText` + `smart` 4개 텍스트 필드의 `tokenizeNouns` 결과 (중복 제거) */
  tokens: string[];
  /** ms epoch */
  createdAt: number;
  /** ms epoch */
  updatedAt: number;
  /** `status === 'done'` 으로 전환된 시각(ms epoch), 아니면 null */
  completedAt?: number | null;
  /**
   * P1-C — 이 항목의 토큰 색인(`tokens`·`tokenIndex`)을 만든 규칙 버전(RuleVersionedProjection).
   *  `BUCKET_TOKEN_RULE_VERSION` 과 다르거나 없으면 재색인 대상이다(재색인은 `updatedAt` 을 건드리지 않는다).
   */
  ruleVersion?: number;
}

/** 저장된 항목의 토큰 파생 색인이 현재 규칙 버전인가? */
export function isBucketTokenRuleVersionCurrent(ruleVersion: unknown): boolean {
  return isCurrentRuleVersion(ruleVersion, BUCKET_TOKEN_RULE_VERSION);
}

/** 이 항목의 tokens·tokenIndex 재색인이 필요한가? (ruleVersion 누락 레거시 → true) */
export function needsBucketTokenReindex(
  item: Pick<BucketItem, 'ruleVersion'> | null | undefined,
): boolean {
  return !isBucketTokenRuleVersionCurrent(item?.ruleVersion);
}

/** `saveBucketItem` 이 받는 입력 — 기존 항목은 준 필드만 바뀐다. */
export interface BucketItemInput {
  /** 생략하면 새 `bkt_...` 생성 · 있으면 그 id 를 갱신(레코드가 없으면 새로 만든다) */
  id?: string;
  title?: string;
  plainText?: string;
  lexicalJson?: string;
  /** 정수 1900..2200 또는 null(미지정) · 생략 시 `smart.targetTime` 앞 4자리에서 자동 추출 */
  targetYear?: number | null;
  status?: TimesheetStatus;
  priority?: TimesheetPriority;
  smart?: Partial<BucketSmart>;
  /** PR #79 — S.M.A.R.T. 4칸 Lexical compact JSON (필드 단위 병합 · 빈 문자열/잘못된 JSON 은 제거) */
  smartLexical?: BucketSmartLexical;
  /** 새 항목의 생성 시각(ms epoch) 덮어쓰기 — 기본 현재 시각 */
  createdAt?: number;
  /** `done` 전환 시 완료 시각 덮어쓰기 — 기본 현재 시각 */
  completedAt?: number | null;
}

/** 정렬 기준 — `'updated'`: 최근 수정순(기본) · `'target'`: 목표 연도·목표 시점 오름차순(미지정은 맨 뒤) */
export type BucketSortOrder = 'updated' | 'target';

/**
 * `listBucketItems` 필터 — 모든 항목은 선택(AND 결합).
 *  · `targetYear` : null/undefined = 전체 · `'none'` = 연도 미지정(null)만 · 정수 = 해당 연도만
 *  · `status`   : null/undefined = 전체
 *  · `priority` : null/undefined/'any' = 전체 · 'A'/'B'/'C' = 해당 순위 · 'none' = 순위 미지정(null)만
 *  · `query`    : 명사 토큰(AND) — 제목·본문·S.M.A.R.T. 텍스트 4필드에서 뽑은 `tokens` 를 역색인으로 조회
 */
export interface BucketListFilter {
  targetYear?: number | 'none' | null;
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

/** 연도별 항목 수 1건 — `year: 'none'` 은 목표 연도 미지정 */
export interface BucketYearCount {
  year: number | 'none';
  count: number;
}

/** `countBucketByYear()` 반환 — 실제 저장된 연도만 오름차순 + 미지정 건수 + 전체 */
export interface BucketYearSummary {
  total: number;
  unset: number;
  years: Array<{ year: number; count: number }>;
}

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
