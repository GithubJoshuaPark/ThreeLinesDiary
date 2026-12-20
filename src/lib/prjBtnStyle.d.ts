/**
 * `src/lib/prjBtnStyle.js` (라이브 `assets/prj-btn-style.js` 의 ESM 이관 사본 · Step 3) 타입 선언.
 * `.prj-btn` 공통 유리 버튼 — 물 수제비 파동 · 솔(G5 783.99Hz) 눌림음 · `.prj-pressed` 스타일.
 */
export interface PrjBtnStyleOptions {
  selector?: string;
  primarySelector?: string;
  iconSelector?: string;
  soundEnabled?: boolean | (() => boolean);
  [key: string]: unknown;
}

export interface PrjBtnStyleApi {
  init: (opts?: PrjBtnStyleOptions) => void;
  applyTo: (root: Element | Document | null, opts?: PrjBtnStyleOptions) => void;
  playSolTone: () => void;
  spawnWaterSkip: (btn: Element, clientX?: number, clientY?: number) => void;
}

declare const PrjBtnStyle: PrjBtnStyleApi;
export default PrjBtnStyle;
