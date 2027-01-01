/**
 * 프랭클린 다이어리 타임시트(시간대별 기록) 도메인 타입 — PR #70
 *
 * 1단계(순수 기반 계층): 화면(뷰)은 아직 이 타입을 import 하지 않는다.
 * 타임시트 1단계 데이터 스키마 — 기표 5종(○ → • ✓ → ×) · A/B/C 순위 · 시간대(0..23) 슬롯.
 *
 * 저장소: IndexedDB `tld_timesheet_v1` (`src/lib/timesheetStore.ts`) — `days` · `tokenIndex`.
 * 명사 토큰: `src/lib/nounTokenizer.ts` — `tokenizeNouns` · `countNounTokens`.
 * PR #91 — 범용 스티커: 슬롯 선택 필드 `stickerRefs?: StickerRef[]` (없는 기존 레코드 무변경).
 */
import type { StickerRef } from './sticker';
import { NOUN_TOKENIZER_RULE_VERSION } from '../lib/nounTokenizer';
import { isCurrentRuleVersion } from './ruleVersion';

/**
 * P1-C — 명사 토큰 파생 색인의 규칙 버전(RuleVersionedProjection).
 *  `TimesheetSlot.tokens` · `TimesheetDay.dayTokens` · `tokenIndex` 역색인은 `tokenizeNouns(plainText)` 로
 *  언제든 다시 만들 수 있다. 토큰화 규칙이 바뀌면 `NOUN_TOKENIZER_RULE_VERSION` 과 함께 올라가며,
 *  저장된 day 의 `ruleVersion` 이 다르거나 없는 레거시 데이터는 첫 접근에서 자동 재색인된다.
 */
export const TIMESHEET_TOKEN_RULE_VERSION = NOUN_TOKENIZER_RULE_VERSION;

/** 시간대 슬롯 기표 5종 — 1탭 순환 순서: planned → in_progress → done → forwarded → canceled → planned */
export type TimesheetStatus = 'planned' | 'forwarded' | 'in_progress' | 'done' | 'canceled';

export const TIMESHEET_STATUS_DEFAULT: TimesheetStatus = 'planned';

/** 1탭 순환 순서(시계 방향) */
export const TIMESHEET_STATUS_CYCLE: readonly TimesheetStatus[] = [
  'planned',
  'in_progress',
  'done',
  'forwarded',
  'canceled',
];

export interface TimesheetStatusMeta {
  /** UI 기표 — ○ (계획) · → (이월) · • (진행 중) · ✓ (완료) · × (취소) */
  readonly glyph: string;
  /** 표시·정렬용 순번 (○ → • ✓ → ×) */
  readonly order: number;
  /** 토스트·배지 색 계열 (기존 ToastType 과 같은 이름) */
  readonly tone: 'info' | 'success' | 'warning' | 'error';
}

/** UI 기표 매핑 상수 — 화면은 이 표 하나만 본다. */
export const TIMESHEET_STATUS_META: Record<TimesheetStatus, TimesheetStatusMeta> = {
  planned: { glyph: '○', order: 0, tone: 'info' },
  forwarded: { glyph: '→', order: 3, tone: 'warning' },
  in_progress: { glyph: '•', order: 1, tone: 'info' },
  done: { glyph: '✓', order: 2, tone: 'success' },
  canceled: { glyph: '×', order: 4, tone: 'error' },
};

/**
 * 1탭 순환 헬퍼 — planned → in_progress → done → forwarded → canceled → planned.
 * 알 수 없는 값(undefined · null 포함)은 기본값 `planned` 로 되돌린다.
 */
export function nextTimesheetStatus(current: TimesheetStatus | null | undefined): TimesheetStatus {
  if (!current) return 'planned';
  const idx = TIMESHEET_STATUS_CYCLE.indexOf(current);
  if (idx < 0) return 'planned';
  return TIMESHEET_STATUS_CYCLE[(idx + 1) % TIMESHEET_STATUS_CYCLE.length];
}

/** A/B/C 순위 — 미지정은 null */
export type TimesheetPriority = 'A' | 'B' | 'C' | null;

/** 순위 1탭 순환 순서 (null → A → B → C → null) */
export const TIMESHEET_PRIORITY_CYCLE: readonly Exclude<TimesheetPriority, null>[] = ['A', 'B', 'C'];

/** 1탭 순환 헬퍼 — null → 'A' → 'B' → 'C' → null */
export function nextTimesheetPriority(
  current: TimesheetPriority | undefined,
): TimesheetPriority {
  if (current === 'A') return 'B';
  if (current === 'B') return 'C';
  if (current === 'C') return null;
  return 'A';
}

