/**
 * FireflyCursor — 커서 좌측 상단(-30px, -30px)을 따라다니는 금빛 반딧불이 (공용 컴포넌트 · PR #18)
 *
 * PR #17 의 `useCaretFirefly.ts` 측정/위치 계산과 반딧불이 DOM(`.caret-firefly` · `.caret-mirror`)을
 * 자체 포함(self-contained) 컴포넌트로 캡슐화했다. 다른 프로젝트에도 이 파일 + `src/styles/firefly-cursor.css`
 * 두 개를 복사하면 바로 쓸 수 있다.
 *
 *  · 기준 컨테이너(`containerRef`)는 `position: relative` 여야 한다 — 반딧불이는 그 안에 absolute 로 뜬다.
 *  · `<textarea>` / `<input type="text">` / `[contenteditable="true"]` 의 커서 위치를 hidden mirror
 *    (`.caret-mirror`) · Selection Range 로 측정해 컨테이너 기준 `(caretX + offsetX, caretY + offsetY)` 로
 *    반딧불이 **중심**을 옮긴다(`transform: translate3d(...)` · CSS transition 0.14s).
 *  · 컨테이너 내부 안전 영역(6px ~ width-22px / height-22px)으로 클램핑해 390px 화면 가로 넘침 0px · 카드 밖 잘림 없음.
 *  · 마지막 입력/커서 이동 후 `idleMs`(기본 1600ms) 동안 입력이 없으면 `is-visible` 를 떼어 opacity 0 으로
 *    부드럽게 숨는다(`focusout` 시에도 즉시 숨김 · 다시 입력하면 즉시 나타난다).
 *  · 입력마다 `is-pulsing` 을 재시작해 작은 반딧불이 펄스를 터뜨린다.
 *
 * 사용법 (2가지 모두 지원):
 *  1) 자동 추적(event delegation · 기본) — 컨테이너 안의 입력 요소에서 일어나는
 *     `input` · `keyup` · `click` · `focusout` 을 컴포넌트가 스스로 리스닝한다.
 *       <FireflyCursor containerRef={cardRef} enabled={typingFxEnabled} onPulse={() => ...} />
 *  2) 명령형 ref — `FireflyCursorHandle.track(el, { pulse })` · `.hide()` 로 직접 제어한다.
 *       const fireflyRef = useRef<FireflyCursorHandle>(null);
 *       <FireflyCursor ref={fireflyRef} containerRef={cardRef} autoTrack={false} />
 *       fireflyRef.current?.track(textarea, { pulse: true });
 */
import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import type { RefObject } from 'react';

/** 반딧불이 중심을 커서에서 기본(-30px, -30px) 옮기는 거리(px) — CSS `.caret-firefly` 와 맞춘다 */
export const FIREFLY_DEFAULT_OFFSET_X = -30;
export const FIREFLY_DEFAULT_OFFSET_Y = -30;
/** 금빛 코어 지름(px) — CSS `.caret-firefly` width/height 와 맞춘다 */
export const CARET_FIREFLY_CORE = 8;
/** 마지막 입력 후 자동으로 숨기까지의 유휴 시간(ms) */
export const CARET_FIREFLY_IDLE_MS = 1600;
/** `is-pulsing` 펄스 클래스 유지 시간(ms) — CSS 애니메이션 길이와 맞춘다 */
export const CARET_FIREFLY_PULSE_MS = 460;
/** 카드 안쪽 안전 여백(px) */
export const CARET_FIREFLY_SAFE_MIN = 6;
export const CARET_FIREFLY_SAFE_RIGHT = 22;

export interface CaretPoint {
  /** 입력 요소 테두리 박스 왼쪽 기준 커서 x */
  x: number;
  /** 입력 요소 테두리 박스 위쪽 기준 커서 세로 중심 y */
  y: number;
}

