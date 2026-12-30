/**
 * PriorityRankToggle — 공용 우선순위 A/B/C 등급 토글 (PR #101)
 *
 * PR #95·#96 의 `오늘의 우선순위` 배너 오른쪽 등급 칸(민트 A · 라벤더 B · 앰버 C 파스텔 배경 + 1px dashed 경계선)
 * 디자인 언어를 앱 전체의 우선순위 토글 5곳에서 하나의 컴포넌트로 공유한다.
 *
 *  · `src/styles/priority-rank-toggle.css` 와 한 쌍 — 등급별 파스텔 팔레트(라이트/다크)를 이 파일 하나에서 소유한다.
 *  · variant 4종 (모두 같은 팔레트 · 같은 1px 경계 · 같은 누름 피드백)
 *      - `banner` : DiaryView `#priorityChipRank` — 배너 오른쪽 등급 칸(왼쪽 1px dashed 구분선 · 오른쪽 라운드 클립)
 *      - `chip`   : DiaryView `#rankBtn` — 3번째 줄 우선순위 등급 원형 칩
 *      - `pill`   : BucketEditView `bucket-edit-priority` — `우선순위 A` 라벨이 함께 있는 알약
 *      - `badge`  : BucketView `.bk-prio` · TimesheetView `.ts-prio` — 한 글자(또는 `·`) 원형 배지
 *  · `rank` 는 `'A' | 'B' | 'C' | null | ''` — 없음(null/'' )은 점선 테두리 + `·` 로 표현한다.
 *  · 1탭 순환 규칙은 `allowNone` 하나로 갈린다.
 *      - `allowNone=false`(기본) : `A → B → C → A`  (일기: 배너 등급 칸 · #rankBtn)
 *      - `allowNone=true`        : `null → A → B → C → null`  (버킷리스트 · 타임시트 배지)
 *    다음 값 계산은 `nextPriorityRank()` 가 담당하고, 선택된 다음 값과 클릭 이벤트를 `onCycle(next, event)` 로 넘긴다
 *    (저장·토스트·`stopPropagation` 은 호출부가 그대로 소유 — 컴포넌트는 저장소를 모른다).
 *  · 기존 계약 보존
 *      - `id` · `data-testid` · `aria-label` · `title` 그대로 전달
 *      - `data-rank` (배너 등급) 와 `data-priority` (버킷·타임시트) 둘 다 같은 값으로 노출
 *      - `data-variant` · `data-empty="true"` · `has-prio` · `is-a|is-b|is-c` · `is-empty` 클래스
 *      - `readOnly` 이면 `<button>` 대신 `<span data-readonly="true">` — 비활성 배지로 재사용
 *  · 키보드/ARIA: `<button type="button">` 네이티브 Enter·Space → click 그대로 동작한다.
 */
import type { MouseEvent, ReactNode } from 'react';
import '../../styles/priority-rank-toggle.css';

export type PriorityRank = 'A' | 'B' | 'C';
export type PriorityRankValue = PriorityRank | null | '' | undefined;
export type PriorityRankVariant = 'banner' | 'chip' | 'pill' | 'badge';

export interface PriorityRankToggleProps {
  /** 현재 등급 — `null`/`''` 는 '우선순위 없음' */
  rank: PriorityRankValue;
  /** 시각 계열 (기본 `'badge'`) */
  variant?: PriorityRankVariant;
  /** 순환에 '없음(null)' 포함 여부 — 기본 `false`(A → B → C → A) */
  allowNone?: boolean;
  /** 탭(또는 Enter·Space) 시 다음 등급이 정해지면 호출 — `next` 는 `allowNone` 규칙으로 계산된 값 */
  onCycle?: (next: PriorityRankValue, event: MouseEvent<HTMLButtonElement>) => void;
  /** `pill` 변형의 표시 문구 (예: `우선순위 A` · `우선순위 없음`). `badge`/`chip`/`banner` 는 글자 대신 등급 문자를 쓴다 */
  label?: ReactNode;
  id?: string;
  /** 호스트 화면의 레이아웃·전용 클래스 (`priority-rank-btn` · `bk-btn bk-badge bk-prio` · `ts-btn ts-badge ts-prio` 등) */
  className?: string;
  ariaLabel?: string;
  title?: string;
  /** 읽기 전용 — 버튼 대신 `span` 으로 렌더한다 (기본 `false`) */
  readOnly?: boolean;
  /** `data-testid` 값 (기존 이름 그대로 전달) */
  testId?: string;
}

/** 등급 문자열이 A/B/C 인지 판별해 정규화한다 — 그 외는 `''`(없음) */
export function normalizePriorityRank(rank: PriorityRankValue): PriorityRank | '' {
  return rank === 'A' || rank === 'B' || rank === 'C' ? rank : '';
}

/** 1탭 순환 — 기본 A→B→C→A · `allowNone` 이면 null → A → B → C → null */
export function nextPriorityRank(
  current: PriorityRankValue,
  allowNone = false,
): PriorityRankValue {
  if (current === 'A') return 'B';
  if (current === 'B') return 'C';
  if (current === 'C') return allowNone ? null : 'A';
  return 'A';
}

export default function PriorityRankToggle({
  rank,
  variant = 'badge',
  allowNone = false,
  onCycle,
  label,
  id,
  className,
  ariaLabel,
  title,
  readOnly = false,
  testId,
}: PriorityRankToggleProps) {
  const value = normalizePriorityRank(rank);
  const hasRank = value !== '';
  const classes = [
    'prt',
    `prt-${variant}`,
    hasRank ? `is-${value.toLowerCase()}` : 'is-empty',
    hasRank ? 'has-prio' : '',
    className || '',
  ]
    .filter(Boolean)
    .join(' ');

  const common = {
    id,
    className: classes,
    'data-variant': variant,
    'data-rank': value,
    'data-priority': value,
    'data-empty': hasRank ? undefined : 'true',
    'data-testid': testId,
    title,
    'aria-label': ariaLabel,
  };

  const glyph = (
    <span
      className={`prt-glyph${variant === 'banner' ? ' pc-rank' : ''}${hasRank ? ` is-${value.toLowerCase()}` : ''}`}
      aria-hidden="true"
    >
      {hasRank ? value : '·'}
    </span>
  );

  const content =
    variant === 'pill'
      ? hasRank
        ? label != null
          ? <span className="prt-label">{label}</span>
          : glyph
        : (
          <>
            {glyph}
            {label != null ? <span className="prt-label">{label}</span> : null}
          </>
        )
      : glyph;

  if (readOnly) {
    return (
      <span {...common} data-readonly="true">
        {content}
      </span>
    );
  }

  return (
    <button
      {...common}
      type="button"
      onClick={(event) => {
        if (!onCycle) return;
        onCycle(nextPriorityRank(value, allowNone), event);
      }}
    >
      {content}
    </button>
  );
}
