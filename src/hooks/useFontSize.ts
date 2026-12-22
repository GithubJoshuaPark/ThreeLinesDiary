import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { UiLang } from '../types/diary';

/**
 * PickleFontSize — 공통 4단계 글자 크기 순환토글 훅 (라이브 `assets/font-size-toggle.js` 이관, Step 4)
 *
 *  라이브와 같은 것:
 *   - `localStorage` 키 `tld_font_size_step` · 단계 [0, +2, +4, +6]px (index · blog · write 공유 · 저장 값이 없으면 첫 방문 기본 step 1 = +2px)
 *   - `html` 의 `--fs-delta` 변수 · `data-fs-step` 속성 · DOM 텍스트 요소(텍스트 있는 요소 + textarea/input) 스케일
 *   - 제외 선택자 `.pkl-fs-btn`, `.pkl-fs-badge`, `[data-fs-lock]` + 세 페이지 라이브 exclude 목록
 *     (본체 상단·달력 등 / blog `.head`·`.post-actions` 등 / write `.fw-*`·`.vis-desc` 등)
 *   - PR #35: 더보기 시트(`#moreBackdrop`) 안 메뉴 텍스트도 글자 크기를 따라간다 — `#moreBackdrop` 제외를 걷어내고
 *     다른 `.fs-backdrop` 시트(FontSelect·Calendar·Export·AnnualReview·PwaInstall·Auth 등)만 `.fs-backdrop:not(#moreBackdrop)` 로
 *     계속 제외한다. 시트 안 `›` 화살표(`.app-more-chev`)와 `Aa` 토글(`.pkl-fs-btn`·`.pkl-fs-badge`)은 크기 고정.
 *   - 요소마다 최초 computed font-size 를 `data-pkl-fs-base` 에 기억 → base+delta, line-height 가 좁으면 1.35 로 보정,
 *     0단계로 돌아가면 되돌림 · 글씨체 변경 시 `rebase()` 로 기준값을 다시 잰다(라이브 `pklFontSizeCtrl.rebase`)
 *   - step > 0 일 때만 `MutationObserver`(childList · subtree)로 새 노드에 rAF 재적용
 *  버튼(`.pkl-fs-btn`)과 배지(`.pkl-fs-badge`) DOM 은 `FontSizeToggle.tsx` 가 그린다.
 */

export const FONT_SIZE_STEPS = [0, 2, 4, 6] as const;
/** 저장된 값이 없을 때의 첫 방문 기본 step — 1(+2px), 노안 사용자 배려 (2026-12-21 사용자 지시) */
export const FONT_SIZE_DEFAULT_STEP = 1;
export const FONT_SIZE_STORAGE_KEY = 'tld_font_size_step';
export const FONT_SIZE_BASE_EXCLUDE = ['.pkl-fs-btn', '.pkl-fs-badge', '[data-fs-lock]'];

/** 본체 index.html `js/diary-ui-init.js` 의 exclude 목록 */
export const FONT_SIZE_DIARY_EXCLUDE = [
  '.head-actions',
  '#dateLabel',
  '#rankBtn',
  '#backTodayChip',
  '.bottom-links',
  '.privacy-footer',
  '.cal-open-btn',
  '#tldToast',
  '.pwa-splash',
  '.fs-head',
  '.cal-grid',
  '.cal-legend',
  '.streak-badges',
  // PR #35 — 더보기 시트(#moreBackdrop)는 글자 크기 연동 대상. 시트 안 › 화살표만 크기 고정
  '.app-more-chev',
];

/** 차일드 blog.html `js/blog-app.js` · write.html `js/write-app.js` 의 exclude 목록 */
export const FONT_SIZE_CHILD_EXCLUDE = [
  '.head',
  '.list-status',
  '.post-nav',
  '.post-actions',
  // PR #35 — 더보기 시트(#moreBackdrop)만 예외로 두고 나머지 .fs-backdrop 시트는 제외 유지
  '.fs-backdrop:not(#moreBackdrop)',
  '#shareBackdrop',
  '.sc-toast',
  '.fw-count',
  '.fw-hint',
  '.fw-error',
  '.fw-label',
  '.vis-desc',
  '.gate-desc',
  '.load-status',
  '.sr-label',
];

export const FONT_SIZE_TLD_EXCLUDE = [...FONT_SIZE_DIARY_EXCLUDE, ...FONT_SIZE_CHILD_EXCLUDE];

const EXCLUDED_TAGS = new Set([
  'SCRIPT',
  'STYLE',
  'NOSCRIPT',
  'SVG',
  'PATH',
  'IMG',
  'CANVAS',
  'VIDEO',
  'AUDIO',
  'BR',
  'HR',
]);

function hasDirectText(el: Element): boolean {
  for (let i = 0; i < el.childNodes.length; i++) {
    const n = el.childNodes[i];
    if (n.nodeType === 3 && n.nodeValue && n.nodeValue.trim().length > 0) return true;
  }
  return false;
}