/** 시간대 범위 — hh24 0..23 */
export const TIMESHEET_HOUR_MIN = 0;
export const TIMESHEET_HOUR_MAX = 23;
/** 같은 등급 내 순위(선택) 범위 1..99 */
export const TIMESHEET_PRIORITY_RANK_MIN = 1;
export const TIMESHEET_PRIORITY_RANK_MAX = 99;

/** 시간대 슬롯 1칸 — 하루의 한 시간(hh24)에 적은 기록 */
export interface TimesheetSlot {
  /** 0..23 (hh24) */
  hour: number;
  /** 평문 사본 (검색·미리보기·요약용) */
  plainText: string;
  /** LexicalForThreeLines JSON (없으면 '') */
  lexicalJson: string;
  /** A/B/C 순위 (미지정 null) */
  priority: TimesheetPriority;
  /** 같은 등급 내 순위 (선택, 1..99) */
  priorityRank?: number;
  /** 기본 'planned' */
  status: TimesheetStatus;
  /** 저장 시 nounTokenizer 로 자동 추출된 명사 토큰 (중복 제거·정규화) */
  tokens: string[];
  /** ISO UTC */
  updatedAt: string;
  /** PR #91 — 이 슬롯에 붙인 범용 스티커 참조(선택 · 없으면 미부착) */
  stickerRefs?: StickerRef[];
}

/** 하루치 타임시트 — `days` 스토어 레코드 (keyPath: 'dateKey') */
export interface TimesheetDay {
  /** 'YYYY-MM-DD' */
  dateKey: string;
  /** 기록된 시간대(희소 배열) — hour 오름차순 정렬 저장 */
  slots: TimesheetSlot[];
  /** 해당 일자 전체 고유 명사 토큰 (hour 순 등장 순) */
  dayTokens: string[];
  /** ISO UTC */
  updatedAt: string;
  /**
   * P1-C — 이 day 의 토큰 색인(`tokens`·`dayTokens`·역색인)을 만든 규칙 버전(RuleVersionedProjection).
   *  `TIMESHEET_TOKEN_RULE_VERSION` 과 다르거나 없으면 재색인 대상이다(재색인은 `updatedAt` 을 건드리지 않는다).
   */
  ruleVersion?: number;
}

/** 저장된 day 의 토큰 파생 색인이 현재 규칙 버전인가? */
export function isTimesheetTokenRuleVersionCurrent(ruleVersion: unknown): boolean {
  return isCurrentRuleVersion(ruleVersion, TIMESHEET_TOKEN_RULE_VERSION);
}

/** 이 day 의 tokens·dayTokens·tokenIndex 재색인이 필요한가? (ruleVersion 누락 레거시 → true) */
export function needsTimesheetTokenReindex(
  day: Pick<TimesheetDay, 'ruleVersion'> | null | undefined,
): boolean {
  return !isTimesheetTokenRuleVersionCurrent(day?.ruleVersion);
}

/** 검색 질의 — 모든 항목은 선택(AND 결합) */
export interface TimesheetSearchQuery {
  /** 사람이 입력한 검색어 — 명사 토큰화 + 평문 부분 매칭 */
  keyword?: string;
  /** 명사 토큰 1개 정확 매칭(대소문자 무시) — 역색인 조회 */
  token?: string;
  priority?: TimesheetPriority;
  status?: TimesheetStatus;
  /** 'YYYY-MM-DD' 포함 시작일 */
  dateFrom?: string;
  /** 'YYYY-MM-DD' 포함 종료일 */
  dateTo?: string;
}

/** 검색 결과 1건 — 슬롯의 요약 */
export interface TimesheetSearchHit {
  dateKey: string;
  hour: number;
  plainText: string;
  priority: TimesheetPriority;
  status: TimesheetStatus;
  tokens: string[];
  updatedAt: string;
}

/** saveTimesheetSlot 이 받는 부분 패치 — tokens·updatedAt 은 저장소가 자동 계산한다. */
export interface TimesheetSlotPatch {
  plainText?: string;
  lexicalJson?: string;
  priority?: TimesheetPriority;
  /** undefined = 유지 · null = 제거 */
  priorityRank?: number | null;
  status?: TimesheetStatus;
  /** PR #91 — undefined = 유지 · null = 모두 떼기 · 배열 = 교체 */
  stickerRefs?: StickerRef[] | null;
}

/** 역색인 참조 — 어느 날짜 어느 시간대에 그 토큰이 있는지 */
export interface TimesheetTokenRef {
  dateKey: string;
  hour: number;
}

/** `tokenIndex` 스토어 레코드 (keyPath: 'token') */
export interface TimesheetTokenIndexRecord {
  token: string;
  refs: TimesheetTokenRef[];
}

/** 자주 쓰인 명사 토큰 집계 1건 */
export interface TimesheetTokenCount {
  token: string;
  count: number;
}
