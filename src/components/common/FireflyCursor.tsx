/**
 * FireflyCursor — 커서 좌측 상단(-30px, -30px)을 따라다니는 반딧불이 (공용 컴포넌트 · PR #18 · 고도화 PR #41)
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
 * 컨텍스트 메뉴 확장 (PR #20 · Step 2 — 모두 선택 prop 이라 기존 사용처 100% 하위 호환):
 *  · `contextMenuItems` · `contextMenuEnabled`(기본 false) · `onContextMenuSelect(itemId, snap)`.
 *  · `enabled` + `contextMenuEnabled` + 항목이 모두 있을 때만 `.caret-firefly` 가 인터랙티브해진다
 *    (`is-visible` 일 때 `is-interactive` — `pointer-events: auto` · `cursor: pointer` · 투명 히트 영역 38×38px).
 *  · 반딧불이를 탭/클릭하면 `pointerdown`/`mousedown` 에서 `preventDefault()` 로 `<textarea>` 포커스·가상 키보드·
 *    커서 선택 범위를 지키고, 당시 대상 요소와 `selectionStart/End` 스냅샷을 저장한 뒤 컨테이너 경계 안으로
 *    클램핑한 유리 팝오버(`.firefly-context-menu`)를 띄운다.
 *  · 메뉴가 열려 있는 동안 `idleMs` 자동 숨김을 일시 정지한다. 항목 선택 → `onContextMenuSelect(itemId, snap)` 후 닫기,
 *    바깥 클릭 / `Escape` → 메뉴만 닫기.
 *
 * 사용법 (2가지 모두 지원):
 *  1) 자동 추적(event delegation · 기본) — 컨테이너 안의 입력 요소에서 일어나는
 *     `input` · `keyup` · `click` · `focusout` 을 컴포넌트가 스스로 리스닝한다.
 *       <FireflyCursor containerRef={cardRef} enabled={typingFxEnabled} onPulse={() => ...} />
 *       <FireflyCursor containerRef={cardRef} contextMenuEnabled={!!user}
 *         contextMenuItems={[{ id: 'insert-image', icon: '📷', label: '이미지 삽입' }]}
 *         onContextMenuSelect={(id, snap) => ...} />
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
/** 반딧불이 코어 지름(px, 라이트 Red · 다크 Yellow) — CSS `.caret-firefly` width/height 와 맞춘다 (PR #41 · 8→10) */
export const CARET_FIREFLY_CORE = 10;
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

/** 컨텍스트 메뉴 항목 (PR #20 · Step 2) */
export interface FireflyContextMenuItem {
  id: string;
  icon?: string;
  label: string;
  disabled?: boolean;
}