export interface FireflyPosition {
  /** 컨테이너 기준 반딧불이 코어의 좌상단 left/top (클램핑 후) */
  left: number;
  top: number;
  /** 컨테이너 기준 커서 좌표 (클램핑 전) */
  caretX: number;
  caretY: number;
}

export interface FireflyTrackOptions {
  /** true 면 `is-pulsing` 펄스를 재시작한다. */
  pulse?: boolean;
}

export interface FireflyCursorHandle {
  /** target 의 현재 커서 위치로 반딧불이를 옮기고 보여 준다. pulse:true 면 펄스도 재시작. */
  track: (target: HTMLElement | null, opts?: FireflyTrackOptions) => void;
  /** 반딧불이를 즉시 숨긴다 (blur · 토글 끔). */
  hide: () => void;
}

export interface FireflyCursorProps {
  /** 기준 컨테이너 (position: relative 필요). 컨테이너 내부 입력 요소를 자동 추적한다. */
  containerRef: RefObject<HTMLElement | null>;
  /** false 면 반딧불이를 즉시 숨기고 추적을 멈춘다 (기본 true). */
  enabled?: boolean;
  /** 커서 x 기준 이동량(px). 기본 -30 */
  offsetX?: number;
  /** 커서 y 기준 이동량(px). 기본 -30 */
  offsetY?: number;
  /** 마지막 입력 후 자동 숨김까지의 유휴 시간(ms). 기본 1600 */
  idleMs?: number;
  /**
   * 타이핑 펄스(신뢰된 비삭제 `input`)가 일어날 때 호출된다 — DiaryView 처럼 계이름·아바타 리액션을
   * 함께 트리거할 때 쓴다.
   */
  onPulse?: (target: HTMLElement) => void;
  /** 자동 이벤트 위임 사용 여부 (기본 true). false 면 ref 의 track/hide 로만 제어한다. */
  autoTrack?: boolean;
  /** 반딧불이 span 의 id (선택 — DiaryView 는 `caretFirefly` 로 기존 호환 유지) */
  id?: string;
  /** `data-testid` 값 (기본 `caret-firefly`) */
  testId?: string;
  /** 추가 클래스 (선택) */
  className?: string;
}

const TEXT_INPUT_TYPES = new Set(['text', 'search', 'email', 'url', 'tel', 'password', '']);

/** 이벤트 대상이 반딧불이가 추적할 편집 요소(textarea · text input · contenteditable)인지 판별 */
function editableTarget(node: EventTarget | null): HTMLElement | null {
  if (!node || typeof Element === 'undefined' || !(node instanceof Element)) return null;
  if (node instanceof HTMLTextAreaElement) {
    return node.disabled || node.readOnly ? null : node;
  }
  if (node instanceof HTMLInputElement) {
    const type = (node.getAttribute('type') || '').toLowerCase();
    if (!TEXT_INPUT_TYPES.has(type) || node.disabled || node.readOnly) return null;
    return node;
  }
  const host = node.closest('[contenteditable="true"], [contenteditable=""]');
  if (host && host instanceof HTMLElement) {
    if ((host as HTMLElement & { isContentEditable?: boolean }).isContentEditable === false) return null;
    return host;
  }
  return null;
}