/** 라이브 isTextField — textarea · text/search/url/email/tel input 도 글자 크기 대상 */
function isTextField(el: Element): boolean {
  const tag = el.tagName;
  if (tag === 'TEXTAREA') return true;
  if (tag === 'INPUT') {
    const type = (el.getAttribute('type') || 'text').toLowerCase();
    return type === 'text' || type === 'search' || type === 'url' || type === 'email' || type === 'tel';
  }
  return false;
}

function isExcluded(el: Element, excludeList: string[]): boolean {
  if (EXCLUDED_TAGS.has(el.tagName)) return true;
  if (el.hasAttribute('data-fs-lock')) return true;
  for (let i = 0; i < excludeList.length; i++) {
    if (el.closest(excludeList[i])) return true;
  }
  return false;
}

/** 라이브 applyToSubtree — scope 안의 텍스트 요소에 base+delta 를 적용/복원한다. */
export function applyFontSizeToSubtree(rootEl: HTMLElement | null, excludeList: string[], delta: number): void {
  if (!rootEl) return;
  const nodes = rootEl.querySelectorAll('*');
  // PR #35 — 자식 → 부모 역순으로 적용한다. 부모에 인라인 font-size 가 먼저 붙으면
  //   자식의 computed font-size 가 이미 커진 값으로 읽혀 기준값(base)이 이중으로 잡힌다
  //   (예: `.app-more-label` 안 `.app-more-fs-val` · 🃏 span → +6 에서 +8 로 커지던 문제)
  for (let i = nodes.length - 1; i >= 0; i--) {
    const el = nodes[i] as HTMLElement;
    if (isExcluded(el, excludeList)) continue;
    if (!hasDirectText(el) && !isTextField(el)) continue;

    if (!el.dataset.pklFsBase) {
      const cs = window.getComputedStyle(el);
      const fs = parseFloat(cs.fontSize);
      if (!fs || Number.isNaN(fs)) continue;
      el.dataset.pklFsBase = String(fs);
      const lh = parseFloat(cs.lineHeight);
      if (lh && !Number.isNaN(lh)) el.dataset.pklLhBase = String(lh);
    }

    const base = parseFloat(el.dataset.pklFsBase);
    if (delta === 0) {
      el.style.removeProperty('font-size');
      if (el.dataset.pklLhAdjusted) {
        el.style.removeProperty('line-height');
        delete el.dataset.pklLhAdjusted;
      }
    } else {
      const nextFs = base + delta;
      el.style.fontSize = `${nextFs}px`;
      const lhBase = parseFloat(el.dataset.pklLhBase || '0');
      if (lhBase > 0 && lhBase < nextFs * 1.18) {
        el.style.lineHeight = '1.35';
        el.dataset.pklLhAdjusted = '1';
      }
    }
  }
}

/** 라이브 rebase() — 인라인 크기를 걷어 내고 새 글씨체 기준으로 다시 잰다. */
export function rebaseFontSizeSubtree(rootEl: HTMLElement | null, excludeList: string[], delta: number): void {
  if (!rootEl) return;
  const nodes = rootEl.querySelectorAll('*');
  for (let i = 0; i < nodes.length; i++) {
    const el = nodes[i] as HTMLElement;
    if (isExcluded(el, excludeList)) continue;
    if (!hasDirectText(el) && !isTextField(el)) continue;
    if (el.style && el.style.fontSize) el.style.removeProperty('font-size');
    if (el.dataset.pklLhAdjusted) {
      el.style.removeProperty('line-height');
      delete el.dataset.pklLhAdjusted;
    }
    delete el.dataset.pklFsBase;
    delete el.dataset.pklLhBase;
  }
  applyFontSizeToSubtree(rootEl, excludeList, delta);
}

/** 버튼 aria-label/title — 라이브 updateUI 문구 */
export function fontSizeLabel(delta: number, lang: string): string {
  if (delta === 0) {
    if (lang === 'en') return 'Font size: Default (+0)';
    if (lang === 'ja') return '文字サイズ: 標準 (+0)';
    return '글자 크기: 기본 (+0)';
  }
  if (lang === 'en') return `Font size: +${delta}px`;
  if (lang === 'ja') return `文字サイズ: +${delta}px`;
  return `글자 크기: +${delta}px`;
}

/** 클릭 시 잠깐 뜨는 배지 문구 — 라이브 flashBadge 문구 */
export function fontSizeBadgeText(delta: number, lang: string): string {
  if (delta === 0) {
    if (lang === 'en') return 'Font size: Default';
    if (lang === 'ja') return '文字サイズ: 標準';
    return '글자 크기: 기본';
  }
  if (lang === 'en') return `Font size: +${delta}px`;
  if (lang === 'ja') return `文字サイズ: +${delta}px`;
  return `글자 크기: +${delta}px`;
}

function readStoredStep(storageKey: string): number {
  try {
    const raw = localStorage.getItem(storageKey);
    if (raw === null || raw === '') return FONT_SIZE_DEFAULT_STEP;
    const saved = parseInt(raw, 10);
    if (saved >= 0 && saved < FONT_SIZE_STEPS.length) return saved;
  } catch {
    /* 저장소 사용 불가 → 기본 단계 */
  }
  return FONT_SIZE_DEFAULT_STEP;
}

