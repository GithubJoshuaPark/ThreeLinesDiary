/**
 * PR #54 — 《여백의 기록》 상세 제목 `#postTitle` 1줄 동적 폰트 피팅
 *
 *  · 기본 크기 = `28px × var(--font-scale, 1)` + 글자 크기 delta(`--fs-delta`, 0/+2/+4/+6px)
 *    — 손글씨체 6종의 광학 배율(`--font-scale`)과 노안 글자 크기 설정을 그대로 유지한다.
 *  · 최소 크기 하한선 = `18px` (노안 보호).
 *  · 피팅 순서:
 *      ① `white-space: nowrap` 상태에서 `scrollWidth`/텍스트 폭이 컨테이너 폭 안에 들어오면 기본 크기 유지(1줄).
 *      ② 안 들어오면 `18px`까지 `0.5px` 스텝 이진 탐색으로 컨테이너에 맞는 **가장 큰** 크기를 찾는다(1줄).
 *      ③ `18px`에서도 넘치면(초장문 35~40자+) `18px` 고정 + `.is-fit-wrap`
 *         (`white-space: normal; word-break: keep-all; text-wrap: balance; overflow-wrap: break-word`)
 *         로 2줄 이상 자연스러운 균형 줄바꿈을 허용한다.
 *  · 결과는 `#postTitle` 의 `data-title-fit`(`single` | `wrap`) · `data-title-fit-px` · `data-title-fit-base`
 *    에 기록한다(검증·디버그용).
 *
 *  이 훅은 BlogView 의 `usePostTitleFit` 효과가 `currentPost.title` · `document.fonts.ready` ·
 *  `loadingdone` · `ResizeObserver(.post-meta)` · 글씨체/글자 크기 변경(`fontRevision`·`delta` ·
 *  `html[style|data-font]` MutationObserver)마다 다시 호출한다.
 */

export const POST_TITLE_BASE_PX = 28;
export const POST_TITLE_MIN_PX = 18;
export const POST_TITLE_FIT_STEP_PX = 0.5;

export type PostTitleFitMode = 'single' | 'wrap';

export interface PostTitleFitOptions {
  /** 글자 크기 토글 delta(px) — `--fs-delta` (기본 0) */
  delta?: number;
  /** 최소 크기 하한선(기본 18px) */
  minPx?: number;
}

export interface PostTitleFitResult {
  mode: PostTitleFitMode;
  /** 최종 적용한 폰트 크기(px) */
  fontSize: number;
  /** 피팅 시작 기준 크기(px) = 28 × --font-scale + delta */
  baseSize: number;
  /** 컨테이너 가용 폭(px) */
  availableWidth: number;
  /** 최종 폰트 크기에서 측정한 1줄 텍스트 폭(px) */
  textWidth: number;
}

/** `html` 의 `--font-scale` 읽기 — 없거나 이상하면 1 */
export function readFontScale(): number {
  try {
    const raw = getComputedStyle(document.documentElement).getPropertyValue('--font-scale').trim();
    const v = parseFloat(raw);
    return Number.isFinite(v) && v > 0 ? v : 1;
  } catch {
    return 1;
  }
}

/** 줄바꿈 없이(nowrap) 텍스트가 차지하는 실제 폭(소수 px) */
function measureTextWidth(el: HTMLElement): number {
  const range = document.createRange();
  range.selectNodeContents(el);
  const rect = range.getBoundingClientRect();
  const w = rect ? rect.width : 0;
  try {
    range.detach();
  } catch {
    /* ignore */
  }
  return w;
}

/** 요소의 콘텐츠 박스 가용 폭(패딩·보더 제외, 소수 px) */
function measureAvailableWidth(el: HTMLElement): number {
  const cs = getComputedStyle(el);
  const rect = el.getBoundingClientRect();
  const pad = (parseFloat(cs.paddingLeft) || 0) + (parseFloat(cs.paddingRight) || 0);
  const border = (parseFloat(cs.borderLeftWidth) || 0) + (parseFloat(cs.borderRightWidth) || 0);
  return Math.max(0, rect.width - pad - border);
}