/** textarea / input 의 스타일을 mirror 에 복사하고 커서(marker) 좌표를 측정한다. */
export function measureCaretPoint(
  target: HTMLTextAreaElement | HTMLInputElement,
  mirror: HTMLDivElement,
): CaretPoint {
  const cs = window.getComputedStyle(target);
  const ms = mirror.style;

  ms.boxSizing = 'border-box';
  ms.width = cs.width;
  ms.paddingTop = cs.paddingTop;
  ms.paddingRight = cs.paddingRight;
  ms.paddingBottom = cs.paddingBottom;
  ms.paddingLeft = cs.paddingLeft;
  ms.borderTopWidth = cs.borderTopWidth;
  ms.borderRightWidth = cs.borderRightWidth;
  ms.borderBottomWidth = cs.borderBottomWidth;
  ms.borderLeftWidth = cs.borderLeftWidth;
  ms.borderStyle = 'solid';
  ms.borderColor = 'transparent';
  ms.fontFamily = cs.fontFamily;
  ms.fontSize = cs.fontSize;
  ms.fontWeight = cs.fontWeight;
  ms.fontStyle = cs.fontStyle;
  ms.fontVariant = cs.fontVariant;
  ms.lineHeight = cs.lineHeight;
  ms.letterSpacing = cs.letterSpacing;
  ms.wordSpacing = cs.wordSpacing;
  ms.textAlign = cs.textAlign;
  ms.textIndent = cs.textIndent;
  ms.textTransform = cs.textTransform;
  const isSingleLine = target instanceof HTMLInputElement;
  ms.whiteSpace = isSingleLine ? 'pre' : 'pre-wrap';
  ms.wordWrap = isSingleLine ? 'normal' : 'break-word';
  ms.overflowWrap = isSingleLine ? 'normal' : 'break-word';
  const tabSize = cs.getPropertyValue('tab-size');
  if (tabSize) ms.tabSize = tabSize;

  const value = target.value;
  const pos = typeof target.selectionEnd === 'number' ? target.selectionEnd : value.length;

  mirror.textContent = '';
  mirror.appendChild(document.createTextNode(value.slice(0, pos)));
  const marker = document.createElement('span');
  marker.textContent = '\u200b';
  mirror.appendChild(marker);
  const rest = value.slice(pos);
  if (rest) mirror.appendChild(document.createTextNode(rest));

  const mirrorRect = mirror.getBoundingClientRect();
  const markerRect = marker.getBoundingClientRect();
  const lineHeight = parseFloat(cs.lineHeight) || parseFloat(cs.fontSize) * 1.2 || 0;
  const markerCenterY =
    markerRect.height > 0 ? markerRect.top + markerRect.height / 2 : markerRect.top + lineHeight / 2;

  return {
    x: markerRect.left - mirrorRect.left - target.scrollLeft,
    y: markerCenterY - mirrorRect.top - target.scrollTop,
  };
}

/** contenteditable 커서 위치를 Selection Range 로 측정한다 (테두리 박스 기준). */
function measureContentEditableCaret(target: HTMLElement): CaretPoint | null {
  try {
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0) return null;
    const range = sel.getRangeAt(0).cloneRange();
    if (!target.contains(range.startContainer) && target !== range.startContainer) return null;
    range.collapse(false);
    const rect = range.getBoundingClientRect();
    const hostRect = target.getBoundingClientRect();
    const cs = window.getComputedStyle(target);
    const lineHeight = parseFloat(cs.lineHeight) || parseFloat(cs.fontSize) * 1.2 || 0;
    const left = rect.width === 0 && rect.height === 0 ? parseFloat(cs.paddingLeft) || 0 : rect.left - hostRect.left;
    const centerY =
      rect.height > 0
        ? rect.top - hostRect.top + rect.height / 2
        : hostRect.height > 0
          ? hostRect.height / 2
          : lineHeight / 2;
    return { x: left, y: centerY };
  } catch {
    return null;
  }
}