export interface UseFontSizeOptions {
  lang?: UiLang;
  storageKey?: string;
  /** 라이브 `opts.exclude` — 기본 제외 목록 뒤에 붙는다 */
  exclude?: string[];
  scopeSelector?: string;
}

export interface FontSizeBadgeState {
  visible: boolean;
  text: string;
}

export interface UseFontSizeResult {
  step: number;
  delta: number;
  label: string;
  badge: FontSizeBadgeState;
  cycle: () => void;
  setStep: (nextStep: number) => void;
  refresh: () => void;
  rebase: () => void;
}

export function useFontSize(options: UseFontSizeOptions = {}): UseFontSizeResult {
  const storageKey = options.storageKey ?? FONT_SIZE_STORAGE_KEY;
  const lang = options.lang ?? 'ko';
  const excludeOption = options.exclude ?? FONT_SIZE_TLD_EXCLUDE;
  const scopeSelector = options.scopeSelector ?? '';

  const excludeList = useMemo(
    () => FONT_SIZE_BASE_EXCLUDE.concat(excludeOption),
    // exclude 배열 리터럴이 매 렌더 새로 만들어져도 목록 내용이 같으면 유지
    [excludeOption.join('|')],
  );

  const [step, setStepState] = useState<number>(() => readStoredStep(storageKey));
  const [badge, setBadge] = useState<FontSizeBadgeState>({ visible: false, text: '' });

  const stepRef = useRef(step);
  stepRef.current = step;
  const langRef = useRef(lang);
  langRef.current = lang;
  const excludeRef = useRef(excludeList);
  excludeRef.current = excludeList;
  const badgeElTimerRef = useRef<number | null>(null);

  const getScopeEl = useCallback((): HTMLElement | null => {
    if (!scopeSelector) return document.body;
    return (document.querySelector(scopeSelector) as HTMLElement | null) ?? document.body;
  }, [scopeSelector]);

  // 라이브 apply() 의 updateUI + applyToSubtree
  useLayoutEffect(() => {
    const delta = FONT_SIZE_STEPS[step];
    document.documentElement.style.setProperty('--fs-delta', `${delta}px`);
    document.documentElement.dataset.fsStep = String(step);
    applyFontSizeToSubtree(getScopeEl(), excludeList, delta);
  }, [step, excludeList, getScopeEl]);

  // 라이브 MutationObserver — step > 0 일 때만 새 노드에 rAF 로 재적용
  useEffect(() => {
    const scopeEl = getScopeEl();
    if (!scopeEl || typeof MutationObserver === 'undefined') return undefined;
    let rafScheduled = false;
    let rafId = 0;
    const observer = new MutationObserver(() => {
      if (FONT_SIZE_STEPS[stepRef.current] === 0) return;
      if (rafScheduled) return;
      rafScheduled = true;
      rafId = requestAnimationFrame(() => {
        rafScheduled = false;
        applyFontSizeToSubtree(scopeEl, excludeRef.current, FONT_SIZE_STEPS[stepRef.current]);
      });
    });
    observer.observe(scopeEl, { childList: true, subtree: true });
    return () => {
      observer.disconnect();
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [getScopeEl]);

  useEffect(
    () => () => {
      if (badgeElTimerRef.current !== null) window.clearTimeout(badgeElTimerRef.current);
    },
    [],
  );

  const flashBadge = useCallback((delta: number) => {
    setBadge({ visible: true, text: fontSizeBadgeText(delta, langRef.current) });
    if (badgeElTimerRef.current !== null) window.clearTimeout(badgeElTimerRef.current);
    badgeElTimerRef.current = window.setTimeout(() => {
      badgeElTimerRef.current = null;
      setBadge((prev) => ({ ...prev, visible: false }));
    }, 1300);
  }, []);

  const setStep = useCallback(
    (nextStep: number) => {
      if (nextStep >= 0 && nextStep < FONT_SIZE_STEPS.length) {
        stepRef.current = nextStep;
        try {
          localStorage.setItem(storageKey, String(nextStep));
        } catch {
          /* 저장소 사용 불가 → 현재 세션만 적용 */
        }
        setStepState(nextStep);
      }
    },
    [storageKey],
  );

  const cycle = useCallback(() => {
    const next = (stepRef.current + 1) % FONT_SIZE_STEPS.length;
    setStep(next);
    flashBadge(FONT_SIZE_STEPS[next]);
  }, [flashBadge, setStep]);

  const refresh = useCallback(() => {
    applyFontSizeToSubtree(getScopeEl(), excludeRef.current, FONT_SIZE_STEPS[stepRef.current]);
  }, [getScopeEl]);

  const rebase = useCallback(() => {
    rebaseFontSizeSubtree(getScopeEl(), excludeRef.current, FONT_SIZE_STEPS[stepRef.current]);
  }, [getScopeEl]);

  const delta = FONT_SIZE_STEPS[step];

  return {
    step,
    delta,
    label: fontSizeLabel(delta, lang),
    badge,
    cycle,
    setStep,
    refresh,
    rebase,
  };
}
