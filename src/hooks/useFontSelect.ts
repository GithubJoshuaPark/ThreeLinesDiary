import { useCallback, useLayoutEffect, useState } from 'react';

/**
 * FontSelect — 글씨체 선택 훅 (라이브 `assets/font-select.js` 이관, 2026-12-20 Step 4)
 *
 *  라이브와 같은 것:
 *   - `localStorage` 키 `tld_font` · 기본 글씨체 `gaegu`(개구쟁이) — index.html · blog.html · write.html 공유
 *   - CSS 변수 `--app-font`(font-family) · `--font-scale`(scale)
 *   - 글씨체 7종 목록(이름·설명·family·previewFamily·scale)과 Google Fonts URL
 *   - 시트는 `FontSelectModal` 컴포넌트, 스타일·@font-face 는 `src/styles/font-select.css`
 */

export const FONT_SELECT_STORAGE_KEY = 'tld_font';
export const FONT_SELECT_DEFAULT_ID = 'gaegu';
export const FONT_SELECT_CSS_VAR = '--app-font';
export const FONT_SELECT_SCALE_VAR = '--font-scale';
// PR #39 — 손글씨체 6종(개구쟁이 · 감자꽃 · 하이멜로디 · 나눔손글씨 펜 · 온글잎 류류체 · 교보 손글씨 김혜남)을
// 고르는 동안 html[data-handwriting="1"] 을 켜서 앱 전체 기본 Bold(700)를 켠다(기본 정자체 system 일 때는 제거).
export const FONT_SELECT_HANDWRITING_ATTR = 'data-handwriting';
// PR #42 — 현재 글씨체 id 를 html[data-font] 로 노출해 HUD 날짜 알약(#dateLabel)의 폰트별 광학 보정에 쓴다.
export const FONT_SELECT_DATA_FONT_ATTR = 'data-font';
export const FONT_SELECT_SYSTEM_ID = 'system';
// PR #39 — 웨이트 확인: Google Fonts 는 Gaegu 만 400·700 을 모두 제공한다(wght@400;700 로 진짜 Bold 로드).
// Gamja Flower · Hi Melody · Nanum Pen Script(및 CDN @font-face 의 OngleipRyuryu · KyoboHandwriting2022khn)는
// 400 단일 웨이트라 Bold(700)는 app.css 의 font-synthesis: weight 로 브라우저 합성 굵게를 쓴다.
export const FONT_SELECT_GOOGLE_FONTS_URL =
  'https://fonts.googleapis.com/css2?family=Gaegu:wght@400;700&family=Gamja+Flower&family=Hi+Melody&family=Nanum+Pen+Script&display=swap';

export interface FontOption {
  id: string;
  /** 한국어 고유 이름 (ko 기본값 · 이름이 없을 때의 폴백) */
  name: string;
  /** 한국어 설명 (폴백) */
  desc: string;
  /** PR #81 — i18n 이름 키 (`fontName*`) */
  nameKey: string;
  /** PR #81 — i18n 설명 키 (`fontDesc*`) */
  descKey: string;
  family: string;
  previewFamily: string;
  scale: number;
}

export const FONT_SELECT_FONTS: FontOption[] = [
  {
    id: 'ryuryu',
    name: '온글잎 류류체',
    desc: '연필로 사각사각 적은 따뜻한 손글씨',
    nameKey: 'fontNameRyuryu',
    descKey: 'fontDescRyuryu',
    family: "'OngleipRyuryu', 'Pretendard', -apple-system, sans-serif",
    previewFamily: "'OngleipRyuryu', sans-serif",
    scale: 1.08,
  },
  {
    id: 'kyobo2022',
    name: '교보 손글씨 김혜남',
    desc: '또렷한 볼펜 손편지 느낌 (완성형)',
    nameKey: 'fontNameKyobo2022',
    descKey: 'fontDescKyobo2022',
    family: "'KyoboHandwriting2022khn', 'Pretendard', -apple-system, sans-serif",
    previewFamily: "'KyoboHandwriting2022khn', sans-serif",
    scale: 1.02,
  },
  {
    id: 'nanum-pen',
    name: '나눔손글씨 펜',
    desc: '가는 펜 다이어리의 정석',
    nameKey: 'fontNameNanumPen',
    descKey: 'fontDescNanumPen',
    family: "'Nanum Pen Script', 'Pretendard', -apple-system, sans-serif",
    previewFamily: "'Nanum Pen Script', sans-serif",
    scale: 1.16,
  },
  {
    id: 'gaegu',
    name: '개구쟁이',
    desc: '동글동글 친근한 연필 노트',
    nameKey: 'fontNameGaegu',
    descKey: 'fontDescGaegu',
    family: "'Gaegu', 'Pretendard', -apple-system, sans-serif",
    previewFamily: "'Gaegu', sans-serif",
    scale: 1.08,
  },
  {
    id: 'hi-melody',
    name: '하이멜로디',
    desc: '여백이 넉넉한 가벼운 손글씨',
    nameKey: 'fontNameHiMelody',
    descKey: 'fontDescHiMelody',
    family: "'Hi Melody', 'Pretendard', -apple-system, sans-serif",
    previewFamily: "'Hi Melody', sans-serif",
    scale: 1.12,
  },
  {
    id: 'gamja',
    name: '감자꽃',
    desc: '귀엽고 자연스러운 손글씨',
    nameKey: 'fontNameGamja',
    descKey: 'fontDescGamja',
    family: "'Gamja Flower', 'Pretendard', -apple-system, sans-serif",
    previewFamily: "'Gamja Flower', sans-serif",
    scale: 1.08,
  },
  {
    id: 'system',
    name: '기본 정자체',
    desc: '깔끔한 산세리프 고딕',
    nameKey: 'fontNameSystem',
    descKey: 'fontDescSystem',
    family: "'Pretendard', -apple-system, BlinkMacSystemFont, 'Apple SD Gothic Neo', 'Noto Sans KR', sans-serif",
    previewFamily: "'Pretendard', -apple-system, sans-serif",
    scale: 1.0,
  },
];