/** 커서 좌표를 컨테이너 기준으로 옮기고 반딧불이 중심 (caretX + offsetX, caretY + offsetY) 을 안전 영역으로 클램핑한다. */
export function computeFireflyPosition(
  target: HTMLElement,
  container: HTMLElement,
  mirror: HTMLDivElement,
  offsetX: number = FIREFLY_DEFAULT_OFFSET_X,
  offsetY: number = FIREFLY_DEFAULT_OFFSET_Y,
): FireflyPosition | null {
  let point: CaretPoint | null;
  if (target instanceof HTMLTextAreaElement || target instanceof HTMLInputElement) {
    point = measureCaretPoint(target, mirror);
  } else {
    point = measureContentEditableCaret(target);
  }
  if (!point) return null;

  const taRect = target.getBoundingClientRect();
  const containerRect = container.getBoundingClientRect();
  if (taRect.width === 0 || containerRect.width === 0) return null;

  const caretX = taRect.left - containerRect.left + point.x;
  const caretY = taRect.top - containerRect.top + point.y;

  const half = CARET_FIREFLY_CORE / 2;
  const rawLeft = caretX + offsetX - half;
  const rawTop = caretY + offsetY - half;
  const maxLeft = Math.max(CARET_FIREFLY_SAFE_MIN, container.clientWidth - CARET_FIREFLY_SAFE_RIGHT);
  const maxTop = Math.max(CARET_FIREFLY_SAFE_MIN, container.clientHeight - CARET_FIREFLY_SAFE_RIGHT);

  return {
    left: Math.min(Math.max(rawLeft, CARET_FIREFLY_SAFE_MIN), maxLeft),
    top: Math.min(Math.max(rawTop, CARET_FIREFLY_SAFE_MIN), maxTop),
    caretX,
    caretY,
  };
}

