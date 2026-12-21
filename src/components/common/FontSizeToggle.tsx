import type { FontSizeBadgeState } from '../../hooks/useFontSize';

export interface FontSizeToggleProps {
  step: number;
  label: string;
  onCycle: () => void;
}

/**
 * 🔠 글자 크기 4단계 순환토글 버튼 — 라이브 `PickleFontSize.mount(...)` 가 만들던 DOM
 * (`.pkl-fs-btn.pkl-fs-compact > .pkl-fs-label + .pkl-fs-dots`)과 같다.
 * 클릭할 때마다 0 → +2 → +4 → +6 → 0 순환(첫 방문 기본값은 step 1 = +2px, `FONT_SIZE_DEFAULT_STEP`). MoreSheet `step4Slot` 1곳에만 둔다.
 */
export default function FontSizeToggle({ step, label, onCycle }: FontSizeToggleProps) {
  return (
    <button
      type="button"
      id="fontSizeToggle"
      className="pkl-fs-btn pkl-fs-compact prj-btn"
      data-fs-lock="1"
      data-testid="font-size-toggle"
      data-step={step}
      aria-label={label}
      title={label}
      onClick={onCycle}
    >
      <span className="pkl-fs-label">
        A<span className="pkl-fs-sub">a</span>
      </span>
      <span className="pkl-fs-dots" aria-hidden="true">
        {[0, 1, 2, 3].map((i) => (
          <span key={i} className={`pkl-fs-dot${i <= step ? ' active' : ''}`}></span>
        ))}
      </span>
    </button>
  );
}

export interface FontSizeBadgeProps {
  badge: FontSizeBadgeState;
}

/** 클릭 시 하단 중앙에 잠깐 뜨는 크기 안내 배지 — 라이브 `.pkl-fs-badge` */
export function FontSizeBadge({ badge }: FontSizeBadgeProps) {
  return (
    <div className={`pkl-fs-badge${badge.visible ? ' show' : ''}`} data-fs-lock="1" data-testid="font-size-badge">
      {badge.text}
    </div>
  );
}