/** DOM 에 실제로 넘침이 남았는지 — scrollWidth/clientWidth 정수 비교 보정용 */
function overflowsDom(el: HTMLElement): boolean {
  return el.scrollWidth > el.clientWidth + 0;
}

/**
 * `#postTitle` 1줄 동적 맞춤을 적용한다.
 * 요소가 문서에 붙어 있지 않거나 폭이 0이면 아무것도 하지 않고 null 을 돌려준다.
 */
export function fitPostTitle(el: HTMLElement | null, opts: PostTitleFitOptions = {}): PostTitleFitResult | null {
  if (!el || !el.isConnected) return null;
  const delta = Math.max(0, Number.isFinite(opts.delta) ? Number(opts.delta) : 0);
  const minPx = Math.max(1, Number.isFinite(opts.minPx) ? Number(opts.minPx) : POST_TITLE_MIN_PX);
  const scale = readFontScale();
  const baseRaw = POST_TITLE_BASE_PX * scale + delta;
  const baseSize = Math.max(minPx, Math.round(baseRaw * 100) / 100);

  const available = measureAvailableWidth(el);
  if (available <= 0) return null;

  const EPS = 0.01;
  const apply = (size: number) => {
    el.style.fontSize = `${size}px`;
  };

  // ① 1줄(nowrap) 기준선 — 기본 크기
  el.classList.remove('is-fit-wrap');
  el.dataset.titleFit = 'single';
  apply(baseSize);
  let textWidth = measureTextWidth(el);
  if (textWidth <= available + EPS && !overflowsDom(el)) {
    return finish(el, 'single', baseSize, baseSize, available, textWidth);
  }

  // ② 최소 하한선(18px)에서도 안 들어오면 → 균형 줄바꿈 허용
  apply(minPx);
  textWidth = measureTextWidth(el);
  if (textWidth > available + EPS) {
    el.classList.add('is-fit-wrap');
    return finish(el, 'wrap', minPx, baseSize, available, textWidth);
  }

  // ③ 18px ~ baseSize 사이 0.5px 스텝 이진 탐색 — 들어오는 가장 큰 크기
  const step = POST_TITLE_FIT_STEP_PX;
  let lo = Math.ceil(minPx / step - 1e-9);
  let hi = Math.floor(baseSize / step + 1e-9);
  let best = lo;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const size = Math.round(mid * step * 100) / 100;
    apply(size);
    const w = measureTextWidth(el);
    if (w <= available + EPS) {
      best = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  let finalSize = Math.round(best * step * 100) / 100;
  apply(finalSize);
  // DOM 정수 반올림 보정 — scrollWidth 가 clientWidth 보다 크면 한 스텝씩 내린다
  let guard = 0;
  while (overflowsDom(el) && finalSize > minPx + 1e-9 && guard < 40) {
    finalSize = Math.round((finalSize - step) * 100) / 100;
    if (finalSize < minPx) finalSize = minPx;
    apply(finalSize);
    guard += 1;
  }
  textWidth = measureTextWidth(el);
  if (textWidth > available + EPS) {
    // 부동소수 오차 등으로도 넘치면 균형 줄바꿈으로 안전 폴백
    el.classList.add('is-fit-wrap');
    apply(minPx);
    return finish(el, 'wrap', minPx, baseSize, available, measureTextWidth(el));
  }
  return finish(el, 'single', finalSize, baseSize, available, textWidth);
}

function finish(
  el: HTMLElement,
  mode: PostTitleFitMode,
  fontSize: number,
  baseSize: number,
  availableWidth: number,
  textWidth: number,
): PostTitleFitResult {
  el.dataset.titleFit = mode;
  el.dataset.titleFitPx = String(fontSize);
  el.dataset.titleFitBase = String(baseSize);
  return {
    mode,
    fontSize,
    baseSize,
    availableWidth: Math.round(availableWidth * 100) / 100,
    textWidth: Math.round(textWidth * 100) / 100,
  };
}
