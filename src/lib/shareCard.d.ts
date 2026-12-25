/**
 * `src/lib/shareCard.js` (라이브 `assets/share-card.js` 의 ESM 이관 사본 · Step 3) 타입 선언.
 * 《세 줄 일기》 1080×1350 공유 카드 — 시트 UI(#shareCardBackdrop)를 스스로 만들어 document.body 에 붙인다.
 */
/** PR #84 — UI 언어·번역 주입 (없으면 빌드 내장 사전 폴백) */
export interface ShareCardInitOptions {
  lang?: string;
  t?: (key: string, vars?: Record<string, unknown>) => string;
}

export interface ShareCardApi {
  init: (options?: ShareCardInitOptions) => void;
  open: () => Promise<unknown> | void;
  close: () => void;
  render: () => void;
  buildText: () => string;
  _state: {
    open: boolean;
    cardBlob: Blob | null;
    cardPreviewUrl: string | null;
    [key: string]: unknown;
  };
}

declare const ShareCard: ShareCardApi;
export default ShareCard;
