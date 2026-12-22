import { FLIP_SOUND_KINDS, type FlipSoundKind } from '../../lib/flipSound';

/**
 * FlipSoundRow — 카드 넘김 소리 3종 순환 행 (PR #31 → PR #36 공용 컴포넌트 추출)
 *
 * 기존 `MoreSheet` 안에 인라인으로 있던 `<button data-testid="flip-sound-cycle">` 1줄 순환 행을
 * **props 기반 독립 컴포넌트**로 꺼냈다. React(JSX) 외 의존성 0 — 앱 Context · i18n 모듈을 쓰지 않으므로
 * 다른 React 프로젝트에도 `src/lib/flipSound.ts` 와 함께 파일째 복사해 쓸 수 있다.
 *
 *  · 디자인은 기존 `.app-more-item.app-more-flip-sound` 그대로 유지한다(스타일은 앱 CSS 가 맡는다).
 *  · `visible={false}` 면 아무것도 렌더하지 않는다 (더보기 `효과음 · 리액션` OFF 시 숨김).
 *  · `showIcon={false}` 면 제목 앞 🃏 아이콘을 그리지 않는다 (기본 `true` — 기존 호출 호환 · PR #38 MoreSheet 는 false).
 *  · 탭 동작(순환 저장 + 미리 듣기 + 토스트)은 `onCycle` 으로 호출부가 맡고, 이 컴포넌트는
 *    표시(`kind` · `step`/`total` · `valueLabel`)와 접근성(`aria-label` · `data-kind` · `data-step`)만 담당한다.
 *
 *  다른 앱에서 쓰는 예:
 *    <FlipSoundRow
 *      kind={flipSound.getKind()}
 *      valueLabel={labelOf[flipSound.getKind()]}
 *      title="Card flip sound"
 *      desc="Tap to switch & preview"
 *      onCycle={() => { const next = flipSound.cycleKind(); flipSound.playFlipSound(next); setKind(next); }}
 *    />
 */

export interface FlipSoundRowProps {
  /** 표시 여부 — false 면 렌더하지 않는다(기본 true) */
  visible?: boolean;
  /** 현재 선택된 카드 넘김 소리 종류 (`data-kind`) */
  kind: FlipSoundKind;
  /** 1부터 시작하는 순환 단계 (`data-step`) — 생략하면 `kind` 순서에서 계산 (default 1 · book 2 · broom 3) */
  step?: number;
  /** 전체 단계 수 — 배지에 `step/total` 로 표시 (기본 3) */
  total?: number;
  /** 행 제목 — 앞의 🃏 아이콘은 `showIcon` 이 true 일 때만 컴포넌트가 그린다 (기본 `카드 넘김 소리`) */
  title?: string;
  /** 제목 앞 🃏 아이콘 표시 여부 (기본 true — 기존 호출 호환 · PR #38 MoreSheet 는 false 로 아이콘 없이 그림) */
  showIcon?: boolean;
  /** 행 설명 — `title` 속성과 `aria-label` 뒤쪽에도 쓰인다 (기본 `탭해 변경 · 바로 미리 듣기`) */
  desc?: string;
  /** 오른쪽 배지에 표시할 현재 값 라벨 (예: `기본` · `책 넘김` · `빗자루`) */
  valueLabel: string;
  /** 탭했을 때 — 순환 · 저장 · 미리 듣기 · 토스트는 호출부 책임 */
  onCycle: () => void;
  /** 루트 button 에 덧붙일 클래스 */
  className?: string;
  /** 루트 `data-testid` (기본 `flip-sound-cycle`) */
  testId?: string;
  /** `aria-label` 직접 지정 — 생략하면 `${title} — ${desc}` */
  ariaLabel?: string;
}

const DEFAULT_TITLE = '카드 넘김 소리';
const DEFAULT_DESC = '탭해 변경 · 바로 미리 듣기';

export default function FlipSoundRow({
  visible = true,
  kind,
  step,
  total = FLIP_SOUND_KINDS.length,
  title = DEFAULT_TITLE,
  showIcon = true,
  desc = DEFAULT_DESC,
  valueLabel,
  onCycle,
  className = '',
  testId = 'flip-sound-cycle',
  ariaLabel,
}: FlipSoundRowProps) {
  if (!visible) return null;

  const kindIndex = FLIP_SOUND_KINDS.indexOf(kind);
  const currentStep = step ?? (kindIndex >= 0 ? kindIndex + 1 : 1);

  return (
    <button
      type="button"
      className={`app-more-item app-more-flip-sound${className ? ` ${className}` : ''}`}
      data-testid={testId}
      data-kind={kind}
      data-step={currentStep}
      aria-label={ariaLabel ?? `${title} — ${desc}`}
      title={desc}
      onClick={onCycle}
    >
      <span className="app-more-main">
        <span className="app-more-label">
          {showIcon ? (
            <>
              <span aria-hidden="true">🃏</span> {title}
            </>
          ) : (
            title
          )}
        </span>
        <span className="app-more-desc">{desc}</span>
      </span>
      <span className="app-more-state app-more-flip-state" data-testid="flip-sound-state">
        <span className="app-more-flip-name" data-testid="flip-sound-name">
          {valueLabel}
        </span>
        <span className="app-more-flip-step" aria-hidden="true">
          {currentStep}/{total}
        </span>
      </span>
    </button>
  );
}