/** 메뉴를 연 순간의 대상 요소와 선택 범위 스냅샷 — 항목 선택 콜백으로 그대로 전달된다. */
export interface FireflyContextSnapshot {
  target: HTMLElement;
  selectionStart: number;
  selectionEnd: number;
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
  /** 컨텍스트 메뉴 항목 (선택). `contextMenuEnabled` 가 true 일 때만 메뉴가 열린다. */
  contextMenuItems?: FireflyContextMenuItem[];
  /** 컨텍스트 메뉴 활성 여부 (기본 false — 호출 측에서 `!!user` 같은 조건을 그대로 넘긴다). */
  contextMenuEnabled?: boolean;
  /** 메뉴 항목 선택 시 호출 — 열 당시 대상 요소와 선택 범위 스냅샷을 함께 넘긴다. */
  onContextMenuSelect?: (itemId: string, snap: FireflyContextSnapshot) => void;
  /** 컨텍스트 메뉴(반딧불이 버튼)의 접근성 라벨 (선택 — 기본 `메뉴`). */
  contextMenuAriaLabel?: string;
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

/** preventDefault/stopPropagation 만 필요한 최소 이벤트 모양 (React 합성 이벤트 호환) */
interface PreventableEvent {
  preventDefault: () => void;
  stopPropagation: () => void;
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
    contextMenuItems,
    contextMenuEnabled = false,
    onContextMenuSelect,
    contextMenuAriaLabel,
  },
  ref,
) {
  const fireflyElRef = useRef<HTMLSpanElement | null>(null);
  const mirrorElRef = useRef<HTMLDivElement | null>(null);

  const menuItems = contextMenuItems || [];
  const menuActive = !!enabled && !!contextMenuEnabled && menuItems.length > 0;
  const menuActiveRef = useRef(menuActive);
  menuActiveRef.current = menuActive;
  const onSelectRef = useRef(onContextMenuSelect);
  onSelectRef.current = onContextMenuSelect;

  const enabledRef = useRef(enabled);
  enabledRef.current = enabled;
  const onPulseRef = useRef(onPulse);
  onPulseRef.current = onPulse;

  const hideTimerRef = useRef<number | null>(null);
  const pulseTimerRef = useRef<number | null>(null);
  const rafRef = useRef<number | null>(null);
  const raf2Ref = useRef<number | null>(null);

  /* ── 컨텍스트 메뉴 상태 (PR #20 · Step 2) ─────────────────────────────── */
  const [menuOpen, setMenuOpen] = useState(false);
  const [menuPos, setMenuPos] = useState<{ left: number; top: number } | null>(null);
  const menuElRef = useRef<HTMLDivElement | null>(null);
  const menuOpenRef = useRef(false);
  const snapRef = useRef<FireflyContextSnapshot | null>(null);
  const activeTargetRef = useRef<HTMLElement | null>(null);
  const activateLockRef = useRef(0);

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

  const closeMenu = useCallback(() => {
    if (menuOpenRef.current) {
      menuOpenRef.current = false;
      setMenuOpen(false);
      setMenuPos(null);
    }
    snapRef.current = null;
  }, []);

  /** 메뉴를 닫은 뒤 유휴 자동 숨김 타이머를 다시 무장한다 (바깥 클릭 · Escape · 항목 선택). */
  const resumeIdle = useCallback(() => {
    const firefly = fireflyElRef.current;
    if (!firefly || !firefly.classList.contains('is-visible')) return;
    if (hideTimerRef.current !== null) window.clearTimeout(hideTimerRef.current);
    hideTimerRef.current = window.setTimeout(() => {
      hideTimerRef.current = null;
      if (menuOpenRef.current) return;
      firefly.classList.remove('is-visible', 'is-interactive');
    }, idleMs);
  }, [idleMs]);

  const hide = useCallback(() => {
    clearTimers();
    closeMenu();
    activeTargetRef.current = null;
    const firefly = fireflyElRef.current;
    if (firefly) firefly.classList.remove('is-visible', 'is-pulsing', 'is-interactive');
  }, [clearTimers, closeMenu]);

  const track = useCallback(
    (target: HTMLElement | null, opts?: FireflyTrackOptions) => {
      if (!enabledRef.current || !target) return;
      const firefly = fireflyElRef.current;
      const container = containerRef.current;
      const mirror = mirrorElRef.current;
      if (!firefly || !container || !mirror) return;

      const pos = computeFireflyPosition(target, container, mirror, offsetX, offsetY);
      if (!pos) return;

      activeTargetRef.current = target;
      firefly.style.transform = `translate3d(${pos.left.toFixed(2)}px, ${pos.top.toFixed(2)}px, 0)`;
      firefly.classList.add('is-visible');
      if (menuActiveRef.current) firefly.classList.add('is-interactive');
      else firefly.classList.remove('is-interactive');
      if (hideTimerRef.current !== null) window.clearTimeout(hideTimerRef.current);
      if (!menuOpenRef.current) {
        hideTimerRef.current = window.setTimeout(() => {
          hideTimerRef.current = null;
          if (menuOpenRef.current) return;
          firefly.classList.remove('is-visible', 'is-interactive');
        }, idleMs);
      }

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

  /* ── 컨텍스트 메뉴 열기 — 대상 요소·선택 범위 스냅샷을 저장하고 유휴 숨김을 일시 정지한다 ── */
  const openMenu = useCallback(() => {
    const firefly = fireflyElRef.current;
    const container = containerRef.current;
    const target = activeTargetRef.current;
    if (!firefly || !container || !target || !menuActiveRef.current) return;
    if (!firefly.classList.contains('is-visible')) return;

    const sel = target as HTMLElement & { selectionStart?: number | null; selectionEnd?: number | null };
    const start = typeof sel.selectionStart === 'number' ? sel.selectionStart : 0;
    const end = typeof sel.selectionEnd === 'number' ? sel.selectionEnd : start;
    snapRef.current = { target, selectionStart: start, selectionEnd: end };

    if (hideTimerRef.current !== null) {
      window.clearTimeout(hideTimerRef.current);
      hideTimerRef.current = null;
    }
    menuOpenRef.current = true;
    setMenuPos(null);
    setMenuOpen(true);
  }, [containerRef]);

  /* 반딧불이 탭/클릭 — pointerdown·mousedown 은 preventDefault 로 포커스·가상 키보드를 지킨다 */
  const keepFocus = useCallback((event: PreventableEvent) => {
    event.preventDefault();
    event.stopPropagation();
  }, []);

  const activateMenu = useCallback(
    (event: PreventableEvent) => {
      if (!menuActiveRef.current) return;
      event.preventDefault();
      event.stopPropagation();
      const now = Date.now();
      if (now - activateLockRef.current < 320) return; // pointerup + click 중복 방지
      activateLockRef.current = now;
      if (menuOpenRef.current) {
        closeMenu();
        resumeIdle();
      } else {
        openMenu();
      }
    },
    [closeMenu, openMenu, resumeIdle],
  );

  const selectMenuItem = useCallback(
    (item: FireflyContextMenuItem) => {
      if (item.disabled) return;
      const snap = snapRef.current;
      closeMenu();
      resumeIdle();
      if (!snap) return;
      if (snap.target.isConnected) {
        try {
          snap.target.focus({ preventScroll: true });
        } catch {
          /* ignore */
        }
        const sel = snap.target as HTMLElement & { setSelectionRange?: (start: number, end: number) => void };
        if (typeof sel.setSelectionRange === 'function') {
          try {
            sel.setSelectionRange(snap.selectionStart, snap.selectionEnd);
          } catch {
            /* ignore */
          }
        }
      }
      try {
        onSelectRef.current?.(item.id, snap);
      } catch {
        /* ignore */
      }
    },
    [closeMenu, resumeIdle],
  );

  /* 메뉴 위치 — 반딧불이 근처에 띄우되 컨테이너(카드) 경계 안으로 클램핑 (390px 가로 넘침 0px) */
  useLayoutEffect(() => {
    if (!menuOpen) return;
    const firefly = fireflyElRef.current;
    const container = containerRef.current;
    const menu = menuElRef.current;
    if (!firefly || !container || !menu) return;
    const fr = firefly.getBoundingClientRect();
    const cr = container.getBoundingClientRect();
    const cw = container.clientWidth;
    const ch = container.clientHeight;
    if (cr.width === 0 || cr.height === 0 || cw === 0) return;
    const originX = cr.left + container.clientLeft;
    const originY = cr.top + container.clientTop;
    const mw = menu.offsetWidth;
    const mh = menu.offsetHeight;
    const pad = 8;
    const gap = 10;
    const fx = fr.left - originX + fr.width / 2;
    const fy = fr.top - originY + fr.height / 2;
    let left = fx - mw / 2;
    let top = fy + gap + fr.height / 2;
    if (top + mh > ch - pad) top = fy - gap - mh - fr.height / 2;
    left = Math.min(Math.max(left, pad), Math.max(pad, cw - mw - pad));
    top = Math.min(Math.max(top, pad), Math.max(pad, ch - mh - pad));
    const nextLeft = Math.round(left);
    const nextTop = Math.round(top);
    setMenuPos((prev) => (prev && prev.left === nextLeft && prev.top === nextTop ? prev : { left: nextLeft, top: nextTop }));
  });

  /* 메뉴가 열려 있는 동안 — 바깥 클릭(캡처 pointerdown) · Escape 로 메뉴만 닫기 */
  useEffect(() => {
    if (!menuOpen) return undefined;
    const onPointerDown = (event: PointerEvent) => {
      const node = event.target as Node | null;
      if (node && menuElRef.current && menuElRef.current.contains(node)) return;
      if (node && fireflyElRef.current && fireflyElRef.current.contains(node)) return;
      closeMenu();
      resumeIdle();
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      event.stopPropagation();
      closeMenu();
      resumeIdle();
    };
    document.addEventListener('pointerdown', onPointerDown, true);
    document.addEventListener('keydown', onKeyDown, true);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown, true);
      document.removeEventListener('keydown', onKeyDown, true);
    };
  }, [menuOpen, closeMenu, resumeIdle]);

  /* 메뉴 활성 조건(contextMenuEnabled · 항목 · enabled)이 바뀌면 is-interactive 를 즉시 맞춘다 */
  useEffect(() => {
    const firefly = fireflyElRef.current;
    if (!menuActive) {
      if (menuOpenRef.current) closeMenu();
      if (firefly) firefly.classList.remove('is-interactive');
      return;
    }
    if (firefly && firefly.classList.contains('is-visible')) firefly.classList.add('is-interactive');
  }, [menuActive, closeMenu]);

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
      if (!target) {
        hide();
        return;
      }
      // 메뉴 안으로 포커스가 옮겨간 경우엔 숨기지 않는다 (포커스 유지 가드)
      const next = event.relatedTarget as Node | null;
      if (menuOpenRef.current && next && menuElRef.current && menuElRef.current.contains(next)) return;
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
        role={menuActive ? 'button' : undefined}
        tabIndex={menuActive ? -1 : undefined}
        aria-label={menuActive ? contextMenuAriaLabel || '메뉴' : undefined}
        aria-haspopup={menuActive ? 'menu' : undefined}
        aria-expanded={menuActive ? menuOpen : undefined}
        aria-hidden={menuActive ? undefined : 'true'}
        onPointerDown={menuActive ? keepFocus : undefined}
        onMouseDown={menuActive ? keepFocus : undefined}
        onPointerUp={menuActive ? activateMenu : undefined}
        onClick={menuActive ? activateMenu : undefined}
        onKeyDown={
          menuActive
            ? (event) => {
                if (event.key === 'Enter' || event.key === ' ') activateMenu(event);
              }
            : undefined
        }
      >
        {menuActive ? <span className="caret-firefly-hit" aria-hidden="true" /> : null}
      </span>
      {menuOpen && menuActive ? (
        <div
          className="firefly-context-menu"
          ref={menuElRef}
          role="menu"
          data-testid="firefly-context-menu"
          data-state={menuPos ? 'open' : 'measuring'}
          style={menuPos ? { left: menuPos.left, top: menuPos.top } : { left: 0, top: 0, visibility: 'hidden' }}
          onPointerDown={keepFocus}
          onMouseDown={keepFocus}
          onClick={(event) => event.stopPropagation()}
        >
          {menuItems.map((item) => (
            <button
              key={item.id}
              type="button"
              role="menuitem"
              className="firefly-context-item"
              data-testid={`firefly-menu-item-${item.id}`}
              data-item-id={item.id}
              disabled={!!item.disabled}
              tabIndex={-1}
              onPointerDown={keepFocus}
              onMouseDown={keepFocus}
              onClick={(event) => {
                event.preventDefault();
                event.stopPropagation();
                selectMenuItem(item);
              }}
            >
              {item.icon ? (
                <span className="firefly-context-icon" aria-hidden="true">
                  {item.icon}
                </span>
              ) : null}
              <span className="firefly-context-label">{item.label}</span>
            </button>
          ))}
        </div>
      ) : null}
    </>
  );
});

export default FireflyCursor;
