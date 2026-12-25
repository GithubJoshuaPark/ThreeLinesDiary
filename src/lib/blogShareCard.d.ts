/**
 * `src/lib/blogShareCard.js` (라이브 `assets/blog-share-card.js` 의 ESM 이관 사본 · Step 3) 타입 선언.
 * 《여백의 기록》 1080×1350 공유 카드 — React 가 그린 모달(root) 안의 #shareBackdrop … 을 사용한다.
 */
import type { EssayPost } from '../types/diary';

export interface BlogShareCardInitRoot {
  querySelector: (selector: string) => Element | null;
}

export interface BlogShareCardOpenPost extends Partial<EssayPost> {
  /** 🔒 나만보기 글 — QR·직링크를 빼고 카드만 저장·공유 */
  noLink?: boolean;
}

/** PR #84 — UI 언어·번역 주입 (없으면 빌드 내장 사전 폴백) */
export interface BlogShareCardInitOptions {
  lang?: string;
  t?: (key: string, vars?: Record<string, unknown>) => string;
}

export interface BlogShareCardApi {
  init: (root?: BlogShareCardInitRoot | null, options?: BlogShareCardInitOptions) => void;
  open: (post: BlogShareCardOpenPost | null) => void;
  close: () => void;
  render: () => Promise<unknown> | void;
  buildText: () => string;
  buildUrl: () => string;
  qr: unknown;
}

declare const BlogShareCard: BlogShareCardApi;
export default BlogShareCard;
