/**
 * useCaretFirefly — 커서 좌측 상단(-30px, -30px)을 따라다니는 금빛 반딧불이 (PR #17)
 *
 *  - `<textarea>` 의 `selectionEnd` 위치를 hidden mirror `<div>` 로 측정한다.
 *    mirror 는 textarea 의 font(family·size·weight·style·lineHeight·letterSpacing) · padding ·
 *    border 두께 · width · boxSizing(border-box) · whiteSpace(pre-wrap) · wordWrap(break-word) 를
 *    복사하고, 커서 앞 텍스트 + zero-width marker(`\u200b`) + 뒤 텍스트를 담아 marker 의 위치를 읽는다.
 *  - `.glass` 기준 상대 좌표 (caretX, caretY) 를 구하고, 반딧불이 **중심**을 (caretX - 30, caretY - 30)
 *    으로 옮긴다(`transform: translate3d(...)` · CSS transition 0.14s).
 *  - `.glass` 카드 내부 안전 영역(6px ~ cardWidth-22px / cardHeight-22px)으로 클램핑해
 *    390px 화면 가로 넘침 0px · 카드 밖 잘림 없음.
 *  - 마지막 입력/커서 이동 후 1600ms 동안 입력이 없으면 `is-visible` 를 떼어 opacity 0 으로 부드럽게 숨는다.
 *    (`blur` 시에도 즉시 숨김 · 다시 입력하면 즉시 나타난다)
 *  - 입력마다 `is-pulsing` 을 재시작해 작은 반딧불이 펄스를 터뜨린다.
 */
import { useCallback, useEffect, useRef } from 'react';
import type { RefObject } from 'react';

/** 반딧불이 중심을 커서에서 좌측 상단으로 옮기는 거리(px) */
export const CARET_FIREFLY_OFFSET = 30;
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
  /** textarea 테두리 박스 왼쪽 기준 커서 x */
  x: number;
  /** textarea 테두리 박스 위쪽 기준 커서 세로 중심 y */
  y: number;
}

export interface FireflyPosition {
  /** `.glass` 기준 반딧불이 코어의 좌상단 left/top (클램핑 후) */
  left: number;
  top: number;
  /** `.glass` 기준 커서 좌표 (클램핑 전) */
  caretX: number;
  caretY: number;
}

/** textarea 의 스타일을 mirror 에 복사하고 커서(marker) 좌표를 측정한다. */
export function measureCaretPoint(textarea: HTMLTextAreaElement, mirror: HTMLDivElement): CaretPoint {
  const cs = window.getComputedStyle(textarea);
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
  ms.whiteSpace = 'pre-wrap';
  ms.wordWrap = 'break-word';
  ms.overflowWrap = 'break-word';
  const tabSize = cs.getPropertyValue('tab-size');
  if (tabSize) ms.tabSize = tabSize;

  const value = textarea.value;
  const pos = typeof textarea.selectionEnd === 'number' ? textarea.selectionEnd : value.length;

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
    x: markerRect.left - mirrorRect.left - textarea.scrollLeft,
    y: markerCenterY - mirrorRect.top - textarea.scrollTop,
  };
}

/** 커서 좌표를 `.glass` 기준으로 옮기고 반딧불이 중심 (caretX-30, caretY-30) 을 안전 영역으로 클램핑한다. */
export function computeFireflyPosition(
  textarea: HTMLTextAreaElement,
  glass: HTMLElement,
  mirror: HTMLDivElement,
): FireflyPosition | null {
  const point = measureCaretPoint(textarea, mirror);
  const taRect = textarea.getBoundingClientRect();
  const glassRect = glass.getBoundingClientRect();
  if (taRect.width === 0 || glassRect.width === 0) return null;

  const caretX = taRect.left - glassRect.left + point.x;
  const caretY = taRect.top - glassRect.top + point.y;

  const half = CARET_FIREFLY_CORE / 2;
  const rawLeft = caretX - CARET_FIREFLY_OFFSET - half;
  const rawTop = caretY - CARET_FIREFLY_OFFSET - half;
  const maxLeft = Math.max(CARET_FIREFLY_SAFE_MIN, glass.clientWidth - CARET_FIREFLY_SAFE_RIGHT);
  const maxTop = Math.max(CARET_FIREFLY_SAFE_MIN, glass.clientHeight - CARET_FIREFLY_SAFE_RIGHT);

  return {
    left: Math.min(Math.max(rawLeft, CARET_FIREFLY_SAFE_MIN), maxLeft),
    top: Math.min(Math.max(rawTop, CARET_FIREFLY_SAFE_MIN), maxTop),
    caretX,
    caretY,
  };
}

export interface UseCaretFireflyParams {
  enabled: boolean;
  glassRef: RefObject<HTMLElement | null>;
  fireflyRef: RefObject<HTMLSpanElement | null>;
  mirrorRef: RefObject<HTMLDivElement | null>;
}

export interface UseCaretFireflyResult {
  /** textarea 의 현재 커서 위치로 반딧불이를 옮기고 보여 준다. pulse:true 면 펄스도 재시작. */
  syncCaret: (textarea: HTMLTextAreaElement | null, opts?: { pulse?: boolean }) => void;
  /** 반딧불이를 즉시 숨긴다 (blur · 토글 끔). */
  hideCaret: () => void;
}

export function useCaretFirefly({
  enabled,
  glassRef,
  fireflyRef,
  mirrorRef,
}: UseCaretFireflyParams): UseCaretFireflyResult {
  const enabledRef = useRef(enabled);
  enabledRef.current = enabled;
  const hideTimerRef = useRef<number | null>(null);
  const pulseTimerRef = useRef<number | null>(null);

  const clearTimers = useCallback(() => {
    if (hideTimerRef.current !== null) {
      window.clearTimeout(hideTimerRef.current);
      hideTimerRef.current = null;
    }
    if (pulseTimerRef.current !== null) {
      window.clearTimeout(pulseTimerRef.current);
      pulseTimerRef.current = null;
    }
  }, []);

  const hideCaret = useCallback(() => {
    clearTimers();
    const firefly = fireflyRef.current;
    if (firefly) firefly.classList.remove('is-visible', 'is-pulsing');
  }, [clearTimers, fireflyRef]);

  const syncCaret = useCallback(
    (textarea: HTMLTextAreaElement | null, opts?: { pulse?: boolean }) => {
      if (!enabledRef.current || !textarea) return;
      const firefly = fireflyRef.current;
      const glass = glassRef.current;
      const mirror = mirrorRef.current;
      if (!firefly || !glass || !mirror) return;

      const pos = computeFireflyPosition(textarea, glass, mirror);
      if (!pos) return;

      firefly.style.transform = `translate3d(${pos.left.toFixed(2)}px, ${pos.top.toFixed(2)}px, 0)`;
      firefly.classList.add('is-visible');
      if (hideTimerRef.current !== null) window.clearTimeout(hideTimerRef.current);
      hideTimerRef.current = window.setTimeout(() => {
        hideTimerRef.current = null;
        firefly.classList.remove('is-visible');
      }, CARET_FIREFLY_IDLE_MS);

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
    [glassRef, fireflyRef, mirrorRef],
  );

  // 토글을 끄면 열려 있던 반딧불이를 즉시 숨긴다
  useEffect(() => {
    if (!enabled) hideCaret();
  }, [enabled, hideCaret]);

  // 언마운트 시 타이머 정리
  useEffect(
    () => () => {
      clearTimers();
    },
    [clearTimers],
  );

  return { syncCaret, hideCaret };
}