/** PR #81 — 현재 UI 언어의 글씨체 이름 (i18n 키 → 없으면 한국어 name 폴백) */
export function fontNameOf(font: FontOption, t: (key: string) => string): string {
  const v = t(font.nameKey);
  return v && v !== font.nameKey ? v : font.name;
}

/** PR #81 — 현재 UI 언어의 글씨체 설명 (i18n 키 → 없으면 한국어 desc 폴백) */
export function fontDescOf(font: FontOption, t: (key: string) => string): string {
  const v = t(font.descKey);
  return v && v !== font.descKey ? v : font.desc;
}

/** 라이브 findFont — 없는 id 는 FONTS[0](온글잎 류류체) 로 떨어진다 */
export function findFont(id: string | null | undefined): FontOption {
  for (let i = 0; i < FONT_SELECT_FONTS.length; i++) {
    if (FONT_SELECT_FONTS[i].id === id) return FONT_SELECT_FONTS[i];
  }
  return FONT_SELECT_FONTS[0];
}

let fontAssetsInjected = false;

/** 라이브 FontSelect.injectAssets — Google Fonts 스타일시트 한 번 주입 */
export function injectFontSelectAssets(): void {
  if (fontAssetsInjected || typeof document === 'undefined') return;
  fontAssetsInjected = true;
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = FONT_SELECT_GOOGLE_FONTS_URL;
  link.setAttribute('data-font-select', '1');
  document.head.appendChild(link);
}

function applyHandwritingFlag(font: FontOption): void {
  const root = document.documentElement;
  if (font.id === FONT_SELECT_SYSTEM_ID) {
    root.removeAttribute(FONT_SELECT_HANDWRITING_ATTR);
  } else {
    root.setAttribute(FONT_SELECT_HANDWRITING_ATTR, '1');
  }
}

function applyCssVars(font: FontOption, cssVar: string, scaleVar: string): void {
  document.documentElement.style.setProperty(cssVar, font.family);
  document.documentElement.style.setProperty(scaleVar, String(font.scale || 1));
  document.documentElement.setAttribute(FONT_SELECT_DATA_FONT_ATTR, font.id);
  applyHandwritingFlag(font);
}

function readInitialFontId(storageKey: string, defaultFontId: string): string {
  try {
    const saved = localStorage.getItem(storageKey);
    if (saved) return findFont(saved).id;
  } catch {
    /* 저장소 사용 불가 → 기본 글씨체 */
  }
  return findFont(defaultFontId).id;
}

export interface UseFontSelectOptions {
  storageKey?: string;
  defaultFontId?: string;
  cssVar?: string;
  scaleVar?: string;
}

export interface UseFontSelectResult {
  fonts: FontOption[];
  fontId: string;
  currentFont: FontOption;
  open: boolean;
  openPicker: () => void;
  closePicker: () => void;
  applyFont: (id: string) => void;
}

export function useFontSelect(options: UseFontSelectOptions = {}): UseFontSelectResult {
  const storageKey = options.storageKey ?? FONT_SELECT_STORAGE_KEY;
  const defaultFontId = options.defaultFontId ?? FONT_SELECT_DEFAULT_ID;
  const cssVar = options.cssVar ?? FONT_SELECT_CSS_VAR;
  const scaleVar = options.scaleVar ?? FONT_SELECT_SCALE_VAR;

  const [fontId, setFontId] = useState<string>(() => readInitialFontId(storageKey, defaultFontId));
  const [open, setOpen] = useState(false);

  useLayoutEffect(() => {
    injectFontSelectAssets();
  }, []);

  // 라이브 apply(currentId, false) 와 같은 시점(첫 페인트 전)에 CSS 변수를 심는다.
  useLayoutEffect(() => {
    applyCssVars(findFont(fontId), cssVar, scaleVar);
  }, [fontId, cssVar, scaleVar]);

  const openPicker = useCallback(() => setOpen(true), []);
  const closePicker = useCallback(() => setOpen(false), []);

  const applyFont = useCallback(
    (id: string) => {
      const font = findFont(id);
      // 라이브 FontSelect.apply() 는 onChange(rebase) 전에 CSS 변수를 먼저 바꾼다 — 같은 순서를 지킨다.
      applyCssVars(font, cssVar, scaleVar);
      setFontId(font.id);
      try {
        localStorage.setItem(storageKey, font.id);
      } catch {
        /* 저장소 사용 불가 → 현재 세션만 적용 */
      }
      setOpen(false);
    },
    [cssVar, scaleVar, storageKey],
  );

  return {
    fonts: FONT_SELECT_FONTS,
    fontId,
    currentFont: findFont(fontId),
    open,
    openPicker,
    closePicker,
    applyFont,
  };
}