const FireflyCursor = forwardRef<FireflyCursorHandle, FireflyCursorProps>(function FireflyCursor(
  {
    containerRef,
    enabled = true,
    offsetX = FIREFLY_DEFAULT_OFFSET_X,
    offsetY = FIREFLY_DEFAULT_OFFSET_Y,
    idleMs = CARET_FIREFLY_IDLE_MS,
    onPulse,
    autoTrack = true,
    id,
    testId = 'caret-firefly',
    className,
  },
  ref,
) {
  const fireflyElRef = useRef<HTMLSpanElement | null>(null);
  const mirrorElRef = useRef<HTMLDivElement | null>(null);

  const enabledRef = useRef(enabled);
  enabledRef.current = enabled;
  const onPulseRef = useRef(onPulse);
  onPulseRef.current = onPulse;

  const hideTimerRef = useRef<number | null>(null);
  const pulseTimerRef = useRef<number | null>(null);
  const rafRef = useRef<number | null>(null);
  const raf2Ref = useRef<number | null>(null);

  /* 기준 컨테이너가 늦게 마운트되는 경우(조건부 렌더)에도 자동으로 붙는다 */
  const [containerEl, setContainerEl] = useState<HTMLElement | null>(null);
  useLayoutEffect(() => {
    const el = containerRef.current;
    if (el !== containerEl) setContainerEl(el);
  });

  const cancelRafs = useCallback(() => {
    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (raf2Ref.current !== null) {
      window.cancelAnimationFrame(raf2Ref.current);
      raf2Ref.current = null;
    }
  }, []);

  const clearTimers = useCallback(() => {
    if (hideTimerRef.current !== null) {
      window.clearTimeout(hideTimerRef.current);
      hideTimerRef.current = null;
    }
    if (pulseTimerRef.current !== null) {
      window.clearTimeout(pulseTimerRef.current);
      pulseTimerRef.current = null;
    }
    cancelRafs();
  }, [cancelRafs]);

  const hide = useCallback(() => {
    clearTimers();
    const firefly = fireflyElRef.current;
    if (firefly) firefly.classList.remove('is-visible', 'is-pulsing');
  }, [clearTimers]);

  const track = useCallback(
    (target: HTMLElement | null, opts?: FireflyTrackOptions) => {
      if (!enabledRef.current || !target) return;
      const firefly = fireflyElRef.current;
      const container = containerRef.current;
      const mirror = mirrorElRef.current;
      if (!firefly || !container || !mirror) return;

      const pos = computeFireflyPosition(target, container, mirror, offsetX, offsetY);
      if (!pos) return;

      firefly.style.transform = `translate3d(${pos.left.toFixed(2)}px, ${pos.top.toFixed(2)}px, 0)`;
      firefly.classList.add('is-visible');
      if (hideTimerRef.current !== null) window.clearTimeout(hideTimerRef.current);
      hideTimerRef.current = window.setTimeout(() => {
        hideTimerRef.current = null;
        firefly.classList.remove('is-visible');
      }, idleMs);

      if (opts?.pulse) {
        firefly.classList.remove('is-pulsing');
        void firefly.offsetWidth;
        firefly.classList.add('is-pulsing');
        if (pulseTimerRef.current !== null) window.clearTimeout(pulseTimerRef.current);
        pulseTimerRef.current = window.setTimeout(() => {
          pulseTimerRef.current = null;
          firefly.classList.remove('is-pulsing');
        }, CARET_FIREFLY_PULSE_MS);
      }
    },
    [containerRef, offsetX, offsetY, idleMs],
  );

  /* React 상태 반영·autoGrow·웹폰트 로드로 레이아웃이 바뀐 뒤 한 번 더 위치를 맞춘다 (펄스 없음) */
  const scheduleRetrack = useCallback(
    (target: HTMLElement) => {
      cancelRafs();
      rafRef.current = window.requestAnimationFrame(() => {
        rafRef.current = null;
        track(target, { pulse: false });
        raf2Ref.current = window.requestAnimationFrame(() => {
          raf2Ref.current = null;
          track(target, { pulse: false });
        });
      });
    },
    [cancelRafs, track],
  );

  /* ── 자동 이벤트 위임 — 컨테이너 내부 입력 요소의 input · keyup · click · focusout ── */
  const onInput = useCallback(
    (event: Event) => {
      if (!enabledRef.current) return;
      const target = editableTarget(event.target);
      if (!target) return;
      track(target, { pulse: true });
      const inputType = (event as InputEvent).inputType || '';
      if (event.isTrusted && !inputType.startsWith('delete')) {
        try {
          onPulseRef.current?.(target);
        } catch {
          /* ignore */
        }
      }
      scheduleRetrack(target);
    },
    [track, scheduleRetrack],
  );

  const onKeyUp = useCallback(
    (event: KeyboardEvent) => {
      if (!enabledRef.current) return;
      const target = editableTarget(event.target);
      if (!target) return;
      track(target, { pulse: false });
      scheduleRetrack(target);
    },
    [track, scheduleRetrack],
  );

  const onClick = useCallback(
    (event: MouseEvent) => {
      if (!enabledRef.current) return;
      const target = editableTarget(event.target);
      if (!target) return;
      track(target, { pulse: false });
      scheduleRetrack(target);
    },
    [track, scheduleRetrack],
  );

  const onFocusOut = useCallback(
    (event: FocusEvent) => {
      const target = editableTarget(event.target);
      if (!target) return;
      hide();
    },
    [hide],
  );

  useEffect(() => {
    const container = containerEl;
    if (!container || !autoTrack) return undefined;
    container.addEventListener('input', onInput);
    container.addEventListener('keyup', onKeyUp);
    container.addEventListener('click', onClick);
    container.addEventListener('focusout', onFocusOut);
    return () => {
      container.removeEventListener('input', onInput);
      container.removeEventListener('keyup', onKeyUp);
      container.removeEventListener('click', onClick);
      container.removeEventListener('focusout', onFocusOut);
    };
  }, [containerEl, autoTrack, onInput, onKeyUp, onClick, onFocusOut]);

  /* 토글을 끄면 열려 있던 반딧불이를 즉시 숨긴다 */
  useEffect(() => {
    if (!enabled) hide();
  }, [enabled, hide]);

  /* 언마운트 시 타이머 정리 */
  useEffect(() => () => clearTimers(), [clearTimers]);

  useImperativeHandle(ref, () => ({ track, hide }), [track, hide]);

  return (
    <>
      <div className="caret-mirror" ref={mirrorElRef} aria-hidden="true" />
      <span
        className={'caret-firefly' + (className ? ` ${className}` : '')}
        id={id}
        data-testid={testId}
        ref={fireflyElRef}
        aria-hidden="true"
      />
    </>
  );
});

export default FireflyCursor;
